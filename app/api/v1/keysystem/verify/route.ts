import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  blockedDirectGetResponse,
  enforceV1ApiShield,
} from '@/lib/api-shield';
import { verifyKeySystemKey } from '@/lib/verification-engine';

const verifySchema = z.object({
  key: z.string().min(4).max(128),
  projectId: z.string().max(128).optional(),
  slug: z.string().max(64).optional(),
});

export async function GET() {
  return blockedDirectGetResponse('/api/v1/keysystem/verify');
}

export async function POST(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'keysystem-verify',
    limitPerMinute: 120,
    blockAutomatedFetchers: true,
    allowSandboxBearerBypass: true,
  });
  if (blocked) return blocked;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { valid: false, error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { valid: false, error: 'Invalid verification request payload.' },
      { status: 400 }
    );
  }

  const result = verifyKeySystemKey(parsed.data);
  return NextResponse.json(result, { status: result.valid ? 200 : 404 });
}
