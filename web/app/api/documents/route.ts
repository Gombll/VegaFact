import { documentStorage } from '@/server/file-storage';
import { sameOrigin } from '@/server/deployment';
import { AppError, authenticate } from '@/server/core';
import { database, withRequest } from '@/server/db';
import { createDocument } from '@/server/documents';

export const dynamic = 'force-dynamic';
async function handlePOST(request: Request) {
  try {
    if (!sameOrigin(request))
      throw new AppError('Origen no autorizado.', 403);
    if (!request.headers.get('content-type')?.startsWith('application/json'))
      throw new AppError('JSON requerido.', 415);
    const raw = await request.text();
    if (raw.length > 5000)
      throw new AppError('Solicitud demasiado grande.', 413);
    let input: unknown;
    try {
      input = JSON.parse(raw);
    } catch {
      throw new AppError('JSON inválido.');
    }
    const db = database(),
      actor = await authenticate(db, request.headers);
    const storage = documentStorage();
    if (!storage)
      throw new AppError(
        'El almacenamiento de documentos no está conectado.',
        503,
      );
    return Response.json(await createDocument(db, storage, actor, input), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (e) {
    console.error('document generation', String(e));
    return Response.json(
      {
        error:
          e instanceof AppError
            ? e.message
            : 'No se pudo generar el documento.',
      },
      {
        status: e instanceof AppError ? e.status : 500,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }
}

export const POST = withRequest(handlePOST);
