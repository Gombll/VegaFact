import { AppError, authenticate } from '@/server/core';
import { database, withRequest } from '@/server/db';
import { createSummary, fiscalStatus, followFiscal, followSummary, issueFiscal, previewFiscal, setFiscalCredentials } from '@/server/fiscal';

export const dynamic = 'force-dynamic';

/** Electronic documents: preview, issue, submit to SUNAT (beta), refresh state and beta
 * certificate through ApiFact. */
async function handlePOST(request: Request) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin || request.headers.get('sec-fetch-site') === 'cross-site')
      throw new AppError('Origen no autorizado.', 403);
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new AppError('JSON requerido.', 415);
    const raw = await request.text();
    // Certificates in PEM are the largest payload.
    if (raw.length > 40000) throw new AppError('Solicitud demasiado grande.', 413);
    let input: Record<string, unknown>;
    try { input = JSON.parse(raw) as Record<string, unknown>; } catch { throw new AppError('JSON inválido.'); }
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new AppError('Solicitud inválida.');
    const db = database(), actor = await authenticate(db, request.headers);
    const result =
      input.action === 'preview' ? await previewFiscal(db, actor, input)
      : input.action === 'issue' ? await issueFiscal(db, actor, input)
      : input.action === 'submit' || input.action === 'refresh' ? await followFiscal(db, actor, input, input.action)
      : input.action === 'summary' ? await createSummary(db, actor, input)
      : input.action === 'summary-submit' ? await followSummary(db, actor, input, 'submit')
      : input.action === 'summary-refresh' ? await followSummary(db, actor, input, 'refresh')
      : input.action === 'status' ? await fiscalStatus(db, actor)
      : input.action === 'credentials' ? await setFiscalCredentials(db, actor, input)
      : null;
    if (!result) throw new AppError('Operación inválida.');
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json(
      { error: e instanceof AppError ? e.message : 'No se pudo completar la operación con el comprobante electrónico.' },
      { status: e instanceof AppError ? e.status : 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

export const POST = withRequest(handlePOST);
