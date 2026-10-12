import { AppError, authenticate } from '@/server/core';
import { database, withRequest } from '@/server/db';
import { buildReport } from '@/server/reports';

export const dynamic = 'force-dynamic';

async function handleGET(request: Request) {
  try {
    const db = database(),
      actor = await authenticate(db, request.headers);
    const params = new URL(request.url).searchParams;
    const report = await buildReport(db, actor, { from: params.get('from') || undefined, to: params.get('to') || undefined });
    return Response.json(report, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json(
      { error: e instanceof AppError ? e.message : 'No se pudo generar el reporte.' },
      { status: e instanceof AppError ? e.status : 500 },
    );
  }
}

export const GET = withRequest(handleGET);
