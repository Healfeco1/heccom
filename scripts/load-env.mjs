import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

/**
 * Carga jerárquica de variables de entorno para scripts CLI (.mjs):
 * 1. `.env` para obtener `APP_ENV` (default `'development'`), sin sobrescribir variables del sistema.
 * 2. `.env.${APP_ENV}.local` (si existe), sin sobrescribir variables del sistema.
 * 3. `.env.${APP_ENV}` (`.env.development` o `.env.production`), sin sobrescribir variables del sistema.
 */
export function loadScriptEnv() {
  const cwd = process.cwd();
  const loadedFiles = [];

  const baseEnvPath = path.join(cwd, '.env');
  if (fs.existsSync(baseEnvPath)) {
    dotenv.config({ path: baseEnvPath, override: false });
    loadedFiles.push('.env');
  }

  const appEnv = (process.env.APP_ENV || process.env.NODE_ENV || 'development').trim() || 'development';
  process.env.APP_ENV = appEnv;

  const envLocalFile = `.env.${appEnv}.local`;
  const envLocalPath = path.join(cwd, envLocalFile);
  if (fs.existsSync(envLocalPath)) {
    dotenv.config({ path: envLocalPath, override: false });
    loadedFiles.push(envLocalFile);
  }

  const envFile = `.env.${appEnv}`;
  const envPath = path.join(cwd, envFile);
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, override: false });
    loadedFiles.push(envFile);
  }

  const bucket =
    process.env.SUPABASE_STORAGE_BUCKET?.trim() ||
    process.env.VITE_SUPABASE_STORAGE_BUCKET?.trim() ||
    'heccom-dev';

  let host = 'sin configurar';
  if (process.env.SUPABASE_URL?.trim()) {
    try {
      host = new URL(process.env.SUPABASE_URL.trim()).hostname;
    } catch {
      host = 'URL inválida';
    }
  }

  console.log(
    `[Heccom Script Env] Entorno: ${appEnv} | Archivos: ${loadedFiles.join(' -> ') || 'sistema'} | Supabase: ${host} | Bucket: ${bucket}`
  );

  if (appEnv.toLowerCase() === 'production' && !process.env.VERCEL) {
    console.warn('⚠️  ADVERTENCIA: Este script se está ejecutando en LOCAL contra PRODUCCIÓN.');
  }

  return { appEnv, loadedFiles, host, bucket };
}

loadScriptEnv();
