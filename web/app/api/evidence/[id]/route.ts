import { documentStorage } from '@/server/file-storage';
import { AppError, authenticate } from '@/server/core';
import { database, withRequest } from '@/server/db';

export const dynamic = 'force-dynamic';
async function handleGET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const db = database(); await authenticate(db, request.headers);
    const { id } = await params, url = new URL(request.url), asset = url.searchParams.get('asset') || 'pdf';
    if (!['pdf', 'photo', 'signature'].includes(asset)) throw new AppError('Archivo inválido.');
    const row = await db.prepare('SELECT pdf_key,photo_key,signature_key,photo_type,signature_type FROM delivery_evidence WHERE id=?').bind(id).first<Record<string, string | null>>();
    const key = row?.[asset + '_key']; if (!key) throw new AppError('Evidencia no encontrada.', 404);
    const object = await documentStorage().get(key); if (!object) throw new AppError('Archivo no disponible.', 404);
    const type = asset === 'pdf' ? 'application/pdf' : row![asset + '_type']!, extension = asset === 'pdf' ? 'pdf' : type === 'image/png' ? 'png' : 'jpg';
    return new Response(await object.arrayBuffer(), { headers: { 'Content-Type': type, 'Content-Disposition': `${url.searchParams.has('download') ? 'attachment' : 'inline'}; filename="evidencia-${id.replace(/[^a-zA-Z0-9-]/g, '')}-${asset}.${extension}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
  } catch (e) { return Response.json({ error: e instanceof AppError ? e.message : 'No se pudo abrir la evidencia.' }, { status: e instanceof AppError ? e.status : 500 }); }
}

export const GET = withRequest(handleGET);
