import { NextResponse } from 'next/server';
import { getNeonAuth } from '@/lib/auth/server';

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

function unconfiguredAuthResponse() {
  return NextResponse.json(
    {
      ok: false,
      errorCode: 'ZA_NEON_AUTH_UNCONFIGURED',
      message:
        'Neon Auth is not configured in this environment. Set NEON_AUTH_BASE_URL and NEON_AUTH_COOKIE_SECRET.',
    },
    { status: 503 }
  );
}

async function handleMethod(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH',
  request: Request,
  context: RouteContext
) {
  const auth = getNeonAuth();
  if (!auth) {
    return unconfiguredAuthResponse();
  }
  const handlers = auth.handler();
  return handlers[method](request, context);
}

export async function GET(request: Request, context: RouteContext) {
  return handleMethod('GET', request, context);
}

export async function POST(request: Request, context: RouteContext) {
  return handleMethod('POST', request, context);
}

export async function PUT(request: Request, context: RouteContext) {
  return handleMethod('PUT', request, context);
}

export async function DELETE(request: Request, context: RouteContext) {
  return handleMethod('DELETE', request, context);
}

export async function PATCH(request: Request, context: RouteContext) {
  return handleMethod('PATCH', request, context);
}
