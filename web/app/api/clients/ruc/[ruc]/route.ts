import { validRuc } from '@/lib/company';
import { AppError, authorize } from '@/server/core';
import { lookupRuc } from '@/server/apifact';
import { requestActor, withRequest } from '@/server/db';

export const dynamic = 'force-dynamic';

async function handleGET(_request: Request, { params }: { params: Promise<{ ruc: string }> }) {
  authorize(requestActor(), 'Cliente');
  const { ruc } = await params;
  if (!validRuc(ruc)) throw new AppError('Ingresa un RUC válido de 11 dígitos.', 400);
  return Response.json(await lookupRuc(ruc), { headers: { 'Cache-Control': 'no-store' } });
}

export const GET = withRequest(handleGET);
