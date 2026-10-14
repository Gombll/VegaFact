import { AppError } from '@/server/core';
import { appOrigin, assertAppRequest } from '@/server/deployment';
import { completePasswordReset, requestPasswordReset } from '@/server/password-reset';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

/** Forgotten password: request a link by email, then set a new password with it. */
export async function POST(request: Request) {
  try {
    assertAppRequest(request, true);
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new AppError('Se requiere JSON.', 415);
    const raw = await request.text();
    if (raw.length > 2000) throw new AppError('Solicitud demasiado grande.', 413);
    let input: Record<string, unknown>;
    try { const parsed = JSON.parse(raw); if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(); input = parsed; } catch { throw new AppError('Solicitud inválida.'); }
    const result =
      input.action === 'request' ? await requestPasswordReset(input, request.headers, appOrigin(request))
      : input.action === 'complete' ? await completePasswordReset(input, request.headers)
      : null;
    if (!result) throw new AppError('Operación inválida.');
    return Response.json(result, { headers });
  } catch (e) {
    return Response.json({ error: e instanceof AppError ? e.message : 'No se pudo completar la recuperación.' }, { status: e instanceof AppError ? e.status : 500, headers });
  }
}
