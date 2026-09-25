import { AppError } from '@/server/core';
import { createCompany } from '@/server/companies';
import { assertLocalRequest } from '@/server/local-request';

export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try {
    assertLocalRequest(request, true);
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new AppError('Se requiere JSON.', 415);
    const raw = await request.text();
    if (raw.length > 10000) throw new AppError('Solicitud demasiado grande.', 413);
    let input: Record<string, unknown>;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
      input = parsed;
    } catch { throw new AppError('Solicitud inválida.'); }
    return Response.json({ company: await createCompany(input, request.headers) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return Response.json({ error: error instanceof AppError ? error.message : 'No se pudo crear la empresa.' },
      { status: error instanceof AppError ? error.status : 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
