import { AppError, authenticate } from '@/server/core';
import { database, withRequest } from '@/server/db';
import { guideFile } from '@/server/guide-emission';

export const dynamic = 'force-dynamic';

/** XML or CDR of an issued dispatch guide, as returned by ApiFact. */
async function handleGET(request: Request, { params }: { params: Promise<{ id: string; kind: string }> }) {
  try {
    const db = database(), actor = await authenticate(db, request.headers);
    const { id, kind } = await params;
    const file = await guideFile(db, actor, id.slice(0, 100), kind);
    return new Response(file.bytes as BodyInit, {
      headers: {
        'Content-Type': file.type,
        'Content-Disposition': `attachment; filename="${file.filename}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    return Response.json(
      { error: e instanceof AppError ? e.message : 'No se pudo descargar el archivo.' },
      { status: e instanceof AppError ? e.status : 500 },
    );
  }
}

export const GET = withRequest(handleGET);
