import { AppError, authenticate } from '@/server/core';
import { technicalRoles } from '@/lib/maintenance';
import { database, withRequest } from '@/server/db';
import { buildBottleLabels } from '@/server/technical-pdf';
import type { LabelBottle } from '@/server/technical-pdf';

export const dynamic = 'force-dynamic';

/** QR label sheet for the requested cylinders, in the order given. Labels are not stored. */
async function handleGET(request: Request) {
  try {
    const db = database(),
      actor = await authenticate(db, request.headers);
    if (!technicalRoles.includes(actor.role)) throw new AppError('Tu rol no permite imprimir etiquetas.', 403);
    const ids = [...new Set(new URL(request.url).searchParams.getAll('id').map((id) => id.trim()).filter(Boolean))];
    if (!ids.length || ids.length > 240) throw new AppError('Selecciona entre 1 y 240 botellas.', 400);
    const company = await db.prepare("SELECT name FROM company_settings WHERE id='main'").first<{ name: string }>();
    const rows = (
      await db
        .prepare(`SELECT id,gas,capacity,serial,owner FROM bottle WHERE id IN (${ids.map(() => '?').join(',')})`)
        .bind(...ids)
        .all<LabelBottle>()
    ).results;
    const byId = new Map(rows.map((row) => [row.id, row]));
    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length) throw new AppError('Botellas inexistentes: ' + missing.slice(0, 5).join(', '), 404);
    const bytes = await buildBottleLabels(
      ids.map((id) => byId.get(id)!),
      company?.name || 'VegaFact',
    );
    return new Response(bytes as BodyInit, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="etiquetas-botellas.pdf"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    return Response.json(
      { error: e instanceof AppError ? e.message : 'No se pudieron generar las etiquetas.' },
      { status: e instanceof AppError ? e.status : 500 },
    );
  }
}

export const GET = withRequest(handleGET);
