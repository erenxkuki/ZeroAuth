import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isCallerAdmin, verifyFirebaseOrNeonCaller } from '@/lib/caller-auth';
import { verifyFirebaseBearerToken } from '@/lib/firebase-token';
import {
  authenticateBotProject,
  botGetLoader,
  botGetProjectStatus,
  botLinkDiscordUser,
  botLookupKey,
  botMintKeys,
  botResetHwid,
  botRevokeKey,
  checkSlidingRateLimit,
  getBotCacheStats,
  recordEngineTelemetrySample,
  withBotReadCache,
  type SyncedProjectState,
} from '@/lib/verification-engine';
import {
  claimBotAttachAndSendOtp,
  confirmBotOtpDm,
  getPendingBotOtps,
  markMainGuildDeleted,
  resolveDiscordGuildStatus,
} from '@/lib/discord-onboarding';

const DISCORD_SNOWFLAKE = /^\d{17,21}$/;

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
  antiFetchEnabled: z.boolean().optional(),
  blockBrowserFetchers: z.boolean().optional(),
  blockProxyRelays: z.boolean().optional(),
  requireChallengeHandshake: z.boolean().optional(),
  autoQuarantineThreshold: z.number().int().min(0).max(100).optional(),
  blockedIpHashes: z.array(z.string().max(128)).max(50).optional(),
  runtimeVars: z.record(z.string(), z.string().max(500)).optional(),
  discordBotConfig: z
    .object({
      guildId: z.string().max(24),
      ownerDiscordUserId: z.string().max(24),
      buyerRoleId: z.string().max(24).optional(),
      panelChannelId: z.string().max(24).optional(),
      allowMemberSelfService: z.boolean(),
    })
    .optional(),
});

const botActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('status'),
    apiKey: z.string().min(8).max(128).optional(),
    bypassCache: z.boolean().optional(),
    actorDiscordId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    guildId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    guildOwnerId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
  z.object({
    action: z.literal('panel_info'),
    apiKey: z.string().min(8).max(128).optional(),
    bypassCache: z.boolean().optional(),
    actorDiscordId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    guildId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    guildOwnerId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
  z.object({
    action: z.literal('mint_key'),
    apiKey: z.string().min(8).max(128).optional(),
    count: z.number().int().min(1).max(10).optional(),
    type: z.enum(['permanent', 'timed', 'subscription']).optional(),
    durationDays: z.number().int().min(0).max(3650).optional(),
    maxDevices: z.number().int().min(1).max(25).optional(),
    prefix: z.string().max(6).optional(),
    discordUserId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    discordUsername: z.string().max(64).optional(),
    actorDiscordId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    guildId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    guildOwnerId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
  z.object({
    action: z.literal('lookup_key'),
    apiKey: z.string().min(8).max(128).optional(),
    licenseKey: z.string().min(4).max(64).optional(),
    discordUserId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    bypassCache: z.boolean().optional(),
    actorDiscordId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    guildId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    guildOwnerId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
  z.object({
    action: z.literal('link_discord'),
    apiKey: z.string().min(8).max(128).optional(),
    licenseKey: z.string().min(4).max(64),
    discordUserId: z.string().regex(DISCORD_SNOWFLAKE),
    discordUsername: z.string().max(64).optional(),
    actorDiscordId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    guildId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    guildOwnerId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
  z.object({
    action: z.literal('reset_hwid'),
    apiKey: z.string().min(8).max(128).optional(),
    licenseKey: z.string().min(4).max(64).optional(),
    discordUserId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    bypassCooldown: z.boolean().optional(),
    actorDiscordId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    guildId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    guildOwnerId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
  z.object({
    action: z.literal('revoke_key'),
    apiKey: z.string().min(8).max(128).optional(),
    licenseKey: z.string().min(4).max(64),
    actorDiscordId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    guildId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    guildOwnerId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
  z.object({
    action: z.literal('get_loader'),
    apiKey: z.string().min(8).max(128).optional(),
    scriptId: z.string().max(128).optional(),
    licenseKey: z.string().min(4).max(64).optional(),
    discordUserId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    bypassCache: z.boolean().optional(),
    actorDiscordId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    guildId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    guildOwnerId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
  z.object({
    action: z.literal('fetch_pending_otps'),
    apiKey: z.string().min(8).max(128).optional(),
    limit: z.number().int().min(1).max(50).optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
  z.object({
    action: z.literal('claim_bot_attach'),
    apiKey: z.string().min(8).max(128).optional(),
    pairCode: z.string().min(4).max(24),
    discordUserId: z.string().regex(DISCORD_SNOWFLAKE),
    discordUsername: z.string().max(64).optional(),
    guildId: z.string().regex(DISCORD_SNOWFLAKE).optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
  z.object({
    action: z.literal('confirm_otp_dm'),
    apiKey: z.string().min(8).max(128).optional(),
    requestId: z.string().max(64).optional(),
    taskId: z.string().max(64).optional(),
    success: z.boolean(),
    errorMessage: z.string().max(200).optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
  z.object({
    action: z.literal('guild_failover_status'),
    apiKey: z.string().min(8).max(128).optional(),
    forceProbe: z.boolean().optional(),
    bypassCache: z.boolean().optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
  z.object({
    action: z.literal('report_main_guild_deleted'),
    apiKey: z.string().min(8).max(128).optional(),
    reason: z.string().max(180).optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
  z.object({
    action: z.enum(['probe', 'health', 'ping']),
    apiKey: z.string().min(8).max(128).optional(),
    forceProbe: z.boolean().optional(),
    bypassCache: z.boolean().optional(),
    sandboxProject: sandboxProjectSchema.optional(),
  }),
]);

function extractClientIp(req: NextRequest): string {
  const xff = req.headers.get('x-forwarded-for') || '';
  return xff.split(',')[0]?.trim() || req.headers.get('x-real-ip')?.trim() || '127.0.0.1';
}

function resolvePublicOrigin(req: NextRequest): string {
  const fwdHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const fwdProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
  if (fwdHost && /^[a-z0-9.:-]+$/i.test(fwdHost)) {
    return `${fwdProto === 'http' ? 'http' : 'https'}://${fwdHost}`;
  }
  if (process.env.APP_URL && /^https?:\/\//i.test(process.env.APP_URL)) {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  return req.nextUrl.origin;
}

function extractBearerApiKey(req: NextRequest): string {
  const headerKey = (req.headers.get('x-zeroauth-api-key') || '').trim();
  if (headerKey) return headerKey;
  const auth = req.headers.get('authorization') || '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || '';
}

function matchesSecret(provided: string, expected?: string): boolean {
  const cleanExpected = (expected || '').trim();
  const cleanProvided = provided.trim();
  if (!cleanExpected || !cleanProvided) return false;
  const a = Buffer.from(cleanExpected);
  const b = Buffer.from(cleanProvided);
  return a.length === b.length && timingSafeEqual(a, b);
}

function verifyOptionalBotSecret(req: NextRequest): boolean {
  const expected = (process.env.DISCORD_BOT_API_SECRET || '').trim();
  if (!expected) return true;
  const provided = (req.headers.get('x-zeroauth-bot-secret') || '').trim();
  if (provided) {
    return matchesSecret(provided, expected);
  }
  // Allow platform ZEROAUTH_API_KEY callers to pass their secret via Authorization/X-ZeroAuth-Api-Key
  const bearer = extractBearerApiKey(req);
  if (matchesSecret(bearer, process.env.ZEROAUTH_API_KEY) || matchesSecret(bearer, expected)) {
    return true;
  }
  return false;
}

async function isPlatformBotOrAdminAuthorized(
  req: NextRequest,
  bodyApiKey?: string
): Promise<boolean> {
  const botSecretHeader = (req.headers.get('x-zeroauth-bot-secret') || '').trim();
  const candidateKey = extractBearerApiKey(req) || (bodyApiKey || '').trim();

  if (
    matchesSecret(botSecretHeader, process.env.DISCORD_BOT_API_SECRET) ||
    matchesSecret(botSecretHeader, process.env.ZEROAUTH_API_KEY) ||
    matchesSecret(candidateKey, process.env.ZEROAUTH_API_KEY) ||
    matchesSecret(candidateKey, process.env.DISCORD_BOT_API_SECRET)
  ) {
    return true;
  }

  const caller = await verifyFirebaseOrNeonCaller(req);
  if (!caller) return false;
  return isCallerAdmin(caller);
}

function checkServerOwnerAuthorization(params: {
  project: SyncedProjectState;
  isSensitiveCommand: boolean;
  isCrossUserAction?: boolean;
  actorDiscordId?: string;
  guildId?: string;
  guildOwnerId?: string;
  isSandboxOwner?: boolean;
}): { allowed: true } | { allowed: false; httpStatus: number; errorCode: string; message: string } {
  const botCfg = params.project.discordBotConfig;

  if (botCfg?.guildId && params.guildId && params.guildId !== botCfg.guildId) {
    return {
      allowed: false,
      httpStatus: 403,
      errorCode: 'ZA_WRONG_GUILD',
      message: `Command rejected: bot request came from server ${params.guildId}, expected configured server ${botCfg.guildId}.`,
    };
  }

  if (params.isSandboxOwner) {
    return { allowed: true };
  }

  const configuredOwner = botCfg?.ownerDiscordUserId?.trim() || '';
  const allowMemberSelfService = botCfg?.allowMemberSelfService ?? true;
  const requiresOwner =
    params.isSensitiveCommand ||
    params.isCrossUserAction ||
    !allowMemberSelfService;

  if (!requiresOwner) {
    return { allowed: true };
  }

  // If either ownerDiscordUserId (saved in Dashboard) or guildOwnerId (from Discord) is known,
  // actorDiscordId MUST be supplied and strictly match the Server Owner.
  if (configuredOwner) {
    if (!params.actorDiscordId || params.actorDiscordId !== configuredOwner) {
      return {
        allowed: false,
        httpStatus: 403,
        errorCode: 'ZA_OWNER_ONLY_COMMAND',
        message:
          'Sensitive server commands are restricted strictly to the configured Discord Server Owner.',
      };
    }
  }

  if (params.guildOwnerId) {
    if (!params.actorDiscordId || params.actorDiscordId !== params.guildOwnerId) {
      return {
        allowed: false,
        httpStatus: 403,
        errorCode: 'ZA_OWNER_ONLY_COMMAND',
        message:
          'Only the Discord Server Owner (guild.ownerId) can run sensitive bot commands.',
      };
    }
  }

  return { allowed: true };
}

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const clientIp = extractClientIp(req);

  const apiKey = extractBearerApiKey(req);
  if (!apiKey) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_INVALID_PROJECT_KEY',
        message: 'Provide your project API key via Authorization: Bearer za_live_... or X-ZeroAuth-Api-Key.',
      },
      { status: 401 }
    );
  }

  if (!verifyOptionalBotSecret(req)) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_BOT_SECRET_INVALID',
        message: 'Missing or invalid X-ZeroAuth-Bot-Secret header.',
      },
      { status: 401 }
    );
  }

  const rate = checkSlidingRateLimit(`bot:${clientIp}:${apiKey.slice(0, 16)}`, 120);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_RATE_LIMITED',
        message: `Rate limit exceeded. Retry in ${rate.resetInSec}s.`,
      },
      { status: 429 }
    );
  }

  const actionParam = (req.nextUrl.searchParams.get('action') || '').trim();
  const platformOk = await isPlatformBotOrAdminAuthorized(req, apiKey);

  if (
    actionParam === 'guild_failover_status' ||
    actionParam === 'probe' ||
    actionParam === 'health' ||
    actionParam === 'ping' ||
    (!actionParam && platformOk)
  ) {
    const projOk = Boolean(authenticateBotProject(apiKey));
    if (!platformOk && !projOk) {
      return NextResponse.json(
        {
          ok: false,
          errorCode: 'ZA_INVALID_PROJECT_KEY',
          message:
            'Provide ZEROAUTH_API_KEY or a valid project za_live_... key to query failover status.',
        },
        { status: 401 }
      );
    }
    const forceProbe = req.nextUrl.searchParams.get('forceProbe') === 'true';
    const guildStatus = await resolveDiscordGuildStatus({ forceProbe });
    return NextResponse.json({
      ok: true,
      errorCode: 'ZA_OK',
      service: 'zeroauth-bot-gateway',
      guildStatus,
    });
  }

  const project = authenticateBotProject(apiKey);
  if (!project) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_INVALID_PROJECT_KEY',
        message: 'Project API key not recognized or not synced.',
      },
      { status: 401 }
    );
  }

  const origin = resolvePublicOrigin(req);
  const bypassCache = req.nextUrl.searchParams.get('bypassCache') === 'true';
  const cached = withBotReadCache({
    projectId: project.id,
    cacheKey: `${project.id}:status:${origin}`,
    ttlMs: 20_000,
    bypassCache,
    compute: () => ({
      httpStatus: 200,
      payload: botGetProjectStatus(project, origin),
    }),
  });

  const payload = {
    ...cached.payload,
    cache: {
      hit: cached.cacheHit,
      bypassed: cached.cacheBypassed,
      ttlSeconds: cached.ttlRemainingSec,
      cachedAt: cached.cachedAt,
    },
    cacheStats: getBotCacheStats(project.id),
  };

  recordEngineTelemetrySample({
    timestampMs: Date.now(),
    endpoint: '/api/v1/bot',
    latencyMs: Math.max(1, Date.now() - startedAt),
    ok: true,
    errorCode: 'ZA_OK',
  });

  return NextResponse.json(payload, {
    status: 200,
    headers: {
      'X-ZeroAuth-Cache': cached.cacheBypassed
        ? 'BYPASS'
        : cached.cacheHit
          ? 'HIT'
          : 'MISS',
      'X-ZeroAuth-Cache-TTL': String(cached.ttlRemainingSec),
    },
  });
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const clientIp = extractClientIp(req);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, errorCode: 'ZA_BAD_REQUEST', message: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = botActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_BAD_REQUEST',
        message: 'Invalid Discord Bot API request payload.',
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
          message: 'Sandbox mode requires matching authenticated project owner.',
        },
        { status: 401 }
      );
    }
    inlineProject = data.sandboxProject;
  } else if (!verifyOptionalBotSecret(req)) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_BOT_SECRET_INVALID',
        message: 'Missing or invalid X-ZeroAuth-Bot-Secret header.',
      },
      { status: 401 }
    );
  }

  const apiKey = extractBearerApiKey(req) || data.apiKey || '';
  const rateScope = inlineProject?.id || apiKey.slice(0, 16) || 'anon';
  const rate = checkSlidingRateLimit(`bot:${clientIp}:${rateScope}`, 120);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_RATE_LIMITED',
        message: `Rate limit exceeded. Retry in ${rate.resetInSec}s.`,
      },
      { status: 429 }
    );
  }

  // Handle platform-wide onboarding & failover actions using ZEROAUTH_API_KEY / DISCORD_BOT_API_SECRET / Admin Auth
  if (
    data.action === 'fetch_pending_otps' ||
    data.action === 'claim_bot_attach' ||
    data.action === 'confirm_otp_dm' ||
    data.action === 'report_main_guild_deleted' ||
    data.action === 'guild_failover_status' ||
    data.action === 'probe' ||
    data.action === 'health' ||
    data.action === 'ping'
  ) {
    const isProbeAction =
      data.action === 'guild_failover_status' ||
      data.action === 'probe' ||
      data.action === 'health' ||
      data.action === 'ping';
    const platformAuthorized = await isPlatformBotOrAdminAuthorized(req, apiKey);
    const projectFallback = isProbeAction
      ? authenticateBotProject(apiKey, inlineProject)
      : null;

    if (!platformAuthorized && !projectFallback) {
      return NextResponse.json(
        {
          ok: false,
          errorCode: isProbeAction
            ? 'ZA_INVALID_PROJECT_KEY'
            : 'ZA_PLATFORM_BOT_ONLY',
          message:
            'Global bot onboarding and failover requires ZEROAUTH_API_KEY, DISCORD_BOT_API_SECRET, or ZeroAuth admin authorization.',
        },
        { status: isProbeAction ? 401 : 403 }
      );
    }

    let platformStatus = 200;
    let platformBody: Record<string, unknown>;
    let platformHeaders: Record<string, string> = {};

    if (data.action === 'fetch_pending_otps') {
      const pending = await getPendingBotOtps(data.limit);
      platformStatus = pending.httpStatus;
      platformBody = pending;
    } else if (data.action === 'claim_bot_attach') {
      const claimed = await claimBotAttachAndSendOtp({
        pairCode: data.pairCode,
        discordUserId: data.discordUserId,
        discordUsername: data.discordUsername,
        clientIp,
      });
      platformStatus = claimed.httpStatus;
      platformBody = claimed;
    } else if (data.action === 'confirm_otp_dm') {
      const confirmed = confirmBotOtpDm({
        requestId: data.requestId,
        taskId: data.taskId,
        success: data.success,
        errorMessage: data.errorMessage,
      });
      platformStatus = confirmed.httpStatus;
      platformBody = confirmed;
    } else if (data.action === 'report_main_guild_deleted') {
      const updated = markMainGuildDeleted(data.reason);
      const guildStatus = await resolveDiscordGuildStatus({ forceProbe: false });
      platformBody = {
        ok: true,
        errorCode: 'ZA_FAILOVER_ACTIVATED',
        message: 'Main Discord server marked deleted; Backup Server failover activated.',
        config: updated,
        guildStatus,
      };
    } else {
      const scopeId = projectFallback?.id || 'global';
      if (data.forceProbe || data.bypassCache) {
        const freshGuild = await resolveDiscordGuildStatus({
          forceProbe: Boolean(data.forceProbe),
        });
        platformBody = {
          ok: true,
          errorCode: 'ZA_OK',
          guildStatus: freshGuild,
          cache: {
            hit: false,
            bypassed: true,
            ttlSeconds: 20,
            cachedAt: new Date().toISOString(),
          },
        };
      } else {
        const snapshot = await resolveDiscordGuildStatus({ forceProbe: false });
        const cached = withBotReadCache({
          projectId: scopeId,
          cacheKey: `${scopeId}:guild_failover_status`,
          ttlMs: 20_000,
          bypassCache: data.bypassCache,
          compute: () => ({
            httpStatus: 200,
            payload: {
              ok: true,
              errorCode: 'ZA_OK',
              guildStatus: snapshot,
            },
          }),
        });
        platformStatus = cached.httpStatus;
        platformBody = {
          ...cached.payload,
          cache: {
            hit: cached.cacheHit,
            bypassed: cached.cacheBypassed,
            ttlSeconds: cached.ttlRemainingSec,
            cachedAt: cached.cachedAt,
          },
        };
        platformHeaders = {
          'X-ZeroAuth-Cache': cached.cacheHit ? 'HIT' : 'MISS',
          'X-ZeroAuth-Cache-TTL': String(cached.ttlRemainingSec),
        };
      }
    }

    recordEngineTelemetrySample({
      timestampMs: Date.now(),
      endpoint: `/api/v1/bot#${data.action}`,
      latencyMs: Math.max(1, Date.now() - startedAt),
      ok: platformStatus < 500,
      errorCode: String(platformBody.errorCode || 'ZA_OK'),
    });

    return NextResponse.json(platformBody, {
      status: platformStatus,
      headers: platformHeaders,
    });
  }

  const project = authenticateBotProject(apiKey, inlineProject);
  if (!project) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_INVALID_PROJECT_KEY',
        message: 'Project API key not recognized. Pass Authorization: Bearer za_live_...',
      },
      { status: 401 }
    );
  }

  const origin = resolvePublicOrigin(req);
  const isSandboxOwner = Boolean(inlineProject);
  let status = 200;
  let responseBody: Record<string, unknown>;
  let cacheHeaders: Record<string, string> = {};

  switch (data.action) {
    case 'status':
    case 'panel_info': {
      const authz = checkServerOwnerAuthorization({
        project,
        isSensitiveCommand: data.action === 'panel_info',
        actorDiscordId: data.actorDiscordId,
        guildId: data.guildId,
        guildOwnerId: data.guildOwnerId,
        isSandboxOwner,
      });
      if (!authz.allowed) {
        status = authz.httpStatus;
        responseBody = {
          ok: false,
          errorCode: authz.errorCode,
          message: authz.message,
        };
        break;
      }

      const cached = withBotReadCache({
        projectId: project.id,
        cacheKey: `${project.id}:status:${origin}`,
        ttlMs: 20_000,
        bypassCache: data.bypassCache,
        compute: () => ({
          httpStatus: 200,
          payload: botGetProjectStatus(project, origin),
        }),
      });
      status = cached.httpStatus;
      responseBody = {
        ...cached.payload,
        cache: {
          hit: cached.cacheHit,
          bypassed: cached.cacheBypassed,
          ttlSeconds: cached.ttlRemainingSec,
          cachedAt: cached.cachedAt,
        },
        cacheStats: getBotCacheStats(project.id),
      };
      cacheHeaders = {
        'X-ZeroAuth-Cache': cached.cacheBypassed
          ? 'BYPASS'
          : cached.cacheHit
            ? 'HIT'
            : 'MISS',
        'X-ZeroAuth-Cache-TTL': String(cached.ttlRemainingSec),
      };
      break;
    }
    case 'mint_key': {
      const authz = checkServerOwnerAuthorization({
        project,
        isSensitiveCommand: true,
        actorDiscordId: data.actorDiscordId,
        guildId: data.guildId,
        guildOwnerId: data.guildOwnerId,
        isSandboxOwner,
      });
      if (!authz.allowed) {
        status = authz.httpStatus;
        responseBody = {
          ok: false,
          errorCode: authz.errorCode,
          message: authz.message,
        };
        break;
      }

      responseBody = botMintKeys(project, {
        count: data.count,
        type: data.type,
        durationDays: data.durationDays,
        maxDevices: data.maxDevices,
        prefix: data.prefix,
        discordUserId: data.discordUserId,
        discordUsername: data.discordUsername,
      });
      break;
    }
    case 'lookup_key': {
      const isCrossUserLookup =
        Boolean(data.licenseKey && !data.discordUserId) ||
        Boolean(
          data.actorDiscordId &&
            data.discordUserId &&
            data.actorDiscordId !== data.discordUserId
        );
      const authz = checkServerOwnerAuthorization({
        project,
        isSensitiveCommand: false,
        isCrossUserAction: isCrossUserLookup,
        actorDiscordId: data.actorDiscordId,
        guildId: data.guildId,
        guildOwnerId: data.guildOwnerId,
        isSandboxOwner,
      });
      if (!authz.allowed) {
        status = authz.httpStatus;
        responseBody = {
          ok: false,
          errorCode: authz.errorCode,
          message: authz.message,
        };
        break;
      }

      if (!data.licenseKey && !data.discordUserId) {
        status = 400;
        responseBody = {
          ok: false,
          errorCode: 'ZA_BAD_REQUEST',
          message: 'Provide either licenseKey or discordUserId to look up.',
        };
      } else {
        const keyTarget = data.discordUserId
          ? `user:${data.discordUserId}`
          : `key:${(data.licenseKey || '').trim().toUpperCase()}`;
        const cached = withBotReadCache({
          projectId: project.id,
          cacheKey: `${project.id}:lookup:${keyTarget}`,
          ttlMs: 30_000,
          bypassCache: data.bypassCache,
          compute: () => {
            const res = botLookupKey(project, {
              licenseKey: data.licenseKey,
              discordUserId: data.discordUserId,
            });
            return { httpStatus: res.httpStatus, payload: res };
          },
        });
        status = cached.httpStatus;
        responseBody = {
          ...cached.payload,
          cache: {
            hit: cached.cacheHit,
            bypassed: cached.cacheBypassed,
            ttlSeconds: cached.ttlRemainingSec,
            cachedAt: cached.cachedAt,
          },
        };
        cacheHeaders = {
          'X-ZeroAuth-Cache': cached.cacheBypassed
            ? 'BYPASS'
            : cached.cacheHit
              ? 'HIT'
              : 'MISS',
          'X-ZeroAuth-Cache-TTL': String(cached.ttlRemainingSec),
        };
      }
      break;
    }
    case 'link_discord': {
      const authz = checkServerOwnerAuthorization({
        project,
        isSensitiveCommand: false,
        isCrossUserAction:
          Boolean(data.actorDiscordId && data.actorDiscordId !== data.discordUserId),
        actorDiscordId: data.actorDiscordId,
        guildId: data.guildId,
        guildOwnerId: data.guildOwnerId,
        isSandboxOwner,
      });
      if (!authz.allowed) {
        status = authz.httpStatus;
        responseBody = {
          ok: false,
          errorCode: authz.errorCode,
          message: authz.message,
        };
        break;
      }

      const res = botLinkDiscordUser(project, {
        licenseKey: data.licenseKey,
        discordUserId: data.discordUserId,
        discordUsername: data.discordUsername,
      });
      status = res.httpStatus;
      responseBody = res;
      break;
    }
    case 'reset_hwid': {
      const isCrossUserReset =
        Boolean(data.licenseKey && !data.discordUserId) ||
        Boolean(
          data.actorDiscordId &&
            data.discordUserId &&
            data.actorDiscordId !== data.discordUserId
        );
      const authz = checkServerOwnerAuthorization({
        project,
        isSensitiveCommand: Boolean(data.bypassCooldown),
        isCrossUserAction: isCrossUserReset,
        actorDiscordId: data.actorDiscordId,
        guildId: data.guildId,
        guildOwnerId: data.guildOwnerId,
        isSandboxOwner,
      });
      if (!authz.allowed) {
        status = authz.httpStatus;
        responseBody = {
          ok: false,
          errorCode: authz.errorCode,
          message: authz.message,
        };
        break;
      }

      if (!data.licenseKey && !data.discordUserId) {
        status = 400;
        responseBody = {
          ok: false,
          errorCode: 'ZA_BAD_REQUEST',
          message: 'Provide either licenseKey or discordUserId to reset HWID.',
        };
      } else {
        const res = botResetHwid(project, {
          licenseKey: data.licenseKey,
          discordUserId: data.discordUserId,
          bypassCooldown: data.bypassCooldown,
        });
        status = res.httpStatus;
        responseBody = res;
      }
      break;
    }
    case 'revoke_key': {
      const authz = checkServerOwnerAuthorization({
        project,
        isSensitiveCommand: true,
        actorDiscordId: data.actorDiscordId,
        guildId: data.guildId,
        guildOwnerId: data.guildOwnerId,
        isSandboxOwner,
      });
      if (!authz.allowed) {
        status = authz.httpStatus;
        responseBody = {
          ok: false,
          errorCode: authz.errorCode,
          message: authz.message,
        };
        break;
      }

      const res = botRevokeKey(project, data.licenseKey);
      status = res.httpStatus;
      responseBody = res;
      break;
    }
    case 'get_loader': {
      const authz = checkServerOwnerAuthorization({
        project,
        isSensitiveCommand: false,
        isCrossUserAction:
          Boolean(
            data.actorDiscordId &&
              data.discordUserId &&
              data.actorDiscordId !== data.discordUserId
          ),
        actorDiscordId: data.actorDiscordId,
        guildId: data.guildId,
        guildOwnerId: data.guildOwnerId,
        isSandboxOwner,
      });
      if (!authz.allowed) {
        status = authz.httpStatus;
        responseBody = {
          ok: false,
          errorCode: authz.errorCode,
          message: authz.message,
        };
        break;
      }

      const target = data.discordUserId
        ? `user:${data.discordUserId}`
        : data.licenseKey
          ? `key:${data.licenseKey.trim().toUpperCase()}`
          : 'anon';
      const cached = withBotReadCache({
        projectId: project.id,
        cacheKey: `${project.id}:loader:${origin}:${data.scriptId || 'default'}:${target}`,
        ttlMs: 30_000,
        bypassCache: data.bypassCache,
        compute: () => {
          const res = botGetLoader(project, {
            origin,
            scriptId: data.scriptId,
            licenseKey: data.licenseKey,
            discordUserId: data.discordUserId,
          });
          return { httpStatus: res.httpStatus, payload: res };
        },
      });
      status = cached.httpStatus;
      responseBody = {
        ...cached.payload,
        cache: {
          hit: cached.cacheHit,
          bypassed: cached.cacheBypassed,
          ttlSeconds: cached.ttlRemainingSec,
          cachedAt: cached.cachedAt,
        },
      };
      cacheHeaders = {
        'X-ZeroAuth-Cache': cached.cacheBypassed
          ? 'BYPASS'
          : cached.cacheHit
            ? 'HIT'
            : 'MISS',
        'X-ZeroAuth-Cache-TTL': String(cached.ttlRemainingSec),
      };
      break;
    }
  }

  recordEngineTelemetrySample({
    timestampMs: Date.now(),
    endpoint: `/api/v1/bot#${data.action}`,
    latencyMs: Math.max(1, Date.now() - startedAt),
    ok: status < 500,
    errorCode: String(responseBody.errorCode || 'ZA_OK'),
  });

  return NextResponse.json(responseBody, { status, headers: cacheHeaders });
}
