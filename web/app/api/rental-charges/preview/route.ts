import { AppError, authenticate } from '@/server/core';
import { database, withRequest } from '@/server/db';
import { previewRentalCharge } from '@/server/rental-charges';
export const dynamic = 'force-dynamic';
async function handleGET(request: Request) {
  try {
    const db = database(),
      actor = await authenticate(db, request.headers);
    return Response.json(
      await previewRentalCharge(
        db,
        actor,
        Object.fromEntries(new URL(request.url).searchParams),
      ),
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof AppError
            ? error.message
            : 'No se pudo calcular el cargo.',
      },
      {
        status: error instanceof AppError ? error.status : 500,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }
}

export const GET = withRequest(handleGET);
