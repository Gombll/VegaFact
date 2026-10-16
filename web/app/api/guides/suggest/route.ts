import { AppError, authorize } from '@/server/core';
import { database, requestActor, withRequest } from '@/server/db';
import { suggestGuide } from '@/server/transport-guides';

export const dynamic = 'force-dynamic';

/** Pre-filled guide for ?source=delivery|sale|transfer|manual&id=… (nothing is saved). */
async function handleGET(request: Request) {
  authorize(requestActor(), 'Guía de remisión');
  const url = new URL(request.url), source = url.searchParams.get('source') ?? '', id = (url.searchParams.get('id') ?? '').slice(0, 100);
  if (source !== 'manual' && !id) throw new AppError('Elige el registro de origen.');
  return Response.json(await suggestGuide(database(), source, id), { headers: { 'Cache-Control': 'no-store' } });
}

export const GET = withRequest(handleGET);
