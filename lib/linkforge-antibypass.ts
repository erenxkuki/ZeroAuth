import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { KeyCheckpointProvider, KeySystemConfig } from '@/lib/plans';

const LOOTLABS_URL_ENCRYPTOR_ENDPOINT =
  'https://be.lootlabs.gg/api/lootlabs/url_encryptor';
const LOOTLABS_CONTENT_LOCKER_ENDPOINT =
  'https://be.lootlabs.gg/api/lootlabs/content_locker';
const LINKVERTISE_ANTI_BYPASS_ENDPOINT =
  'https://publisher.linkvertise.com/api/v1/anti_bypassing';

const ALLOWED_PROVIDER_REFERRER_HOSTS = [
  'lootlabs.gg',
  'loot-link.com',
  'loot-links.com',
  'lootdest.org',
  'loot-dest.org',
  'lootdest.com',
  'linkvertise.com',
  'link-to.net',
  'link-hub.net',
  'work.ink',
];

const PLACEHOLDER_TOKENS = new Set([
  'click_id',
  'unique_id',
  'test',
  'fake',
  'null',
  'undefined',
  'none',
]);

declare global {
  var _zeroAuthKeySystemHmacSecret: Buffer | undefined;
}

function getHmacSecret(): Buffer {
  const configured =
    process.env.KEYSYSTEM_HMAC_SECRET || process.env.LINKFORGE_HMAC_SECRET;
  if (configured && configured.trim().length >= 16) {
    return Buffer.from(configured.trim(), 'utf8');
  }
  if (!globalThis._zeroAuthKeySystemHmacSecret) {
    globalThis._zeroAuthKeySystemHmacSecret = randomBytes(32);
  }
  return globalThis._zeroAuthKeySystemHmacSecret;
}

export interface SignedCheckpointPayload {
  sessionToken: string;
  slug: string;
  projectId: string;
  step: number;
  provider: KeyCheckpointProvider;
  nonce: string;
  ipHash: string;
  issuedAtMs: number;
  expiresAtMs: number;
}

export function signCheckpointState(payload: SignedCheckpointPayload): {
  zaState: string;
  zaSig: string;
} {
  const zaState = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const zaSig = createHmac('sha256', getHmacSecret())
    .update(zaState)
    .digest('base64url');
  return { zaState, zaSig };
}

export function verifyCheckpointState(
  zaState: string,
  zaSig: string
):
  | { ok: true; payload: SignedCheckpointPayload }
  | { ok: false; reasonCode: string; message: string } {
  if (!zaState || !zaSig) {
    return {
      ok: false,
      reasonCode: 'ZA_MISSING_STATE',
      message: 'Missing signed checkpoint verification parameters.',
    };
  }

  const expectedSig = createHmac('sha256', getHmacSecret())
    .update(zaState)
    .digest('base64url');

  const sigBuf = Buffer.from(zaSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    sigBuf.length !== expectedBuf.length ||
    !timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return {
      ok: false,
      reasonCode: 'ZA_INVALID_SIGNATURE',
      message: 'Tampered or forged checkpoint callback signature blocked.',
    };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(zaState, 'base64url').toString('utf8')
    ) as SignedCheckpointPayload;
    if (
      !parsed ||
      typeof parsed.sessionToken !== 'string' ||
      typeof parsed.nonce !== 'string' ||
      typeof parsed.step !== 'number' ||
      typeof parsed.expiresAtMs !== 'number'
    ) {
      return {
        ok: false,
        reasonCode: 'ZA_CORRUPT_STATE',
        message: 'Invalid checkpoint state payload.',
      };
    }

    if (Date.now() > parsed.expiresAtMs) {
      return {
        ok: false,
        reasonCode: 'ZA_STATE_EXPIRED',
        message: 'Checkpoint verification token expired (30m limit).',
      };
    }

    return { ok: true, payload: parsed };
  } catch {
    return {
      ok: false,
      reasonCode: 'ZA_CORRUPT_STATE',
      message: 'Malformed checkpoint token payload.',
    };
  }
}

export function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (/^127\./.test(host)) return true;
  if (/^10\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  if (/^169\.254\./.test(host)) return true;
  const match172 = host.match(/^172\.(\d+)\./);
  if (match172) {
    const secondOctet = Number(match172[1]);
    if (secondOctet >= 16 && secondOctet <= 31) return true;
  }
  if (/^fc00:|^fd[0-9a-f]{2}:|^fe80:/i.test(host)) return true;
  return false;
}

export function isSafeExternalHttpsUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    if (isPrivateOrLocalHostname(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

export function isAllowedProviderReferrer(referer: string): boolean {
  if (!referer) return false;
  try {
    const parsed = new URL(referer);
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_PROVIDER_REFERRER_HOSTS.some(
      (allowed) => host === allowed || host.endsWith(`.${allowed}`)
    );
  } catch {
    const lower = referer.toLowerCase();
    return ALLOWED_PROVIDER_REFERRER_HOSTS.some((allowed) =>
      lower.includes(allowed)
    );
  }
}

export function isPlaceholderOrFakeId(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length < 5) return true;
  if (trimmed.includes('{') || trimmed.includes('}')) return true;
  if (PLACEHOLDER_TOKENS.has(trimmed.toLowerCase())) return true;
  return false;
}

export function resolveStepProvider(
  config: KeySystemConfig,
  step: number
): KeyCheckpointProvider {
  if (config.provider === 'chained') {
    const chain = config.providerChain || [];
    const candidate = chain[Math.max(0, step - 1)];
    if (candidate && candidate !== 'chained') {
      return candidate;
    }
    const defaultCycle: KeyCheckpointProvider[] = [
      'lootlabs',
      'linkvertise',
      'workink',
      'turnstile',
    ];
    return defaultCycle[(Math.max(1, step) - 1) % defaultCycle.length];
  }
  return config.provider;
}

export function buildLinkvertiseDynamicUrl(
  userId: string,
  destinationUrl: string
): string {
  const cleanId = userId.replace(/[^0-9]/g, '');
  if (!cleanId) return destinationUrl;
  const rand = (Math.random() * 1000).toFixed(4);
  const encoded = Buffer.from(encodeURI(destinationUrl), 'utf8').toString(
    'base64'
  );
  return `https://link-to.net/${cleanId}/${rand}/dynamic?r=${encodeURIComponent(encoded)}`;
}

export interface MonetizedLinkResult {
  ok: boolean;
  provider: KeyCheckpointProvider;
  monetizedUrl: string;
  callbackUrl: string;
  mode:
    | 'lootlabs_encryptor'
    | 'lootlabs_locker'
    | 'linkvertise_dynamic'
    | 'provider_redirect'
    | 'internal_signed_gate';
  message: string;
}

export async function buildMonetizedCheckpointLink(params: {
  origin: string;
  slug: string;
  projectId: string;
  projectName: string;
  sessionToken: string;
  step: number;
  ipHash: string;
  nonce: string;
  config: KeySystemConfig;
}): Promise<MonetizedLinkResult> {
  const provider = resolveStepProvider(params.config, params.step);
  const now = Date.now();
  const { zaState, zaSig } = signCheckpointState({
    sessionToken: params.sessionToken,
    slug: params.slug,
    projectId: params.projectId,
    step: params.step,
    provider,
    nonce: params.nonce,
    ipHash: params.ipHash,
    issuedAtMs: now,
    expiresAtMs: now + 30 * 60_000,
  });

  const callbackUrl = `${params.origin}/api/v1/keysystem/callback?za_state=${encodeURIComponent(
    zaState
  )}&za_sig=${encodeURIComponent(zaSig)}`;

  const lootlabsToken = (params.config.lootlabsApiToken || '').trim();
  const configuredLinkvertiseId = (
    params.config.linkvertiseUserId || ''
  ).trim();
  const rawCustomUrl = (params.config.checkpointUrl || '').trim();
  const hasSafeCustomUrl = isSafeExternalHttpsUrl(rawCustomUrl);

  // 1. LootLabs Anti-Bypass (URL encryptor OR dynamic content locker)
  if (provider === 'lootlabs') {
    if (lootlabsToken && hasSafeCustomUrl) {
      try {
        const qs = new URLSearchParams({
          destination_url: callbackUrl,
          api_token: lootlabsToken,
        });
        const res = await fetch(`${LOOTLABS_URL_ENCRYPTOR_ENDPOINT}?${qs}`, {
          method: 'GET',
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          const json = (await res.json()) as { message?: string };
          if (json.message) {
            const sep = rawCustomUrl.includes('?') ? '&' : '?';
            return {
              ok: true,
              provider,
              monetizedUrl: `${rawCustomUrl}${sep}data=${encodeURIComponent(json.message)}`,
              callbackUrl,
              mode: 'lootlabs_encryptor',
              message:
                'Encrypted LootLabs Anti-Bypass destination link created (&data= cipher).',
            };
          }
        }
      } catch {
        // Fall through cleanly to content_locker or signed portal flow
      }
    }

    if (lootlabsToken) {
      try {
        const res = await fetch(LOOTLABS_CONTENT_LOCKER_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${lootlabsToken}`,
          },
          body: JSON.stringify({
            title: `${params.projectName} · Step ${params.step}`,
            url: callbackUrl,
            tier_id: 1,
            number_of_tasks: Math.max(
              1,
              Math.min(5, params.config.lootlabsTasks ?? 3)
            ),
            theme: Math.max(1, Math.min(5, params.config.lootlabsTheme ?? 1)),
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            type?: string;
            message?: Array<{ loot_url?: string }>;
          };
          const lootUrl = json.message?.[0]?.loot_url;
          if (lootUrl && isSafeExternalHttpsUrl(lootUrl)) {
            return {
              ok: true,
              provider,
              monetizedUrl: lootUrl,
              callbackUrl,
              mode: 'lootlabs_locker',
              message: 'Dynamic LootLabs content locker created via ZeroAuth API.',
            };
          }
        }
      } catch {
        // Fall back to safe static URL or internal signed gate
      }
    }

    if (hasSafeCustomUrl) {
      return {
        ok: true,
        provider,
        monetizedUrl: rawCustomUrl,
        callbackUrl,
        mode: 'provider_redirect',
        message: 'Configured LootLabs link opened with signed anti-bypass session.',
      };
    }
  }

  // 2. Linkvertise Dynamic Monetized Link
  if (provider === 'linkvertise') {
    if (/^\d+$/.test(configuredLinkvertiseId)) {
      return {
        ok: true,
        provider,
        monetizedUrl: buildLinkvertiseDynamicUrl(
          configuredLinkvertiseId,
          callbackUrl
        ),
        callbackUrl,
        mode: 'linkvertise_dynamic',
        message: 'Dynamic Linkvertise monetized redirect built with signed callback.',
      };
    }
    if (hasSafeCustomUrl) {
      return {
        ok: true,
        provider,
        monetizedUrl: rawCustomUrl,
        callbackUrl,
        mode: 'provider_redirect',
        message: 'Configured Linkvertise gateway opened with signed state.',
      };
    }
  }

  // 3. Work.ink / Custom external URL
  if ((provider === 'workink' || provider === 'custom') && hasSafeCustomUrl) {
    return {
      ok: true,
      provider,
      monetizedUrl: rawCustomUrl,
      callbackUrl,
      mode: 'provider_redirect',
      message: `Configured ${provider} checkpoint opened with anti-bypass state.`,
    };
  }

  // 4. Signed On-Portal Anti-Bypass Gate (Turnstile / preview fallback)
  return {
    ok: true,
    provider,
    monetizedUrl: callbackUrl,
    callbackUrl,
    mode: 'internal_signed_gate',
    message: 'Signed ZeroAuth anti-bypass checkpoint initialized.',
  };
}

export async function verifyLinkvertiseAntiBypassHash(
  hash: string,
  antiBypassToken?: string
): Promise<{ checked: boolean; valid: boolean; message: string }> {
  const token = (antiBypassToken || '').trim();
  if (!token) {
    return {
      checked: false,
      valid: true,
      message: 'Linkvertise anti-bypass token not configured for this project; skipped remote hash check.',
    };
  }
  if (!/^[a-f0-9]{64}$/i.test(hash.trim())) {
    return {
      checked: true,
      valid: false,
      message: 'Invalid or missing 64-character Linkvertise anti-bypass hash.',
    };
  }
  try {
    const qs = new URLSearchParams({ token, hash: hash.trim() });
    const res = await fetch(`${LINKVERTISE_ANTI_BYPASS_ENDPOINT}?${qs}`, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
    });
    const text = (await res.text()).trim().toUpperCase();
    if (res.ok && text === 'TRUE') {
      return {
        checked: true,
        valid: true,
        message: 'Linkvertise anti-bypass hash verified.',
      };
    }
    return {
      checked: true,
      valid: false,
      message: 'Linkvertise rejected the anti-bypass hash (expired or forged).',
    };
  } catch {
    return {
      checked: true,
      valid: false,
      message: 'Unable to verify Linkvertise anti-bypass hash upstream.',
    };
  }
}

export async function verifyWorkinkToken(
  token: string,
  apiKey?: string
): Promise<{ checked: boolean; valid: boolean; message: string }> {
  const clean = token.trim();
  if (!clean || !/^[a-zA-Z0-9_-]{8,128}$/.test(clean)) {
    return {
      checked: true,
      valid: false,
      message: 'Missing or malformed Work.ink verification token.',
    };
  }
  try {
    const headers: Record<string, string> = {};
    const cleanApiKey = (apiKey || '').trim();
    if (cleanApiKey) {
      headers['X-Api-Key'] = cleanApiKey;
    }
    const res = await fetch(
      `https://work.ink/_api/v2/token/isValid/${encodeURIComponent(clean)}?deleteToken=1`,
      {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!res.ok) {
      return {
        checked: true,
        valid: false,
        message: 'Work.ink rejected token verification request.',
      };
    }
    const json = (await res.json()) as { valid?: boolean };
    if (json.valid === true) {
      return {
        checked: true,
        valid: true,
        message: 'Work.ink token verified and consumed.',
      };
    }
    return {
      checked: true,
      valid: false,
      message: 'Work.ink reported token invalid or already used.',
    };
  } catch {
    return {
      checked: true,
      valid: false,
      message: 'Unable to reach Work.ink token verification API.',
    };
  }
}

export async function dispatchAntiBypassWebhook(params: {
  kind: 'bypass_blocked' | 'key_issued';
  projectName: string;
  slug: string;
  provider: string;
  reasonCode: string;
  ipHashPreview: string;
  step?: number;
  webhookUrl?: string;
}): Promise<void> {
  const rawWebhook = (params.webhookUrl || '').trim();
  if (!rawWebhook) return;
  try {
    const parsed = new URL(rawWebhook);
    const host = parsed.hostname.toLowerCase();
    const isDiscord =
      parsed.protocol === 'https:' &&
      (host === 'discord.com' || host === 'discordapp.com') &&
      parsed.pathname.startsWith('/api/webhooks/');
    if (!isDiscord) return;

    const isBlocked = params.kind === 'bypass_blocked';
    await fetch(parsed.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'ZeroAuth Anti-Bypass Shield',
        embeds: [
          {
            title: isBlocked
              ? 'Bypass Attempt Blocked'
              : '24h Roblox Key Issued',
            color: isBlocked ? 0xef4444 : 0x34d399,
            fields: [
              { name: 'Project', value: params.projectName || params.slug, inline: true },
              { name: 'Provider', value: params.provider, inline: true },
              { name: 'Code', value: params.reasonCode, inline: true },
              { name: 'IP Hash', value: params.ipHashPreview || 'n/a', inline: true },
            ],
            timestamp: new Date().toISOString(),
          },
        ],
      }),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // Non-blocking telemetry webhook
  }
}
