import zlib from 'node:zlib';
import type { NextFunction, Request, Response } from 'express';

const MIN_COMPRESS_BYTES = 512;

/**
 * Middleware ligero de compresión HTTP (Brotli / Gzip) usando `node:zlib` nativo.
 * Reduce el tamaño de respuestas JSON en ~75-85% sin añadir dependencias externas.
 */
export function httpCompression() {
  return (req: Request, res: Response, next: NextFunction): void => {
    const acceptEncoding = String(req.headers['accept-encoding'] ?? '').toLowerCase();
    const useBrotli = acceptEncoding.includes('br');
    const useGzip = !useBrotli && acceptEncoding.includes('gzip');

    if (!useBrotli && !useGzip) {
      next();
      return;
    }

    const originalJson = res.json.bind(res);

    res.json = ((body: unknown) => {
      if (res.headersSent) {
        return originalJson(body);
      }

      const raw = Buffer.from(JSON.stringify(body), 'utf8');
      if (raw.length < MIN_COMPRESS_BYTES) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Length', String(raw.length));
        return res.send(raw);
      }

      const compressed = useBrotli
        ? zlib.brotliCompressSync(raw, {
            params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
          })
        : zlib.gzipSync(raw, { level: 6 });

      const existingVary = String(res.getHeader('Vary') ?? '');
      if (!existingVary.toLowerCase().includes('accept-encoding')) {
        res.setHeader(
          'Vary',
          existingVary ? `${existingVary}, Accept-Encoding` : 'Accept-Encoding'
        );
      }

      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', useBrotli ? 'br' : 'gzip');
      res.setHeader('Content-Length', String(compressed.length));
      return res.send(compressed);
    }) as Response['json'];

    next();
  };
}
