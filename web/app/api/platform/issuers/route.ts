import { AppError } from '@/server/core';
import { assertLocalRequest } from '@/server/local-request';
import { apiFactConfigured, provisionIssuer } from '@/server/apifact';
import { platformService } from '@/server/platform';

export const dynamic = 'force-dynamic';
const responseHeaders = { 'Cache-Control': 'no-store' };
function failure(error: unknown) {
  return Response.json({ error: error instanceof AppError ? error.message : 'No se pudo completar la operación.' },
    { status: error instanceof AppError ? error.status : 503, headers: responseHeaders });
}
export async function GET(request: Request) {
  try {
    assertLocalRequest(request);
    const status = await platformService('status', request.headers) as { owner?: boolean };
    if (!status.owner) throw new AppError('Esta operación es exclusiva del propietario.', 403);
    return Response.json({ configured: apiFactConfigured() }, { headers: responseHeaders });
  } catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    assertLocalRequest(request, true);
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new AppError('Se requiere JSON.', 415);
    const raw = await request.text();
    if (raw.length > 2000) throw new AppError('Solicitud demasiado grande.', 413);
    let input: Record<string, unknown>;
    try { const parsed = JSON.parse(raw); if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(); input = parsed; }
    catch { throw new AppError('Solicitud inválida.'); }
    return Response.json(await provisionIssuer(request.headers, input.company, input.action, input.issuerId), { headers: responseHeaders });
  } catch (error) { return failure(error); }
}
