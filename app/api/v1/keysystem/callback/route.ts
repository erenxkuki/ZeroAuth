import { NextRequest, NextResponse } from 'next/server';
import {
  dispatchAntiBypassWebhook,
  isAllowedProviderReferrer,
  isPlaceholderOrFakeId,
  verifyCheckpointState,
  verifyLinkvertiseAntiBypassHash,
  verifyWorkinkToken,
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
  checkSlidingRateLimit,
  claimCheckpointKey,
  getProjectKeySystemConfig,
  getPublicKeySystemPortal,
  getSyncedKeyRecord,
  markCheckpointCallbackVerified,
  recordAntiBypassStat,
  serverSha256,
} from '@/lib/verification-engine';

function extractClientIp(req: NextRequest): string {
  const xff = req.headers.get('x-forwarded-for') || '';
  const first = xff.split(',')[0]?.trim();
  return first || req.headers.get('x-real-ip')?.trim() || '127.0.0.1';
}

function resolvePublicOrigin(req: NextRequest): string {
  const fwdHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const hostHeader = req.headers.get('host')?.split(',')[0]?.trim();
  const fwdProto =
    req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
  const effectiveHost = fwdHost || hostHeader;
  if (effectiveHost && /^[a-z0-9.:-]+$/i.test(effectiveHost)) {
    return `${fwdProto === 'http' ? 'http' : 'https'}://${effectiveHost}`;
  }
  if (process.env.APP_URL && /^https?:\/\//i.test(process.env.APP_URL)) {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  return req.nextUrl.origin;
}

function buildPortalRedirectUrl(
  req: NextRequest,
  slug: string,
  params: Record<string, string>
): URL {
  const safeSlug = /^[a-z0-9-]+$/i.test(slug) ? slug : 'demo';
  const publicOrigin = resolvePublicOrigin(req);
  let targetPath = `/get-key/${safeSlug}`;
  try {
    const parsedOrigin = new URL(publicOrigin);
    if (parsedOrigin.hostname.toLowerCase().startsWith('key.')) {
      targetPath = `/${safeSlug}`;
    }
  } catch {
    // Keep default /get-key path
  }
  const url = new URL(targetPath, publicOrigin);
  for (const [k, v] of Object.entries(params)) {
    if (v) url.searchParams.set(k, v);
  }
  return url;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const zaState = sp.get('za_state') || '';
  const zaSig = sp.get('za_sig') || '';
  const linkvertiseHash = sp.get('hash') || '';
  const workinkToken = sp.get('token') || '';
  const clickId = sp.get('click_id') || sp.get('CLICK_ID') || '';
  const uniqueId = sp.get('unique_id') || sp.get('UNIQUE_ID') || '';
  const referer = req.headers.get('referer') || '';
  const clientIp = extractClientIp(req);
  const ipHash = serverSha256(clientIp);
  const rate = checkSlidingRateLimit(`v1:keysystem-callback:${ipHash}`, 90);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_RATE_LIMITED',
        message: `Checkpoint callback rate limit exceeded. Retry in ${rate.resetInSec}s.`,
      },
      { status: 429, headers: { 'Retry-After': String(rate.resetInSec) } }
    );
  }

  const stateRes = verifyCheckpointState(zaState, zaSig);
  if (!stateRes.ok) {
    return NextResponse.redirect(
      buildPortalRedirectUrl(req, 'demo', {
        bypass_error: stateRes.reasonCode,
        bypass_msg: stateRes.message,
      }),
      302
    );
  }

  const { payload } = stateRes;
  const hydratedNeon = await hydrateProjectFromNeon({ slug: payload.slug });
  if (!hydratedNeon) {
    await hydrateProjectFromSupabase({ slug: payload.slug });
  }
  const portal = getPublicKeySystemPortal(payload.slug);
  const cfg = getProjectKeySystemConfig(payload.projectId) ?? portal.keySystemConfig;

  // PolygonCheckers: reject unreplaced template placeholders or forged fake IDs
  if (
    (clickId && isPlaceholderOrFakeId(clickId) && !isAllowedProviderReferrer(referer)) ||
    (uniqueId && isPlaceholderOrFakeId(uniqueId) && !isAllowedProviderReferrer(referer))
  ) {
    recordAntiBypassStat({
      projectId: payload.projectId,
      kind: 'bypass_blocked',
      provider: payload.provider,
      reasonCode: 'ZA_INVALID_CLICK_PARAMS',
      ipHash,
    });
    void dispatchAntiBypassWebhook({
      kind: 'bypass_blocked',
      projectName: portal.projectName,
      slug: payload.slug,
      provider: payload.provider,
      reasonCode: 'ZA_INVALID_CLICK_PARAMS',
      ipHashPreview: ipHash.slice(0, 12),
      step: payload.step,
      webhookUrl: cfg.antiBypassWebhookUrl,
    });
    return NextResponse.redirect(
      buildPortalRedirectUrl(req, payload.slug, {
        session: payload.sessionToken,
        bypass_error: 'ZA_INVALID_CLICK_PARAMS',
        bypass_msg: 'Invalid or placeholder LootLabs callback parameters rejected.',
      }),
      302
    );
  }

  // ZeroAuth: Strict HTTP Referrer validation for external ad lockers
  const isExternalProvider =
    payload.provider === 'lootlabs' ||
    payload.provider === 'linkvertise' ||
    payload.provider === 'workink';

  if (cfg.strictReferrerCheck && isExternalProvider && !isAllowedProviderReferrer(referer)) {
    recordAntiBypassStat({
      projectId: payload.projectId,
      kind: 'bypass_blocked',
      provider: payload.provider,
      reasonCode: 'ZA_BAD_REFERRER',
      ipHash,
    });
    void dispatchAntiBypassWebhook({
      kind: 'bypass_blocked',
      projectName: portal.projectName,
      slug: payload.slug,
      provider: payload.provider,
      reasonCode: 'ZA_BAD_REFERRER',
      ipHashPreview: ipHash.slice(0, 12),
      step: payload.step,
      webhookUrl: cfg.antiBypassWebhookUrl,
    });
    return NextResponse.redirect(
      buildPortalRedirectUrl(req, payload.slug, {
        session: payload.sessionToken,
        bypass_error: 'ZA_BAD_REFERRER',
        bypass_msg: `Bypass blocked: request did not return from an authorized ${payload.provider} referrer.`,
      }),
      302
    );
  }

  // Linkvertise Anti-Bypassing hash verification (per-project token)
  if (
    payload.provider === 'linkvertise' &&
    (linkvertiseHash || cfg.linkvertiseAntiBypassToken)
  ) {
    const lvCheck = await verifyLinkvertiseAntiBypassHash(
      linkvertiseHash,
      cfg.linkvertiseAntiBypassToken
    );
    if (lvCheck.checked && !lvCheck.valid) {
      recordAntiBypassStat({
        projectId: payload.projectId,
        kind: 'bypass_blocked',
        provider: 'linkvertise',
        reasonCode: 'ZA_LINKVERTISE_HASH_INVALID',
        ipHash,
      });
      void dispatchAntiBypassWebhook({
        kind: 'bypass_blocked',
        projectName: portal.projectName,
        slug: payload.slug,
        provider: 'linkvertise',
        reasonCode: 'ZA_LINKVERTISE_HASH_INVALID',
        ipHashPreview: ipHash.slice(0, 12),
        step: payload.step,
        webhookUrl: cfg.antiBypassWebhookUrl,
      });
      return NextResponse.redirect(
        buildPortalRedirectUrl(req, payload.slug, {
          session: payload.sessionToken,
          bypass_error: 'ZA_LINKVERTISE_HASH_INVALID',
          bypass_msg: lvCheck.message,
        }),
        302
      );
    }
  }

  // Work.ink token verification (per-project API key)
  if (payload.provider === 'workink' && (workinkToken || cfg.workinkApiKey)) {
    const wiCheck = await verifyWorkinkToken(workinkToken, cfg.workinkApiKey);
    if (wiCheck.checked && !wiCheck.valid) {
      recordAntiBypassStat({
        projectId: payload.projectId,
        kind: 'bypass_blocked',
        provider: 'workink',
        reasonCode: 'ZA_WORKINK_TOKEN_INVALID',
        ipHash,
      });
      void dispatchAntiBypassWebhook({
        kind: 'bypass_blocked',
        projectName: portal.projectName,
        slug: payload.slug,
        provider: 'workink',
        reasonCode: 'ZA_WORKINK_TOKEN_INVALID',
        ipHashPreview: ipHash.slice(0, 12),
        step: payload.step,
        webhookUrl: cfg.antiBypassWebhookUrl,
      });
      return NextResponse.redirect(
        buildPortalRedirectUrl(req, payload.slug, {
          session: payload.sessionToken,
          bypass_error: 'ZA_WORKINK_TOKEN_INVALID',
          bypass_msg: wiCheck.message,
        }),
        302
      );
    }
  }

  // Verify timing, IP match, one-time nonce, and click_id anti-refresh
  const verified = markCheckpointCallbackVerified({
    sessionToken: payload.sessionToken,
    nonce: payload.nonce,
    ipHash,
    clickId: clickId || undefined,
    oneKeyPerClickId: cfg.oneKeyPerClickId ?? true,
  });

  if (!verified.ok) {
    void dispatchAntiBypassWebhook({
      kind: 'bypass_blocked',
      projectName: portal.projectName,
      slug: payload.slug,
      provider: payload.provider,
      reasonCode: verified.errorCode || 'ZA_ANTI_BYPASS',
      ipHashPreview: ipHash.slice(0, 12),
      step: payload.step,
      webhookUrl: cfg.antiBypassWebhookUrl,
    });
    return NextResponse.redirect(
      buildPortalRedirectUrl(req, payload.slug, {
        session: payload.sessionToken,
        bypass_error: verified.errorCode || 'ZA_ANTI_BYPASS',
        bypass_msg: verified.message,
      }),
      302
    );
  }

  return NextResponse.redirect(
    buildPortalRedirectUrl(req, payload.slug, {
      session: payload.sessionToken,
      verified_step: String(payload.step),
      ready_to_claim: verified.readyToClaim ? '1' : '0',
    }),
    302
  );
}

export async function POST(req: NextRequest) {
  let rawBody: Record<string, string> = {};
  const contentType = req.headers.get('content-type') || '';

  try {
    if (contentType.includes('application/json')) {
      const parsed = (await req.json()) as Record<string, unknown>;
      for (const [k, v] of Object.entries(parsed || {})) {
        if (typeof v === 'string' || typeof v === 'number') {
          rawBody[k] = String(v);
        }
      }
    } else if (
      contentType.includes('application/x-www-form-urlencoded') ||
      contentType.includes('multipart/form-data')
    ) {
      const fd = await req.formData();
      fd.forEach((v, k) => {
        if (typeof v === 'string') rawBody[k] = v;
      });
    }
  } catch {
    return NextResponse.json(
      { status: 'error', message: 'Malformed postback body.' },
      { status: 400 }
    );
  }

  const sp = req.nextUrl.searchParams;
  const zaState = sp.get('za_state') || rawBody.za_state || '';
  const zaSig = sp.get('za_sig') || rawBody.za_sig || '';
  const clickId =
    sp.get('click_id') ||
    sp.get('CLICK_ID') ||
    rawBody.click_id ||
    rawBody.CLICK_ID ||
    '';

  const stateRes = verifyCheckpointState(zaState, zaSig);
  if (!stateRes.ok) {
    return NextResponse.json(
      { status: 'error', errorCode: stateRes.reasonCode, message: stateRes.message },
      { status: 403 }
    );
  }

  const { payload } = stateRes;
  const hydratedNeon = await hydrateProjectFromNeon({ slug: payload.slug });
  if (!hydratedNeon) {
    await hydrateProjectFromSupabase({ slug: payload.slug });
  }
  const portal = getPublicKeySystemPortal(payload.slug);
  const ipHash = payload.ipHash || serverSha256(extractClientIp(req));

  const verified = markCheckpointCallbackVerified({
    sessionToken: payload.sessionToken,
    nonce: payload.nonce,
    ipHash,
    clickId: clickId || undefined,
    oneKeyPerClickId: portal.keySystemConfig.oneKeyPerClickId ?? true,
  });

  if (!verified.ok) {
    return NextResponse.json(
      {
        status: 'error',
        errorCode: verified.errorCode,
        message: verified.message,
      },
      { status: 403 }
    );
  }

  if (verified.readyToClaim) {
    const claimed = claimCheckpointKey(payload.sessionToken, {
      clickId: clickId || undefined,
    });
    if (claimed.ok && claimed.projectId && claimed.keyCode) {
      const issuedRecord = getSyncedKeyRecord(claimed.projectId, claimed.keyCode);
      if (issuedRecord) {
        void persistIssuedKeyToNeon(issuedRecord);
        void persistIssuedKeyToSupabase(issuedRecord);
      }
    }
    return NextResponse.json({
      status: 'ok',
      key_generated: claimed.ok || claimed.errorCode === 'ZA_KEY_ALREADY_GRANTED',
      click_id: clickId || payload.nonce,
      message: claimed.message,
    });
  }

  return NextResponse.json({
    status: 'ok',
    key_generated: false,
    step_verified: payload.step,
    click_id: clickId || payload.nonce,
  });
}
