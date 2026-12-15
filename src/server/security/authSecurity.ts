import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import type { UserRole } from '../../shared/types/customer.js';
import { getSupabaseAdminClient, logSystemEvent } from '../db/supabaseClient.js';

export const DISABLED_ACCOUNT_MESSAGE =
  'Tu cuenta se encuentra deshabilitada. Por favor, ponte en contacto con el administrador de la página.';

export const INVALID_CREDENTIALS_MESSAGE = 'Correo o contraseña incorrectos';

export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const ACCOUNT_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutos
export const DEFAULT_BM_SESSION_TIMEOUT_MINUTES = 240; // 4 horas por defecto
export const MIN_BM_SESSION_TIMEOUT_MINUTES = 15;
export const MAX_BM_SESSION_TIMEOUT_MINUTES = 1440; // 24 horas
export const BM_SESSION_IDLE_MS = DEFAULT_BM_SESSION_TIMEOUT_MINUTES * 60 * 1000;
export const SF_SESSION_IDLE_MS = 24 * 60 * 60 * 1000; // 24 horas en Storefront

export function clampBmSessionTimeoutMinutes(minutes: unknown): number {
  const n = typeof minutes === 'number' ? minutes : Number.parseInt(String(minutes ?? ''), 10);
  if (!Number.isFinite(n)) return DEFAULT_BM_SESSION_TIMEOUT_MINUTES;
  return Math.min(MAX_BM_SESSION_TIMEOUT_MINUTES, Math.max(MIN_BM_SESSION_TIMEOUT_MINUTES, Math.round(n)));
}

export function resolveBmSessionTtlMs(minutes?: number | null): number {
  return clampBmSessionTimeoutMinutes(minutes ?? DEFAULT_BM_SESSION_TIMEOUT_MINUTES) * 60 * 1000;
}

export const SF_COOKIE_NAME = 'heccom_sf_session';
export const BM_COOKIE_NAME = 'heccom_bm_session';

export interface SignedSessionPayload {
  jti: string;
  scope: 'sf' | 'bm';
  userId: string;
  email: string;
  role: UserRole;
  tenantId: string;
  tenantSlug: string;
  iat: number;
  exp: number;
}

// Registro en memoria de actividad y revocaciones (complementa expiración HMAC en Vercel Serverless)
const revokedJtis = new Map<string, number>();
const sessionLastActivity = new Map<string, number>();

function getSessionSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    'heccom-dev-local-session-secret-change-me'
  );
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function pruneSessionMaps() {
  const now = Date.now();
  for (const [jti, exp] of revokedJtis.entries()) {
    if (exp <= now) revokedJtis.delete(jti);
  }
  for (const [jti, lastSeen] of sessionLastActivity.entries()) {
    if (now - lastSeen > SF_SESSION_IDLE_MS) sessionLastActivity.delete(jti);
  }
}

export function signSessionToken(params: {
  scope: 'sf' | 'bm';
  userId: string;
  email: string;
  role: UserRole;
  tenantId: string;
  tenantSlug: string;
}): { token: string; payload: SignedSessionPayload } {
  pruneSessionMaps();
  const now = Date.now();
  const ttlMs = params.scope === 'bm' ? BM_SESSION_IDLE_MS : SF_SESSION_IDLE_MS;
  const payload: SignedSessionPayload = {
    jti: crypto.randomUUID(),
    scope: params.scope,
    userId: params.userId,
    email: params.email.toLowerCase(),
    role: params.role,
    tenantId: params.tenantId,
    tenantSlug: params.tenantSlug.toLowerCase(),
    iat: now,
    exp: now + ttlMs,
  };

  const encoded = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  sessionLastActivity.set(payload.jti, now);
  return { token: `${encoded}.${sig}`, payload };
}

export function verifySessionToken(
  token: string | null | undefined,
  expectedScope: 'sf' | 'bm'
): SignedSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;

  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  let payload: SignedSessionPayload;
  try {
    payload = JSON.parse(base64UrlDecode(encoded)) as SignedSessionPayload;
  } catch {
    return null;
  }

  if (payload.scope !== expectedScope) return null;
  if (revokedJtis.has(payload.jti)) return null;

  const now = Date.now();
  const idleLimit = expectedScope === 'bm' ? BM_SESSION_IDLE_MS : SF_SESSION_IDLE_MS;
  const lastSeen = sessionLastActivity.get(payload.jti);

  if (lastSeen !== undefined) {
    if (now - lastSeen > idleLimit) {
      sessionLastActivity.delete(payload.jti);
      return null;
    }
    // Renovar ventana deslizante por actividad
    sessionLastActivity.set(payload.jti, now);
  } else {
    // Tras cold start en serverless, validar contra exp firmado
    if (now > payload.exp) {
      return null;
    }
    sessionLastActivity.set(payload.jti, now);
  }

  return payload;
}

export function revokeSessionToken(token: string | null | undefined): void {
  if (!token) return;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return;
  try {
    const payload = JSON.parse(base64UrlDecode(parts[0])) as SignedSessionPayload;
    if (payload.jti) {
      revokedJtis.set(payload.jti, Math.max(payload.exp, Date.now() + SF_SESSION_IDLE_MS));
      sessionLastActivity.delete(payload.jti);
    }
  } catch {
    // Ignorar token malformado
  }
}

export function parseCookies(req: Request): Record<string, string> {
  const header = req.header('cookie');
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function setSessionCookie(
  res: Response,
  name: string,
  token: string,
  maxAgeMs: number,
  sameSite: 'Lax' | 'Strict'
): void {
  const isProd = process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production';
  const maxAgeSec = Math.max(60, Math.floor(maxAgeMs / 1000));
  const parts = [
    `${name}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `SameSite=${sameSite}`,
    `Max-Age=${maxAgeSec}`,
  ];
  if (isProd) {
    parts.push('Secure');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(
  res: Response,
  name: string,
  sameSite: 'Lax' | 'Strict'
): void {
  const isProd = process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production';
  const parts = [
    `${name}=`,
    'Path=/',
    'HttpOnly',
    `SameSite=${sameSite}`,
    'Max-Age=0',
  ];
  if (isProd) {
    parts.push('Secure');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function extractBmToken(req: Request): string | null {
  const headerToken = req.header('x-admin-token')?.trim();
  if (headerToken) return headerToken;
  const auth = req.header('authorization')?.trim();
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  const cookies = parseCookies(req);
  return cookies[BM_COOKIE_NAME] || null;
}

/**
 * Política de contraseñas seguras estilo SFCC:
 * Mínimo 8 caracteres, al menos 1 mayúscula, 1 minúscula, 1 número y 1 carácter especial.
 */
export function validatePasswordPolicy(password: string): { ok: boolean; message?: string } {
  if (typeof password !== 'string' || password.length < 8) {
    return {
      ok: false,
      message: 'La contraseña debe tener al menos 8 caracteres.',
    };
  }
  if (!/[A-Z]/.test(password)) {
    return {
      ok: false,
      message: 'La contraseña debe incluir al menos una letra mayúscula.',
    };
  }
  if (!/[a-z]/.test(password)) {
    return {
      ok: false,
      message: 'La contraseña debe incluir al menos una letra minúscula.',
    };
  }
  if (!/[0-9]/.test(password)) {
    return {
      ok: false,
      message: 'La contraseña debe incluir al menos un número.',
    };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return {
      ok: false,
      message: 'La contraseña debe incluir al menos un carácter especial (ej. !@#$%^&*).',
    };
  }
  return { ok: true };
}

export function extractClientIp(req: Request): string {
  const forwarded = req.header('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function formatLockoutMessage(lockedUntilIso: string): string {
  const remainingMs = Math.max(0, new Date(lockedUntilIso).getTime() - Date.now());
  const mins = Math.max(1, Math.ceil(remainingMs / 60_000));
  return `Tu cuenta ha sido bloqueada temporalmente por demasiados intentos fallidos. Intenta nuevamente en ${mins} minuto${mins === 1 ? '' : 's'} o solicita desbloqueo al administrador.`;
}

export async function recordSecurityAudit(params: {
  req?: Request;
  tenantId?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  userRole?: string | null;
  scope: 'sf' | 'bm';
  action: string;
  targetId?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  const ipAddress = params.req ? extractClientIp(params.req) : 'system';
  const userAgent = params.req?.header('user-agent') || 'unknown';
  const timestamp = new Date().toISOString();

  console.info(
    `[SecurityAudit] ${timestamp} scope=${params.scope} action=${params.action} tenant=${params.tenantId ?? '-'} user=${params.userEmail ?? '-'} role=${params.userRole ?? '-'} ip=${ipAddress}`
  );

  const client = getSupabaseAdminClient();
  if (client) {
    try {
      await client.from('security_audit_logs').insert({
        tenant_id: params.tenantId ?? null,
        user_id: params.userId ?? null,
        user_email: params.userEmail ?? null,
        user_role: params.userRole ?? null,
        scope: params.scope,
        action: params.action,
        target_id: params.targetId ?? null,
        ip_address: ipAddress,
        user_agent: userAgent,
        details: params.details ?? {},
      });
    } catch {
      // Fallback a system_logs si la migración 002 aún no se ejecutó en el entorno
    }
  }

  await logSystemEvent({
    tenantId: params.tenantId ?? null,
    level: params.action.includes('failed') || params.action.includes('locked') ? 'warn' : 'info',
    source: `audit:${params.scope}`,
    message: params.action,
    context: {
      userId: params.userId ?? null,
      userEmail: params.userEmail ?? null,
      userRole: params.userRole ?? null,
      targetId: params.targetId ?? null,
      ipAddress,
      ...(params.details ?? {}),
    },
  });
}
