import { ZeroAuthError } from '@/lib/zeroauth-sdk';

export interface DiscordBotServiceOptions {
  baseUrl: string;
  apiKey: string;
  botSecret?: string;
  defaultTtlMs?: number;
  statusTtlMs?: number;
  maxEntries?: number;
  fetchImpl?: typeof fetch;
}

export interface BotCacheStats {
  size: number;
  hits: number;
  misses: number;
  deduped: number;
  invalidations: number;
  hitRatePct: number;
}

interface CacheEntry<T> {
  value: T;
  tags: string[];
  cachedAtMs: number;
  expiresAtMs: number;
}

export interface BotCachedResult<T> {
  data: T;
  fromCache: boolean;
  deduped: boolean;
  cachedAt: string;
  ttlRemainingSec: number;
}

/**
 * Caching integration service for Discord bots calling ZeroAuth's `/api/v1/bot` gateway.
 * Reduces redundant HTTP calls for read-only actions (`lookup_key`, `status`, `panel_info`, `get_loader`)
 * via bounded in-memory TTL caching, in-flight request deduplication, and automatic mutation invalidation.
 */
export class ZeroAuthDiscordBotService {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly botSecret?: string;
  private readonly defaultTtlMs: number;
  private readonly statusTtlMs: number;
  private readonly maxEntries: number;
  private readonly fetcher: typeof fetch;

  private readonly cache = new Map<string, CacheEntry<unknown>>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private hits = 0;
  private misses = 0;
  private deduped = 0;
  private invalidations = 0;

  constructor(options: DiscordBotServiceOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.apiKey = options.apiKey;
    this.botSecret = options.botSecret;
    this.defaultTtlMs = Math.max(1000, options.defaultTtlMs ?? 30_000);
    this.statusTtlMs = Math.max(1000, options.statusTtlMs ?? 20_000);
    this.maxEntries = Math.max(50, options.maxEntries ?? 1000);
    this.fetcher = options.fetchImpl ?? fetch;
  }

  private async postBotAction<T extends Record<string, unknown>>(
    action: string,
    payload: Record<string, unknown> = {}
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.apiKey}`,
      'X-ZeroAuth-Client': 'zeroauth-discord-bot/2.0',
    };
    if (this.botSecret) {
      headers['X-ZeroAuth-Bot-Secret'] = this.botSecret;
    }

    const res = await this.fetcher(`${this.baseUrl}/api/v1/bot`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action, ...payload }),
    });

    const data = (await res.json()) as T & { ok?: boolean; message?: string; errorCode?: string };
    if (!res.ok && res.status >= 500) {
      throw new ZeroAuthError(
        data.message || 'ZeroAuth bot gateway error',
        res.status,
        data.errorCode || 'ZA_GATEWAY_ERROR'
      );
    }
    return data;
  }

  private evictExpiredAndOverflow() {
    const now = Date.now();
    for (const [k, entry] of this.cache.entries()) {
      if (entry.expiresAtMs <= now) {
        this.cache.delete(k);
      }
    }
    while (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (!oldestKey) break;
      this.cache.delete(oldestKey);
    }
  }

  private async readWithCache<T extends Record<string, unknown>>(opts: {
    cacheKey: string;
    ttlMs: number;
    tags: string[];
    bypassCache?: boolean;
    loader: () => Promise<T>;
  }): Promise<BotCachedResult<T>> {
    const now = Date.now();

    if (!opts.bypassCache) {
      const cached = this.cache.get(opts.cacheKey) as CacheEntry<T> | undefined;
      if (cached && cached.expiresAtMs > now) {
        this.hits += 1;
        return {
          data: cached.value,
          fromCache: true,
          deduped: false,
          cachedAt: new Date(cached.cachedAtMs).toISOString(),
          ttlRemainingSec: Math.max(1, Math.ceil((cached.expiresAtMs - now) / 1000)),
        };
      }

      const pending = this.inflight.get(opts.cacheKey) as Promise<T> | undefined;
      if (pending) {
        this.deduped += 1;
        const resolved = await pending;
        return {
          data: resolved,
          fromCache: false,
          deduped: true,
          cachedAt: new Date().toISOString(),
          ttlRemainingSec: Math.ceil(opts.ttlMs / 1000),
        };
      }
    }

    this.misses += 1;
    const promise = opts.loader();
    this.inflight.set(opts.cacheKey, promise);

    try {
      const result = await promise;
      if (!opts.bypassCache && result && result.ok !== false) {
        this.evictExpiredAndOverflow();
        const storedAt = Date.now();
        this.cache.set(opts.cacheKey, {
          value: result,
          tags: opts.tags,
          cachedAtMs: storedAt,
          expiresAtMs: storedAt + opts.ttlMs,
        });
      }
      return {
        data: result,
        fromCache: false,
        deduped: false,
        cachedAt: new Date().toISOString(),
        ttlRemainingSec: Math.ceil(opts.ttlMs / 1000),
      };
    } finally {
      this.inflight.delete(opts.cacheKey);
    }
  }

  invalidateTags(tags: string[]): number {
    const tagSet = new Set(tags.map((t) => t.toUpperCase()));
    let removed = 0;
    for (const [k, entry] of this.cache.entries()) {
      if (entry.tags.some((tag) => tagSet.has(tag.toUpperCase()))) {
        this.cache.delete(k);
        removed += 1;
      }
    }
    if (removed > 0) this.invalidations += 1;
    return removed;
  }

  clearCache(): void {
    this.cache.clear();
    this.invalidations += 1;
  }

  getCacheMetrics(): BotCacheStats {
    this.evictExpiredAndOverflow();
    const totalReads = this.hits + this.misses;
    return {
      size: this.cache.size,
      hits: this.hits,
      misses: this.misses,
      deduped: this.deduped,
      invalidations: this.invalidations,
      hitRatePct:
        totalReads > 0 ? Math.round((this.hits / totalReads) * 1000) / 10 : 0,
    };
  }

  // -------------------------------------------------------------------------
  // Cached Read-Only Gateway Actions
  // -------------------------------------------------------------------------

  async getStatus(opts?: { bypassCache?: boolean }) {
    return this.readWithCache({
      cacheKey: 'bot:status',
      ttlMs: this.statusTtlMs,
      tags: ['STATUS'],
      bypassCache: opts?.bypassCache,
      loader: () => this.postBotAction('status', { bypassCache: opts?.bypassCache }),
    });
  }

  async getPanelInfo(opts?: {
    bypassCache?: boolean;
    actorDiscordId?: string;
    guildId?: string;
    guildOwnerId?: string;
  }) {
    return this.readWithCache({
      cacheKey: `bot:panel_info:${opts?.actorDiscordId || 'owner'}`,
      ttlMs: this.statusTtlMs,
      tags: ['STATUS'],
      bypassCache: opts?.bypassCache,
      loader: () =>
        this.postBotAction('panel_info', {
          bypassCache: opts?.bypassCache,
          actorDiscordId: opts?.actorDiscordId,
          guildId: opts?.guildId,
          guildOwnerId: opts?.guildOwnerId,
        }),
    });
  }

  async lookupKey(params: {
    licenseKey?: string;
    discordUserId?: string;
    bypassCache?: boolean;
    actorDiscordId?: string;
    guildId?: string;
    guildOwnerId?: string;
  }) {
    const normKey = params.licenseKey?.trim().toUpperCase() || '';
    const normUser = params.discordUserId?.trim() || '';
    const cacheKey = normUser
      ? `bot:lookup:user:${normUser}`
      : `bot:lookup:key:${normKey}`;
    const tags = [
      ...(normUser ? [`USER:${normUser}`] : []),
      ...(normKey ? [`KEY:${normKey}`] : []),
    ];

    return this.readWithCache({
      cacheKey,
      ttlMs: this.defaultTtlMs,
      tags,
      bypassCache: params.bypassCache,
      loader: () =>
        this.postBotAction('lookup_key', {
          licenseKey: params.licenseKey,
          discordUserId: params.discordUserId,
          bypassCache: params.bypassCache,
          actorDiscordId: params.actorDiscordId,
          guildId: params.guildId,
          guildOwnerId: params.guildOwnerId,
        }),
    });
  }

  async getLoader(params: {
    discordUserId?: string;
    licenseKey?: string;
    scriptId?: string;
    bypassCache?: boolean;
    actorDiscordId?: string;
    guildId?: string;
    guildOwnerId?: string;
  }) {
    const normKey = params.licenseKey?.trim().toUpperCase() || '';
    const normUser = params.discordUserId?.trim() || '';
    const normScript = params.scriptId?.trim() || 'default';
    const cacheKey = `bot:loader:${normScript}:${normUser || normKey || 'anon'}`;
    const tags = [
      'LOADER',
      ...(normUser ? [`USER:${normUser}`] : []),
      ...(normKey ? [`KEY:${normKey}`] : []),
    ];

    return this.readWithCache({
      cacheKey,
      ttlMs: this.defaultTtlMs,
      tags,
      bypassCache: params.bypassCache,
      loader: () =>
        this.postBotAction('get_loader', {
          discordUserId: params.discordUserId,
          licenseKey: params.licenseKey,
          scriptId: params.scriptId,
          bypassCache: params.bypassCache,
          actorDiscordId: params.actorDiscordId,
          guildId: params.guildId,
          guildOwnerId: params.guildOwnerId,
        }),
    });
  }

  // -------------------------------------------------------------------------
  // Mutating Actions (Automatically Invalidate Affected Cache Tags)
  // -------------------------------------------------------------------------

  async linkDiscord(params: {
    licenseKey: string;
    discordUserId: string;
    discordUsername?: string;
    actorDiscordId?: string;
    guildId?: string;
    guildOwnerId?: string;
  }) {
    const res = await this.postBotAction('link_discord', params);
    this.invalidateTags([
      'STATUS',
      'LOADER',
      `USER:${params.discordUserId}`,
      `KEY:${params.licenseKey.trim().toUpperCase()}`,
    ]);
    return res;
  }

  async resetHwid(params: {
    licenseKey?: string;
    discordUserId?: string;
    bypassCooldown?: boolean;
    actorDiscordId?: string;
    guildId?: string;
    guildOwnerId?: string;
  }) {
    const res = await this.postBotAction('reset_hwid', params);
    this.invalidateTags([
      'STATUS',
      ...(params.discordUserId ? [`USER:${params.discordUserId}`] : []),
      ...(params.licenseKey ? [`KEY:${params.licenseKey.trim().toUpperCase()}`] : []),
    ]);
    return res;
  }

  async mintKeys(params: {
    count?: number;
    type?: 'permanent' | 'timed' | 'subscription';
    durationDays?: number;
    maxDevices?: number;
    prefix?: string;
    discordUserId?: string;
    discordUsername?: string;
    actorDiscordId?: string;
    guildId?: string;
    guildOwnerId?: string;
  }) {
    const res = await this.postBotAction('mint_key', params);
    this.invalidateTags([
      'STATUS',
      ...(params.discordUserId ? [`USER:${params.discordUserId}`] : []),
    ]);
    return res;
  }

  async revokeKey(
    licenseKey: string,
    opts?: { actorDiscordId?: string; guildId?: string; guildOwnerId?: string }
  ) {
    const res = await this.postBotAction('revoke_key', {
      licenseKey,
      actorDiscordId: opts?.actorDiscordId,
      guildId: opts?.guildId,
      guildOwnerId: opts?.guildOwnerId,
    });
    this.invalidateTags([
      'STATUS',
      'LOADER',
      `KEY:${licenseKey.trim().toUpperCase()}`,
    ]);
    return res;
  }

  // -------------------------------------------------------------------------
  // Account Onboarding DM OTP & Main/Backup Server Failover
  // -------------------------------------------------------------------------

  async getGuildFailoverStatus(opts?: { bypassCache?: boolean; forceProbe?: boolean }) {
    return this.readWithCache({
      cacheKey: 'bot:guild_failover_status',
      ttlMs: this.statusTtlMs,
      tags: ['STATUS', 'GUILD'],
      bypassCache: opts?.bypassCache || opts?.forceProbe,
      loader: () =>
        this.postBotAction('guild_failover_status', {
          bypassCache: opts?.bypassCache,
          forceProbe: opts?.forceProbe,
        }),
    });
  }

  async fetchPendingOtps(limit = 20) {
    return this.postBotAction('fetch_pending_otps', { limit });
  }

  async claimBotAttach(params: {
    pairCode: string;
    discordUserId: string;
    discordUsername?: string;
    guildId?: string;
  }) {
    return this.postBotAction('claim_bot_attach', params);
  }

  async confirmOtpDm(params: {
    requestId?: string;
    taskId?: string;
    success: boolean;
    errorMessage?: string;
  }) {
    return this.postBotAction('confirm_otp_dm', params);
  }

  async reportMainGuildDeleted(reason?: string) {
    const res = await this.postBotAction('report_main_guild_deleted', { reason });
    this.invalidateTags(['STATUS', 'GUILD']);
    return res;
  }
}
