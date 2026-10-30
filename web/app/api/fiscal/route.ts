import { AppError, authenticate } from '@/server/core';
import { sameOrigin } from '@/server/deployment';
import { database, withRequest } from '@/server/db';
import { createSummary, fiscalStatus, followFiscal, followSummary, followVoid, issueFiscal, issueNote, previewFiscal, previewNote, setFiscalCredentials, voidFiscal } from '@/server/fiscal';
import { followGuide, issueGuide, setSunatApiCredentials } from '@/server/guide-emission';

export const dynamic = 'force-dynamic';

/** Electronic documents and dispatch guides: preview, issue, submit to SUNAT, refresh state,
 * certificate and SUNAT API credentials through ApiFact. */
async function handlePOST(request: Request) {
  try {
    if (!sameOrigin(request))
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
      : input.action === 'note-preview' ? await previewNote(db, actor, input)
      : input.action === 'note' ? await issueNote(db, actor, input)
      : input.action === 'void' ? await voidFiscal(db, actor, input)
      : input.action === 'void-submit' ? await followVoid(db, actor, input, 'submit')
      : input.action === 'void-refresh' ? await followVoid(db, actor, input, 'refresh')
      : input.action === 'submit' || input.action === 'refresh' ? await followFiscal(db, actor, input, input.action)
      : input.action === 'summary' ? await createSummary(db, actor, input)
      : input.action === 'summary-submit' ? await followSummary(db, actor, input, 'submit')
      : input.action === 'summary-refresh' ? await followSummary(db, actor, input, 'refresh')
      : input.action === 'status' ? await fiscalStatus(db, actor)
      : input.action === 'credentials' ? await setFiscalCredentials(db, actor, input)
      : input.action === 'guide-issue' ? await issueGuide(db, actor, input)
      : input.action === 'guide-submit' ? await followGuide(db, actor, input, 'submit')
      : input.action === 'guide-refresh' ? await followGuide(db, actor, input, 'refresh')
      : input.action === 'api-credentials' ? await setSunatApiCredentials(db, actor, input)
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
