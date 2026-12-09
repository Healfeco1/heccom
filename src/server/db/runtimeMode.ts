import { isSupabaseConfigured } from './supabaseClient.js';

/**
 * Modo de datos en memoria (seed): activo en desarrollo cuando `DEV_MOCK_TENANT=true`
 * o cuando no hay credenciales de Supabase. Nunca se activa en producción.
 */
export function isMockDataMode(): boolean {
  if (process.env.NODE_ENV === 'production') return false;
  return process.env.DEV_MOCK_TENANT === 'true' || !isSupabaseConfigured();
}
