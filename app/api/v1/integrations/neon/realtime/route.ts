import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceV1ApiShield } from '@/lib/api-shield';
import { isCallerAdmin, verifyFirebaseOrNeonCaller } from '@/lib/caller-auth';
import { sealVerificationLogsQuery } from '@/lib/neon-realtime';
import {
  fetchRecentVerificationLogsFromNeon,
  isProjectOwnedByUserInNeon,
} from '@/lib/neon-store';

const sealRequestSchema = z.object({
  projectId: z.string().min(1).max(128),
});

export async function POST(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'neon-realtime-seal',
    limitPerMinute: 60,
    allowSameOriginBrowser: true,
    allowSandboxBearerBypass: true,
  });
  if (blocked) return blocked;

  const caller = await verifyFirebaseOrNeonCaller(req);
  if (!caller) {
    return NextResponse.json(
      { ok: false, errorCode: 'ZA_UNAUTHORIZED', message: 'Sign in required.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, errorCode: 'ZA_BAD_REQUEST', message: 'Invalid JSON body.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const parsed = sealRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, errorCode: 'ZA_BAD_REQUEST', message: 'Valid projectId required.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const [ownedInNeon, adminOk] = await Promise.all([
    isProjectOwnedByUserInNeon(parsed.data.projectId, caller.uid),
    isCallerAdmin(caller),
  ]);

  if (!ownedInNeon && !adminOk) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_FORBIDDEN',
        message: 'Project not mirrored in Neon for this owner.',
      },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const sealed = await sealVerificationLogsQuery(parsed.data.projectId);
  if (!sealed.ok) {
    return NextResponse.json(
      {
        ok: false,
        configured: sealed.configured,
        errorCode: 'ZA_REALTIME_UNCONFIGURED',
        message: sealed.message,
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const initialRows = await fetchRecentVerificationLogsFromNeon(
    parsed.data.projectId,
    30
  );

  return NextResponse.json(
    {
      ok: true,
      realtimeUrl: sealed.realtimeUrl,
      sealedQuery: sealed.sealedQuery,
      initialRows,
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
