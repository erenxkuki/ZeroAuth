import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  blockedDirectGetResponse,
  enforceV1ApiShield,
  extractV1ClientIp,
} from '@/lib/api-shield';
import { verifyFirebaseBearerToken } from '@/lib/firebase-token';
import { sealProtectedLuaPayload } from '@/lib/executor-shield';
import {
  hydrateProjectFromNeon,
  persistVerificationLogToNeon,
} from '@/lib/neon-store';
import { hydrateProjectFromSupabase } from '@/lib/supabase-rest';
import {
  evaluateHostedScriptFetch,
  recordEngineTelemetrySample,
  type HeaderInspectionContext,
  type SyncedHostedScriptState,
  type SyncedHwidState,
  type SyncedKeyState,
  type SyncedProjectState,
} from '@/lib/verification-engine';

const scriptFetchSchema = z.object({
  apiKey: z.string().min(8).max(128).optional(),
  projectId: z.string().min(1).max(128).optional(),
  licenseKey: z.string().max(64).optional(),
  hwid: z.string().max(256).optional(),
  nonce: z.string().max(128).optional(),
  challengeProof: z.string().max(128).optional(),
  raw: z.boolean().optional(),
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
      script: z.object({
        id: z.string().min(1).max(128),
        projectId: z.string().min(1).max(128),
        ownerId: z.string().min(1).max(128),
        name: z.string().min(1).max(64),
        slug: z.string().min(1).max(64),
        language: z.enum(['lua', 'luau', 'typescript', 'javascript', 'python']),
        version: z.string().min(1).max(32),
        scriptContent: z.string().min(1).max(750000),
        checksumSha256: z.string().length(64),
        requireKey: z.boolean(),
        antiFetchEnabled: z.boolean(),
        isActive: z.boolean(),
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
    })
    .optional(),
});

export async function GET() {
  return blockedDirectGetResponse('/api/v1/scripts/{scriptId}');
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ scriptId: string }> }
) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'scripts',
    limitPerMinute: 120,
    blockAutomatedFetchers: true,
    allowSandboxBearerBypass: true,
  });
  if (blocked) return blocked;

  const { scriptId } = await params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { valid: false, errorCode: 'ZA_BAD_REQUEST', message: 'Invalid JSON body.' },
      { status: 400 }
    );
  }

  const parsed = scriptFetchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        valid: false,
        errorCode: 'ZA_BAD_REQUEST',
        message: 'Invalid hosted script request payload.',
      },
      { status: 400 }
    );
  }

  const clientIp = extractV1ClientIp(req);

  let inlineProject: SyncedProjectState | undefined;
  let inlineScript: SyncedHostedScriptState | undefined;
  let inlineKey: SyncedKeyState | undefined;
  let inlineHwids: SyncedHwidState[] | undefined;
  let simHeaders = undefined;

  if (parsed.data.sandboxContext) {
    const caller = await verifyFirebaseBearerToken(req.headers.get('authorization'));
    if (
      !caller ||
      parsed.data.sandboxContext.project.ownerId !== caller.uid ||
      parsed.data.sandboxContext.script.ownerId !== caller.uid
    ) {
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
    inlineScript = parsed.data.sandboxContext.script;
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

  if (!inlineProject && !inlineScript) {
    const hydratedNeon = await hydrateProjectFromNeon({
      scriptId,
      projectId: parsed.data.projectId,
      apiKey: parsed.data.apiKey,
    });
    if (!hydratedNeon) {
      await hydrateProjectFromSupabase({
        scriptId,
        projectId: parsed.data.projectId,
        apiKey: parsed.data.apiKey,
      });
    }
  }

  const result = evaluateHostedScriptFetch({
    scriptId,
    projectId: parsed.data.projectId,
    apiKey: parsed.data.apiKey,
    licenseKey: parsed.data.licenseKey,
    hwid: parsed.data.hwid,
    nonce: parsed.data.nonce || req.headers.get('x-za-nonce') || undefined,
    challengeProof:
      parsed.data.challengeProof || req.headers.get('x-za-proof') || undefined,
    clientIp,
    headers,
    inlineProject,
    inlineScript,
    inlineKey,
    inlineHwids,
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
  }

  recordEngineTelemetrySample({
    timestampMs: Date.now(),
    endpoint: `/api/v1/scripts/${scriptId}`,
    latencyMs: result.latencyMs,
    ok: result.httpStatus < 500,
    errorCode: result.errorCode,
  });

  const isRaw =
    Boolean(parsed.data.raw) ||
    req.nextUrl.searchParams.get('format') === 'raw';

  if (isRaw) {
    if (!result.valid || !result.script?.scriptContent) {
      const safeCode = (result.errorCode || 'ZA_DENIED').replace(/["\\\r\n]/g, '');
      const safeMsg = (result.message || 'Verification rejected').replace(
        /["\\\r\n]/g,
        ' '
      );
      return new NextResponse(`error("[${safeCode}] ${safeMsg}")`, {
        status: result.httpStatus,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }

    const varsEntries = Object.entries(result.runtimeVars || {});
    const varsPrefix =
      varsEntries.length > 0
        ? `local ZA_VARS = {${varsEntries
            .map(([k, v]) => `[${JSON.stringify(k)}]=${JSON.stringify(v)}`)
            .join(',')}}\n`
        : '';

    const combinedRaw = `${varsPrefix}${result.script.scriptContent}`;
    const isLuaScript =
      result.script.language === 'lua' || result.script.language === 'luau';
    const rawPayload =
      isLuaScript && result.script.antiFetchEnabled
        ? sealProtectedLuaPayload(combinedRaw, { checkHttpGlobals: false })
        : combinedRaw;

    return new NextResponse(rawPayload, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-ZeroAuth-Script-Id': result.script.id,
        'X-ZeroAuth-Version': result.script.version,
      },
    });
  }

  const deliveredScript =
    result.script &&
    (result.script.language === 'lua' || result.script.language === 'luau') &&
    result.script.antiFetchEnabled
      ? {
          ...result.script,
          scriptContent: sealProtectedLuaPayload(result.script.scriptContent, {
            checkHttpGlobals: false,
          }),
        }
      : result.script;

  return NextResponse.json(
    {
      valid: result.valid,
      outcome: result.outcome,
      errorCode: result.errorCode,
      message: result.message,
      projectId: result.projectId,
      keyId: result.keyId,
      hwidHash: result.hwidHash,
      ipHash: result.ipHash,
      latencyMs: result.latencyMs,
      securityEventType: result.securityEventType ?? null,
      runtimeVars: result.runtimeVars,
      script: deliveredScript,
      license: result.license ?? null,
    },
    { status: result.httpStatus }
  );
}
