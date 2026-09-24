import { documentStorage } from '@/server/file-storage';
import { AppError, authenticate } from '@/server/core';
import { database, withRequest } from '@/server/db';
import { createEvidence } from '@/server/evidence';

export const dynamic = 'force-dynamic';
async function handlePOST(request: Request) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin || request.headers.get('sec-fetch-site') === 'cross-site') throw new AppError('Origen no autorizado.', 403);
    const db = database(), actor = await authenticate(db, request.headers);
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new AppError('JSON requerido.', 415);
    const reader = request.body?.getReader(); if (!reader) throw new AppError('Solicitud vacía.');
    const chunks: Uint8Array[] = []; let size = 0;
    while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > 4500000) { await reader.cancel(); throw new AppError('Los adjuntos superan el límite.', 413); } chunks.push(value); }
    const data = Buffer.concat(chunks).toString('utf8'); let input: unknown;
    try { input = JSON.parse(data); } catch { throw new AppError('JSON inválido.'); }
    const storage = documentStorage();
    if (!storage) throw new AppError('Almacenamiento no disponible.', 503);
    return Response.json(await createEvidence(db, storage, actor, input), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return Response.json({ error: e instanceof AppError ? e.message : 'No se pudo guardar la evidencia. Reintenta el mismo formulario.' }, { status: e instanceof AppError ? e.status : 500, headers: { 'Cache-Control': 'no-store' } }); }
}

export const POST = withRequest(handlePOST);
