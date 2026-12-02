import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  blockedDirectGetResponse,
  enforceV1ApiShield,
  extractV1ClientIp,
} from '@/lib/api-shield';
import { verifyFirebaseBearerToken } from '@/lib/firebase-token';
import {
  issueChallengeNonce,
  type HeaderInspectionContext,
  type SyncedProjectState,
} from '@/lib/verification-engine';

const challengeSchema = z.object({
  apiKey: z.string().min(8).max(128).optional(),
  projectId: z.string().min(1).max(128).optional(),
  licenseKey: z.string().min(1).max(64),
  hwid: z.string().max(256).default('default-client'),
  simulatedHeaders: z
    .object({
      userAgent: z.string().max(240).optional(),
      secFetchMode: z.string().max(64).optional(),
      secFetchDest: z.string().max(64).optional(),
      viaHeader: z.string().max(120).optional(),
      xForwardedFor: z.string().max(240).optional(),
      xZeroAuthClient: z.string().max(64).optional(),
    })
    .optional(),
  sandboxContext: z
    .object({
      project: z.object({
        id: z.string().min(1).max(128),
        ownerId: z.string().min(1).max(128),
        name: z.string().min(1).max(64),
        slug: z.string().min(1).max(64),
        apiKeyPrefix: z.string().min(4).max(24),
        apiKeyHash: z.string().length(64),
        hwidLockEnabled: z.boolean(),
        maxDevicesPerKey: z.number().int().min(1).max(25),
        hwidResetCooldownHours: z.number().int().min(0).max(720),
        isActive: z.boolean(),
        antiFetchEnabled: z.boolean().optional(),
        blockBrowserFetchers: z.boolean().optional(),
        blockProxyRelays: z.boolean().optional(),
        requireChallengeHandshake: z.boolean().optional(),
        autoQuarantineThreshold: z.number().int().min(0).max(100).optional(),
        blockedIpHashes: z.array(z.string().max(128)).max(50).optional(),
      }),
    })
    .optional(),
  sandboxProject: z
    .object({
      id: z.string().min(1).max(128),
      ownerId: z.string().min(1).max(128),
      name: z.string().min(1).max(64),
      slug: z.string().min(1).max(64),
      apiKeyPrefix: z.string().min(4).max(24),
      apiKeyHash: z.string().length(64),
      hwidLockEnabled: z.boolean(),
      maxDevicesPerKey: z.number().int().min(1).max(25),
      hwidResetCooldownHours: z.number().int().min(0).max(720),
      isActive: z.boolean(),
      antiFetchEnabled: z.boolean().optional(),
      blockBrowserFetchers: z.boolean().optional(),
      blockProxyRelays: z.boolean().optional(),
      requireChallengeHandshake: z.boolean().optional(),
      autoQuarantineThreshold: z.number().int().min(0).max(100).optional(),
      blockedIpHashes: z.array(z.string().max(128)).max(50).optional(),
    })
    .optional(),
});

export async function GET() {
  return blockedDirectGetResponse('/api/v1/challenge');
}

export async function POST(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'challenge',
    limitPerMinute: 600,
    blockAutomatedFetchers: true,
    allowSandboxBearerBypass: true,
  });
  if (blocked) return blocked;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, errorCode: 'ZA_BAD_REQUEST', message: 'Invalid JSON body.' },
      { status: 400 }
    );
  }

  const parsed = challengeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_BAD_REQUEST',
        message: 'Invalid challenge request parameters.',
      },
      { status: 400 }
    );
  }

  const clientIp = extractV1ClientIp(req);

  let inlineProject: SyncedProjectState | undefined;
  let simHeaders = undefined;

  const sandboxProjectInput =
    parsed.data.sandboxContext?.project || parsed.data.sandboxProject;
  if (sandboxProjectInput) {
    const caller = await verifyFirebaseBearerToken(req.headers.get('authorization'));
    if (!caller || sandboxProjectInput.ownerId !== caller.uid) {
      return NextResponse.json(
        {
          ok: false,
          errorCode: 'ZA_UNAUTHORIZED_SANDBOX',
          message: 'Sandbox context requires matching authenticated project owner.',
        },
        { status: 401 }
      );
    }
    inlineProject = sandboxProjectInput;
    simHeaders = parsed.data.simulatedHeaders;
  }

  const headers: HeaderInspectionContext = {
    userAgent: simHeaders?.userAgent ?? (req.headers.get('user-agent') || ''),
    secFetchMode: simHeaders?.secFetchMode ?? (req.headers.get('sec-fetch-mode') || ''),
    secFetchDest: simHeaders?.secFetchDest ?? (req.headers.get('sec-fetch-dest') || ''),
    viaHeader: simHeaders?.viaHeader ?? (req.headers.get('via') || ''),
    forwardedHeader: req.headers.get('forwarded') || '',
    xForwardedFor: simHeaders?.xForwardedFor ?? (req.headers.get('x-forwarded-for') || ''),
    xZeroAuthClient:
      simHeaders?.xZeroAuthClient ?? (req.headers.get('x-zeroauth-client') || ''),
    clientIp,
  };

  const result = issueChallengeNonce({
    apiKey: parsed.data.apiKey,
    projectId: parsed.data.projectId,
    licenseKey: parsed.data.licenseKey,
    hwid: parsed.data.hwid,
    headers,
    inlineProject,
  });

  return NextResponse.json(
    {
      ok: result.ok,
      errorCode: result.errorCode,
      message: result.message,
      projectId: result.projectId,
      ipHash: result.ipHash,
      nonce: result.nonce,
      expiresAt: result.expiresAt,
      algorithm: result.algorithm,
      challengeDigest: result.challengeDigest,
      securityEventType: result.eventType ?? null,
    },
    { status: result.httpStatus }
  );
}
