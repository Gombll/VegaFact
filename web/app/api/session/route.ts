import { AppError, authenticate } from '@/server/core';
import { database, requestCompanies, requestCompany, withRequest } from '@/server/db';
import { platformService } from '@/server/platform';
export const dynamic = 'force-dynamic';
async function handleGET(request: Request) {
  try {
    const user = await authenticate(database(), request.headers);
    return Response.json(
      {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
        company: requestCompany(),
        companies: requestCompanies(),
        platformOwner: ((await platformService('status', request.headers)) as { owner: boolean }).owner,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof AppError
            ? error.message
            : 'No se pudo iniciar la sesión.',
      },
      {
        status: error instanceof AppError ? error.status : 503,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }
}

export const GET = withRequest(handleGET);
