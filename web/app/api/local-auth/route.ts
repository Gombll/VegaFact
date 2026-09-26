import { AppError } from '@/server/core';
import { authService } from '@/server/db';
import { access } from '@/server/postgres-auth';
import { sessionCookie } from '@/server/local-auth';
import { assertLocalRequest } from '@/server/local-request';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };
function failure(e: unknown) { return Response.json({ error: e instanceof AppError ? e.message : 'No se pudo completar el acceso local.' }, { status: e instanceof AppError ? e.status : 500, headers }); }
export async function GET(request: Request) {
  try { assertLocalRequest(request); return Response.json(await authService('status'), { headers }); }
  catch (e) { return failure(e); }
}
export async function POST(request: Request) {
  try {
    assertLocalRequest(request, true);
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new AppError('Se requiere JSON.', 415);
    const raw = await request.text(); if (raw.length > 10000) throw new AppError('Solicitud demasiado grande.', 413);
    let input: Record<string, unknown>;
    try { const parsed = JSON.parse(raw); if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(); input = parsed; } catch { throw new AppError('Solicitud inválida.'); }
    const token = await access(input, request.headers);
    return Response.json({ ok: true, reauthRequired: input.action === 'password' && token === '' }, { headers: { ...headers, ...(token !== null ? { 'Set-Cookie': sessionCookie(token) } : {}) } });
  } catch (e) { return failure(e); }
}
