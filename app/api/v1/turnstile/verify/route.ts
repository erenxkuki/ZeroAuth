import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  blockedDirectGetResponse,
  enforceV1ApiShield,
  extractV1ClientIp,
  resolveV1RequestHost,
} from '@/lib/api-shield';
import {
  createTurnstileGateCookieValue,
  verifyTurnstileGateCookieValue,
  verifyTurnstileToken,
} from '@/lib/turnstile';

const turnstileVerifySchema = z.object({
  token: z.string().max(4096).optional().default(''),
  action: z.string().trim().min(1).max(64).optional(),
  reuseSessionGate: z.boolean().optional().default(false),
});

const TURNSTILE_GATE_COOKIE = 'za_turnstile_gate';

export async function GET() {
  return blockedDirectGetResponse('/api/v1/turnstile/verify');
}

export async function POST(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'turnstile-verify',
    limitPerMinute: 60,
    allowSameOriginBrowser: true,
  });
  if (blocked) return blocked;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_BAD_REQUEST',
        message: 'Invalid JSON request payload.',
      },
      { status: 400 }
    );
  }

  const parsed = turnstileVerifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_BAD_REQUEST',
        message: 'Malformed Turnstile verification payload.',
      },
      { status: 400 }
    );
  }

  const action = parsed.data.action || 'console_signin';

  if (parsed.data.reuseSessionGate && !parsed.data.token.trim()) {
    const existingCookie = req.cookies.get(TURNSTILE_GATE_COOKIE)?.value;
    if (verifyTurnstileGateCookieValue(existingCookie, action)) {
      return NextResponse.json(
        {
          ok: true,
          errorCode: 'ZA_OK',
          message: 'Recent Turnstile verification session valid.',
          action,
          reusedSession: true,
        },
        { status: 200 }
      );
    }
  }

  const remoteIp = extractV1ClientIp(req);
  const requestHost = resolveV1RequestHost(req);

  const result = await verifyTurnstileToken({
    token: parsed.data.token,
    remoteIp,
    expectedAction: parsed.data.action,
    requestHost,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: result.errorCode,
        errorCodes: result.errorCodes,
        message: result.message,
      },
      { status: result.status }
    );
  }

  const response = NextResponse.json(
    {
      ok: true,
      errorCode: 'ZA_OK',
      message: result.message,
      hostname: result.hostname,
      action: result.action,
      challengeTs: result.challengeTs,
    },
    { status: 200 }
  );

  const gateValue = createTurnstileGateCookieValue(action);
  if (gateValue) {
    response.cookies.set(TURNSTILE_GATE_COOKIE, gateValue, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 300,
    });
  }

  return response;
}
