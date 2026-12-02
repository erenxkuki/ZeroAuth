import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import firebaseConfig from '@/firebase-applet-config.json';
import { enforceV1ApiShield } from '@/lib/api-shield';
import { verifyFirebaseBearerToken } from '@/lib/firebase-token';
import { isCallerAdmin } from '@/lib/caller-auth';
import {
  getDiscordAttachStatus,
  initDiscordBotAttach,
  requestDiscordAccountOtp,
  resolveDiscordGuildStatus,
  syncDiscordServerConfig,
  verifyDiscordAccountOtp,
} from '@/lib/discord-onboarding';
import type { DiscordServerConfigRecord } from '@/lib/plans';

const DISCORD_SNOWFLAKE_RE = /^[0-9]{17,21}$/;

const onboardingActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('init_bot_attach'),
    regenerate: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('attach_status'),
    forceProbe: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('request_otp'),
    discordUserId: z.string().regex(DISCORD_SNOWFLAKE_RE),
    discordUsername: z.string().max(64).optional(),
  }),
  z.object({
    action: z.literal('verify_otp'),
    discordUserId: z.string().regex(DISCORD_SNOWFLAKE_RE).optional(),
    otpCode: z.string().regex(/^[0-9]{6}$/),
  }),
  z.object({
    action: z.literal('sync_server_config'),
    config: z.object({
      mainGuildId: z.string().max(24).refine((v) => v === '' || DISCORD_SNOWFLAKE_RE.test(v)),
      mainGuildName: z.string().min(1).max(80),
      mainInviteUrl: z.string().max(200),
      mainGuildStatus: z.enum(['active', 'deleted', 'degraded']),
      backupGuildId: z.string().max(24).refine((v) => v === '' || DISCORD_SNOWFLAKE_RE.test(v)),
      backupGuildName: z.string().min(1).max(80),
      backupInviteUrl: z.string().max(200),
      autoFailoverEnabled: z.boolean(),
      botUsername: z.string().min(1).max(64),
    }),
  }),
]);

function extractClientIp(req: NextRequest): string {
  const xff = req.headers.get('x-forwarded-for') || '';
  return xff.split(',')[0]?.trim() || req.headers.get('x-real-ip')?.trim() || '127.0.0.1';
}

function extractRawBearerToken(req: NextRequest): string | null {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  return auth.slice('Bearer '.length).trim() || null;
}

async function hydrateConfigFromFirestoreIfAvailable(rawToken: string) {
  try {
    const dbId = encodeURIComponent(firebaseConfig.firestoreDatabaseId || '(default)');
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${dbId}/documents/discord_config/global`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${rawToken}` },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return;
    const docJson = (await res.json()) as {
      fields?: Record<string, { stringValue?: string; booleanValue?: boolean }>;
    };
    const f = docJson.fields;
    if (!f) return;
    const partial: Partial<DiscordServerConfigRecord> = {
      mainGuildId: f.mainGuildId?.stringValue ?? undefined,
      mainGuildName: f.mainGuildName?.stringValue ?? undefined,
      mainInviteUrl: f.mainInviteUrl?.stringValue ?? undefined,
      mainGuildStatus:
        f.mainGuildStatus?.stringValue === 'deleted' ||
        f.mainGuildStatus?.stringValue === 'degraded' ||
        f.mainGuildStatus?.stringValue === 'active'
          ? f.mainGuildStatus.stringValue
          : undefined,
      backupGuildId: f.backupGuildId?.stringValue ?? undefined,
      backupGuildName: f.backupGuildName?.stringValue ?? undefined,
      backupInviteUrl: f.backupInviteUrl?.stringValue ?? undefined,
      autoFailoverEnabled:
        typeof f.autoFailoverEnabled?.booleanValue === 'boolean'
          ? f.autoFailoverEnabled.booleanValue
          : undefined,
      botUsername: f.botUsername?.stringValue ?? undefined,
    };
    syncDiscordServerConfig(partial);
  } catch {
    // Keep existing in-memory or env config
  }
}

export async function GET(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'discord-onboarding-get',
    limitPerMinute: 60,
    allowSameOriginBrowser: true,
    allowSandboxBearerBypass: true,
  });
  if (blocked) return blocked;

  const rawToken = extractRawBearerToken(req);
  const caller = await verifyFirebaseBearerToken(req.headers.get('authorization'));
  if (!caller || !rawToken) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_UNAUTHORIZED',
        message: 'Sign in with Google to inspect Discord onboarding status.',
      },
      { status: 401 }
    );
  }

  await hydrateConfigFromFirestoreIfAvailable(rawToken);
  const forceProbe = req.nextUrl.searchParams.get('probe') === 'true';
  const attachState = await getDiscordAttachStatus({ uid: caller.uid, forceProbe });

  return NextResponse.json({
    ok: true,
    errorCode: 'ZA_OK',
    guildStatus: attachState.guildStatus,
    attachState,
  });
}

export async function POST(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'discord-onboarding-post',
    limitPerMinute: 60,
    allowSameOriginBrowser: true,
    allowSandboxBearerBypass: true,
  });
  if (blocked) return blocked;

  const rawToken = extractRawBearerToken(req);
  const caller = await verifyFirebaseBearerToken(req.headers.get('authorization'));
  if (!caller || !rawToken) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_UNAUTHORIZED',
        message: 'Sign in with Google to link your Discord account.',
      },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_BAD_REQUEST',
        message: 'Invalid JSON request body.',
      },
      { status: 400 }
    );
  }

  const parsed = onboardingActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_BAD_REQUEST',
        message: 'Check your 6-digit OTP format.',
      },
      { status: 400 }
    );
  }

  const clientIp = extractClientIp(req);
  const data = parsed.data;

  switch (data.action) {
    case 'init_bot_attach': {
      await hydrateConfigFromFirestoreIfAvailable(rawToken);
      const res = await initDiscordBotAttach({
        uid: caller.uid,
        email: caller.email,
        displayName: caller.email.split('@')[0] || 'Developer',
        clientIp,
        regenerate: data.regenerate,
      });
      return NextResponse.json(res, { status: res.httpStatus });
    }

    case 'attach_status': {
      await hydrateConfigFromFirestoreIfAvailable(rawToken);
      const attachState = await getDiscordAttachStatus({
        uid: caller.uid,
        forceProbe: data.forceProbe,
      });
      return NextResponse.json({
        ok: true,
        errorCode: 'ZA_OK',
        guildStatus: attachState.guildStatus,
        attachState,
      });
    }

    case 'request_otp': {
      await hydrateConfigFromFirestoreIfAvailable(rawToken);
      const res = await requestDiscordAccountOtp({
        uid: caller.uid,
        email: caller.email,
        displayName: caller.email.split('@')[0] || 'Developer',
        discordUserId: data.discordUserId,
        discordUsername: data.discordUsername,
        clientIp,
      });
      return NextResponse.json(res, { status: res.httpStatus });
    }

    case 'verify_otp': {
      await hydrateConfigFromFirestoreIfAvailable(rawToken);
      const res = await verifyDiscordAccountOtp({
        uid: caller.uid,
        discordUserId: data.discordUserId,
        otpCode: data.otpCode,
        clientIp,
      });
      return NextResponse.json(res, { status: res.httpStatus });
    }

    case 'sync_server_config': {
      const adminOk = await isCallerAdmin({
        uid: caller.uid,
        email: caller.email,
        emailVerified: caller.emailVerified,
        provider: 'firebase',
        rawFirebaseToken: rawToken,
      });
      if (!adminOk) {
        return NextResponse.json(
          {
            ok: false,
            errorCode: 'ZA_FORBIDDEN',
            message: 'Admin privileges required to update Discord failover config.',
          },
          { status: 403 }
        );
      }

      const synced = syncDiscordServerConfig({
        ...data.config,
        updatedBy: caller.uid,
      });
      const guildStatus = await resolveDiscordGuildStatus({ forceProbe: true });
      return NextResponse.json({
        ok: true,
        errorCode: 'ZA_OK',
        message: 'Discord Main & Backup server failover settings synced.',
        config: synced,
        guildStatus,
      });
    }
  }
}
