import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

export interface LoadedEnvInfo {
  appEnv: string;
  loadedFiles: string[];
  supabaseHost: string | null;
  storageBucket: string;
  isVercel: boolean;
}

let cachedInfo: LoadedEnvInfo | null = null;

function resolveSupabaseHost(): string | null {
  const raw = process.env.SUPABASE_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).hostname;
  } catch {
    return null;
  }
}

/**
 * Carga jerárquica de variables de entorno:
 * 1. `.env` (para leer `APP_ENV`, default `'development'`), sin sobrescribir variables del sistema/Vercel.
 * 2. `.env.${APP_ENV}.local` (si existe en disco), sin sobrescribir variables del sistema.
 * 3. `.env.${APP_ENV}` (`.env.development` o `.env.production` si existe), sin sobrescribir variables del sistema.
 */
export function loadServerEnv(): LoadedEnvInfo {
  if (cachedInfo) return cachedInfo;

  const cwd = process.cwd();
  const loadedFiles: string[] = [];

  // Paso 1: leer .env base (no sobreescribe env vars del sistema/Vercel)
  const baseEnvPath = path.join(cwd, '.env');
  if (fs.existsSync(baseEnvPath)) {
    dotenv.config({ path: baseEnvPath, override: false });
    loadedFiles.push('.env');
  }

  // Determinar APP_ENV efectivo
  const appEnv = (process.env.APP_ENV || process.env.NODE_ENV || 'development').trim() || 'development';
  process.env.APP_ENV = appEnv;

  // Paso 2: .env.<APP_ENV>.local (si existe)
  const envLocalFile = `.env.${appEnv}.local`;
  const envLocalPath = path.join(cwd, envLocalFile);
  if (fs.existsSync(envLocalPath)) {
    dotenv.config({ path: envLocalPath, override: false });
    loadedFiles.push(envLocalFile);
  }

  // Paso 3: .env.<APP_ENV> (.env.development / .env.production)
  const envFile = `.env.${appEnv}`;
  const envPath = path.join(cwd, envFile);
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, override: false });
    loadedFiles.push(envFile);
  }

  cachedInfo = {
    appEnv,
    loadedFiles,
    supabaseHost: resolveSupabaseHost(),
    storageBucket:
      process.env.SUPABASE_STORAGE_BUCKET?.trim() ||
      process.env.VITE_SUPABASE_STORAGE_BUCKET?.trim() ||
      'heccom-dev',
    isVercel: Boolean(process.env.VERCEL),
  };

  return cachedInfo;
}

export function logEnvBanner(): void {
  const info = loadServerEnv();
  const filesText =
    info.loadedFiles.length > 0 ? info.loadedFiles.join(' -> ') : 'variables del sistema';

  console.log(
    `[Heccom Env] Entorno: ${info.appEnv} | Archivos: ${filesText} | Supabase: ${info.supabaseHost ?? 'sin configurar'} | Bucket: ${info.storageBucket}`
  );

  if (info.appEnv.toLowerCase() === 'production' && !info.isVercel) {
    console.warn('');
    console.warn('╔══════════════════════════════════════════════════════════════════════╗');
    console.warn('║  ⚠️  ADVERTENCIA: SERVIDOR LOCAL CONECTADO A ENTORNO DE PRODUCCIÓN   ║');
    console.warn(`║  APP_ENV=production · Bucket: ${info.storageBucket.padEnd(38)} ║`);
    console.warn(`║  Supabase: ${(info.supabaseHost ?? 'sin configurar').padEnd(57)} ║`);
    console.warn('║  Cualquier cambio afectará directamente datos reales de producción.  ║');
    console.warn('╚══════════════════════════════════════════════════════════════════════╝');
    console.warn('');
  }
}

// Ejecutar carga inmediatamente al importar este módulo
loadServerEnv();
