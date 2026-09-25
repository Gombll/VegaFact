import { existsSync } from 'node:fs';
import { AppError } from './core.ts';

export function assertLocalRequest(request: Request, writing = false) {
  if (existsSync('data/maintenance.lock')) throw new AppError('Hay un respaldo o restauración en curso.', 503);
  const url = new URL(request.url);
  if (process.env.NEXT_PUBLIC_VEGA_LOCAL !== '1' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
    throw new AppError('Acceso local no disponible.', 403);
  if (writing && (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site'))
    throw new AppError('Origen no autorizado.', 403);
}
