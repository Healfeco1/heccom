import type { NextFunction, Request, Response } from 'express';
import { extractClientIp } from '../security/authSecurity.js';

interface RateBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateBucket>();

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  message?: string;
}

/**
 * Rate limiter en ventana deslizante por IP + ruta para mitigar fuerza bruta en autenticación.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const {
    windowMs,
    maxRequests,
    keyPrefix,
    message = 'Demasiados intentos. Por favor espera unos minutos antes de intentarlo de nuevo.',
  } = options;

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const ip = extractClientIp(req);
    const key = `${keyPrefix}:${ip}`;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { timestamps: [] };
      buckets.set(key, bucket);
    }

    const cutoff = now - windowMs;
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    if (bucket.timestamps.length >= maxRequests) {
      const oldest = bucket.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message,
          retryAfterSeconds: retryAfterSec,
        },
      });
      return;
    }

    bucket.timestamps.push(now);

    // Limpieza ocasional para evitar crecimiento infinito en memoria
    if (buckets.size > 5000) {
      for (const [k, b] of buckets.entries()) {
        if (b.timestamps.every((ts) => ts <= cutoff)) {
          buckets.delete(k);
        }
      }
    }

    next();
  };
}

export const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutos
  maxRequests: 20,
  keyPrefix: 'auth',
  message: 'Demasiados intentos de autenticación. Espera unos minutos e inténtalo nuevamente.',
});
