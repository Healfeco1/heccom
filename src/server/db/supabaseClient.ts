import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedAdminClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function getStorageBucketName(): string {
  return (
    process.env.SUPABASE_STORAGE_BUCKET?.trim() ||
    process.env.VITE_SUPABASE_STORAGE_BUCKET?.trim() ||
    'heccom-dev'
  );
}

export function getSupabaseHost(): string | null {
  const raw = process.env.SUPABASE_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).hostname;
  } catch {
    return null;
  }
}

/**
 * Valida variables de entorno requeridas al iniciar el servidor.
 */
export function validateServerEnv(): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  const isProd = process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production';
  const allowMock = process.env.DEV_MOCK_TENANT === 'true' && !isProd;

  if (!process.env.SUPABASE_URL) missing.push('SUPABASE_URL');
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) missing.push('SUPABASE_SERVICE_ROLE_KEY');

  if (missing.length > 0) {
    if (allowMock) {
      console.warn(
        `[Heccom Env] Modo DEV_MOCK_TENANT activo sin credenciales Supabase (${missing.join(', ')}).`
      );
    } else {
      console.error(
        `[Heccom Env] Faltan variables de entorno requeridas para Supabase: ${missing.join(', ')}`
      );
    }
  }

  return { ok: missing.length === 0, missing };
}

/**
 * Cliente administrativo de Supabase para operaciones en el servidor.
 * Debe utilizarse siempre filtrando explícitamente por `tenant_id`.
 */
export function getSupabaseAdminClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }

  if (!cachedAdminClient) {
    cachedAdminClient = createClient(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );
  }

  return cachedAdminClient;
}

export interface SupabaseConnectionCheck {
  status: 'connected' | 'mock' | 'error';
  error?: unknown;
}

export async function checkSupabaseConnection(): Promise<SupabaseConnectionCheck> {
  const client = getSupabaseAdminClient();
  if (!client) {
    if (process.env.DEV_MOCK_TENANT === 'true') {
      return { status: 'mock' };
    }
    return {
      status: 'error',
      error: new Error('Supabase client no configurado (faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY)'),
    };
  }
  try {
    const { error } = await client.from('tenants').select('id').limit(1);
    if (error) {
      return { status: 'error', error };
    }
    return { status: 'connected' };
  } catch (err) {
    return { status: 'error', error: err };
  }
}

export async function logSystemEvent(params: {
  tenantId?: string | null;
  level?: 'debug' | 'info' | 'warn' | 'error';
  source: string;
  message: string;
  context?: Record<string, unknown>;
}): Promise<void> {
  const client = getSupabaseAdminClient();
  if (!client) return;
  try {
    await client.from('system_logs').insert({
      tenant_id: params.tenantId ?? null,
      level: params.level ?? 'info',
      source: params.source,
      message: params.message,
      context: params.context ?? {},
    });
  } catch {
    // Nunca romper el flujo principal por un error de logging
  }
}
