import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  enforceV1ApiShield,
  extractV1ClientIp,
  resolveV1RequestHost,
} from '@/lib/api-shield';
import { verifyTurnstileToken } from '@/lib/turnstile';
import {
  buildMonetizedCheckpointLink,
  dispatchAntiBypassWebhook,
} from '@/lib/linkforge-antibypass';
import {
  hydrateProjectFromNeon,
  persistIssuedKeyToNeon,
} from '@/lib/neon-store';
import {
  hydrateProjectFromSupabase,
  persistIssuedKeyToSupabase,
} from '@/lib/supabase-rest';
import {
  advanceCheckpointSession,
  claimCheckpointKey,
  getAntiBypassStats,
  getCheckpointSessionInfo,
  getProjectKeySystemConfig,
  getPublicKeySystemPortal,
  getSyncedKeyRecord,
  serverSha256,
  startCheckpointSession,
} from '@/lib/verification-engine';

const postSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('start'),
    slug: z.string().min(1).max(64),
  }),
  z.object({
    action: z.literal('create_checkpoint_link'),
    slug: z.string().min(1).max(64),
    sessionToken: z.string().min(8).max(128).optional(),
    step: z.number().int().min(1).max(4).optional(),
  }),
  z.object({
    action: z.literal('advance'),
    sessionToken: z.string().min(8).max(128),
  }),
  z.object({
    action: z.literal('claim'),
    sessionToken: z.string().min(8).max(128),
    turnstileToken: z.string().max(4096).optional(),
  }),
]);

function resolvePublicOrigin(req: NextRequest): string {
  const fwdHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const fwdProto =
    req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
  if (fwdHost && /^[a-z0-9.:-]+$/i.test(fwdHost)) {
    return `${fwdProto === 'http' ? 'http' : 'https'}://${fwdHost}`;
  }
  if (process.env.APP_URL && /^https?:\/\//i.test(process.env.APP_URL)) {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  return req.nextUrl.origin;
}

export async function GET(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'keysystem-get',
    limitPerMinute: 120,
    allowSameOriginBrowser: true,
  });
  if (blocked) return blocked;

  const slug = req.nextUrl.searchParams.get('slug') || 'demo';
  const sessionToken = req.nextUrl.searchParams.get('session') || '';
  let portal = getPublicKeySystemPortal(slug);
  if (!portal.found) {
    const hydratedNeon = await hydrateProjectFromNeon({ slug });
    if (!hydratedNeon) {
      await hydrateProjectFromSupabase({ slug });
    }
    portal = getPublicKeySystemPortal(slug);
  }

  if (!portal.found) {
    return NextResponse.json(
      { ok: false, message: 'Key system project not found or inactive.' },
      { status: 404 }
    );
  }

  const stats = getAntiBypassStats(portal.projectId);
  const session = sessionToken ? getCheckpointSessionInfo(sessionToken) : null;

  return NextResponse.json({
    ok: true,
    portal,
    stats,
    session: session?.ok ? session : null,
  });
}

export async function POST(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'keysystem-post',
    limitPerMinute: 120,
    allowSameOriginBrowser: true,
  });
  if (blocked) return blocked;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: 'Invalid key system action payload.' },
      { status: 400 }
    );
  }

  const clientIp = extractV1ClientIp(req);

  if (parsed.data.action === 'start') {
    const hydratedNeon = await hydrateProjectFromNeon({ slug: parsed.data.slug });
    if (!hydratedNeon) {
      await hydrateProjectFromSupabase({ slug: parsed.data.slug });
    }
    const started = startCheckpointSession(parsed.data.slug, clientIp);
    if (!started.ok) {
      return NextResponse.json(
        { ok: false, message: started.message || 'Unable to start checkpoint.' },
        { status: 404 }
      );
    }
    return NextResponse.json(started);
  }

  if (parsed.data.action === 'create_checkpoint_link') {
    let portal = getPublicKeySystemPortal(parsed.data.slug);
    if (!portal.found) {
      const hydratedNeon = await hydrateProjectFromNeon({ slug: parsed.data.slug });
      if (!hydratedNeon) {
        await hydrateProjectFromSupabase({ slug: parsed.data.slug });
      }
      portal = getPublicKeySystemPortal(parsed.data.slug);
    }
    if (!portal.found) {
      return NextResponse.json(
        { ok: false, message: 'Project key system not found.' },
        { status: 404 }
      );
    }

    const sessionInfo = parsed.data.sessionToken
      ? getCheckpointSessionInfo(parsed.data.sessionToken)
      : null;

    const effectiveSessionToken =
      sessionInfo?.ok && sessionInfo.sessionToken
        ? sessionInfo.sessionToken
        : `preview_${serverSha256(`${portal.projectId}:${clientIp}`).slice(0, 16)}`;
    const effectiveStep =
      sessionInfo?.ok && sessionInfo.currentStep
        ? sessionInfo.currentStep
        : parsed.data.step || 1;
    const effectiveNonce =
      sessionInfo?.ok && sessionInfo.activeNonce
        ? sessionInfo.activeNonce
        : serverSha256(`${effectiveSessionToken}:${Date.now()}`).slice(0, 24);

    const serverCfg =
      getProjectKeySystemConfig(portal.projectId) ?? portal.keySystemConfig;

    const linkResult = await buildMonetizedCheckpointLink({
      origin: resolvePublicOrigin(req),
      slug: portal.slug,
      projectId: portal.projectId,
      projectName: portal.projectName,
      sessionToken: effectiveSessionToken,
      step: effectiveStep,
      ipHash: serverSha256(clientIp),
      nonce: effectiveNonce,
      config: serverCfg,
    });

    return NextResponse.json(linkResult);
  }

  if (parsed.data.action === 'advance') {
    const res = advanceCheckpointSession(parsed.data.sessionToken, clientIp);
    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  }

  // action === 'claim'
  if (process.env.TURNSTILE_SECRET_KEY?.trim()) {
    if (!parsed.data.turnstileToken) {
      return NextResponse.json(
        {
          ok: false,
          errorCode: 'ZA_TURNSTILE_REQUIRED',
          message: 'Complete Cloudflare Turnstile verification before generating your key.',
        },
        { status: 400 }
      );
    }
    const turnstileRes = await verifyTurnstileToken({
      token: parsed.data.turnstileToken,
      remoteIp: clientIp,
      expectedAction: 'get_key_checkpoint',
      requestHost: resolveV1RequestHost(req),
    });
    if (!turnstileRes.ok) {
      return NextResponse.json(
        { ok: false, errorCode: turnstileRes.errorCode, message: turnstileRes.message },
        { status: turnstileRes.status }
      );
    }
  }

  const claimed = claimCheckpointKey(parsed.data.sessionToken, { clientIp });
  if (claimed.ok && claimed.keyCode) {
    if (claimed.projectId) {
      const issuedRecord = getSyncedKeyRecord(claimed.projectId, claimed.keyCode);
      if (issuedRecord) {
        void persistIssuedKeyToNeon(issuedRecord);
        void persistIssuedKeyToSupabase(issuedRecord);
      }
    }
    const serverCfg = claimed.projectId
      ? getProjectKeySystemConfig(claimed.projectId)
      : null;
    void dispatchAntiBypassWebhook({
      kind: 'key_issued',
      projectName: claimed.projectName || claimed.slug || 'ZeroAuth Hub',
      slug: claimed.slug || 'demo',
      provider: 'checkpoint_portal',
      reasonCode: 'ZA_KEY_ISSUED_24H',
      ipHashPreview: serverSha256(clientIp).slice(0, 12),
      webhookUrl: serverCfg?.antiBypassWebhookUrl,
    });
  }

  return NextResponse.json(claimed, {
    status: claimed.ok ? 200 : claimed.errorCode === 'ZA_KEY_ALREADY_GRANTED' ? 403 : 400,
  });
}
