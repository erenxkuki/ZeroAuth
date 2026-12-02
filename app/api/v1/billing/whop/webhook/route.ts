import { NextRequest, NextResponse } from 'next/server';
import {
  recordVerifiedWebhookEntitlement,
  verifyWhopWebhookSignature,
} from '@/lib/whop-client';

export async function POST(req: NextRequest) {
  const secretConfigured = Boolean((process.env.WHOP_WEBHOOK_SECRET || '').trim());
  if (!secretConfigured) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_WEBHOOK_UNCONFIGURED',
        message: 'WHOP_WEBHOOK_SECRET is not configured on the server.',
      },
      { status: 503 }
    );
  }

  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json(
      { ok: false, errorCode: 'ZA_BAD_REQUEST', message: 'Invalid body.' },
      { status: 400 }
    );
  }

  if (!verifyWhopWebhookSignature(rawBody, req.headers)) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_INVALID_SIGNATURE',
        message: 'Invalid Whop webhook signature or expired timestamp.',
      },
      { status: 401 }
    );
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, errorCode: 'ZA_BAD_JSON', message: 'Malformed webhook JSON.' },
      { status: 400 }
    );
  }

  const outcome = recordVerifiedWebhookEntitlement(payload);
  return NextResponse.json({
    ok: true,
    errorCode: 'ZA_OK',
    ...outcome,
  });
}
