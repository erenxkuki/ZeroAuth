import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceV1ApiShield } from '@/lib/api-shield';
import { verifyFirebaseBearerToken } from '@/lib/firebase-token';
import {
  authenticateBotProject,
  checkSlidingRateLimit,
  disconnectClientSession,
  heartbeatClientSession,
  kickClientSession,
  listProjectSessions,
  recordEngineTelemetrySample,
  signZeroAuthPayload,
  startClientSession,
  type SyncedProjectState,
} from '@/lib/verification-engine';

const sandboxProjectSchema = z.object({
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
});

const sessionActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('connect'),
    apiKey: z.string().min(8).max(128).optional(),
    username: z.string().max(48).optional(),
    executor: z.string().max(48).optional(),
    licenseKey: z.string().max(64).optional(),
    hwid: z.string().max(256).optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
  z.object({
    action: z.literal('heartbeat'),
    apiKey: z.string().min(8).max(128).optional(),
    sessionId: z.string().min(4).max(64),
    challengeProof: z.string().max(128).optional(),
    executor: z.string().max(48).optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
  z.object({
    action: z.literal('disconnect'),
    apiKey: z.string().min(8).max(128).optional(),
    sessionId: z.string().min(4).max(64),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
  z.object({
    action: z.literal('list'),
    apiKey: z.string().min(8).max(128).optional(),
    includeInactive: z.boolean().optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
  z.object({
    action: z.literal('kick'),
    apiKey: z.string().min(8).max(128).optional(),
    sessionId: z.string().min(4).max(64),
    reason: z.string().max(140).optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
]);

function extractClientIp(req: NextRequest): string {
  const xff = req.headers.get('x-forwarded-for') || '';
  return xff.split(',')[0]?.trim() || req.headers.get('x-real-ip')?.trim() || '127.0.0.1';
}

function extractBearerApiKey(req: NextRequest): string {
  const auth = req.headers.get('authorization') || '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (match?.[1]?.startsWith('za_live_')) {
    return match[1].trim();
  }
  const headerKey = req.headers.get('x-zeroauth-api-key') || '';
  return headerKey.trim();
}

export async function GET(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'sessions-get',
    limitPerMinute: 180,
    blockAutomatedFetchers: true,
    allowSandboxBearerBypass: true,
  });
  if (blocked) return blocked;

  const startedAt = Date.now();
  const clientIp = extractClientIp(req);
  const apiKey = extractBearerApiKey(req);

  if (!apiKey) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_INVALID_PROJECT_KEY',
        message: 'Provide project API key via Authorization: Bearer za_live_... or X-ZeroAuth-Api-Key.',
      },
      { status: 401 }
    );
  }

  const project = authenticateBotProject(apiKey);
  if (!project) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_INVALID_PROJECT_KEY',
        message: 'Project API key is invalid or not yet synced.',
      },
      { status: 401 }
    );
  }

  const rl = checkSlidingRateLimit(`sessions:${project.id}:${clientIp}`, 180);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_RATE_LIMITED',
        message: `Session polling rate limit exceeded. Retry in ${rl.resetInSec}s.`,
      },
      { status: 429 }
    );
  }

  const result = listProjectSessions(project, true);
  const signature = signZeroAuthPayload(result);

  recordEngineTelemetrySample({
    timestampMs: Date.now(),
    endpoint: '/api/v1/sessions',
    latencyMs: Math.max(1, Date.now() - startedAt),
    ok: true,
    errorCode: 'ZA_OK',
  });

  return NextResponse.json(
    { ...result, serverSignature: signature },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
        'X-ZeroAuth-Signature': signature,
      },
    }
  );
}

export async function POST(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'sessions-post',
    limitPerMinute: 180,
    blockAutomatedFetchers: true,
    allowSandboxBearerBypass: true,
  });
  if (blocked) return blocked;

  const startedAt = Date.now();
  const clientIp = extractClientIp(req);

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, errorCode: 'ZA_BAD_REQUEST', message: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = sessionActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_BAD_REQUEST',
        message: 'Invalid session payload or unsupported action.',
      },
      { status: 400 }
    );
  }

  const data = parsed.data;
  let inlineProject: SyncedProjectState | undefined;

  if (data.sandboxProject) {
    const caller = await verifyFirebaseBearerToken(req.headers.get('authorization'));
    if (!caller || data.sandboxProject.ownerId !== caller.uid) {
      return NextResponse.json(
        {
          ok: false,
          errorCode: 'ZA_UNAUTHORIZED_SANDBOX',
          message: 'Sandbox session control requires matching authenticated project owner.',
        },
        { status: 401 }
      );
    }
    inlineProject = data.sandboxProject;
  }

  const apiKey = extractBearerApiKey(req) || data.apiKey?.trim() || '';
  const project = authenticateBotProject(apiKey, inlineProject);

  if (!project) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_INVALID_PROJECT_KEY',
        message: 'Missing or invalid ZeroAuth project API key.',
      },
      { status: 401 }
    );
  }

  if (!project.isActive && data.action === 'connect') {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_PROJECT_DISABLED',
        message: 'Project authentication is currently paused by the owner.',
      },
      { status: 403 }
    );
  }

  const rl = checkSlidingRateLimit(`sessions:${project.id}:${clientIp}`, 180);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_RATE_LIMITED',
        message: `Rate limit exceeded. Retry in ${rl.resetInSec}s.`,
      },
      { status: 429 }
    );
  }

  let responsePayload: Record<string, unknown> & { httpStatus: number; errorCode: string };

  switch (data.action) {
    case 'connect':
      responsePayload = startClientSession(project, {
        username: data.username,
        executor: data.executor,
        licenseKey: data.licenseKey,
        hwid: data.hwid,
        clientIp,
      });
      break;
    case 'heartbeat':
      responsePayload = heartbeatClientSession(project, {
        sessionId: data.sessionId,
        challengeProof: data.challengeProof,
        executor: data.executor,
      });
      break;
    case 'disconnect': {
      const res = disconnectClientSession(project, data.sessionId);
      responsePayload = {
        ...res,
        serverSignature: signZeroAuthPayload(res),
      };
      break;
    }
    case 'kick': {
      const res = kickClientSession(project, data.sessionId, data.reason);
      responsePayload = {
        ...res,
        serverSignature: signZeroAuthPayload(res),
      };
      break;
    }
    case 'list': {
      const res = listProjectSessions(project, data.includeInactive ?? true);
      responsePayload = {
        ...res,
        serverSignature: signZeroAuthPayload(res),
      };
      break;
    }
  }

  recordEngineTelemetrySample({
    timestampMs: Date.now(),
    endpoint: `/api/v1/sessions:${data.action}`,
    latencyMs: Math.max(1, Date.now() - startedAt),
    ok: responsePayload.httpStatus < 500,
    errorCode: responsePayload.errorCode,
  });

  const sigHeader =
    typeof responsePayload.serverSignature === 'string'
      ? responsePayload.serverSignature
      : signZeroAuthPayload(responsePayload);

  return NextResponse.json(responsePayload, {
    status: responsePayload.httpStatus,
    headers: {
      'Cache-Control': 'no-store',
      'X-ZeroAuth-Signature': sigHeader,
    },
  });
}
