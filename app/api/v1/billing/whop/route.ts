import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceV1ApiShield } from '@/lib/api-shield';
import { isCallerAdmin } from '@/lib/caller-auth';
import { verifyFirebaseBearerToken } from '@/lib/firebase-token';
import {
  findWhopMembershipForEmail,
  getPublicWhopConfig,
  getWhopCheckoutUrlForPlan,
  testWhopApiKey,
} from '@/lib/whop-client';

const whopActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('checkout_url'),
    planSlug: z.enum(['pro', 'business']),
  }),
  z.object({
    action: z.literal('sync_membership'),
  }),
  z.object({
    action: z.literal('test_connection'),
  }),
  z.object({
    action: z.literal('lookup_email'),
    email: z.string().email().max(180),
  }),
]);

function extractRawBearerToken(req: NextRequest): string | null {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  return auth.slice('Bearer '.length).trim() || null;
}

export async function GET(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'billing-whop-get',
    limitPerMinute: 60,
    allowSameOriginBrowser: true,
    allowSandboxBearerBypass: true,
  });
  if (blocked) return blocked;

  const publicConfig = getPublicWhopConfig();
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
        message: 'Authentication required to probe Whop API connection.',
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
        message: 'Admin privileges required to test Whop API credentials.',
      },
      { status: 403 }
    );
  }

  const connection = await testWhopApiKey();
  return NextResponse.json({
    ok: connection.ok,
    errorCode: connection.ok ? 'ZA_OK' : 'ZA_WHOP_ERROR',
    config: publicConfig,
    connection,
  });
}

export async function POST(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'billing-whop-post',
    limitPerMinute: 45,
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
        message: 'Sign in with Google to verify or manage Whop subscriptions.',
      },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_BAD_REQUEST',
        message: 'Invalid JSON request body.',
      },
      { status: 400 }
    );
  }

  const parsed = whopActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_BAD_REQUEST',
        message: 'Invalid Whop billing request payload.',
      },
      { status: 400 }
    );
  }

  const data = parsed.data;

  switch (data.action) {
    case 'checkout_url': {
      const checkoutUrl = getWhopCheckoutUrlForPlan(data.planSlug, caller.email);
      return NextResponse.json({
        ok: true,
        errorCode: 'ZA_OK',
        planSlug: data.planSlug,
        checkoutUrl,
      });
    }

    case 'sync_membership': {
      if (!caller.emailVerified || !caller.email) {
        return NextResponse.json(
          {
            ok: false,
            errorCode: 'ZA_EMAIL_UNVERIFIED',
            message: 'Verified email address required to sync Whop subscription.',
          },
          { status: 403 }
        );
      }

      const result = await findWhopMembershipForEmail(caller.email);
      return NextResponse.json(
        {
          ...result,
          errorCode: result.ok ? 'ZA_OK' : 'ZA_WHOP_SYNC_FAILED',
        },
        { status: result.ok ? 200 : result.apiConfigured ? 502 : 503 }
      );
    }

    case 'test_connection': {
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
            message: 'Admin privileges required to test Whop API credentials.',
          },
          { status: 403 }
        );
      }

      const connection = await testWhopApiKey();
      return NextResponse.json(
        {
          ok: connection.ok,
          errorCode: connection.ok ? 'ZA_OK' : 'ZA_WHOP_ERROR',
          connection,
        },
        { status: connection.ok ? 200 : connection.httpStatus }
      );
    }

    case 'lookup_email': {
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
            message: 'Admin privileges required for customer membership lookup.',
          },
          { status: 403 }
        );
      }

      const result = await findWhopMembershipForEmail(data.email);
      return NextResponse.json(
        {
          ...result,
          errorCode: result.ok ? 'ZA_OK' : 'ZA_WHOP_LOOKUP_FAILED',
        },
        { status: result.ok ? 200 : result.apiConfigured ? 502 : 503 }
      );
    }
  }
}
