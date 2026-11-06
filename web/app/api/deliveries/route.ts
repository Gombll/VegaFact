import { AppError, authenticate } from '@/server/core';
import { sameOrigin } from '@/server/deployment';
import { database, withRequest } from '@/server/db';
import { documentStorage } from '@/server/file-storage';
import { messagingStatus, sendDocument, setWhatsApp } from '@/server/delivery';

export const dynamic = 'force-dynamic';

const failure = (e: unknown, fallback: string) =>
  Response.json(
    { error: e instanceof AppError ? e.message : fallback },
    { status: e instanceof AppError ? e.status : 500, headers: { 'Cache-Control': 'no-store' } },
  );

/** Which channels can send documents, and the company's WhatsApp connection (without its token). */
async function handleGET(request: Request) {
  try {
    const db = database(), actor = await authenticate(db, request.headers);
    return Response.json(await messagingStatus(db, actor), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return failure(e, 'No se pudo consultar los canales de envío.');
  }
}

/** Sends a document by e-mail or WhatsApp, or connects the company's WhatsApp Business number. */
async function handlePOST(request: Request) {
  try {
    if (!sameOrigin(request)) throw new AppError('Origen no autorizado.', 403);
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new AppError('JSON requerido.', 415);
    const raw = await request.text();
    if (raw.length > 5000) throw new AppError('Solicitud demasiado grande.', 413);
    let input: Record<string, unknown>;
    try { input = JSON.parse(raw) as Record<string, unknown>; } catch { throw new AppError('JSON inválido.'); }
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new AppError('Solicitud inválida.');
    const db = database(), actor = await authenticate(db, request.headers);
    const result = input.action === 'send' ? await sendDocument(db, documentStorage(), actor, input)
      : input.action === 'whatsapp' ? await setWhatsApp(db, actor, input)
      : null;
    if (!result) throw new AppError('Operación inválida.');
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return failure(e, 'No se pudo enviar el documento.');
  }
}

export const GET = withRequest(handleGET);
export const POST = withRequest(handlePOST);
