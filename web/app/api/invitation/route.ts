import { AppError } from '@/server/core';
import { assertLocalRequest } from '@/server/local-request';
import { invitation } from '@/server/platform';

export const dynamic = 'force-dynamic';
const responseHeaders = { 'Cache-Control': 'no-store' };
function failure(error: unknown) {
  return Response.json({ error: error instanceof AppError ? error.message : 'No se pudo procesar la invitación.' },
    { status: error instanceof AppError ? error.status : 503, headers: responseHeaders });
}
export async function GET(request: Request) {
  try {
    assertLocalRequest(request);
    return Response.json(await invitation('inspect', new URL(request.url).searchParams.get('token') ?? ''), { headers: responseHeaders });
  } catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    assertLocalRequest(request, true);
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new AppError('Se requiere JSON.', 415);
    const raw = await request.text(); if (raw.length > 1000) throw new AppError('Solicitud demasiado grande.', 413);
    let data: Record<string, unknown>;
    try { data = JSON.parse(raw) as Record<string, unknown>; } catch { throw new AppError('Solicitud inválida.'); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new AppError('Solicitud inválida.');
    return Response.json(await invitation('accept', typeof data.token === 'string' ? data.token : '', data.password), { headers: responseHeaders });
  } catch (error) { return failure(error); }
}
