import { AppError, authenticate } from '@/server/core';
import { executeCommand } from '@/server/commands';
import { database, withRequest } from '@/server/db';
export const dynamic = 'force-dynamic';
async function handlePOST(request: Request) {
  try {
    const origin = request.headers.get('origin');
    if (
      origin !== new URL(request.url).origin ||
      request.headers.get('sec-fetch-site') === 'cross-site'
    )
      throw new AppError('Origen de solicitud no autorizado.', 403);
    if (!request.headers.get('content-type')?.startsWith('application/json'))
      throw new AppError('Se requiere JSON.', 415);
    const raw = await request.text();
    if (raw.length > 100000)
      throw new AppError('Solicitud demasiado grande.', 413);
    let input: unknown;
    try {
      input = JSON.parse(raw);
    } catch {
      throw new AppError('JSON inválido.');
    }
    const db = database();
    const actor = await authenticate(db, request.headers);
    return Response.json(await executeCommand(db, actor, input), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error(
      'command failed',
      error instanceof AppError ? error.message : String(error),
    );
    return Response.json(
      {
        error:
          error instanceof AppError
            ? error.message
            : 'No se pudo guardar la operación. Reintenta con el mismo formulario.',
      },
      {
        status: error instanceof AppError ? error.status : 500,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }
}

export const POST = withRequest(handlePOST);
