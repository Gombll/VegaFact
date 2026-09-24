import { documentStorage } from '@/server/file-storage';
import { AppError, authenticate } from '@/server/core';
import { database, withRequest } from '@/server/db';
import { allowDocuments } from '@/server/documents';

export const dynamic = 'force-dynamic';
async function handleGET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const db = database(),
      actor = await authenticate(db, request.headers);
    allowDocuments(actor);
    const { id } = await params;
    const row = await db
      .prepare('SELECT storage_key,filename,kind FROM document WHERE id=?')
      .bind(id)
      .first<{ storage_key: string; filename: string; kind: string }>();
    if (!row) throw new AppError('Documento no encontrado.', 404);
    allowDocuments(actor, row.kind);
    const object = await documentStorage().get(row.storage_key);
    if (!object) throw new AppError('El archivo no está disponible.', 404);
    return new Response(await object.arrayBuffer(), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${new URL(request.url).searchParams.has('download') ? 'attachment' : 'inline'}; filename="${row.filename}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof AppError ? e.message : 'No se pudo abrir el archivo.',
      },
      { status: e instanceof AppError ? e.status : 500 },
    );
  }
}

export const GET = withRequest(handleGET);
