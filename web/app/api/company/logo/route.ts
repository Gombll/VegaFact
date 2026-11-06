import { AppError } from '@/server/core';
import { database, requestActor, withRequest } from '@/server/db';
import { sameOrigin } from '@/server/deployment';
import { documentStorage } from '@/server/file-storage';
import { companyLogo, removeCompanyLogo, setCompanyLogo } from '@/server/branding';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };
const failure = (e: unknown) => Response.json({ error: e instanceof AppError ? e.message : 'No se pudo actualizar el logo.' }, { status: e instanceof AppError ? e.status : 500, headers });

/** The company logo, for the preview in Configuración. */
async function handleGET() {
  try {
    const logo = await companyLogo(database(), documentStorage());
    if (!logo) return new Response(null, { status: 404, headers });
    return new Response(logo.bytes as BodyInit, { headers: { 'Content-Type': logo.type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" } });
  } catch (e) { return failure(e); }
}

/** Uploads a new logo: JSON {image: "data:image/png;base64,…"} of at most 1 MB. */
async function handlePOST(request: Request) {
  try {
    if (!sameOrigin(request)) throw new AppError('Origen no autorizado.', 403);
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new AppError('JSON requerido.', 415);
    const raw = await request.text();
    if (raw.length > 1_500_000) throw new AppError('El logo supera 1 MB.', 413);
    let input: unknown;
    try { input = JSON.parse(raw); } catch { throw new AppError('JSON inválido.'); }
    return Response.json(await setCompanyLogo(database(), documentStorage(), requestActor(), input), { headers });
  } catch (e) { return failure(e); }
}

async function handleDELETE(request: Request) {
  try {
    if (!sameOrigin(request)) throw new AppError('Origen no autorizado.', 403);
    return Response.json(await removeCompanyLogo(database(), documentStorage(), requestActor()), { headers });
  } catch (e) { return failure(e); }
}

export const GET = withRequest(handleGET);
export const POST = withRequest(handlePOST);
export const DELETE = withRequest(handleDELETE);
