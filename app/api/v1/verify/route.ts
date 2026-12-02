import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  blockedDirectGetResponse,
  enforceV1ApiShield,
  extractV1ClientIp,
} from '@/lib/api-shield';
import { verifyFirebaseBearerToken } from '@/lib/firebase-token';
import {
  hydrateProjectFromNeon,
  persistVerificationLogToNeon,
} from '@/lib/neon-store';
import {
  hydrateProjectFromSupabase,
  persistVerificationLogToSupabase,
} from '@/lib/supabase-rest';
import {
  evaluateLicenseVerification,
  recordEngineTelemetrySample,
  signZeroAuthPayload,
  type HeaderInspectionContext,
  type SyncedHwidState,
  type SyncedKeyState,
  type SyncedProjectState,
  type SyncedReleaseState,
} from '@/lib/verification-engine';

const verifySchema = z.object({
  apiKey: z.string().min(8).max(128).optional(),
  projectId: z.string().min(1).max(128).optional(),
  licenseKey: z.string().min(4).max(64),
  hwid: z.string().max(256).optional(),
  nonce: z.string().max(128).optional(),
  challengeProof: z.string().max(128).optional(),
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
        runtimeVars: z.record(z.string(), z.string().max(500)).optional(),
      }),
      key: z
        .object({
          id: z.string().min(1).max(128),
          projectId: z.string().min(1).max(128),
          ownerId: z.string().min(1).max(128),
          keyCode: z.string().min(4).max(64),
          type: z.enum(['permanent', 'timed', 'subscription']),
          status: z.enum(['active', 'revoked', 'expired']),
          durationDays: z.number().int().min(0).max(3650),
          expiresAt: z.string().max(40),
          redeemedAt: z.string().max(40),
          maxDevices: z.number().int().min(1).max(25),
        })
        .optional(),
      hwids: z
        .array(
          z.object({
            id: z.string().min(1).max(128),
            projectId: z.string().min(1).max(128),
            keyId: z.string().min(1).max(128),
            hwidHash: z.string().min(16).max(128),
            deviceLabel: z.string().min(1).max(80),
            osInfo: z.string().max(80),
            status: z.enum(['bound', 'reset']),
          })
        )
        .optional(),
      release: z
        .object({
          id: z.string().min(1).max(128),
          projectId: z.string().min(1).max(128),
          ownerId: z.string().min(1).max(128),
          version: z.string().min(1).max(32),
          changelog: z.string().max(240),
          scriptContent: z.string().min(1).max(750000),
          checksumSha256: z.string().length(64),
          isActive: z.boolean(),
          deploySource: z.enum(['console', 'ci_action']),
        })
        .optional(),
    })
    .optional(),
});

export async function GET() {
  return blockedDirectGetResponse('/api/v1/verify');
}

export async function POST(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'verify',
    limitPerMinute: 300,
    blockAutomatedFetchers: true,
    allowSandboxBearerBypass: true,
  });
  if (blocked) return blocked;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { valid: false, errorCode: 'ZA_BAD_REQUEST', message: 'Invalid JSON body.' },
      { status: 400 }
    );
  }

  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        valid: false,
        errorCode: 'ZA_BAD_REQUEST',
        message: 'Invalid verification request parameters.',
      },
      { status: 400 }
    );
  }

  const clientIp = extractV1ClientIp(req);

  let inlineProject: SyncedProjectState | undefined;
  let inlineKey: SyncedKeyState | undefined;
  let inlineHwids: SyncedHwidState[] | undefined;
  let inlineRelease: SyncedReleaseState | undefined;
  let simHeaders = undefined;

  if (parsed.data.sandboxContext) {
    const caller = await verifyFirebaseBearerToken(req.headers.get('authorization'));
    if (!caller || parsed.data.sandboxContext.project.ownerId !== caller.uid) {
      return NextResponse.json(
        {
          valid: false,
          errorCode: 'ZA_UNAUTHORIZED_SANDBOX',
          message: 'Sandbox context requires matching authenticated project owner.',
        },
        { status: 401 }
      );
    }
    inlineProject = parsed.data.sandboxContext.project;
    if (
      parsed.data.sandboxContext.key &&
      parsed.data.sandboxContext.key.projectId === inlineProject.id &&
      parsed.data.sandboxContext.key.ownerId === caller.uid
    ) {
      inlineKey = parsed.data.sandboxContext.key;
    }
    inlineHwids = (parsed.data.sandboxContext.hwids || []).filter(
      (h) => h.projectId === inlineProject?.id
    );
    if (
      parsed.data.sandboxContext.release &&
      parsed.data.sandboxContext.release.projectId === inlineProject.id
    ) {
      inlineRelease = parsed.data.sandboxContext.release;
    }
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

  if (!inlineProject) {
    const hydratedNeon = await hydrateProjectFromNeon({
      projectId: parsed.data.projectId,
      apiKey: parsed.data.apiKey,
    });
    if (!hydratedNeon) {
      await hydrateProjectFromSupabase({
        projectId: parsed.data.projectId,
        apiKey: parsed.data.apiKey,
      });
    }
  }

  const result = evaluateLicenseVerification({
    apiKey: parsed.data.apiKey,
    projectId: parsed.data.projectId,
    licenseKey: parsed.data.licenseKey,
    hwid: parsed.data.hwid,
    nonce: parsed.data.nonce || req.headers.get('x-za-nonce') || undefined,
    challengeProof:
      parsed.data.challengeProof || req.headers.get('x-za-proof') || undefined,
    clientIp,
    headers,
    mode: 'verify',
    inlineProject,
    inlineKey,
    inlineHwids,
    inlineRelease,
  });

  if (result.projectId) {
    void persistVerificationLogToNeon({
      projectId: result.projectId,
      keyId: result.keyId,
      outcome: result.outcome,
      errorCode: result.errorCode,
      hwidHash: result.hwidHash,
      ipHash: result.ipHash,
      latencyMs: result.latencyMs,
    });
    void persistVerificationLogToSupabase({
      projectId: result.projectId,
      keyId: result.keyId,
      outcome: result.outcome,
      errorCode: result.errorCode,
      hwidHash: result.hwidHash,
      ipHash: result.ipHash,
      latencyMs: result.latencyMs,
    });
  }

  recordEngineTelemetrySample({
    timestampMs: Date.now(),
    endpoint: '/api/v1/verify',
    latencyMs: result.latencyMs,
    ok: result.httpStatus < 500,
    errorCode: result.errorCode,
  });

  const responsePayload = {
    valid: result.valid,
    outcome: result.outcome,
    errorCode: result.errorCode,
    message: result.message,
    projectId: result.projectId,
    keyId: result.keyId,
    hwidHash: result.hwidHash,
    ipHash: result.ipHash,
    shouldBindHwid: result.shouldBindHwid,
    shouldRedeemKey: result.shouldRedeemKey,
    computedExpiresAt: result.computedExpiresAt,
    latencyMs: result.latencyMs,
    securityEventType: result.securityEventType ?? null,
    runtimeVars: result.runtimeVars ?? {},
    license: result.license ?? null,
  };
  const serverSignature = signZeroAuthPayload(responsePayload);

  return NextResponse.json(
    {
      ...responsePayload,
      serverSignature,
    },
    {
      status: result.httpStatus,
      headers: {
        'X-ZeroAuth-Signature': serverSignature,
      },
    }
  );
}
