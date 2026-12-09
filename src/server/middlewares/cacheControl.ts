import type { NextFunction, Request, Response } from 'express';

export interface CacheControlOptions {
  maxAgeSeconds?: number;
  sMaxAgeSeconds?: number;
  staleWhileRevalidateSeconds?: number;
  isPrivate?: boolean;
}

/**
 * Establece encabezados de caché HTTP seguros para entornos multi-tenant (`Vary: Host`).
 */
export function cacheControl(options: CacheControlOptions = {}) {
  const {
    maxAgeSeconds = 0,
    sMaxAgeSeconds,
    staleWhileRevalidateSeconds,
    isPrivate = false,
  } = options;

  return (_req: Request, res: Response, next: NextFunction): void => {
    const directives: string[] = [isPrivate ? 'private' : 'public'];

    if (maxAgeSeconds <= 0 && !sMaxAgeSeconds) {
      res.setHeader('Cache-Control', 'no-store');
    } else {
      directives.push(`max-age=${maxAgeSeconds}`);
      if (typeof sMaxAgeSeconds === 'number') {
        directives.push(`s-maxage=${sMaxAgeSeconds}`);
      }
      if (typeof staleWhileRevalidateSeconds === 'number') {
        directives.push(`stale-while-revalidate=${staleWhileRevalidateSeconds}`);
      }
      res.setHeader('Cache-Control', directives.join(', '));
    }

    res.setHeader('Vary', 'Host, x-forwarded-host, x-tenant-slug');
    next();
  };
}
