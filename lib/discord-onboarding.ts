import {
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import {
  DEFAULT_DISCORD_SERVER_CONFIG,
  ZEROAUTH_DISCORD_BOT_USER_INSTALL_URL,
  type DiscordServerConfigRecord,
} from '@/lib/plans';
import { checkSlidingRateLimit } from '@/lib/verification-engine';

const DISCORD_API_BASE = 'https://discord.com/api/v10';
const DISCORD_SNOWFLAKE_RE = /^[0-9]{17,21}$/;
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const GUILD_HEALTH_CACHE_TTL_MS = 30_000;

export interface PendingDiscordOtpRecord {
  requestId: string;
  uid: string;
  emailPreview: string;
  displayName: string;
  discordUserId: string;
  discordUsername: string;
  otpHmac: string;
  /** Cleared immediately once picked up & dispatched by Discord bot DM */
  plaintextOtpForBot: string | null;
  dmStatus: 'pending_bot' | 'sent_by_direct_token' | 'sent_by_bot' | 'dm_failed';
  dmError?: string;
  attempts: number;
  createdAtMs: number;
  expiresAtMs: number;
}

const PAIR_CODE_TTL_MS = 15 * 60 * 1000;
const PAIR_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface PendingBotAttachRecord {
  pairCode: string;
  uid: string;
  emailPreview: string;
  displayName: string;
  status: 'waiting_bot' | 'otp_dispatched';
  discordUserId?: string;
  discordUsername?: string;
  deliveryMode?: 'direct_dm_sent' | 'queued_for_bot_dm' | 'dm_blocked_queued_for_bot';
  requestId?: string;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface PendingServerJoinTask {
  taskId: string;
  uid: string;
  discordUserId: string;
  discordUsername: string;
  targetSlot: 'main' | 'backup';
  guildId: string;
  inviteUrl: string;
  createdAtMs: number;
  completed: boolean;
}

export interface ResolvedGuildStatus {
  activeSlot: 'main' | 'backup';
  isFailover: boolean;
  failoverReason: string | null;
  mainGuildId: string;
  mainGuildName: string;
  mainInviteUrl: string;
  mainGuildStatus: 'active' | 'deleted' | 'degraded';
  backupGuildId: string;
  backupGuildName: string;
  backupInviteUrl: string;
  activeGuildId: string;
  activeGuildName: string;
  activeInviteUrl: string;
  autoFailoverEnabled: boolean;
  botUsername: string;
  directBotConfigured: boolean;
  checkedAt: string;
}

interface DiscordOnboardingStore {
  hmacKey: string;
  serverConfig: DiscordServerConfigRecord;
  pendingOtpsByUid: Map<string, PendingDiscordOtpRecord>;
  pendingBotAttachesByUid: Map<string, PendingBotAttachRecord>;
  pendingBotAttachesByCode: Map<string, PendingBotAttachRecord>;
  pendingJoinTasks: Map<string, PendingServerJoinTask>;
  lastHealthCheckAtMs: number;
  lastObservedMainStatus: 'active' | 'deleted' | 'degraded';
  lastFailoverReason: string | null;
}

declare global {
  var _zeroAuthDiscordOnboarding: DiscordOnboardingStore | undefined;
}

function getEnvDefaultServerConfig(): DiscordServerConfigRecord {
  return {
    ...DEFAULT_DISCORD_SERVER_CONFIG,
    mainGuildId: (process.env.DISCORD_MAIN_GUILD_ID || '').trim(),
    mainInviteUrl: (process.env.DISCORD_MAIN_INVITE_URL || '').trim(),
    backupGuildId: (process.env.DISCORD_BACKUP_GUILD_ID || '').trim(),
    backupInviteUrl: (process.env.DISCORD_BACKUP_INVITE_URL || '').trim(),
  };
}

function getStore(): DiscordOnboardingStore {
  if (!globalThis._zeroAuthDiscordOnboarding) {
    globalThis._zeroAuthDiscordOnboarding = {
      hmacKey:
        (process.env.DISCORD_BOT_API_SECRET || '').trim() ||
        randomBytes(32).toString('hex'),
      serverConfig: getEnvDefaultServerConfig(),
      pendingOtpsByUid: new Map(),
      pendingBotAttachesByUid: new Map(),
      pendingBotAttachesByCode: new Map(),
      pendingJoinTasks: new Map(),
      lastHealthCheckAtMs: 0,
      lastObservedMainStatus: 'active',
      lastFailoverReason: null,
    };
  }
  if (!globalThis._zeroAuthDiscordOnboarding.pendingBotAttachesByUid) {
    globalThis._zeroAuthDiscordOnboarding.pendingBotAttachesByUid = new Map();
  }
  if (!globalThis._zeroAuthDiscordOnboarding.pendingBotAttachesByCode) {
    globalThis._zeroAuthDiscordOnboarding.pendingBotAttachesByCode = new Map();
  }
  return globalThis._zeroAuthDiscordOnboarding;
}

function computeOtpHmac(uid: string, discordUserId: string, otp: string): string {
  const store = getStore();
  return createHmac('sha256', store.hmacKey)
    .update(`${uid}:${discordUserId}:${otp}`)
    .digest('hex');
}

function maskEmail(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  if (local.length <= 2) return `${local[0] || '*'}*@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}

function maskDiscordId(id: string): string {
  if (id.length <= 8) return id;
  return `${id.slice(0, 4)}...${id.slice(-4)}`;
}

function sanitizeInviteUrl(raw: string): string {
  const trimmed = (raw || '').trim().slice(0, 200);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (
      parsed.protocol === 'https:' &&
      (host === 'discord.gg' ||
        host === 'discord.com' ||
        host === 'www.discord.com' ||
        host === 'discordapp.com')
    ) {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function cleanupExpiredRecords() {
  const store = getStore();
  const now = Date.now();
  for (const [uid, rec] of store.pendingOtpsByUid.entries()) {
    if (rec.expiresAtMs <= now) {
      store.pendingOtpsByUid.delete(uid);
    }
  }
  for (const [uid, rec] of store.pendingBotAttachesByUid.entries()) {
    if (rec.expiresAtMs <= now) {
      store.pendingBotAttachesByUid.delete(uid);
      store.pendingBotAttachesByCode.delete(rec.pairCode);
    }
  }
  for (const [code, rec] of store.pendingBotAttachesByCode.entries()) {
    if (rec.expiresAtMs <= now) {
      store.pendingBotAttachesByCode.delete(code);
    }
  }
  for (const [taskId, task] of store.pendingJoinTasks.entries()) {
    if (now - task.createdAtMs > 60 * 60 * 1000) {
      store.pendingJoinTasks.delete(taskId);
    }
  }
}

export function syncDiscordServerConfig(
  incoming: Partial<DiscordServerConfigRecord>
): DiscordServerConfigRecord {
  const store = getStore();
  const next: DiscordServerConfigRecord = {
    mainGuildId:
      typeof incoming.mainGuildId === 'string' &&
      (incoming.mainGuildId === '' || DISCORD_SNOWFLAKE_RE.test(incoming.mainGuildId.trim()))
        ? incoming.mainGuildId.trim()
        : store.serverConfig.mainGuildId,
    mainGuildName:
      typeof incoming.mainGuildName === 'string' && incoming.mainGuildName.trim()
        ? incoming.mainGuildName.trim().slice(0, 80)
        : store.serverConfig.mainGuildName,
    mainInviteUrl:
      typeof incoming.mainInviteUrl === 'string'
        ? incoming.mainInviteUrl.trim() === ''
          ? ''
          : sanitizeInviteUrl(incoming.mainInviteUrl) || store.serverConfig.mainInviteUrl
        : store.serverConfig.mainInviteUrl,
    mainGuildStatus:
      incoming.mainGuildStatus === 'active' ||
      incoming.mainGuildStatus === 'deleted' ||
      incoming.mainGuildStatus === 'degraded'
        ? incoming.mainGuildStatus
        : store.serverConfig.mainGuildStatus,
    backupGuildId:
      typeof incoming.backupGuildId === 'string' &&
      (incoming.backupGuildId === '' ||
        DISCORD_SNOWFLAKE_RE.test(incoming.backupGuildId.trim()))
        ? incoming.backupGuildId.trim()
        : store.serverConfig.backupGuildId,
    backupGuildName:
      typeof incoming.backupGuildName === 'string' && incoming.backupGuildName.trim()
        ? incoming.backupGuildName.trim().slice(0, 80)
        : store.serverConfig.backupGuildName,
    backupInviteUrl:
      typeof incoming.backupInviteUrl === 'string'
        ? incoming.backupInviteUrl.trim() === ''
          ? ''
          : sanitizeInviteUrl(incoming.backupInviteUrl) || store.serverConfig.backupInviteUrl
        : store.serverConfig.backupInviteUrl,
    autoFailoverEnabled:
      typeof incoming.autoFailoverEnabled === 'boolean'
        ? incoming.autoFailoverEnabled
        : store.serverConfig.autoFailoverEnabled,
    botUsername:
      typeof incoming.botUsername === 'string' && incoming.botUsername.trim()
        ? incoming.botUsername.trim().slice(0, 64)
        : store.serverConfig.botUsername,
    updatedBy: incoming.updatedBy || store.serverConfig.updatedBy,
  };

  store.serverConfig = next;
  store.lastHealthCheckAtMs = 0;
  if (next.mainGuildStatus === 'deleted') {
    store.lastObservedMainStatus = 'deleted';
    store.lastFailoverReason = 'Main Discord server marked deleted; Backup Server active.';
  } else if (next.mainGuildStatus === 'active') {
    store.lastObservedMainStatus = 'active';
    store.lastFailoverReason = null;
  }
  return next;
}

export async function resolveDiscordGuildStatus(opts?: {
  forceProbe?: boolean;
}): Promise<ResolvedGuildStatus> {
  const store = getStore();
  const cfg = store.serverConfig;
  const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();
  const now = Date.now();

  let observedStatus: 'active' | 'deleted' | 'degraded' = cfg.mainGuildStatus;
  let failoverReason = store.lastFailoverReason;

  // Live Discord REST probe if DISCORD_BOT_TOKEN + mainGuildId exist and cache is stale
  if (
    botToken &&
    cfg.mainGuildId &&
    DISCORD_SNOWFLAKE_RE.test(cfg.mainGuildId) &&
    cfg.mainGuildStatus !== 'deleted' &&
    (opts?.forceProbe || now - store.lastHealthCheckAtMs > GUILD_HEALTH_CACHE_TTL_MS)
  ) {
    store.lastHealthCheckAtMs = now;
    try {
      const res = await fetch(`${DISCORD_API_BASE}/guilds/${cfg.mainGuildId}`, {
        method: 'GET',
        headers: {
          Authorization: `Bot ${botToken}`,
          'User-Agent': 'ZeroAuth-Discord-Monitor/2.0',
        },
        signal: AbortSignal.timeout(4500),
      });

      if (res.ok) {
        observedStatus = 'active';
        failoverReason = null;
      } else {
        const body = (await res.json().catch(() => ({}))) as { code?: number };
        if (res.status === 404 || body.code === 10004) {
          observedStatus = 'deleted';
          failoverReason =
            'Main Discord server returned Unknown Guild (deleted or bot removed). Auto-failed over to Backup Server.';
        } else if (res.status === 403) {
          observedStatus = 'deleted';
          failoverReason =
            'Main Discord server inaccessible (403 Missing Access). Auto-failed over to Backup Server.';
        } else {
          observedStatus = 'degraded';
          failoverReason = `Main Discord server returned HTTP ${res.status}.`;
        }
      }
      store.lastObservedMainStatus = observedStatus;
      store.lastFailoverReason = failoverReason;
    } catch {
      // Preserve last status if transient network timeout occurs
      observedStatus = store.lastObservedMainStatus;
    }
  }

  const mainUnavailable =
    observedStatus === 'deleted' ||
    (!cfg.mainGuildId && !cfg.mainInviteUrl && Boolean(cfg.backupGuildId || cfg.backupInviteUrl));

  const useBackup =
    cfg.autoFailoverEnabled &&
    mainUnavailable &&
    Boolean(cfg.backupGuildId || cfg.backupInviteUrl);

  const activeSlot: 'main' | 'backup' = useBackup ? 'backup' : 'main';

  return {
    activeSlot,
    isFailover: useBackup,
    failoverReason: useBackup
      ? failoverReason || 'Main server unavailable; users routed to Backup Server.'
      : failoverReason,
    mainGuildId: cfg.mainGuildId,
    mainGuildName: cfg.mainGuildName,
    mainInviteUrl: cfg.mainInviteUrl,
    mainGuildStatus: observedStatus,
    backupGuildId: cfg.backupGuildId,
    backupGuildName: cfg.backupGuildName,
    backupInviteUrl: cfg.backupInviteUrl,
    activeGuildId: useBackup ? cfg.backupGuildId : cfg.mainGuildId,
    activeGuildName: useBackup ? cfg.backupGuildName : cfg.mainGuildName,
    activeInviteUrl: useBackup ? cfg.backupInviteUrl : cfg.mainInviteUrl,
    autoFailoverEnabled: cfg.autoFailoverEnabled,
    botUsername: cfg.botUsername,
    directBotConfigured: Boolean(botToken),
    checkedAt: new Date(now).toISOString(),
  };
}

export function markMainGuildDeleted(reason?: string): DiscordServerConfigRecord {
  const store = getStore();
  store.serverConfig.mainGuildStatus = 'deleted';
  store.lastObservedMainStatus = 'deleted';
  store.lastFailoverReason =
    reason?.trim().slice(0, 180) ||
    'Main Discord server deleted event reported by Discord bot. Backup Server is now primary.';
  store.lastHealthCheckAtMs = Date.now();
  return store.serverConfig;
}

async function sendDirectDiscordDm(params: {
  discordUserId: string;
  content: string;
}): Promise<{ ok: boolean; error?: string }> {
  const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();
  if (!botToken) {
    return { ok: false, error: 'DISCORD_BOT_TOKEN_NOT_SET' };
  }
  if (!DISCORD_SNOWFLAKE_RE.test(params.discordUserId)) {
    return { ok: false, error: 'INVALID_DISCORD_USER_ID' };
  }

  try {
    const channelRes = await fetch(`${DISCORD_API_BASE}/users/@me/channels`, {
      method: 'POST',
      headers: {
        Authorization: `Bot ${botToken}`,
        'Content-Type': 'application/json',
        'User-Agent': 'ZeroAuth-Discord-Bot/2.0',
      },
      body: JSON.stringify({ recipient_id: params.discordUserId }),
      signal: AbortSignal.timeout(5000),
    });

    if (!channelRes.ok) {
      const errBody = (await channelRes.json().catch(() => ({}))) as {
        message?: string;
        code?: number;
      };
      return {
        ok: false,
        error: errBody.message || `Discord DM channel failed (HTTP ${channelRes.status})`,
      };
    }

    const dmChannel = (await channelRes.json()) as { id?: string };
    if (!dmChannel.id) {
      return { ok: false, error: 'Missing DM channel ID from Discord.' };
    }

    const msgRes = await fetch(
      `${DISCORD_API_BASE}/channels/${dmChannel.id}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json',
          'User-Agent': 'ZeroAuth-Discord-Bot/2.0',
        },
        body: JSON.stringify({ content: params.content }),
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!msgRes.ok) {
      const errBody = (await msgRes.json().catch(() => ({}))) as {
        message?: string;
        code?: number;
      };
      return {
        ok: false,
        error:
          errBody.code === 50007
            ? 'Cannot send DM to this user (DMs disabled or bot shares no server with user).'
            : errBody.message || `Discord DM message failed (HTTP ${msgRes.status})`,
      };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Discord API request timed out.',
    };
  }
}

export async function requestDiscordAccountOtp(params: {
  uid: string;
  email: string;
  displayName: string;
  discordUserId: string;
  discordUsername?: string;
  clientIp: string;
}): Promise<{
  httpStatus: number;
  ok: boolean;
  errorCode: string;
  message: string;
  deliveryMode?: 'direct_dm_sent' | 'queued_for_bot_dm' | 'dm_blocked_queued_for_bot';
  requestId?: string;
  maskedDiscordId?: string;
  expiresAt?: string;
  guildStatus?: ResolvedGuildStatus;
}> {
  cleanupExpiredRecords();

  const discordUserId = params.discordUserId.trim();
  const discordUsername = (params.discordUsername || '').trim().slice(0, 64);

  if (!DISCORD_SNOWFLAKE_RE.test(discordUserId)) {
    return {
      httpStatus: 400,
      ok: false,
      errorCode: 'ZA_INVALID_DISCORD_ID',
      message:
        'Enter a valid 17–21 digit Discord User ID (Developer Mode -> Copy User ID).',
    };
  }

  const rate = checkSlidingRateLimit(
    `discord_otp_req:${params.uid}:${params.clientIp}`,
    5
  );
  if (!rate.allowed) {
    return {
      httpStatus: 429,
      ok: false,
      errorCode: 'ZA_RATE_LIMITED',
      message: `Too many OTP requests. Retry in ${rate.resetInSec}s.`,
    };
  }

  const otpCode = String(randomInt(100_000, 1_000_000));
  const now = Date.now();
  const expiresAtMs = now + OTP_TTL_MS;
  const requestId = `dotp_${randomBytes(8).toString('hex')}`;
  const otpHmac = computeOtpHmac(params.uid, discordUserId, otpCode);
  const guildStatus = await resolveDiscordGuildStatus();

  const emailPreview = params.email.includes('***')
    ? params.email
    : maskEmail(params.email);

  const dmContent = [
    `**ZeroAuth Account Verification OTP**`,
    `Your verification code for Google account **${emailPreview}** is:`,
    `\`\`\`\n${otpCode}\n\`\`\``,
    `This code expires in **10 minutes**. Never share this OTP with anyone.`,
    guildStatus.activeInviteUrl
      ? `Target Discord Server (**${guildStatus.activeGuildName}**${guildStatus.isFailover ? ' · Backup Failover' : ''}): ${guildStatus.activeInviteUrl}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  let dmStatus: PendingDiscordOtpRecord['dmStatus'] = 'pending_bot';
  let dmError: string | undefined;
  let deliveryMode: 'direct_dm_sent' | 'queued_for_bot_dm' | 'dm_blocked_queued_for_bot' =
    'queued_for_bot_dm';
  let plaintextOtpForBot: string | null = otpCode;

  if (process.env.DISCORD_BOT_TOKEN?.trim()) {
    const dmRes = await sendDirectDiscordDm({ discordUserId, content: dmContent });
    if (dmRes.ok) {
      dmStatus = 'sent_by_direct_token';
      deliveryMode = 'direct_dm_sent';
      plaintextOtpForBot = null; // Already delivered via Discord REST API
    } else {
      dmStatus = 'pending_bot';
      dmError = dmRes.error;
      deliveryMode = 'dm_blocked_queued_for_bot';
    }
  }

  const store = getStore();
  store.pendingOtpsByUid.set(params.uid, {
    requestId,
    uid: params.uid,
    emailPreview,
    displayName: params.displayName.slice(0, 64),
    discordUserId,
    discordUsername,
    otpHmac,
    plaintextOtpForBot,
    dmStatus,
    dmError,
    attempts: 0,
    createdAtMs: now,
    expiresAtMs,
  });

  const message =
    deliveryMode === 'direct_dm_sent'
      ? `A 6-digit OTP was sent to Discord user ${maskDiscordId(discordUserId)} via bot DM.`
      : deliveryMode === 'dm_blocked_queued_for_bot'
        ? `Direct DM delivery hit a Discord restriction (${dmError || 'check DM privacy'}). Your OTP is queued for your active Discord bot relay.`
        : `6-digit OTP queued for your ZeroAuth Discord Bot to DM user ${maskDiscordId(discordUserId)}.`;

  return {
    httpStatus: 200,
    ok: true,
    errorCode: 'ZA_OTP_ISSUED',
    message,
    deliveryMode,
    requestId,
    maskedDiscordId: maskDiscordId(discordUserId),
    expiresAt: new Date(expiresAtMs).toISOString(),
    guildStatus,
  };
}

export async function verifyDiscordAccountOtp(params: {
  uid: string;
  discordUserId?: string;
  otpCode: string;
  clientIp: string;
}): Promise<{
  httpStatus: number;
  ok: boolean;
  errorCode: string;
  message: string;
  verifiedDiscord?: {
    discordUserId: string;
    discordUsername: string;
    discordJoinedServer: 'main' | 'backup';
    discordLinkedAt: string;
    activeGuildId: string;
    activeGuildName: string;
    activeInviteUrl: string;
    isFailover: boolean;
    welcomeDmSent: boolean;
  };
}> {
  cleanupExpiredRecords();

  const providedDiscordUserId = (params.discordUserId || '').trim();
  const cleanOtp = params.otpCode.trim();

  if (providedDiscordUserId && !DISCORD_SNOWFLAKE_RE.test(providedDiscordUserId)) {
    return {
      httpStatus: 400,
      ok: false,
      errorCode: 'ZA_INVALID_DISCORD_ID',
      message: 'Invalid Discord User ID format.',
    };
  }
  if (!/^[0-9]{6}$/.test(cleanOtp)) {
    return {
      httpStatus: 400,
      ok: false,
      errorCode: 'ZA_INVALID_OTP_FORMAT',
      message: 'Enter the 6-digit numeric OTP sent to your Discord DM.',
    };
  }

  const rate = checkSlidingRateLimit(
    `discord_otp_verify:${params.uid}:${params.clientIp}`,
    10
  );
  if (!rate.allowed) {
    return {
      httpStatus: 429,
      ok: false,
      errorCode: 'ZA_RATE_LIMITED',
      message: `Too many verification attempts. Retry in ${rate.resetInSec}s.`,
    };
  }

  const store = getStore();
  const pending = store.pendingOtpsByUid.get(params.uid);
  if (!pending) {
    return {
      httpStatus: 404,
      ok: false,
      errorCode: 'ZA_OTP_NOT_FOUND',
      message: 'No active OTP challenge found or OTP expired. Attach our bot first to receive your OTP.',
    };
  }

  const discordUserId = providedDiscordUserId || pending.discordUserId;
  if (!DISCORD_SNOWFLAKE_RE.test(discordUserId) || pending.discordUserId !== discordUserId) {
    return {
      httpStatus: 400,
      ok: false,
      errorCode: 'ZA_DISCORD_ID_MISMATCH',
      message: 'Paired Discord account does not match the active OTP request.',
    };
  }

  if (pending.attempts >= MAX_OTP_ATTEMPTS) {
    store.pendingOtpsByUid.delete(params.uid);
    return {
      httpStatus: 429,
      ok: false,
      errorCode: 'ZA_OTP_MAX_ATTEMPTS',
      message: 'Maximum OTP verification attempts reached. Request a new OTP code.',
    };
  }

  pending.attempts += 1;

  const providedHmac = computeOtpHmac(params.uid, discordUserId, cleanOtp);
  const a = Buffer.from(providedHmac, 'hex');
  const b = Buffer.from(pending.otpHmac, 'hex');
  const valid = a.length === b.length && timingSafeEqual(a, b);

  if (!valid) {
    const remaining = Math.max(0, MAX_OTP_ATTEMPTS - pending.attempts);
    return {
      httpStatus: 403,
      ok: false,
      errorCode: 'ZA_OTP_MISMATCH',
      message: `Incorrect OTP code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
    };
  }

  store.pendingOtpsByUid.delete(params.uid);
  const existingAttach = store.pendingBotAttachesByUid.get(params.uid);
  if (existingAttach) {
    store.pendingBotAttachesByUid.delete(params.uid);
    store.pendingBotAttachesByCode.delete(existingAttach.pairCode);
  }
  const guildStatus = await resolveDiscordGuildStatus({ forceProbe: true });
  const joinedSlot = guildStatus.activeSlot;
  const linkedAt = new Date().toISOString();

  // Queue server join/invite notification for external Discord bot too
  const taskId = `djoin_${randomBytes(6).toString('hex')}`;
  store.pendingJoinTasks.set(taskId, {
    taskId,
    uid: params.uid,
    discordUserId,
    discordUsername: pending.discordUsername,
    targetSlot: joinedSlot,
    guildId: guildStatus.activeGuildId,
    inviteUrl: guildStatus.activeInviteUrl,
    createdAtMs: Date.now(),
    completed: false,
  });

  // Send welcome + active server invite DM if direct bot token exists
  let welcomeDmSent = false;
  if (process.env.DISCORD_BOT_TOKEN?.trim()) {
    const welcomeLines = [
      `**ZeroAuth Discord Verification Complete**`,
      `Your Google console account (**${pending.emailPreview}**) is now linked to Discord ID \`${discordUserId}\`.`,
      guildStatus.isFailover
        ? `Notice: Main server was unreachable/deleted — automatically switched to **Backup Server (${guildStatus.activeGuildName})**.`
        : `Assigned Community Server: **${guildStatus.activeGuildName}**`,
      guildStatus.activeInviteUrl
        ? `Join our Discord server here: ${guildStatus.activeInviteUrl}`
        : guildStatus.activeGuildId
          ? `Server ID: \`${guildStatus.activeGuildId}\``
          : '',
    ].filter(Boolean);

    const dmRes = await sendDirectDiscordDm({
      discordUserId,
      content: welcomeLines.join('\n'),
    });
    welcomeDmSent = dmRes.ok;
  }

  return {
    httpStatus: 200,
    ok: true,
    errorCode: 'ZA_DISCORD_VERIFIED',
    message: guildStatus.isFailover
      ? `Discord verified! Main server is unavailable, so your account was routed to Backup Server (${guildStatus.activeGuildName}).`
      : `Discord account verified and linked to ${guildStatus.activeGuildName}.`,
    verifiedDiscord: {
      discordUserId,
      discordUsername: pending.discordUsername || maskDiscordId(discordUserId),
      discordJoinedServer: joinedSlot,
      discordLinkedAt: linkedAt,
      activeGuildId: guildStatus.activeGuildId,
      activeGuildName: guildStatus.activeGuildName,
      activeInviteUrl: guildStatus.activeInviteUrl,
      isFailover: guildStatus.isFailover,
      welcomeDmSent,
    },
  };
}

/**
 * Used ONLY by authenticated Discord bot callers via `/api/v1/bot` (`fetch_pending_otps`).
 * Returns pending DM OTPs + server-join invites so the external bot can DM users and add/invite them.
 */
export async function getPendingBotOtps(limit = 20) {
  cleanupExpiredRecords();
  const store = getStore();
  const guildStatus = await resolveDiscordGuildStatus();
  const safeLimit = Math.max(1, Math.min(50, limit));

  const pendingOtps: Array<{
    requestId: string;
    discordUserId: string;
    discordUsername: string;
    displayName: string;
    emailPreview: string;
    otpCode: string;
    activeGuildId: string;
    activeGuildName: string;
    activeInviteUrl: string;
    isFailover: boolean;
    expiresAt: string;
  }> = [];

  for (const rec of store.pendingOtpsByUid.values()) {
    if (pendingOtps.length >= safeLimit) break;
    if (rec.dmStatus === 'pending_bot' && rec.plaintextOtpForBot) {
      pendingOtps.push({
        requestId: rec.requestId,
        discordUserId: rec.discordUserId,
        discordUsername: rec.discordUsername,
        displayName: rec.displayName,
        emailPreview: rec.emailPreview,
        otpCode: rec.plaintextOtpForBot,
        activeGuildId: guildStatus.activeGuildId,
        activeGuildName: guildStatus.activeGuildName,
        activeInviteUrl: guildStatus.activeInviteUrl,
        isFailover: guildStatus.isFailover,
        expiresAt: new Date(rec.expiresAtMs).toISOString(),
      });
    }
  }

  const pendingServerJoins = Array.from(store.pendingJoinTasks.values())
    .filter((t) => !t.completed)
    .slice(0, safeLimit)
    .map((t) => ({
      taskId: t.taskId,
      discordUserId: t.discordUserId,
      discordUsername: t.discordUsername,
      targetSlot: guildStatus.isFailover ? 'backup' : t.targetSlot,
      guildId: guildStatus.activeGuildId || t.guildId,
      inviteUrl: guildStatus.activeInviteUrl || t.inviteUrl,
      isFailover: guildStatus.isFailover,
    }));

  return {
    ok: true,
    httpStatus: 200,
    errorCode: 'ZA_OK',
    pendingOtps,
    pendingServerJoins,
    guildStatus,
  };
}

export function confirmBotOtpDm(params: {
  requestId?: string;
  taskId?: string;
  success: boolean;
  errorMessage?: string;
}) {
  cleanupExpiredRecords();
  const store = getStore();

  if (params.requestId) {
    for (const rec of store.pendingOtpsByUid.values()) {
      if (rec.requestId === params.requestId) {
        if (params.success) {
          rec.dmStatus = 'sent_by_bot';
          rec.plaintextOtpForBot = null;
          rec.dmError = undefined;
        } else {
          rec.dmStatus = 'dm_failed';
          rec.dmError = params.errorMessage?.slice(0, 160) || 'Bot failed to DM user.';
        }
        return {
          ok: true,
          httpStatus: 200,
          errorCode: 'ZA_OK',
          message: `OTP DM status updated (${rec.dmStatus}).`,
        };
      }
    }
  }

  if (params.taskId) {
    const task = store.pendingJoinTasks.get(params.taskId);
    if (task) {
      task.completed = true;
      return {
        ok: true,
        httpStatus: 200,
        errorCode: 'ZA_OK',
        message: 'Server join dispatch marked complete.',
      };
    }
  }

  return {
    ok: false,
    httpStatus: 404,
    errorCode: 'ZA_NOT_FOUND',
    message: 'Matching OTP request or join task not found.',
  };
}

function generatePairCode(existingCodes: Map<string, PendingBotAttachRecord>): string {
  for (let attempt = 0; attempt < 16; attempt++) {
    let body = '';
    for (let i = 0; i < 6; i++) {
      body += PAIR_CODE_ALPHABET[randomInt(PAIR_CODE_ALPHABET.length)];
    }
    const candidate = `ZA-${body}`;
    if (!existingCodes.has(candidate)) return candidate;
  }
  return `ZA-${randomBytes(3).toString('hex').toUpperCase()}`;
}

export async function initDiscordBotAttach(params: {
  uid: string;
  email: string;
  displayName: string;
  clientIp: string;
  regenerate?: boolean;
}) {
  cleanupExpiredRecords();
  const store = getStore();

  const existing = store.pendingBotAttachesByUid.get(params.uid);
  if (existing && !params.regenerate && existing.expiresAtMs > Date.now() + 30_000) {
    const guildStatus = await resolveDiscordGuildStatus();
    return {
      httpStatus: 200,
      ok: true,
      errorCode: 'ZA_ATTACH_READY',
      pairCode: existing.pairCode,
      status: existing.status,
      maskedDiscordId: existing.discordUserId ? maskDiscordId(existing.discordUserId) : undefined,
      discordUsername: existing.discordUsername,
      deliveryMode: existing.deliveryMode,
      botInviteUrl: ZEROAUTH_DISCORD_BOT_USER_INSTALL_URL,
      expiresAt: new Date(existing.expiresAtMs).toISOString(),
      guildStatus,
    };
  }

  const rate = checkSlidingRateLimit(
    `discord_bot_attach:${params.uid}:${params.clientIp}`,
    12
  );
  if (!rate.allowed) {
    return {
      httpStatus: 429,
      ok: false,
      errorCode: 'ZA_RATE_LIMITED',
      message: `Too many bot pairing requests. Retry in ${rate.resetInSec}s.`,
    };
  }

  if (existing) {
    store.pendingBotAttachesByCode.delete(existing.pairCode);
  }

  const now = Date.now();
  const pairCode = generatePairCode(store.pendingBotAttachesByCode);
  const record: PendingBotAttachRecord = {
    pairCode,
    uid: params.uid,
    emailPreview: maskEmail(params.email),
    displayName: params.displayName.slice(0, 64),
    status: 'waiting_bot',
    createdAtMs: now,
    expiresAtMs: now + PAIR_CODE_TTL_MS,
  };

  store.pendingBotAttachesByUid.set(params.uid, record);
  store.pendingBotAttachesByCode.set(pairCode, record);

  const guildStatus = await resolveDiscordGuildStatus();
  return {
    httpStatus: 200,
    ok: true,
    errorCode: 'ZA_ATTACH_READY',
    pairCode,
    status: record.status,
    botInviteUrl: ZEROAUTH_DISCORD_BOT_USER_INSTALL_URL,
    expiresAt: new Date(record.expiresAtMs).toISOString(),
    guildStatus,
  };
}

export async function getDiscordAttachStatus(params: {
  uid: string;
  forceProbe?: boolean;
}) {
  cleanupExpiredRecords();
  const store = getStore();
  const attach = store.pendingBotAttachesByUid.get(params.uid);
  const otp = store.pendingOtpsByUid.get(params.uid);
  const guildStatus = await resolveDiscordGuildStatus({
    forceProbe: params.forceProbe,
  });

  if (otp) {
    return {
      ok: true,
      status: 'otp_dispatched' as const,
      pairCode: attach?.pairCode,
      maskedDiscordId: maskDiscordId(otp.discordUserId),
      discordUsername: otp.discordUsername || undefined,
      deliveryMode:
        otp.dmStatus === 'sent_by_direct_token' || otp.dmStatus === 'sent_by_bot'
          ? ('direct_dm_sent' as const)
          : ('queued_for_bot_dm' as const),
      expiresAt: new Date(otp.expiresAtMs).toISOString(),
      botInviteUrl: ZEROAUTH_DISCORD_BOT_USER_INSTALL_URL,
      guildStatus,
    };
  }

  if (attach) {
    return {
      ok: true,
      status: attach.status,
      pairCode: attach.pairCode,
      maskedDiscordId: attach.discordUserId
        ? maskDiscordId(attach.discordUserId)
        : undefined,
      discordUsername: attach.discordUsername,
      deliveryMode: attach.deliveryMode,
      expiresAt: new Date(attach.expiresAtMs).toISOString(),
      botInviteUrl: ZEROAUTH_DISCORD_BOT_USER_INSTALL_URL,
      guildStatus,
    };
  }

  return {
    ok: true,
    status: 'none' as const,
    botInviteUrl: ZEROAUTH_DISCORD_BOT_USER_INSTALL_URL,
    guildStatus,
  };
}

export async function claimBotAttachAndSendOtp(params: {
  pairCode: string;
  discordUserId: string;
  discordUsername?: string;
  clientIp: string;
}) {
  cleanupExpiredRecords();
  const cleanCode = params.pairCode.trim().toUpperCase();
  const discordUserId = params.discordUserId.trim();

  if (!/^ZA-[A-Z0-9]{6}$/.test(cleanCode)) {
    return {
      httpStatus: 400,
      ok: false,
      errorCode: 'ZA_INVALID_PAIR_CODE',
      message: 'Pairing code must match ZA-XXXXXX.',
    };
  }
  if (!DISCORD_SNOWFLAKE_RE.test(discordUserId)) {
    return {
      httpStatus: 400,
      ok: false,
      errorCode: 'ZA_INVALID_DISCORD_ID',
      message: 'Valid 17–21 digit Discord User ID required from bot caller.',
    };
  }

  const store = getStore();
  const attach = store.pendingBotAttachesByCode.get(cleanCode);
  if (!attach) {
    return {
      httpStatus: 404,
      ok: false,
      errorCode: 'ZA_PAIR_CODE_NOT_FOUND',
      message: 'Pairing code not found or expired. Ask the user to refresh their ZeroAuth verification screen.',
    };
  }

  store.pendingBotAttachesByCode.delete(cleanCode);

  const otpRes = await requestDiscordAccountOtp({
    uid: attach.uid,
    email: attach.emailPreview,
    displayName: attach.displayName,
    discordUserId,
    discordUsername: params.discordUsername,
    clientIp: params.clientIp,
  });

  if (!otpRes.ok) {
    return otpRes;
  }

  attach.status = 'otp_dispatched';
  attach.discordUserId = discordUserId;
  attach.discordUsername = (params.discordUsername || '').trim().slice(0, 64);
  attach.deliveryMode = otpRes.deliveryMode;
  attach.requestId = otpRes.requestId;

  const pendingOtp = store.pendingOtpsByUid.get(attach.uid);

  return {
    httpStatus: 200,
    ok: true,
    errorCode: 'ZA_OTP_ISSUED',
    message: otpRes.message,
    requestId: otpRes.requestId,
    discordUserId,
    maskedDiscordId: otpRes.maskedDiscordId,
    discordUsername: attach.discordUsername || undefined,
    deliveryMode: otpRes.deliveryMode,
    otpCode: pendingOtp?.plaintextOtpForBot ?? undefined,
    expiresAt: otpRes.expiresAt,
    guildStatus: otpRes.guildStatus,
  };
}
