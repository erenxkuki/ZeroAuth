import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceV1ApiShield } from '@/lib/api-shield';
import { probeNeonAuthStatus } from '@/lib/auth/server';
import { isCallerAdmin, verifyFirebaseOrNeonCaller } from '@/lib/caller-auth';
import { analyzeTelemetryWithNeonAi, probeNeonAiGateway } from '@/lib/neon-ai';
import { probeNeonRealtimeConfig } from '@/lib/neon-realtime';
import {
  fetchRecentVerificationLogsFromNeon,
  testNeonPostgresConnection,
} from '@/lib/neon-store';

const postSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('test_connection'),
  }),
  z.object({
    action: z.literal('ai_analyze'),
    projectId: z.string().min(1).max(128).optional(),
    projectName: z.string().min(1).max(80).optional(),
    logsSummary: z.string().max(4000).optional(),
  }),
]);

async function runFullNeonProbe() {
  const [postgres, auth, aiGateway, realtime] = await Promise.all([
    testNeonPostgresConnection(),
    probeNeonAuthStatus(),
    probeNeonAiGateway(),
    probeNeonRealtimeConfig(),
  ]);

  const ok = postgres.ok && auth.ok && aiGateway.ok && realtime.ok;
  return {
    ok,
    branch: process.env.NEON_BRANCH || 'production',
    services: {
      postgres: {
        ok: postgres.ok,
        database: postgres.database,
        latencyMs: postgres.latencyMs,
        projectCount: postgres.projectCount,
        message: postgres.message,
      },
      auth: {
        ok: auth.ok,
        jwksReachable: auth.jwksReachable,
        hasActiveSession: auth.hasActiveSession,
        message: auth.message,
      },
      aiGateway: {
        ok: aiGateway.ok,
        totalModels: aiGateway.totalModels,
        enabledModels: aiGateway.enabledModels,
        message: aiGateway.message,
      },
      realtime: {
        ok: realtime.ok,
        dbName: realtime.dbName,
        realtimeUrl: realtime.realtimeUrl,
        message: realtime.message,
      },
    },
  };
}

export async function GET(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'neon-integration-get',
    limitPerMinute: 45,
    allowSameOriginBrowser: true,
    allowSandboxBearerBypass: true,
  });
  if (blocked) return blocked;

  const caller = await verifyFirebaseOrNeonCaller(req);
  if (!caller) {
    return NextResponse.json(
      { ok: false, errorCode: 'ZA_UNAUTHORIZED', message: 'Authentication required.' },
      { status: 401 }
    );
  }

  const adminOk = await isCallerAdmin(caller);
  if (!adminOk) {
    return NextResponse.json(
      { ok: false, errorCode: 'ZA_FORBIDDEN', message: 'Admin privileges required.' },
      { status: 403 }
    );
  }

  const probe = await runFullNeonProbe();
  return NextResponse.json({
    ...probe,
    errorCode: probe.ok ? 'ZA_OK' : 'ZA_NEON_PARTIAL',
  });
}

export async function POST(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'neon-integration-post',
    limitPerMinute: 30,
    allowSameOriginBrowser: true,
    allowSandboxBearerBypass: true,
  });
  if (blocked) return blocked;

  const caller = await verifyFirebaseOrNeonCaller(req);
  if (!caller) {
    return NextResponse.json(
      { ok: false, errorCode: 'ZA_UNAUTHORIZED', message: 'Sign in required.' },
      { status: 401 }
    );
  }

  const adminOk = await isCallerAdmin(caller);
  if (!adminOk) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_FORBIDDEN',
        message: 'Admin privileges required for Neon diagnostics.',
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

  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, errorCode: 'ZA_BAD_REQUEST', message: 'Invalid Neon action.' },
      { status: 400 }
    );
  }

  if (parsed.data.action === 'ai_analyze') {
    let logsText = parsed.data.logsSummary?.trim() || '';
    if (!logsText && parsed.data.projectId) {
      const recent = await fetchRecentVerificationLogsFromNeon(parsed.data.projectId, 15);
      logsText =
        recent.length > 0
          ? recent
              .map(
                (r) =>
                  `${r.outcome} (${r.errorCode}) ${r.latencyMs}ms @ ${new Date(
                    r.createdAt
                  ).toISOString()}`
              )
              .join('\n')
          : 'No verification logs recorded for this project yet.';
    }

    const analysis = await analyzeTelemetryWithNeonAi({
      projectName: parsed.data.projectName || 'ZeroAuth Hub',
      logsSummary: logsText || 'No recent verification traffic.',
    });

    return NextResponse.json(
      {
        ok: analysis.ok,
        errorCode: analysis.ok ? 'ZA_OK' : 'ZA_NEON_AI_ERROR',
        model: analysis.model,
        summary: analysis.summary,
        message: analysis.message,
      },
      { status: analysis.ok ? 200 : 503 }
    );
  }

  const probe = await runFullNeonProbe();
  return NextResponse.json({
    ...probe,
    errorCode: probe.ok ? 'ZA_OK' : 'ZA_NEON_PARTIAL',
  });
}
