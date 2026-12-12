import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

type TargetEnv = 'dev' | 'prod';

interface ParsedArgs {
  env: TargetEnv;
  statusOnly: boolean;
  confirmProd: boolean;
}

interface AppliedMigrationRow {
  filename: string;
  checksum: string;
  applied_at: string;
}

function loadMigrationEnvFiles(): void {
  const cwd = process.cwd();
  const candidates = ['.env', '.env.local', '.env.development', '.env.production'];
  for (const file of candidates) {
    const fullPath = path.join(cwd, file);
    if (fs.existsSync(fullPath)) {
      dotenv.config({ path: fullPath, override: false });
    }
  }
}

function parseArgs(argv: string[]): ParsedArgs {
  let env: TargetEnv | null = null;
  let statusOnly = false;
  let confirmProd = false;

  for (const arg of argv) {
    if (arg === '--env=dev') env = 'dev';
    else if (arg === '--env=prod') env = 'prod';
    else if (arg === '--status') statusOnly = true;
    else if (arg === '--confirm-prod') confirmProd = true;
  }

  if (!env) {
    console.error('❌ Debes especificar --env=dev o --env=prod.');
    process.exit(1);
  }

  return { env, statusOnly, confirmProd };
}

function sha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function sqlStringLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function listMigrationFiles(migrationsDir: string): string[] {
  if (!fs.existsSync(migrationsDir)) return [];
  return fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));
}

/**
 * Quita BEGIN;/COMMIT; de nivel superior si el archivo SQL ya los incluye,
 * para envolver todo el archivo + el INSERT en public._schema_migrations
 * en una sola transacción atómica enviada a la Management API.
 */
function stripOuterTransaction(sql: string): string {
  return sql
    .replace(/^\s*BEGIN\s*;\s*/i, '')
    .replace(/\s*COMMIT\s*;\s*(?=(\s*NOTIFY\s+pgrst|\s*$))/i, '\n');
}

async function runSupabaseSql<T = Record<string, unknown>>(
  projectRef: string,
  accessToken: string,
  query: string
): Promise<T[]> {
  const url = `https://api.supabase.com/v1/projects/${encodeURIComponent(projectRef)}/database/query`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query }),
  });

  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : [];
  } catch {
    parsed = text;
  }

  if (!response.ok) {
    const msg =
      parsed && typeof parsed === 'object' && 'message' in parsed
        ? String((parsed as { message: unknown }).message)
        : typeof parsed === 'string' && parsed
          ? parsed
          : `HTTP ${response.status}`;
    throw new Error(`Supabase Management API (${response.status}): ${msg}`);
  }

  return Array.isArray(parsed) ? (parsed as T[]) : [];
}

async function main(): Promise<void> {
  loadMigrationEnvFiles();
  const { env, statusOnly, confirmProd } = parseArgs(process.argv.slice(2));

  if (!statusOnly && env === 'prod' && !confirmProd) {
    console.error(
      '🛑 BLOQUEADO POR SEGURIDAD: Para ejecutar migraciones en PRODUCCIÓN debes pasar explícitamente --confirm-prod.'
    );
    console.error('   Ejemplo: npm run db:migrate:prod -- --confirm-prod');
    process.exit(1);
  }

  const accessToken = process.env.SUPABASE_ACCESS_TOKEN?.trim();
  const refVarName = env === 'prod' ? 'SUPABASE_PROJECT_REF_PROD' : 'SUPABASE_PROJECT_REF_DEV';
  const projectRef = process.env[refVarName]?.trim();

  if (!accessToken) {
    console.error('❌ Falta SUPABASE_ACCESS_TOKEN en tu .env (Personal Access Token sbp_...).');
    process.exit(1);
  }
  if (!projectRef) {
    console.error(`❌ Falta ${refVarName} en tu .env (Project Ref de Supabase).`);
    process.exit(1);
  }

  const migrationsDir = path.resolve(process.cwd(), 'supabase', 'migrations');
  const files = listMigrationFiles(migrationsDir);

  console.log(
    `\n🗄️  Heccom DB Migration Runner [${env.toUpperCase()}] (${statusOnly ? 'STATUS — SOLO LECTURA' : 'MIGRATE'})`
  );
  console.log(`   Proyecto Supabase: ${projectRef}`);
  console.log(`   Carpeta: supabase/migrations (${files.length} archivo(s))\n`);

  const appliedMap = new Map<string, AppliedMigrationRow>();

  if (statusOnly) {
    const existsRows = await runSupabaseSql<{ reg: string | null }>(
      projectRef,
      accessToken,
      `SELECT to_regclass('public._schema_migrations') AS reg;`
    );
    if (existsRows[0]?.reg) {
      const appliedRows = await runSupabaseSql<AppliedMigrationRow>(
        projectRef,
        accessToken,
        `SELECT filename, checksum, applied_at::text FROM public._schema_migrations ORDER BY filename ASC;`
      );
      for (const row of appliedRows) {
        appliedMap.set(row.filename, row);
      }
    } else {
      console.log(
        'ℹ️  La tabla public._schema_migrations aún no existe en este entorno (se creará al ejecutar migrate).\n'
      );
    }
  } else {
    await runSupabaseSql(
      projectRef,
      accessToken,
      `
      CREATE TABLE IF NOT EXISTS public._schema_migrations (
        filename text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
      `
    );

    const appliedRows = await runSupabaseSql<AppliedMigrationRow>(
      projectRef,
      accessToken,
      `SELECT filename, checksum, applied_at::text FROM public._schema_migrations ORDER BY filename ASC;`
    );
    for (const row of appliedRows) {
      appliedMap.set(row.filename, row);
    }
  }

  const pending: Array<{ filename: string; sql: string; checksum: string }> = [];
  const applied: Array<{ filename: string; appliedAt: string; checksumMismatch: boolean }> = [];

  for (const filename of files) {
    const fullPath = path.join(migrationsDir, filename);
    const sql = fs.readFileSync(fullPath, 'utf8');
    const checksum = sha256(sql);
    const existing = appliedMap.get(filename);
    if (existing) {
      applied.push({
        filename,
        appliedAt: existing.applied_at,
        checksumMismatch: existing.checksum !== checksum,
      });
    } else {
      pending.push({ filename, sql, checksum });
    }
  }

  console.log(`✅ Aplicadas (${applied.length}):`);
  if (applied.length === 0) {
    console.log('   (ninguna)');
  } else {
    for (const item of applied) {
      const warn = item.checksumMismatch ? ' ⚠️ CHECKSUM MODIFICADO' : '';
      console.log(`   - ${item.filename}  (${item.appliedAt})${warn}`);
    }
  }

  console.log(`\n🕒 Pendientes (${pending.length}):`);
  if (pending.length === 0) {
    console.log('   (ninguna — esquema al día)');
  } else {
    for (const item of pending) {
      console.log(`   - ${item.filename}`);
    }
  }

  if (statusOnly) {
    console.log('');
    return;
  }

  if (pending.length === 0) {
    console.log('\n✨ No hay migraciones pendientes por aplicar.\n');
    return;
  }

  console.log(`\n🚀 Aplicando ${pending.length} migración(es) en ${env.toUpperCase()}...`);

  for (const item of pending) {
    console.log(`   ▶ Ejecutando ${item.filename}...`);
    const runnableSql = stripOuterTransaction(item.sql);
    const txSql = `
BEGIN;
${runnableSql}
INSERT INTO public._schema_migrations (filename, checksum)
VALUES (${sqlStringLiteral(item.filename)}, ${sqlStringLiteral(item.checksum)})
ON CONFLICT (filename) DO UPDATE SET checksum = EXCLUDED.checksum, applied_at = now();
COMMIT;
    `;
    await runSupabaseSql(projectRef, accessToken, txSql);
    console.log(`   ✓ ${item.filename} aplicada correctamente.`);
  }

  await runSupabaseSql(projectRef, accessToken, `NOTIFY pgrst, 'reload schema';`).catch(
    () => undefined
  );
  console.log('\n✅ Migraciones aplicadas y schema cache de PostgREST recargado.\n');
}

main().catch((err) => {
  console.error('\n❌ Migración abortada:', err instanceof Error ? err.message : err);
  process.exit(1);
});
