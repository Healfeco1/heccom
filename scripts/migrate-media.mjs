import './load-env.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL?.trim();
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const BUCKET = process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'heccom-dev';

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌ Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const DEMO_ROOT = path.resolve(process.cwd(), 'public', 'demo');

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

function classifyFolder(fileName) {
  const lower = fileName.toLowerCase();
  if (
    lower.startsWith('logo') ||
    lower.startsWith('favicon') ||
    lower.startsWith('avatar') ||
    lower.startsWith('banner') ||
    lower.startsWith('hero')
  ) {
    return 'media';
  }
  return 'products';
}

async function walkFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(fullPath)));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }
  return files.sort();
}

function replaceInValue(value, urlMap) {
  if (typeof value === 'string') {
    if (urlMap.has(value)) {
      return { value: urlMap.get(value), changed: true };
    }
    let next = value;
    let changed = false;
    for (const [oldPath, newUrl] of urlMap.entries()) {
      if (next.includes(oldPath)) {
        next = next.split(oldPath).join(newUrl);
        changed = true;
      }
    }
    return { value: next, changed };
  }

  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((item) => {
      const res = replaceInValue(item, urlMap);
      if (res.changed) changed = true;
      return res.value;
    });
    return { value: changed ? next : value, changed };
  }

  if (value && typeof value === 'object') {
    let changed = false;
    const next = {};
    for (const [k, v] of Object.entries(value)) {
      const res = replaceInValue(v, urlMap);
      if (res.changed) changed = true;
      next[k] = res.value;
    }
    return { value: changed ? next : value, changed };
  }

  return { value, changed: false };
}

async function updateTableColumns({ table, keyCols, targetCols, urlMap }) {
  const selectCols = Array.from(new Set([...keyCols, ...targetCols])).join(', ');
  const { data: rows, error } = await supabase.from(table).select(selectCols);
  if (error) {
    console.warn(`⚠️  No se pudo consultar ${table}: ${error.message}`);
    return 0;
  }
  if (!rows || rows.length === 0) return 0;

  let updatedCount = 0;

  for (const row of rows) {
    const patch = {};
    let rowChanged = false;

    for (const col of targetCols) {
      const res = replaceInValue(row[col], urlMap);
      if (res.changed) {
        patch[col] = res.value;
        rowChanged = true;
      }
    }

    if (!rowChanged) continue;

    let query = supabase.from(table).update(patch);
    for (const keyCol of keyCols) {
      query = query.eq(keyCol, row[keyCol]);
    }
    const { error: updateError } = await query;
    if (updateError) {
      console.error(`❌ Error actualizando ${table}:`, updateError.message);
    } else {
      updatedCount += 1;
    }
  }

  return updatedCount;
}

async function main() {
  console.log(`\n🚀 Iniciando migración de public/demo/ -> Supabase Storage (bucket: ${BUCKET})`);
  console.log(`   Proyecto: ${new URL(SUPABASE_URL).hostname}\n`);

  // 1. Obtener mapa de tenants (slug -> id)
  const { data: tenants, error: tenantsError } = await supabase
    .from('tenants')
    .select('id, slug');
  if (tenantsError) {
    throw new Error(`No se pudieron leer tenants: ${tenantsError.message}`);
  }
  const tenantIdBySlug = new Map((tenants || []).map((t) => [t.slug, t.id]));

  // 2. Recorrer public/demo/ y subir cada archivo
  const localFiles = await walkFiles(DEMO_ROOT);
  const urlMap = new Map();
  const uploaded = [];

  for (const absPath of localFiles) {
    const relFromDemo = path.relative(DEMO_ROOT, absPath).split(path.sep).join('/');
    const parts = relFromDemo.split('/');
    if (parts.length < 2) continue;

    const tenantSlug = parts[0];
    const fileName = parts.slice(1).join('/');
    const baseName = path.basename(absPath);
    const categoryFolder = classifyFolder(baseName);
    const storagePath = `${tenantSlug}/${categoryFolder}/${fileName}`;
    const oldDemoPath = `/demo/${relFromDemo}`;
    const contentType = getMimeType(absPath);

    const fileBuffer = await fs.readFile(absPath);

    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(storagePath, fileBuffer, {
        upsert: true,
        contentType,
        cacheControl: '31536000',
      });

    if (uploadError) {
      throw new Error(`Error subiendo ${storagePath}: ${uploadError.message}`);
    }

    const { data: publicData } = supabase.storage.from(BUCKET).getPublicUrl(storagePath);
    const publicUrl = publicData.publicUrl;

    urlMap.set(oldDemoPath, publicUrl);
    uploaded.push({
      oldDemoPath,
      storagePath,
      publicUrl,
      tenantSlug,
      folder: categoryFolder,
      fileName: baseName,
      contentType,
      sizeBytes: fileBuffer.byteLength,
    });

    console.log(`  ✓ ${oldDemoPath} -> ${storagePath}`);
  }

  // 3. Registrar archivos en public.media_assets
  let mediaAssetsUpserted = 0;
  for (const item of uploaded) {
    const tenantId = tenantIdBySlug.get(item.tenantSlug);
    if (!tenantId) {
      console.warn(`  ⚠️  Tenant '${item.tenantSlug}' no existe en public.tenants; omitiendo media_assets.`);
      continue;
    }

    const kind = item.contentType.startsWith('video/') ? 'video' : 'image';
    const { error: mediaErr } = await supabase.from('media_assets').upsert(
      {
        tenant_id: tenantId,
        folder: item.folder,
        file_name: item.fileName,
        storage_path: item.storagePath,
        public_url: item.publicUrl,
        mime_type: item.contentType,
        kind,
        size_bytes: item.sizeBytes,
      },
      { onConflict: 'tenant_id,storage_path' }
    );

    if (mediaErr) {
      console.error(`  ❌ Error registrando media_assets (${item.storagePath}):`, mediaErr.message);
    } else {
      mediaAssetsUpserted += 1;
    }
  }

  // 4. Actualizar referencias /demo/ en PostgreSQL
  console.log('\n🔄 Actualizando referencias /demo/ en PostgreSQL...');

  const summary = {
    tenant_settings: await updateTableColumns({
      table: 'tenant_settings',
      keyCols: ['id'],
      targetCols: ['favicon_url', 'branding', 'promo_banners', 'custom_attributes'],
      urlMap,
    }),
    products: await updateTableColumns({
      table: 'products',
      keyCols: ['id'],
      targetCols: ['primary_image_path', 'video_path', 'custom_attributes'],
      urlMap,
    }),
    product_media: await updateTableColumns({
      table: 'product_media',
      keyCols: ['id'],
      targetCols: ['storage_path'],
      urlMap,
    }),
    categories: await updateTableColumns({
      table: 'categories',
      keyCols: ['id'],
      targetCols: ['image_path'],
      urlMap,
    }),
    banners: await updateTableColumns({
      table: 'banners',
      keyCols: ['id'],
      targetCols: ['text'],
      urlMap,
    }),
    content_assets: await updateTableColumns({
      table: 'content_assets',
      keyCols: ['tenant_id', 'id'],
      targetCols: ['body', 'custom_fields', 'custom_attributes'],
      urlMap,
    }),
    media_assets: await updateTableColumns({
      table: 'media_assets',
      keyCols: ['id'],
      targetCols: ['storage_path', 'public_url'],
      urlMap,
    }),
    feedback_tickets: await updateTableColumns({
      table: 'feedback_tickets',
      keyCols: ['tenant_id', 'id'],
      targetCols: ['attachment_url'],
      urlMap,
    }),
  };

  console.log('\n📊 Resumen de migración:');
  console.log(`   • Archivos subidos a bucket '${BUCKET}': ${uploaded.length}`);
  console.log(`   • Registros en media_assets (upsert): ${mediaAssetsUpserted}`);
  console.log('   • Registros actualizados en PostgreSQL:');
  let totalUpdated = 0;
  for (const [table, count] of Object.entries(summary)) {
    console.log(`     - ${table}: ${count}`);
    totalUpdated += count;
  }
  console.log(`   • Total registros actualizados: ${totalUpdated}`);
  console.log('\nℹ️  public/demo/ NO fue eliminado. Verifica visualmente en el navegador antes de borrarlo.\n');
}

main().catch((err) => {
  console.error('\n❌ Error en migración:', err);
  process.exit(1);
});
