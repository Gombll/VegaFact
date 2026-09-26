import { AppError } from '@/server/core';
import { assertLocalRequest } from '@/server/local-request';
import { renewInvitation } from '@/server/platform';

export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try {
    assertLocalRequest(request, true);
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new AppError('Se requiere JSON.', 415);
    const raw = await request.text(); if (raw.length > 1000) throw new AppError('Solicitud demasiado grande.', 413);
    let data: Record<string, unknown>;
    try { data = JSON.parse(raw) as Record<string, unknown>; } catch { throw new AppError('Solicitud inválida.'); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new AppError('Solicitud inválida.');
    if (typeof data.company !== 'string') throw new AppError('Empresa inválida.');
    return Response.json(await renewInvitation(data.company, request.headers, new URL(request.url).origin), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return Response.json({ error: error instanceof AppError ? error.message : 'No se pudo renovar la invitación.' },
      { status: error instanceof AppError ? error.status : 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
