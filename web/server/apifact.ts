import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { AppError } from './core.ts';
import { database, pool, tokenHash } from './db.ts';
import type { Database } from './core.ts';

type IssuerProfile = { ruc: string; legalName: string; tradeName: string; address: string; ubigeo: string; department: string; province: string; district: string; establishmentCode: string };
type ProfileResult = { profile: IssuerProfile; issuerId: string | null };
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

/**
 * ApiFact's base URL: HTTPS, loopback, or plain HTTP to the one private host named in
 * APIFACT_INTERNAL_HOST (for example the ApiFact container on the same Docker network).
 */
function baseUrl() {
  let url: URL;
  try { url = new URL(process.env.APIFACT_BASE_URL || ''); } catch { throw new AppError('La URL de ApiFact es inválida.', 503); }
  const internal = process.env.APIFACT_INTERNAL_HOST;
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && (['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || (!!internal && url.hostname === internal)))))
    throw new AppError('La URL de ApiFact debe usar HTTPS, localhost o el host interno configurado.', 503);
  return url;
}

function settings() {
  const adminKey = process.env.APIFACT_ADMIN_KEY;
  const encryptionKey = process.env.APIFACT_ENCRYPTION_KEY;
  if (!process.env.APIFACT_BASE_URL || !adminKey || !encryptionKey) throw new AppError('Configura la conexión privada con ApiFact en el servidor.', 503);
  const url = baseUrl();
  if (adminKey.length < 32) throw new AppError('La clave administrativa de ApiFact debe tener al menos 32 caracteres.', 503);
  if (!/^[a-f0-9]{64}$/i.test(encryptionKey)) throw new AppError('La clave de cifrado de ApiFact debe tener 32 bytes en hexadecimal.', 503);
  return { url, adminKey, encryptionKey: Buffer.from(encryptionKey, 'hex') };
}

export function apiFactConfigured() {
  try { settings(); return true; }
  catch (error) { if (error instanceof AppError) return false; throw error; }
}

async function platformCall(action: string, data: Record<string, unknown>) {
  try {
    const result = await pool().query('SELECT vega.platform_apifact($1,$2::jsonb) AS result', [action, JSON.stringify(data)]);
    return result.rows[0].result as Record<string, unknown>;
  } catch (error) {
    const message = String(error);
    if (message.includes('platform_access_denied')) throw new AppError('Esta operación es exclusiva del propietario.', 403);
    if (message.includes('company_not_found')) throw new AppError('Empresa no encontrada.', 404);
    if (message.includes('issuer_link_unavailable') || message.includes('duplicate key')) throw new AppError('Este emisor ya está vinculado.', 409);
    throw error;
  }
}

async function apiFactRequest(config: ReturnType<typeof settings>, path: string, method: 'GET' | 'POST', body?: unknown) {
  let response: Response;
  try {
    response = await fetch(new URL(path, config.url), {
      method, headers: { 'X-Api-Key': config.adminKey, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000),
    });
  } catch { throw new AppError('No se pudo conectar con ApiFact. Revisa el servicio y vuelve a intentar.', 502); }
  if (!response.ok) {
    if (response.status === 409) throw new AppError('El RUC ya existe en ApiFact. Usa Vincular emisor existente con su ID.', 409);
    throw new AppError(`ApiFact rechazó la operación (${response.status}). Revisa su configuración.`, 502);
  }
  try { return await response.json() as Record<string, unknown>; }
  catch { throw new AppError('ApiFact respondió con datos inválidos.', 502); }
}

export async function provisionIssuer(headers: Headers, company: unknown, action: unknown, existingIssuerId?: unknown) {
  const token = tokenHash(headers);
  if (!token) throw new AppError('Inicia sesión.', 401);
  if (typeof company !== 'string' || !uuid.test(company)) throw new AppError('Empresa inválida.');
  if (action !== 'create' && action !== 'recover') throw new AppError('Operación inválida.');
  const { profile, issuerId } = await platformCall('profile', { token, company }) as ProfileResult;
  if (issuerId) throw new AppError('Esta empresa ya tiene un emisor vinculado.', 409);
  const config = settings();
  let remote: Record<string, unknown>;
  if (action === 'recover') {
    if (typeof existingIssuerId !== 'string' || !uuid.test(existingIssuerId)) throw new AppError('Ingresa un ID de emisor válido.');
    const found = await apiFactRequest(config, `/v1/admin/issuers/${existingIssuerId}`, 'GET');
    if (found.ruc !== profile.ruc || found.id !== existingIssuerId) throw new AppError('El RUC del emisor no coincide con la empresa.', 409);
    remote = await apiFactRequest(config, `/v1/admin/issuers/${existingIssuerId}/api-key`, 'POST');
    remote.id = remote.issuerId;
    remote.ruc = profile.ruc;
  } else {
    remote = await apiFactRequest(config, '/v1/admin/issuers', 'POST', profile);
  }
  if (typeof remote.id !== 'string' || !uuid.test(remote.id) || remote.ruc !== profile.ruc ||
      typeof remote.apiKey !== 'string' || remote.apiKey.length < 20)
    throw new AppError('ApiFact devolvió un emisor incompleto. Revisa el registro remoto antes de reintentar.', 502);
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', config.encryptionKey, nonce);
  const ciphertext = Buffer.concat([cipher.update(remote.apiKey, 'utf8'), cipher.final()]);
  const encryptedKey = `v1:${nonce.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${ciphertext.toString('hex')}`;
  try {
    await platformCall('link', { token, company, issuerId: remote.id, encryptedKey });
  } catch (error) {
    if (error instanceof AppError && error.status < 500) throw error;
    throw new AppError(`ApiFact creó el emisor ${remote.id}, pero VegaFact no pudo vincularlo. Usa Vincular emisor existente con ese ID.`, 503);
  }
  return { issuerId: remote.id, productionEnabled: false };
}

/** URL and decrypted API key of the active company's ApiFact issuer, for server-side calls only. */
export async function issuerConnection(db: Database = database()) {
  const linked = await db.prepare('SELECT issuer_id, encrypted_key FROM vega.apifact_lookup_access()').first<{ issuer_id?: unknown; encrypted_key?: unknown }>();
  if (!linked || typeof linked.encrypted_key !== 'string' || typeof linked.issuer_id !== 'string')
    throw new AppError('Esta empresa todavía no tiene un emisor ApiFact vinculado.', 503);
  const encryptionKey = process.env.APIFACT_ENCRYPTION_KEY;
  if (!process.env.APIFACT_BASE_URL) throw new AppError('La conexión con ApiFact no está configurada.', 503);
  const base = baseUrl();
  if (!encryptionKey || !/^[a-f0-9]{64}$/i.test(encryptionKey))
    throw new AppError('La clave de cifrado de ApiFact no está configurada.', 503);
  const parts = linked.encrypted_key.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1' || !/^[a-f0-9]{24}$/i.test(parts[1]) ||
      !/^[a-f0-9]{32}$/i.test(parts[2]) || !/^(?:[a-f0-9]{2})+$/i.test(parts[3]))
    throw new AppError('No se pudo abrir la credencial ApiFact de esta empresa.', 503);
  try {
    const decipher = createDecipheriv('aes-256-gcm', Buffer.from(encryptionKey, 'hex'), Buffer.from(parts[1], 'hex'));
    decipher.setAuthTag(Buffer.from(parts[2], 'hex'));
    const apiKey = Buffer.concat([decipher.update(Buffer.from(parts[3], 'hex')), decipher.final()]).toString('utf8');
    return { base, apiKey, issuerId: linked.issuer_id };
  } catch { throw new AppError('No se pudo abrir la credencial ApiFact de esta empresa.', 503); }
}

/**
 * Calls ApiFact as the active company's issuer. Network failures throw; HTTP errors are returned
 * so callers can interpret validation, conflict and idempotency responses.
 */
export async function issuerRequest(path: string, options: { method?: 'GET' | 'POST' | 'PUT'; body?: unknown; idempotencyKey?: string; timeout?: number; db?: Database } = {}) {
  const { base, apiKey } = await issuerConnection(options.db);
  let response: Response;
  try {
    response = await fetch(new URL(path, base), {
      method: options.method ?? 'GET',
      headers: {
        'X-Api-Key': apiKey,
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}),
      },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(options.timeout ?? 15000),
    });
  } catch { throw new AppError('No se pudo conectar con ApiFact. El comprobante no cambió; vuelve a intentar.', 502); }
  const type = response.headers.get('content-type') || '';
  if (!type.includes('json')) return { status: response.status, ok: response.ok, body: null as Record<string, unknown> | null, bytes: new Uint8Array(await response.arrayBuffer()), type };
  let body: Record<string, unknown> | null = null;
  try { body = await response.json() as Record<string, unknown>; } catch { body = null; }
  return { status: response.status, ok: response.ok, body, bytes: null, type };
}

export async function lookupRuc(ruc: string) {
  if (!/^\d{11}$/.test(ruc)) throw new AppError('Ingresa un RUC de 11 dígitos.', 400);
  const result = await issuerRequest(`/v1/lookup/ruc/${ruc}`, { timeout: 8000 }).catch((error: unknown) => {
    if (error instanceof AppError && error.status === 502) throw new AppError('No se pudo conectar con ApiFact. Puedes completar los datos manualmente.', 502);
    throw error;
  });
  if (!result.ok) {
    if (result.status === 404) throw new AppError('El RUC no figura en el padrón cargado en ApiFact.', 404);
    if (result.status === 429) throw new AppError('ApiFact limitó las consultas. Intenta nuevamente en un momento.', 429);
    if (result.status === 503) throw new AppError('El padrón RUC no está disponible en ApiFact. Puedes completar los datos manualmente.', 503);
    throw new AppError('ApiFact no pudo consultar el RUC. Puedes completar los datos manualmente.', 502);
  }
  const data = result.body;
  if (!data || data.ruc !== ruc || typeof data.stale !== 'boolean' ||
      (data.name !== null && typeof data.name !== 'string') || (data.address !== null && typeof data.address !== 'string'))
    throw new AppError('ApiFact respondió con datos inválidos.', 502);
  return { ruc, name: data.name, address: data.address, stale: data.stale, period: typeof data.period === 'string' ? data.period : null };
}
