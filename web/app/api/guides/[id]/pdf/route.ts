import { authorize } from '@/server/core';
import { database, requestActor, withRequest } from '@/server/db';
import { guidePdf } from '@/server/guide-pdf';

export const dynamic = 'force-dynamic';

/** Control PDF of a draft dispatch guide. */
async function handleGET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  authorize(requestActor(), 'Guía de remisión');
  const { id } = await params;
  const file = await guidePdf(database(), id.slice(0, 100));
  return new Response(file.bytes as BodyInit, {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${file.filename}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

export const GET = withRequest(handleGET);
