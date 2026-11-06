import { AppError, authenticate } from '@/server/core';
import { database, withRequest } from '@/server/db';
import { fiscalFile } from '@/server/fiscal';
import { documentStorage } from '@/server/file-storage';

export const dynamic = 'force-dynamic';

async function handleGET(request: Request, { params }: { params: Promise<{ id: string; kind: string }> }) {
  try {
    const db = database(), actor = await authenticate(db, request.headers);
    const { id, kind } = await params;
    const file = await fiscalFile(db, actor, id, kind, documentStorage());
    return new Response(file.bytes as BodyInit, {
      headers: {
        'Content-Type': file.type,
        // ?inline shows the PDF in the browser (preview and printing); otherwise it downloads.
        'Content-Disposition': `${kind === 'pdf' && new URL(request.url).searchParams.has('inline') ? 'inline' : 'attachment'}; filename="${file.filename}"`,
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
