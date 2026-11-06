import { AppError } from '@/server/core';
import { database, requestActor, withRequest } from '@/server/db';
import { documentStorage } from '@/server/file-storage';
import { brandPreview } from '@/server/branding';

export const dynamic = 'force-dynamic';

/** A sample quotation with the company's current brand; nothing is stored. */
async function handleGET() {
  try {
    const bytes = await brandPreview(database(), documentStorage(), requestActor());
    return new Response(bytes as BodyInit, {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="ejemplo-cotizacion.pdf"', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch (e) {
    return Response.json({ error: e instanceof AppError ? e.message : 'No se pudo generar el ejemplo.' }, { status: e instanceof AppError ? e.status : 500, headers: { 'Cache-Control': 'no-store' } });
  }
}

export const GET = withRequest(handleGET);
