import { existsSync } from 'node:fs';
import { AppError } from './core.ts';

// Two ways to run VegaFact:
// - local (default): one computer, reachable only through 127.0.0.1/localhost.
// - cloud (VEGA_DEPLOYMENT=cloud): behind an HTTPS reverse proxy at APP_ORIGIN.

export const cloudDeployment = () => process.env.VEGA_DEPLOYMENT === 'cloud';

/** The public origin in the cloud (https://host, no path); never derived from request headers. */
function configuredOrigin() {
  let url: URL;
  try { url = new URL(process.env.APP_ORIGIN || ''); } catch { throw new AppError('Configura APP_ORIGIN con la dirección pública (https://…).', 503); }
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash || url.username || url.password)
    throw new AppError('APP_ORIGIN debe ser solo https://dominio, sin ruta.', 503);
  return url;
}

/** Origin the browser uses for this app: APP_ORIGIN in the cloud, the request's own origin locally. */
export function appOrigin(request: Request) {
  return cloudDeployment() ? configuredOrigin().origin : new URL(request.url).origin;
}

/** Writes must come from the app's own pages. */
export function sameOrigin(request: Request) {
  return request.headers.get('origin') === appOrigin(request) && request.headers.get('sec-fetch-site') !== 'cross-site';
}

/**
 * Gate for the sign-in, invitation and platform endpoints. Locally only loopback addresses are
 * served; in the cloud only the configured host. Writing also requires the app's own origin.
 */
export function assertAppRequest(request: Request, writing = false) {
  if (existsSync('data/maintenance.lock')) throw new AppError('Hay un respaldo o restauración en curso.', 503);
  const url = new URL(request.url);
  if (cloudDeployment()) {
    if (url.hostname !== configuredOrigin().hostname) throw new AppError('Dirección no autorizada.', 403);
  } else if (process.env.NEXT_PUBLIC_VEGA_LOCAL !== '1' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
    throw new AppError('Acceso local no disponible.', 403);
  }
  if (writing && !sameOrigin(request)) throw new AppError('Origen no autorizado.', 403);
}

/**
 * Client address for rate limits. Behind the reverse proxy (VEGA_TRUST_PROXY=1) it is the last
 * X-Forwarded-For entry, the one the proxy appended; earlier entries come from the client.
 */
export function clientAddress(headers: Headers) {
  if (!cloudDeployment() || process.env.VEGA_TRUST_PROXY !== '1') return 'local';
  const forwarded = headers.get('x-forwarded-for')?.split(',').map((s) => s.trim()).filter(Boolean) ?? [];
  return forwarded.at(-1) || headers.get('x-real-ip') || 'unknown';
}
