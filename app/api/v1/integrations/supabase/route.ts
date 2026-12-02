import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceV1ApiShield } from '@/lib/api-shield';
import { isCallerAdmin } from '@/lib/caller-auth';
import { verifyFirebaseBearerToken } from '@/lib/firebase-token';
import {
  getPublicSupabaseConfig,
  testSupabaseRestConnection,
} from '@/lib/supabase-rest';

const actionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('test_connection'),
  }),
]);

function extractRawBearerToken(req: NextRequest): string | null {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  return auth.slice('Bearer '.length).trim() || null;
}

export async function GET(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'supabase-integration-get',
    limitPerMinute: 60,
    allowSameOriginBrowser: true,
    allowSandboxBearerBypass: true,
  });
  if (blocked) return blocked;

  const publicConfig = getPublicSupabaseConfig();
  const wantProbe = req.nextUrl.searchParams.get('probe') === 'true';
  if (!wantProbe) {
    return NextResponse.json({
      ok: true,
      errorCode: 'ZA_OK',
      config: publicConfig,
    });
  }

  const rawToken = extractRawBearerToken(req);
  const caller = await verifyFirebaseBearerToken(req.headers.get('authorization'));
  if (!caller || !rawToken) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_UNAUTHORIZED',
        message: 'Authentication required to probe Supabase REST API.',
      },
      { status: 401 }
    );
  }

  const adminOk = await isCallerAdmin({
    uid: caller.uid,
    email: caller.email,
    emailVerified: caller.emailVerified,
    provider: 'firebase',
    rawFirebaseToken: rawToken,
  });
  if (!adminOk) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_FORBIDDEN',
        message: 'Admin privileges required.',
      },
      { status: 403 }
    );
  }

  const connection = await testSupabaseRestConnection();
  return NextResponse.json({
    ok: connection.ok,
    errorCode: connection.ok ? 'ZA_OK' : 'ZA_SUPABASE_PROBE_FAILED',
    config: publicConfig,
    connection,
  });
}

export async function POST(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'supabase-integration-post',
    limitPerMinute: 30,
    allowSameOriginBrowser: true,
    allowSandboxBearerBypass: true,
  });
  if (blocked) return blocked;

  const rawToken = extractRawBearerToken(req);
  const caller = await verifyFirebaseBearerToken(req.headers.get('authorization'));
  if (!caller || !rawToken) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_UNAUTHORIZED',
        message: 'Sign in required.',
      },
      { status: 401 }
    );
  }

  const adminOk = await isCallerAdmin({
    uid: caller.uid,
    email: caller.email,
    emailVerified: caller.emailVerified,
    provider: 'firebase',
    rawFirebaseToken: rawToken,
  });
  if (!adminOk) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_FORBIDDEN',
        message: 'Admin access required to test Supabase REST API.',
      },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, errorCode: 'ZA_BAD_REQUEST', message: 'Invalid JSON body.' },
      { status: 400 }
    );
  }

  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, errorCode: 'ZA_BAD_REQUEST', message: 'Unsupported action.' },
      { status: 400 }
    );
  }

  const connection = await testSupabaseRestConnection();
  return NextResponse.json({
    ok: connection.ok,
    errorCode: connection.ok ? 'ZA_OK' : 'ZA_SUPABASE_ERROR',
    config: getPublicSupabaseConfig(),
    connection,
  });
}
