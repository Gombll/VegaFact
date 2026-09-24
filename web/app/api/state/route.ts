import { AppError, authenticate, readState } from '@/server/core';
import { database, withRequest } from '@/server/db';
export const dynamic = 'force-dynamic';
async function handleGET(request: Request) {
  try {
    const db = database();
    const actor = await authenticate(db, request.headers);
    return Response.json(await readState(db, actor), {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    console.error(
      'state request failed',
      error instanceof AppError ? error.message : String(error),
    );
    return Response.json(
      {
        error:
          error instanceof AppError
            ? error.message
            : 'No se pudo cargar la base de datos. Reintenta en un momento.',
      },
      {
        status: error instanceof AppError ? error.status : 503,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }
}

export const GET = withRequest(handleGET);
