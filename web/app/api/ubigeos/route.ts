import { withRequest } from '@/server/db';
import { searchUbigeos } from '@/server/ubigeo';

export const dynamic = 'force-dynamic';

/** District search for address forms: ?q=miraflores lima → INEI codes with their names. */
async function handleGET(request: Request) {
  const q = (new URL(request.url).searchParams.get('q') ?? '').slice(0, 80);
  return Response.json({ items: searchUbigeos(q) }, { headers: { 'Cache-Control': 'private, max-age=3600' } });
}

export const GET = withRequest(handleGET);
