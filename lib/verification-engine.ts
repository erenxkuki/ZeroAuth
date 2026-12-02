import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import type {
  AntiBypassAnalyticsSnapshot,
  DiscordBotProjectConfig,
  KeyCheckpointProvider,
  KeySystemConfig,
  LogOutcome,
  RobloxGuiConfig,
  SecurityEventType,
} from '@/lib/plans';
import { resolveStepProvider } from '@/lib/linkforge-antibypass';

export interface SyncedProjectState {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  apiKeyPrefix: string;
  apiKeyHash: string;
  hwidLockEnabled: boolean;
  maxDevicesPerKey: number;
  hwidResetCooldownHours: number;
  isActive: boolean;
  antiFetchEnabled?: boolean;
  blockBrowserFetchers?: boolean;
  blockProxyRelays?: boolean;
  requireChallengeHandshake?: boolean;
  autoQuarantineThreshold?: number;
  deployTokenPrefix?: string;
  deployTokenHash?: string;
  allowedDeployIps?: string[];
  blockedIpHashes?: string[];
  runtimeVars?: Record<string, string>;
  keySystemConfig?: KeySystemConfig;
  robloxGuiConfig?: RobloxGuiConfig;
  discordBotConfig?: DiscordBotProjectConfig;
}

export interface SyncedKeyState {
  id: string;
  projectId: string;
  ownerId: string;
  keyCode: string;
  type: 'permanent' | 'timed' | 'subscription';
  status: 'active' | 'revoked' | 'expired';
  durationDays: number;
  expiresAt: string;
  redeemedAt: string;
  maxDevices: number;
}

export interface SyncedHwidState {
  id: string;
  projectId: string;
  keyId: string;
  hwidHash: string;
  deviceLabel: string;
  osInfo: string;
  status: 'bound' | 'reset';
}

export interface SyncedReleaseState {
  id: string;
  projectId: string;
  ownerId: string;
  version: string;
  changelog: string;
  scriptContent: string;
  checksumSha256: string;
  isActive: boolean;
  deploySource: 'console' | 'ci_action';
}

export interface SyncedHostedScriptState {
  id: string;
  projectId: string;
  ownerId: string;
  name: string;
  slug: string;
  language: 'lua' | 'luau' | 'typescript' | 'javascript' | 'python';
  version: string;
  scriptContent: string;
  checksumSha256: string;
  requireKey: boolean;
  antiFetchEnabled: boolean;
  isActive: boolean;
}

interface ChallengeEntry {
  nonce: string;
  projectId: string;
  ipHash: string;
  expectedProof: string;
  expiresAtMs: number;
  consumed: boolean;
}

interface StrikeTracker {
  strikes: number;
  quarantinedUntilMs: number;
}

export interface EngineTelemetrySample {
  timestampMs: number;
  endpoint: string;
  latencyMs: number;
  ok: boolean;
  errorCode: string;
}

interface CheckpointSessionEntry {
  token: string;
  slug: string;
  projectId: string;
  ipHash: string;
  currentStep: number;
  totalSteps: number;
  currentProvider: KeyCheckpointProvider;
  activeNonce: string;
  callbackVerifiedStep: number;
  antiBypassMs: number;
  stepStartedAtMs: number;
  expiresAtMs: number;
  issuedKey?: string;
  issuedExpiresAt?: string;
}

interface DiscordKeyLink {
  projectId: string;
  discordUserId: string;
  discordUsername?: string;
  keyCode: string;
  linkedAt: string;
}

export interface ClientSessionRecord {
  sessionId: string;
  projectId: string;
  ownerId: string;
  username: string;
  executor: string;
  hwidHash: string;
  keyCodePreview: string;
  ipHash: string;
  status: 'active' | 'timed_out' | 'kicked' | 'disconnected';
  kickReason?: string;
  challengeToken: string;
  challengeExpiresAtMs: number;
  connectedAt: string;
  lastHeartbeatAtMs: number;
  disconnectedAtMs?: number;
  heartbeatCount: number;
}

interface SessionViolationTracker {
  timestamps: number[];
  violations: number;
  bannedUntilMs: number;
}

interface BotReadCacheEntry {
  projectId: string;
  httpStatus: number;
  payload: Record<string, unknown>;
  cachedAtMs: number;
  expiresAtMs: number;
}

interface BotCacheMetric {
  hits: number;
  misses: number;
  invalidations: number;
}

interface VerificationRegistry {
  projectsByHash: Map<string, SyncedProjectState>;
  projectsById: Map<string, SyncedProjectState>;
  projectsBySlug: Map<string, SyncedProjectState>;
  projectsByDeployHash: Map<string, SyncedProjectState>;
  keysByProjectAndCode: Map<string, SyncedKeyState>;
  hwidsByKeyId: Map<string, SyncedHwidState[]>;
  releasesByProjectId: Map<string, SyncedReleaseState>;
  scriptsById: Map<string, SyncedHostedScriptState>;
  scriptsByProjectAndSlug: Map<string, SyncedHostedScriptState>;
  discordLinksByProjectAndUser: Map<string, DiscordKeyLink>;
  discordLinksByKey: Map<string, DiscordKeyLink>;
  hwidResetTimestamps: Map<string, number>;
  activeSessions: Map<string, ClientSessionRecord>;
  sessionViolations: Map<string, SessionViolationTracker>;
  botReadCache: Map<string, BotReadCacheEntry>;
  botCacheMetrics: Map<string, BotCacheMetric>;
  signingSecret?: string;
  rateBuckets: Map<string, number[]>;
  challenges: Map<string, ChallengeEntry>;
  checkpointSessions: Map<string, CheckpointSessionEntry>;
  usedCallbackNonces: Map<string, number>;
  grantedClickIds: Map<string, { keyCode: string; expiresAtMs: number }>;
  antiBypassStats: Map<string, AntiBypassAnalyticsSnapshot>;
  ipStrikes: Map<string, StrikeTracker>;
  telemetrySamples: EngineTelemetrySample[];
  startedAtMs: number;
}

declare global {
  var _zeroAuthRegistry: VerificationRegistry | undefined;
}

function getRegistry(): VerificationRegistry {
  if (!globalThis._zeroAuthRegistry) {
    globalThis._zeroAuthRegistry = {
      projectsByHash: new Map(),
      projectsById: new Map(),
      projectsBySlug: new Map(),
      projectsByDeployHash: new Map(),
      keysByProjectAndCode: new Map(),
      hwidsByKeyId: new Map(),
      releasesByProjectId: new Map(),
      scriptsById: new Map(),
      scriptsByProjectAndSlug: new Map(),
      discordLinksByProjectAndUser: new Map(),
      discordLinksByKey: new Map(),
      hwidResetTimestamps: new Map(),
      activeSessions: new Map(),
      sessionViolations: new Map(),
      botReadCache: new Map(),
      botCacheMetrics: new Map(),
      rateBuckets: new Map(),
      challenges: new Map(),
      checkpointSessions: new Map(),
      usedCallbackNonces: new Map(),
      grantedClickIds: new Map(),
      antiBypassStats: new Map(),
      ipStrikes: new Map(),
      telemetrySamples: [],
      startedAtMs: Date.now(),
    };
  }
  if (!globalThis._zeroAuthRegistry.projectsBySlug) {
    globalThis._zeroAuthRegistry.projectsBySlug = new Map();
  }
  if (!globalThis._zeroAuthRegistry.discordLinksByProjectAndUser) {
    globalThis._zeroAuthRegistry.discordLinksByProjectAndUser = new Map();
  }
  if (!globalThis._zeroAuthRegistry.discordLinksByKey) {
    globalThis._zeroAuthRegistry.discordLinksByKey = new Map();
  }
  if (!globalThis._zeroAuthRegistry.hwidResetTimestamps) {
    globalThis._zeroAuthRegistry.hwidResetTimestamps = new Map();
  }
  if (!globalThis._zeroAuthRegistry.activeSessions) {
    globalThis._zeroAuthRegistry.activeSessions = new Map();
  }
  if (!globalThis._zeroAuthRegistry.sessionViolations) {
    globalThis._zeroAuthRegistry.sessionViolations = new Map();
  }
  if (!globalThis._zeroAuthRegistry.botReadCache) {
    globalThis._zeroAuthRegistry.botReadCache = new Map();
  }
  if (!globalThis._zeroAuthRegistry.botCacheMetrics) {
    globalThis._zeroAuthRegistry.botCacheMetrics = new Map();
  }
  if (!globalThis._zeroAuthRegistry.checkpointSessions) {
    globalThis._zeroAuthRegistry.checkpointSessions = new Map();
  }
  if (!globalThis._zeroAuthRegistry.usedCallbackNonces) {
    globalThis._zeroAuthRegistry.usedCallbackNonces = new Map();
  }
  if (!globalThis._zeroAuthRegistry.grantedClickIds) {
    globalThis._zeroAuthRegistry.grantedClickIds = new Map();
  }
  if (!globalThis._zeroAuthRegistry.antiBypassStats) {
    globalThis._zeroAuthRegistry.antiBypassStats = new Map();
  }
  if (!globalThis._zeroAuthRegistry.telemetrySamples) {
    globalThis._zeroAuthRegistry.telemetrySamples = [];
  }
  if (!globalThis._zeroAuthRegistry.startedAtMs) {
    globalThis._zeroAuthRegistry.startedAtMs = Date.now();
  }
  return globalThis._zeroAuthRegistry;
}

export function serverSha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function checkSlidingRateLimit(
  bucketKey: string,
  limitPerMinute = 60
): { allowed: boolean; remaining: number; resetInSec: number } {
  const registry = getRegistry();
  const now = Date.now();
  const windowMs = 60_000;
  const timestamps = (registry.rateBuckets.get(bucketKey) || []).filter(
    (ts) => now - ts < windowMs
  );

  if (timestamps.length >= limitPerMinute) {
    const oldest = timestamps[0] ?? now;
    const resetInSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    registry.rateBuckets.set(bucketKey, timestamps);
    return { allowed: false, remaining: 0, resetInSec };
  }

  timestamps.push(now);
  registry.rateBuckets.set(bucketKey, timestamps);
  return {
    allowed: true,
    remaining: Math.max(0, limitPerMinute - timestamps.length),
    resetInSec: 60,
  };
}

export function syncOwnerSnapshot(
  ownerId: string,
  projects: SyncedProjectState[],
  keys: SyncedKeyState[],
  hwids: SyncedHwidState[],
  releases: SyncedReleaseState[] = [],
  scripts: SyncedHostedScriptState[] = []
): { syncedProjects: number; syncedKeys: number; syncedHwids: number; syncedScripts: number } {
  const registry = getRegistry();

  for (const [id, proj] of registry.projectsById.entries()) {
    if (proj.ownerId === ownerId) {
      registry.projectsById.delete(id);
      registry.projectsBySlug.delete(proj.slug);
      registry.projectsByHash.delete(proj.apiKeyHash);
      if (proj.deployTokenHash) {
        registry.projectsByDeployHash.delete(proj.deployTokenHash);
      }
      registry.releasesByProjectId.delete(id);
    }
  }
  for (const [compositeKey, keyDoc] of registry.keysByProjectAndCode.entries()) {
    if (keyDoc.ownerId === ownerId) {
      registry.keysByProjectAndCode.delete(compositeKey);
      registry.hwidsByKeyId.delete(keyDoc.id);
    }
  }
  for (const [scriptId, scriptDoc] of registry.scriptsById.entries()) {
    if (scriptDoc.ownerId === ownerId) {
      registry.scriptsById.delete(scriptId);
      registry.scriptsByProjectAndSlug.delete(
        `${scriptDoc.projectId}:${scriptDoc.slug}`
      );
    }
  }

  for (const project of projects) {
    if (project.ownerId !== ownerId) continue;
    registry.projectsById.set(project.id, project);
    registry.projectsBySlug.set(project.slug.toLowerCase(), project);
    registry.projectsByHash.set(project.apiKeyHash, project);
    if (project.deployTokenHash) {
      registry.projectsByDeployHash.set(project.deployTokenHash, project);
    }
  }

  for (const key of keys) {
    if (key.ownerId !== ownerId) continue;
    registry.keysByProjectAndCode.set(`${key.projectId}:${key.keyCode}`, key);
  }

  for (const hwid of hwids) {
    const list = registry.hwidsByKeyId.get(hwid.keyId) || [];
    list.push(hwid);
    registry.hwidsByKeyId.set(hwid.keyId, list);
  }

  for (const rel of releases) {
    if (rel.ownerId !== ownerId || !rel.isActive) continue;
    registry.releasesByProjectId.set(rel.projectId, rel);
  }

  for (const scr of scripts) {
    if (scr.ownerId !== ownerId) continue;
    registry.scriptsById.set(scr.id, scr);
    registry.scriptsByProjectAndSlug.set(`${scr.projectId}:${scr.slug}`, scr);
  }

  for (const project of projects) {
    if (project.ownerId === ownerId) {
      invalidateBotReadCache(project.id);
    }
  }

  return {
    syncedProjects: projects.length,
    syncedKeys: keys.length,
    syncedHwids: hwids.length,
    syncedScripts: scripts.length,
  };
}

const FETCHER_UA_PATTERNS = [
  /\bcurl\b/i,
  /\bwget\b/i,
  /\bpython-requests\b/i,
  /\bpython-urllib\b/i,
  /\bhttpie\b/i,
  /\bpostmanruntime\b/i,
  /\binsomnia\b/i,
  /\bheadlesschrome\b/i,
  /\bpuppeteer\b/i,
  /\bplaywright\b/i,
  /\bscrapy\b/i,
  /\bselenium\b/i,
  /\bburp/i,
  /\bluarmor-fetch\b/i,
];

export interface HeaderInspectionContext {
  userAgent: string;
  secFetchMode: string;
  secFetchDest: string;
  viaHeader: string;
  forwardedHeader: string;
  xForwardedFor: string;
  xZeroAuthClient: string;
  clientIp: string;
}

export interface AntiFetchCheckResult {
  allowed: boolean;
  httpStatus: number;
  outcome: LogOutcome;
  eventType?: SecurityEventType;
  severity?: 'low' | 'medium' | 'high' | 'critical';
  reasonCode: string;
  message: string;
  ipHash: string;
}

function recordStrikeAndCheckQuarantine(
  project: SyncedProjectState,
  ipHash: string
): boolean {
  const threshold = project.autoQuarantineThreshold ?? 5;
  if (threshold <= 0) return false;
  const registry = getRegistry();
  const key = `${project.id}:${ipHash}`;
  const current = registry.ipStrikes.get(key) || {
    strikes: 0,
    quarantinedUntilMs: 0,
  };
  current.strikes += 1;
  if (current.strikes >= threshold) {
    current.quarantinedUntilMs = Date.now() + 15 * 60_000;
  }
  registry.ipStrikes.set(key, current);
  return current.quarantinedUntilMs > Date.now();
}

export function inspectAntiFetchHeaders(
  project: SyncedProjectState,
  ctx: HeaderInspectionContext
): AntiFetchCheckResult {
  const ipHash = serverSha256(ctx.clientIp || '127.0.0.1');
  const registry = getRegistry();

  if (project.blockedIpHashes?.includes(ipHash)) {
    return {
      allowed: false,
      httpStatus: 403,
      outcome: 'fetcher_blocked',
      eventType: 'ip_quarantined',
      severity: 'high',
      reasonCode: 'ZA_IP_BLOCKED',
      message: 'Client IP address is blocked by project security policy.',
      ipHash,
    };
  }

  const strikeState = registry.ipStrikes.get(`${project.id}:${ipHash}`);
  if (strikeState && strikeState.quarantinedUntilMs > Date.now()) {
    return {
      allowed: false,
      httpStatus: 429,
      outcome: 'rate_limited',
      eventType: 'ip_quarantined',
      severity: 'high',
      reasonCode: 'ZA_IP_QUARANTINED',
      message: 'IP temporarily quarantined after repeated anti-fetch violations.',
      ipHash,
    };
  }

  if (!project.antiFetchEnabled) {
    return {
      allowed: true,
      httpStatus: 200,
      outcome: 'success',
      reasonCode: 'ZA_OK',
      message: 'Anti-fetch check passed.',
      ipHash,
    };
  }

  // 1. Proxy Relay Shield (blocks multi-hop XFF chains & proxy relay headers)
  if (project.blockProxyRelays) {
    const hopCount = ctx.xForwardedFor
      ? ctx.xForwardedFor.split(',').map((s) => s.trim()).filter(Boolean).length
      : 0;
    const hasProxyHeaders = Boolean(ctx.viaHeader || ctx.forwardedHeader);
    if (hasProxyHeaders || hopCount > 2) {
      recordStrikeAndCheckQuarantine(project, ipHash);
      return {
        allowed: false,
        httpStatus: 403,
        outcome: 'proxy_blocked',
        eventType: 'proxy_relay_blocked',
        severity: 'high',
        reasonCode: 'ZA_PROXY_RELAY_DETECTED',
        message: 'Unauthorized HTTP proxy relay or multi-hop forwarding chain detected.',
        ipHash,
      };
    }
  }

  // 2. Browser / CLI Fetcher Shield
  if (project.blockBrowserFetchers) {
    const ua = ctx.userAgent || '';
    const isKnownFetcher = FETCHER_UA_PATTERNS.some((re) => re.test(ua));
    const isBrowserNavigation =
      ctx.secFetchMode === 'navigate' || ctx.secFetchDest === 'document';
    const isRawBrowserWithoutSdk =
      /mozilla\/5\.0/i.test(ua) &&
      !ctx.xZeroAuthClient &&
      Boolean(ctx.secFetchMode);

    if (isKnownFetcher || isBrowserNavigation || isRawBrowserWithoutSdk) {
      recordStrikeAndCheckQuarantine(project, ipHash);
      return {
        allowed: false,
        httpStatus: 403,
        outcome: 'fetcher_blocked',
        eventType: 'fetcher_blocked',
        severity: 'medium',
        reasonCode: 'ZA_FETCHER_BLOCKED',
        message: 'Automated script fetcher or browser dump attempt blocked.',
        ipHash,
      };
    }
  }

  return {
    allowed: true,
    httpStatus: 200,
    outcome: 'success',
    reasonCode: 'ZA_OK',
    message: 'Anti-fetch checks passed.',
    ipHash,
  };
}

export function issueChallengeNonce(params: {
  apiKey?: string;
  projectId?: string;
  licenseKey: string;
  hwid: string;
  headers: HeaderInspectionContext;
  inlineProject?: SyncedProjectState;
}): {
  httpStatus: number;
  ok: boolean;
  errorCode: string;
  message: string;
  projectId: string;
  ipHash: string;
  nonce?: string;
  expiresAt?: string;
  algorithm?: 'SHA256-NONCE';
  challengeDigest?: string;
  eventType?: SecurityEventType;
} {
  const registry = getRegistry();
  let project = params.inlineProject;
  if (!project && params.apiKey) {
    project = registry.projectsByHash.get(serverSha256(params.apiKey.trim()));
  } else if (!project && params.projectId) {
    project = registry.projectsById.get(params.projectId);
  }

  const ipHash = serverSha256(params.headers.clientIp || '127.0.0.1');
  if (!project) {
    return {
      httpStatus: 401,
      ok: false,
      errorCode: 'ZA_INVALID_PROJECT_KEY',
      message: 'Unrecognized project credential.',
      projectId: '',
      ipHash,
    };
  }

  const shieldCheck = inspectAntiFetchHeaders(project, params.headers);
  if (!shieldCheck.allowed) {
    return {
      httpStatus: shieldCheck.httpStatus,
      ok: false,
      errorCode: shieldCheck.reasonCode,
      message: shieldCheck.message,
      projectId: project.id,
      ipHash,
      eventType: shieldCheck.eventType,
    };
  }

  const nonce = randomBytes(16).toString('hex');
  const expiresAtMs = Date.now() + 30_000;
  const expectedProof = serverSha256(
    `${nonce}:${params.licenseKey.trim().toUpperCase()}:${params.hwid.trim()}`
  );

  registry.challenges.set(nonce, {
    nonce,
    projectId: project.id,
    ipHash,
    expectedProof,
    expiresAtMs,
    consumed: false,
  });

  // Prune expired nonces opportunistically
  if (registry.challenges.size > 5000) {
    const now = Date.now();
    for (const [k, entry] of registry.challenges.entries()) {
      if (entry.expiresAtMs < now || entry.consumed) {
        registry.challenges.delete(k);
      }
    }
  }

  return {
    httpStatus: 200,
    ok: true,
    errorCode: 'ZA_CHALLENGE_ISSUED',
    message: 'Single-use challenge nonce issued (30s TTL).',
    projectId: project.id,
    ipHash,
    nonce,
    expiresAt: new Date(expiresAtMs).toISOString(),
    algorithm: 'SHA256-NONCE',
    challengeDigest: expectedProof,
  };
}

function validateAndConsumeChallenge(
  project: SyncedProjectState,
  ipHash: string,
  licenseKey: string,
  hwid: string,
  nonce?: string,
  challengeProof?: string
): {
  ok: boolean;
  httpStatus: number;
  outcome: LogOutcome;
  errorCode: string;
  message: string;
  eventType?: SecurityEventType;
} {
  if (!project.requireChallengeHandshake) {
    return {
      ok: true,
      httpStatus: 200,
      outcome: 'success',
      errorCode: 'ZA_OK',
      message: 'Handshake optional.',
    };
  }

  if (!nonce || !challengeProof) {
    return {
      ok: false,
      httpStatus: 403,
      outcome: 'replay_blocked',
      errorCode: 'ZA_CHALLENGE_REQUIRED',
      message: 'Project requires a signed single-use challenge nonce from /api/v1/challenge.',
      eventType: 'challenge_failed',
    };
  }

  const registry = getRegistry();
  const entry = registry.challenges.get(nonce);
  if (!entry || entry.projectId !== project.id) {
    recordStrikeAndCheckQuarantine(project, ipHash);
    return {
      ok: false,
      httpStatus: 403,
      outcome: 'replay_blocked',
      errorCode: 'ZA_CHALLENGE_INVALID',
      message: 'Challenge nonce is invalid or unknown.',
      eventType: 'challenge_failed',
    };
  }

  if (entry.consumed) {
    recordStrikeAndCheckQuarantine(project, ipHash);
    return {
      ok: false,
      httpStatus: 403,
      outcome: 'replay_blocked',
      errorCode: 'ZA_REPLAY_DETECTED',
      message: 'Challenge nonce was already consumed (replay attack blocked).',
      eventType: 'replay_attack',
    };
  }

  if (Date.now() > entry.expiresAtMs) {
    registry.challenges.delete(nonce);
    return {
      ok: false,
      httpStatus: 403,
      outcome: 'replay_blocked',
      errorCode: 'ZA_CHALLENGE_EXPIRED',
      message: 'Challenge nonce expired after 30 seconds.',
      eventType: 'challenge_failed',
    };
  }

  const recomputed = serverSha256(
    `${nonce}:${licenseKey.trim().toUpperCase()}:${hwid.trim()}`
  );
  if (challengeProof !== entry.expectedProof || challengeProof !== recomputed) {
    recordStrikeAndCheckQuarantine(project, ipHash);
    return {
      ok: false,
      httpStatus: 403,
      outcome: 'replay_blocked',
      errorCode: 'ZA_CHALLENGE_MISMATCH',
      message: 'Challenge signature mismatch for supplied key and HWID.',
      eventType: 'challenge_failed',
    };
  }

  entry.consumed = true;
  return {
    ok: true,
    httpStatus: 200,
    outcome: 'success',
    errorCode: 'ZA_OK',
    message: 'Challenge verified.',
  };
}

export interface VerifyExecutionResult {
  httpStatus: number;
  valid: boolean;
  outcome: LogOutcome;
  errorCode: string;
  message: string;
  projectId: string;
  keyId: string;
  hwidHash: string;
  ipHash: string;
  shouldBindHwid: boolean;
  shouldRedeemKey: boolean;
  computedExpiresAt: string;
  latencyMs: number;
  securityEventType?: SecurityEventType;
  runtimeVars?: Record<string, string>;
  release?: {
    id: string;
    version: string;
    checksumSha256: string;
    scriptContent: string;
  } | null;
  license?: {
    keyId: string;
    type: string;
    status: string;
    expiresAt: string;
    maxDevices: number;
    boundDevices: number;
  };
}

export function evaluateLicenseVerification(params: {
  apiKey?: string;
  projectId?: string;
  licenseKey: string;
  hwid?: string;
  nonce?: string;
  challengeProof?: string;
  clientIp: string;
  headers?: HeaderInspectionContext;
  mode: 'verify' | 'redeem' | 'loader';
  inlineProject?: SyncedProjectState;
  inlineKey?: SyncedKeyState;
  inlineHwids?: SyncedHwidState[];
  inlineRelease?: SyncedReleaseState;
}): VerifyExecutionResult {
  const startedAt = Date.now();
  const registry = getRegistry();
  const ipHash = serverSha256(params.clientIp || '127.0.0.1');

  const rateScope = params.projectId || params.apiKey?.slice(0, 16) || params.clientIp;
  const rate = checkSlidingRateLimit(`${params.clientIp}:${rateScope}`, 60);
  if (!rate.allowed) {
    return {
      httpStatus: 429,
      valid: false,
      outcome: 'rate_limited',
      errorCode: 'ZA_RATE_LIMITED',
      message: `Rate limit exceeded. Retry in ${rate.resetInSec}s.`,
      projectId: params.projectId || '',
      keyId: '',
      hwidHash: '',
      ipHash,
      shouldBindHwid: false,
      shouldRedeemKey: false,
      computedExpiresAt: '',
      latencyMs: Date.now() - startedAt,
    };
  }

  let project: SyncedProjectState | undefined = params.inlineProject;
  if (!project && params.apiKey) {
    const hash = serverSha256(params.apiKey.trim());
    project = registry.projectsByHash.get(hash);
  } else if (!project && params.projectId) {
    project = registry.projectsById.get(params.projectId);
  }

  if (!project) {
    return {
      httpStatus: 401,
      valid: false,
      outcome: 'invalid_key',
      errorCode: 'ZA_INVALID_PROJECT_KEY',
      message: 'Invalid or unrecognized project API credential.',
      projectId: '',
      keyId: '',
      hwidHash: '',
      ipHash,
      shouldBindHwid: false,
      shouldRedeemKey: false,
      computedExpiresAt: '',
      latencyMs: Date.now() - startedAt,
    };
  }

  // Enforce Anti-Fetch & Proxy Relay Shield
  if (params.headers) {
    const shield = inspectAntiFetchHeaders(project, params.headers);
    if (!shield.allowed) {
      return {
        httpStatus: shield.httpStatus,
        valid: false,
        outcome: shield.outcome,
        errorCode: shield.reasonCode,
        message: shield.message,
        projectId: project.id,
        keyId: '',
        hwidHash: '',
        ipHash: shield.ipHash,
        shouldBindHwid: false,
        shouldRedeemKey: false,
        computedExpiresAt: '',
        latencyMs: Date.now() - startedAt,
        securityEventType: shield.eventType,
      };
    }
  }

  // Enforce single-use challenge handshake when enabled
  if (params.mode !== 'redeem') {
    const challengeRes = validateAndConsumeChallenge(
      project,
      ipHash,
      params.licenseKey,
      params.hwid || '',
      params.nonce,
      params.challengeProof
    );
    if (!challengeRes.ok) {
      return {
        httpStatus: challengeRes.httpStatus,
        valid: false,
        outcome: challengeRes.outcome,
        errorCode: challengeRes.errorCode,
        message: challengeRes.message,
        projectId: project.id,
        keyId: '',
        hwidHash: '',
        ipHash,
        shouldBindHwid: false,
        shouldRedeemKey: false,
        computedExpiresAt: '',
        latencyMs: Date.now() - startedAt,
        securityEventType: challengeRes.eventType,
      };
    }
  }

  if (!project.isActive) {
    return {
      httpStatus: 403,
      valid: false,
      outcome: 'revoked',
      errorCode: 'ZA_PROJECT_DISABLED',
      message: 'Authentication is currently paused for this project.',
      projectId: project.id,
      keyId: '',
      hwidHash: '',
      ipHash,
      shouldBindHwid: false,
      shouldRedeemKey: false,
      computedExpiresAt: '',
      latencyMs: Date.now() - startedAt,
    };
  }

  const normalizedKeyCode = params.licenseKey.trim().toUpperCase();
  const keyDoc =
    params.inlineKey ||
    registry.keysByProjectAndCode.get(`${project.id}:${normalizedKeyCode}`);

  if (!keyDoc) {
    return {
      httpStatus: 404,
      valid: false,
      outcome: 'invalid_key',
      errorCode: 'ZA_INVALID_KEY',
      message: 'License key does not exist for this project.',
      projectId: project.id,
      keyId: '',
      hwidHash: params.hwid ? serverSha256(params.hwid.trim()) : '',
      ipHash,
      shouldBindHwid: false,
      shouldRedeemKey: false,
      computedExpiresAt: '',
      latencyMs: Date.now() - startedAt,
    };
  }

  if (keyDoc.status === 'revoked') {
    return {
      httpStatus: 403,
      valid: false,
      outcome: 'revoked',
      errorCode: 'ZA_KEY_REVOKED',
      message: 'License key has been revoked by the developer.',
      projectId: project.id,
      keyId: keyDoc.id,
      hwidHash: params.hwid ? serverSha256(params.hwid.trim()) : '',
      ipHash,
      shouldBindHwid: false,
      shouldRedeemKey: false,
      computedExpiresAt: keyDoc.expiresAt,
      latencyMs: Date.now() - startedAt,
    };
  }

  let effectiveExpiresAt = keyDoc.expiresAt;
  let shouldRedeemKey = false;
  if (!keyDoc.redeemedAt && (params.mode === 'redeem' || keyDoc.type !== 'permanent')) {
    shouldRedeemKey = true;
    if (keyDoc.durationDays > 0 && !effectiveExpiresAt) {
      const expiry = new Date(Date.now() + keyDoc.durationDays * 86_400_000);
      effectiveExpiresAt = expiry.toISOString();
    }
  }

  if (
    keyDoc.status === 'expired' ||
    (effectiveExpiresAt && new Date(effectiveExpiresAt).getTime() <= Date.now())
  ) {
    return {
      httpStatus: 403,
      valid: false,
      outcome: 'expired',
      errorCode: 'ZA_KEY_EXPIRED',
      message: 'License key has expired.',
      projectId: project.id,
      keyId: keyDoc.id,
      hwidHash: params.hwid ? serverSha256(params.hwid.trim()) : '',
      ipHash,
      shouldBindHwid: false,
      shouldRedeemKey: false,
      computedExpiresAt: effectiveExpiresAt,
      latencyMs: Date.now() - startedAt,
    };
  }

  const hwidRaw = (params.hwid || '').trim();
  const hwidHash = hwidRaw ? serverSha256(hwidRaw) : '';
  const allHwids = params.inlineHwids || registry.hwidsByKeyId.get(keyDoc.id) || [];
  const activeBindings = allHwids.filter((b) => b.status === 'bound');
  let shouldBindHwid = false;

  if (project.hwidLockEnabled) {
    if (!hwidRaw) {
      return {
        httpStatus: 400,
        valid: false,
        outcome: 'hwid_mismatch',
        errorCode: 'ZA_HWID_REQUIRED',
        message: 'Hardware identifier (hwid) is required for this project.',
        projectId: project.id,
        keyId: keyDoc.id,
        hwidHash: '',
        ipHash,
        shouldBindHwid: false,
        shouldRedeemKey: false,
        computedExpiresAt: effectiveExpiresAt,
        latencyMs: Date.now() - startedAt,
      };
    }

    const alreadyBound = activeBindings.find((b) => b.hwidHash === hwidHash);
    if (!alreadyBound) {
      const limit = Math.min(keyDoc.maxDevices, project.maxDevicesPerKey);
      if (activeBindings.length >= limit) {
        const outcome =
          activeBindings.length === 1 && limit === 1 ? 'hwid_mismatch' : 'device_limit';
        const errorCode =
          outcome === 'hwid_mismatch' ? 'ZA_HWID_MISMATCH' : 'ZA_DEVICE_LIMIT';
        return {
          httpStatus: 403,
          valid: false,
          outcome,
          errorCode,
          message:
            outcome === 'hwid_mismatch'
              ? 'Hardware ID does not match the device bound to this license key.'
              : `Device limit reached (${activeBindings.length}/${limit}). Reset an existing device to continue.`,
          projectId: project.id,
          keyId: keyDoc.id,
          hwidHash,
          ipHash,
          shouldBindHwid: false,
          shouldRedeemKey: false,
          computedExpiresAt: effectiveExpiresAt,
          latencyMs: Date.now() - startedAt,
        };
      }
      shouldBindHwid = true;
    }
  }

  const boundCount = activeBindings.length + (shouldBindHwid ? 1 : 0);

  if (shouldRedeemKey && !params.inlineKey) {
    keyDoc.redeemedAt = new Date().toISOString();
    keyDoc.expiresAt = effectiveExpiresAt;
  }
  if (shouldBindHwid && !params.inlineHwids) {
    const current = registry.hwidsByKeyId.get(keyDoc.id) || [];
    current.push({
      id: `hwid_${serverSha256(hwidHash + keyDoc.id).slice(0, 12)}`,
      projectId: project.id,
      keyId: keyDoc.id,
      hwidHash,
      deviceLabel: `Device ${boundCount}`,
      osInfo: 'Verified Client',
      status: 'bound',
    });
    registry.hwidsByKeyId.set(keyDoc.id, current);
  }

  let activeReleasePayload: VerifyExecutionResult['release'] = null;
  if (params.mode === 'loader') {
    const rel = params.inlineRelease || registry.releasesByProjectId.get(project.id);
    if (!rel) {
      return {
        httpStatus: 404,
        valid: false,
        outcome: 'invalid_key',
        errorCode: 'ZA_NO_ACTIVE_RELEASE',
        message: 'No active script release deployed for this project.',
        projectId: project.id,
        keyId: keyDoc.id,
        hwidHash,
        ipHash,
        shouldBindHwid: false,
        shouldRedeemKey: false,
        computedExpiresAt: effectiveExpiresAt,
        latencyMs: Date.now() - startedAt,
      };
    }
    activeReleasePayload = {
      id: rel.id,
      version: rel.version,
      checksumSha256: rel.checksumSha256,
      scriptContent: rel.scriptContent,
    };
  }

  return {
    httpStatus: 200,
    valid: true,
    outcome: 'success',
    errorCode: 'ZA_OK',
    message:
      params.mode === 'redeem'
        ? 'License key redeemed and verified.'
        : params.mode === 'loader'
        ? 'Protected loader payload delivered.'
        : 'License key authenticated.',
    projectId: project.id,
    keyId: keyDoc.id,
    hwidHash,
    ipHash,
    shouldBindHwid,
    shouldRedeemKey,
    computedExpiresAt: effectiveExpiresAt,
    latencyMs: Math.max(1, Date.now() - startedAt),
    runtimeVars: project.runtimeVars || {},
    release: activeReleasePayload,
    license: {
      keyId: keyDoc.id,
      type: keyDoc.type,
      status: 'active',
      expiresAt: effectiveExpiresAt || 'never',
      maxDevices: Math.min(keyDoc.maxDevices, project.maxDevicesPerKey),
      boundDevices: boundCount,
    },
  };
}

export function evaluateCiDeployPush(params: {
  deployToken: string;
  projectId: string;
  version: string;
  scriptContent: string;
  changelog: string;
  clientIp: string;
}): {
  httpStatus: number;
  ok: boolean;
  errorCode: string;
  message: string;
  release?: SyncedReleaseState;
} {
  const registry = getRegistry();
  const project = registry.projectsById.get(params.projectId);
  if (!project || !project.deployTokenHash) {
    return {
      httpStatus: 401,
      ok: false,
      errorCode: 'ZA_INVALID_DEPLOY_TOKEN',
      message: 'Project not found or CI/CD deploy token not configured.',
    };
  }

  const providedHash = serverSha256(params.deployToken.trim());
  if (providedHash !== project.deployTokenHash) {
    return {
      httpStatus: 401,
      ok: false,
      errorCode: 'ZA_INVALID_DEPLOY_TOKEN',
      message: 'Deploy token verification failed.',
    };
  }

  if (
    project.allowedDeployIps &&
    project.allowedDeployIps.length > 0 &&
    !project.allowedDeployIps.includes(params.clientIp)
  ) {
    return {
      httpStatus: 403,
      ok: false,
      errorCode: 'ZA_DEPLOY_IP_NOT_ALLOWED',
      message: `CI runner IP (${params.clientIp}) is not in project allowedDeployIps.`,
    };
  }

  const checksumSha256 = serverSha256(params.scriptContent);
  const release: SyncedReleaseState = {
    id: `rel_${randomBytes(6).toString('hex')}`,
    projectId: project.id,
    ownerId: project.ownerId,
    version: params.version.trim(),
    changelog: params.changelog.trim(),
    scriptContent: params.scriptContent,
    checksumSha256,
    isActive: true,
    deploySource: 'ci_action',
  };

  registry.releasesByProjectId.set(project.id, release);
  return {
    httpStatus: 200,
    ok: true,
    errorCode: 'ZA_DEPLOY_ACCEPTED',
    message: `Release ${release.version} deployed to ZeroAuth edge cache.`,
    release,
  };
}

export interface HostedScriptFetchResult {
  httpStatus: number;
  valid: boolean;
  outcome: LogOutcome;
  errorCode: string;
  message: string;
  projectId: string;
  keyId: string;
  hwidHash: string;
  ipHash: string;
  latencyMs: number;
  securityEventType?: SecurityEventType;
  runtimeVars: Record<string, string>;
  script: {
    id: string;
    name: string;
    slug: string;
    language: string;
    version: string;
    checksumSha256: string;
    scriptContent: string;
    requireKey: boolean;
    antiFetchEnabled: boolean;
  } | null;
  license?: VerifyExecutionResult['license'] | null;
}

export function evaluateHostedScriptFetch(params: {
  scriptId?: string;
  projectId?: string;
  scriptSlug?: string;
  apiKey?: string;
  licenseKey?: string;
  hwid?: string;
  nonce?: string;
  challengeProof?: string;
  clientIp: string;
  headers: HeaderInspectionContext;
  inlineProject?: SyncedProjectState;
  inlineScript?: SyncedHostedScriptState;
  inlineKey?: SyncedKeyState;
  inlineHwids?: SyncedHwidState[];
}): HostedScriptFetchResult {
  const startedAt = Date.now();
  const registry = getRegistry();
  const ipHash = serverSha256(params.clientIp || '127.0.0.1');

  let project: SyncedProjectState | undefined = params.inlineProject;
  if (!project && params.apiKey) {
    project = registry.projectsByHash.get(serverSha256(params.apiKey.trim()));
  } else if (!project && params.projectId) {
    project = registry.projectsById.get(params.projectId);
  }

  let script: SyncedHostedScriptState | undefined = params.inlineScript;
  if (!script && params.scriptId) {
    script = registry.scriptsById.get(params.scriptId);
  }
  if (!script && project && params.scriptSlug) {
    script = registry.scriptsByProjectAndSlug.get(
      `${project.id}:${params.scriptSlug}`
    );
  }
  if (!project && script) {
    project = registry.projectsById.get(script.projectId);
  }

  if (!script || !project) {
    return {
      httpStatus: 404,
      valid: false,
      outcome: 'invalid_key',
      errorCode: 'ZA_SCRIPT_NOT_FOUND',
      message: 'Hosted script not found or project credentials not synced.',
      projectId: project?.id || params.projectId || '',
      keyId: '',
      hwidHash: '',
      ipHash,
      latencyMs: Date.now() - startedAt,
      runtimeVars: {},
      script: null,
      license: null,
    };
  }

  if (script.antiFetchEnabled) {
    const shieldProject: SyncedProjectState = {
      ...project,
      antiFetchEnabled: true,
    };
    const shield = inspectAntiFetchHeaders(shieldProject, params.headers);
    if (!shield.allowed) {
      return {
        httpStatus: shield.httpStatus,
        valid: false,
        outcome: shield.outcome,
        errorCode: shield.reasonCode,
        message: shield.message,
        projectId: project.id,
        keyId: '',
        hwidHash: '',
        ipHash: shield.ipHash,
        latencyMs: Date.now() - startedAt,
        securityEventType: shield.eventType,
        runtimeVars: {},
        script: null,
        license: null,
      };
    }
  }

  if (!project.isActive || !script.isActive) {
    return {
      httpStatus: 403,
      valid: false,
      outcome: 'revoked',
      errorCode: 'ZA_SCRIPT_DISABLED',
      message: 'Hosted script delivery is currently paused by the developer.',
      projectId: project.id,
      keyId: '',
      hwidHash: '',
      ipHash,
      latencyMs: Date.now() - startedAt,
      runtimeVars: {},
      script: null,
      license: null,
    };
  }

  if (script.requireKey) {
    if (!params.licenseKey || !params.licenseKey.trim()) {
      return {
        httpStatus: 401,
        valid: false,
        outcome: 'invalid_key',
        errorCode: 'ZA_KEY_REQUIRED',
        message: 'A valid license key is required to load this hosted script.',
        projectId: project.id,
        keyId: '',
        hwidHash: '',
        ipHash,
        latencyMs: Date.now() - startedAt,
        runtimeVars: {},
        script: null,
        license: null,
      };
    }

    const verifyRes = evaluateLicenseVerification({
      apiKey: params.apiKey,
      projectId: project.id,
      licenseKey: params.licenseKey,
      hwid: params.hwid,
      nonce: params.nonce,
      challengeProof: params.challengeProof,
      clientIp: params.clientIp,
      headers: params.headers,
      mode: 'verify',
      inlineProject: project,
      inlineKey: params.inlineKey,
      inlineHwids: params.inlineHwids,
    });

    if (!verifyRes.valid) {
      return {
        httpStatus: verifyRes.httpStatus,
        valid: false,
        outcome: verifyRes.outcome,
        errorCode: verifyRes.errorCode,
        message: verifyRes.message,
        projectId: verifyRes.projectId,
        keyId: verifyRes.keyId,
        hwidHash: verifyRes.hwidHash,
        ipHash: verifyRes.ipHash,
        latencyMs: verifyRes.latencyMs,
        securityEventType: verifyRes.securityEventType,
        runtimeVars: {},
        script: null,
        license: null,
      };
    }

    return {
      httpStatus: 200,
      valid: true,
      outcome: 'success',
      errorCode: 'ZA_OK',
      message: `Hosted script "${script.name}" authenticated and delivered.`,
      projectId: project.id,
      keyId: verifyRes.keyId,
      hwidHash: verifyRes.hwidHash,
      ipHash: verifyRes.ipHash,
      latencyMs: Math.max(1, Date.now() - startedAt),
      runtimeVars: project.runtimeVars || {},
      script: {
        id: script.id,
        name: script.name,
        slug: script.slug,
        language: script.language,
        version: script.version,
        checksumSha256: script.checksumSha256,
        scriptContent: script.scriptContent,
        requireKey: script.requireKey,
        antiFetchEnabled: script.antiFetchEnabled,
      },
      license: verifyRes.license ?? null,
    };
  }

  // Keyless hosted script with optional challenge handshake
  const challengeRes = validateAndConsumeChallenge(
    project,
    ipHash,
    params.licenseKey || script.slug,
    params.hwid || 'keyless',
    params.nonce,
    params.challengeProof
  );
  if (!challengeRes.ok) {
    return {
      httpStatus: challengeRes.httpStatus,
      valid: false,
      outcome: challengeRes.outcome,
      errorCode: challengeRes.errorCode,
      message: challengeRes.message,
      projectId: project.id,
      keyId: '',
      hwidHash: '',
      ipHash,
      latencyMs: Date.now() - startedAt,
      securityEventType: challengeRes.eventType,
      runtimeVars: {},
      script: null,
      license: null,
    };
  }

  return {
    httpStatus: 200,
    valid: true,
    outcome: 'success',
    errorCode: 'ZA_OK',
    message: `Hosted script "${script.name}" delivered.`,
    projectId: project.id,
    keyId: '',
    hwidHash: '',
    ipHash,
    latencyMs: Math.max(1, Date.now() - startedAt),
    runtimeVars: project.runtimeVars || {},
    script: {
      id: script.id,
      name: script.name,
      slug: script.slug,
      language: script.language,
      version: script.version,
      checksumSha256: script.checksumSha256,
      scriptContent: script.scriptContent,
      requireKey: script.requireKey,
      antiFetchEnabled: script.antiFetchEnabled,
    },
    license: null,
  };
}

export function recordEngineTelemetrySample(sample: EngineTelemetrySample): void {
  const registry = getRegistry();
  registry.telemetrySamples.push(sample);
  if (registry.telemetrySamples.length > 120) {
    registry.telemetrySamples.shift();
  }
}

export function getEngineTelemetrySnapshot() {
  const registry = getRegistry();
  const now = Date.now();
  let activeChallenges = 0;
  for (const ch of registry.challenges.values()) {
    if (!ch.consumed && ch.expiresAtMs > now) activeChallenges += 1;
  }

  let quarantinedIps = 0;
  for (const st of registry.ipStrikes.values()) {
    if (st.quarantinedUntilMs > now) quarantinedIps += 1;
  }

  return {
    startedAtMs: registry.startedAtMs,
    trackedProjects: registry.projectsById.size,
    trackedScripts: registry.scriptsById.size,
    trackedKeys: registry.keysByProjectAndCode.size,
    activeChallenges,
    quarantinedIps,
    samples: [...registry.telemetrySamples],
  };
}

export interface PublicKeyPortalView {
  found: boolean;
  isDemo: boolean;
  projectId: string;
  slug: string;
  projectName: string;
  keySystemConfig: KeySystemConfig;
  robloxGuiConfig: RobloxGuiConfig;
}

const DEMO_PORTAL_VIEW: PublicKeyPortalView = {
  found: true,
  isDemo: true,
  projectId: 'proj_demo_hub',
  slug: 'demo',
  projectName: 'Zero Hub (DEMO)',
  keySystemConfig: {
    mode: 'checkpoints',
    checkpointCount: 2,
    provider: 'chained',
    providerChain: ['lootlabs', 'linkvertise', 'workink', 'turnstile'],
    checkpointUrl: '',
    linkvertiseUserId: '',
    lootlabsTasks: 3,
    lootlabsTheme: 1,
    keyDurationHours: 24,
    antiBypassSeconds: 5,
    requireTurnstile: false,
    strictReferrerCheck: false,
    oneKeyPerClickId: true,
  },
  robloxGuiConfig: {
    mode: 'builtin_ui',
    hubTitle: 'Zero Hub (DEMO)',
    subtitle: 'DEMO · Complete 2 sample checkpoints to test a 24-hour script key',
    accentColor: '#8B5CF6',
    discordInvite: 'https://discord.gg/zeroauth',
    scriptId: 'scr_demo_01',
  },
};

function getOrCreateStatsBucket(projectKey: string): AntiBypassAnalyticsSnapshot {
  const registry = getRegistry();
  let bucket = registry.antiBypassStats.get(projectKey);
  if (!bucket) {
    bucket = {
      initialRequests: 0,
      completedSteps: 0,
      bypassBlocked: 0,
      keysIssued: 0,
      byProvider: {},
      recentBlocked: [],
    };
    registry.antiBypassStats.set(projectKey, bucket);
  }
  return bucket;
}

export function recordAntiBypassStat(params: {
  projectId: string;
  kind: 'initial' | 'step_completed' | 'bypass_blocked' | 'key_issued';
  provider: string;
  reasonCode?: string;
  ipHash?: string;
}): void {
  const key = params.projectId || 'proj_demo_hub';
  const bucket = getOrCreateStatsBucket(key);
  const prov = (params.provider || 'lootlabs').toLowerCase();
  if (!bucket.byProvider[prov]) {
    bucket.byProvider[prov] = { started: 0, completed: 0, blocked: 0 };
  }

  if (params.kind === 'initial') {
    bucket.initialRequests += 1;
    bucket.byProvider[prov].started += 1;
  } else if (params.kind === 'step_completed') {
    bucket.completedSteps += 1;
    bucket.byProvider[prov].completed += 1;
  } else if (params.kind === 'bypass_blocked') {
    bucket.bypassBlocked += 1;
    bucket.byProvider[prov].blocked += 1;
    bucket.recentBlocked.unshift({
      reasonCode: params.reasonCode || 'ZA_ANTI_BYPASS',
      provider: prov,
      ipHashPreview: (params.ipHash || '').slice(0, 12),
      timestamp: new Date().toISOString(),
    });
    if (bucket.recentBlocked.length > 20) {
      bucket.recentBlocked.length = 20;
    }
  } else if (params.kind === 'key_issued') {
    bucket.keysIssued += 1;
  }
}

export function getAntiBypassStats(projectId: string): AntiBypassAnalyticsSnapshot {
  const bucket = getOrCreateStatsBucket(projectId || 'proj_demo_hub');
  return {
    initialRequests: bucket.initialRequests,
    completedSteps: bucket.completedSteps,
    bypassBlocked: bucket.bypassBlocked,
    keysIssued: bucket.keysIssued,
    byProvider: { ...bucket.byProvider },
    recentBlocked: [...bucket.recentBlocked],
  };
}

export function getPublicKeySystemPortal(slug: string): PublicKeyPortalView {
  const cleanSlug = slug.trim().toLowerCase();
  if (cleanSlug === 'demo' || cleanSlug === 'demo-hub') {
    return DEMO_PORTAL_VIEW;
  }

  const registry = getRegistry();
  const project = registry.projectsBySlug.get(cleanSlug);
  if (!project || !project.isActive) {
    return {
      ...DEMO_PORTAL_VIEW,
      found: false,
      isDemo: false,
      projectId: '',
      slug: cleanSlug,
      projectName: cleanSlug,
    };
  }

  const cfg = project.keySystemConfig;
  return {
    found: true,
    isDemo: false,
    projectId: project.id,
    slug: project.slug,
    projectName: project.name,
    keySystemConfig: {
      mode: cfg?.mode ?? 'checkpoints',
      checkpointCount: cfg?.checkpointCount ?? 2,
      provider: cfg?.provider ?? 'lootlabs',
      providerChain: cfg?.providerChain ?? ['lootlabs', 'linkvertise'],
      checkpointUrl: cfg?.checkpointUrl ?? '',
      linkvertiseUserId: cfg?.linkvertiseUserId ?? '',
      lootlabsTasks: cfg?.lootlabsTasks ?? 3,
      lootlabsTheme: cfg?.lootlabsTheme ?? 1,
      keyDurationHours: cfg?.keyDurationHours ?? 24,
      antiBypassSeconds: cfg?.antiBypassSeconds ?? 5,
      requireTurnstile: cfg?.requireTurnstile ?? true,
      strictReferrerCheck: cfg?.strictReferrerCheck ?? false,
      oneKeyPerClickId: cfg?.oneKeyPerClickId ?? true,
    },
    robloxGuiConfig: project.robloxGuiConfig ?? {
      mode: 'builtin_ui',
      hubTitle: project.name,
      subtitle: 'Complete checkpoints to receive your HWID-bound Roblox key',
      accentColor: '#8B5CF6',
      discordInvite: '',
      scriptId: '',
    },
  };
}

export function getProjectKeySystemConfig(
  projectId: string
): KeySystemConfig | null {
  if (!projectId) return null;
  const registry = getRegistry();
  return registry.projectsById.get(projectId)?.keySystemConfig ?? null;
}

export function startCheckpointSession(
  slug: string,
  clientIp = '127.0.0.1'
): {
  ok: boolean;
  message?: string;
  sessionToken?: string;
  currentStep?: number;
  totalSteps?: number;
  currentProvider?: KeyCheckpointProvider;
  activeNonce?: string;
  antiBypassSeconds?: number;
  portal?: PublicKeyPortalView;
} {
  const portal = getPublicKeySystemPortal(slug);
  if (!portal.found) {
    return { ok: false, message: 'Key system project not found or paused.' };
  }

  const registry = getRegistry();
  const token = `kf_sess_${randomBytes(18).toString('hex')}`;
  const activeNonce = randomBytes(12).toString('hex');
  const now = Date.now();
  const ipHash = serverSha256(clientIp || '127.0.0.1');
  const totalSteps =
    portal.keySystemConfig.mode === 'keyless'
      ? 1
      : Math.max(1, Math.min(4, portal.keySystemConfig.checkpointCount || 2));
  const antiBypassSeconds = Math.max(
    3,
    Math.min(120, portal.keySystemConfig.antiBypassSeconds || 5)
  );
  const currentProvider = resolveStepProvider(portal.keySystemConfig, 1);

  registry.checkpointSessions.set(token, {
    token,
    slug: portal.slug,
    projectId: portal.projectId,
    ipHash,
    currentStep: 1,
    totalSteps,
    currentProvider,
    activeNonce,
    callbackVerifiedStep: 0,
    antiBypassMs: antiBypassSeconds * 1000,
    stepStartedAtMs: now,
    expiresAtMs: now + 30 * 60_000,
  });

  recordAntiBypassStat({
    projectId: portal.projectId,
    kind: 'initial',
    provider: currentProvider,
  });

  // Cleanup stale sessions & expired nonces
  if (registry.checkpointSessions.size > 400) {
    for (const [k, s] of registry.checkpointSessions.entries()) {
      if (s.expiresAtMs < now) registry.checkpointSessions.delete(k);
    }
  }
  if (registry.usedCallbackNonces.size > 1500) {
    for (const [k, exp] of registry.usedCallbackNonces.entries()) {
      if (exp < now) registry.usedCallbackNonces.delete(k);
    }
  }
  if (registry.grantedClickIds.size > 1500) {
    for (const [k, entry] of registry.grantedClickIds.entries()) {
      if (entry.expiresAtMs < now) registry.grantedClickIds.delete(k);
    }
  }

  return {
    ok: true,
    sessionToken: token,
    currentStep: 1,
    totalSteps,
    currentProvider,
    activeNonce,
    antiBypassSeconds,
    portal,
  };
}

export function getCheckpointSessionInfo(sessionToken: string): {
  ok: boolean;
  portal?: PublicKeyPortalView;
  sessionToken?: string;
  currentStep?: number;
  totalSteps?: number;
  currentProvider?: KeyCheckpointProvider;
  activeNonce?: string;
  callbackVerifiedStep?: number;
  remainingSeconds?: number;
  issuedKey?: string;
  issuedExpiresAt?: string;
} {
  const registry = getRegistry();
  const session = registry.checkpointSessions.get(sessionToken);
  const now = Date.now();
  if (!session || session.expiresAtMs < now) {
    return { ok: false };
  }
  const portal = getPublicKeySystemPortal(session.slug);
  if (!portal.found) return { ok: false };
  const remainingMs = Math.max(0, session.antiBypassMs - (now - session.stepStartedAtMs));
  return {
    ok: true,
    portal,
    sessionToken: session.token,
    currentStep: session.currentStep,
    totalSteps: session.totalSteps,
    currentProvider: session.currentProvider,
    activeNonce: session.activeNonce,
    callbackVerifiedStep: session.callbackVerifiedStep,
    remainingSeconds: Math.ceil(remainingMs / 1000),
    issuedKey: session.issuedKey,
    issuedExpiresAt: session.issuedExpiresAt,
  };
}

export function markCheckpointCallbackVerified(params: {
  sessionToken: string;
  nonce: string;
  ipHash: string;
  clickId?: string;
  oneKeyPerClickId?: boolean;
}): {
  ok: boolean;
  errorCode?: string;
  message: string;
  session?: CheckpointSessionEntry;
  portal?: PublicKeyPortalView;
  readyToClaim?: boolean;
} {
  const registry = getRegistry();
  const now = Date.now();
  const session = registry.checkpointSessions.get(params.sessionToken);

  if (!session || session.expiresAtMs < now) {
    return {
      ok: false,
      errorCode: 'ZA_CHECKPOINT_EXPIRED',
      message: 'Checkpoint session expired. Restart verification.',
    };
  }

  const portal = getPublicKeySystemPortal(session.slug);

  // Replay check on callback nonce (single-use)
  if (registry.usedCallbackNonces.has(params.nonce)) {
    recordAntiBypassStat({
      projectId: session.projectId,
      kind: 'bypass_blocked',
      provider: session.currentProvider,
      reasonCode: 'ZA_REPLAY_BLOCKED',
      ipHash: params.ipHash,
    });
    return {
      ok: false,
      errorCode: 'ZA_REPLAY_BLOCKED',
      message: 'Callback token was already consumed. Refreshing or replaying links is blocked.',
    };
  }

  // PolygonCheckers: one key per click_id (anti-refresh abuse)
  if (params.oneKeyPerClickId && params.clickId) {
    const existingClick = registry.grantedClickIds.get(
      `${session.projectId}:${params.clickId}`
    );
    if (existingClick && existingClick.expiresAtMs > now) {
      recordAntiBypassStat({
        projectId: session.projectId,
        kind: 'bypass_blocked',
        provider: session.currentProvider,
        reasonCode: 'ZA_CLICK_ALREADY_GRANTED',
        ipHash: params.ipHash,
      });
      return {
        ok: false,
        errorCode: 'ZA_CLICK_ALREADY_GRANTED',
        message: 'A key was already granted for this LootLabs click_id.',
      };
    }
  }

  // ZeroAuth IP match check
  if (session.ipHash && params.ipHash && session.ipHash !== params.ipHash) {
    recordAntiBypassStat({
      projectId: session.projectId,
      kind: 'bypass_blocked',
      provider: session.currentProvider,
      reasonCode: 'ZA_IP_MISMATCH',
      ipHash: params.ipHash,
    });
    return {
      ok: false,
      errorCode: 'ZA_IP_MISMATCH',
      message: 'Client IP changed during checkpoint completion. Restart from /get-key.',
    };
  }

  // ZeroAuth minimum dwell check
  const elapsed = now - session.stepStartedAtMs;
  if (elapsed < session.antiBypassMs) {
    const remainingSeconds = Math.ceil((session.antiBypassMs - elapsed) / 1000);
    recordAntiBypassStat({
      projectId: session.projectId,
      kind: 'bypass_blocked',
      provider: session.currentProvider,
      reasonCode: 'ZA_TOO_FAST_BYPASS',
      ipHash: params.ipHash,
    });
    return {
      ok: false,
      errorCode: 'ZA_TOO_FAST_BYPASS',
      message: `Bypass attempt blocked: completed too quickly (${remainingSeconds}s remaining).`,
    };
  }

  // Consume nonce & advance step cleanly
  registry.usedCallbackNonces.set(params.nonce, now + 60 * 60_000);
  session.callbackVerifiedStep = session.currentStep;

  recordAntiBypassStat({
    projectId: session.projectId,
    kind: 'step_completed',
    provider: session.currentProvider,
  });

  if (session.currentStep < session.totalSteps) {
    session.currentStep += 1;
    session.currentProvider = resolveStepProvider(
      portal.keySystemConfig,
      session.currentStep
    );
    session.activeNonce = randomBytes(12).toString('hex');
    session.stepStartedAtMs = now;
    return {
      ok: true,
      message: `Checkpoint ${session.currentStep - 1} verified.`,
      session,
      portal,
      readyToClaim: false,
    };
  }

  return {
    ok: true,
    message: 'Final checkpoint verified. Ready to generate key.',
    session,
    portal,
    readyToClaim: true,
  };
}

export function advanceCheckpointSession(
  sessionToken: string,
  clientIp?: string
): {
  ok: boolean;
  errorCode?: string;
  message: string;
  currentStep?: number;
  totalSteps?: number;
  currentProvider?: KeyCheckpointProvider;
  readyToClaim?: boolean;
  remainingSeconds?: number;
} {
  const registry = getRegistry();
  const session = registry.checkpointSessions.get(sessionToken);
  const now = Date.now();

  if (!session || session.expiresAtMs < now) {
    return {
      ok: false,
      errorCode: 'ZA_CHECKPOINT_EXPIRED',
      message: 'Checkpoint session expired. Restart verification.',
    };
  }

  const reqIpHash = clientIp ? serverSha256(clientIp) : session.ipHash;
  if (session.ipHash && reqIpHash && session.ipHash !== reqIpHash) {
    recordAntiBypassStat({
      projectId: session.projectId,
      kind: 'bypass_blocked',
      provider: session.currentProvider,
      reasonCode: 'ZA_IP_MISMATCH',
      ipHash: reqIpHash,
    });
    return {
      ok: false,
      errorCode: 'ZA_IP_MISMATCH',
      message: 'IP mismatch detected during verification.',
    };
  }

  const elapsed = now - session.stepStartedAtMs;
  if (elapsed < session.antiBypassMs) {
    const remainingSeconds = Math.ceil((session.antiBypassMs - elapsed) / 1000);
    recordAntiBypassStat({
      projectId: session.projectId,
      kind: 'bypass_blocked',
      provider: session.currentProvider,
      reasonCode: 'ZA_ANTI_BYPASS',
      ipHash: reqIpHash,
    });
    return {
      ok: false,
      errorCode: 'ZA_ANTI_BYPASS',
      message: `Anti-bypass wait active. Please wait ${remainingSeconds}s before continuing.`,
      remainingSeconds,
    };
  }

  recordAntiBypassStat({
    projectId: session.projectId,
    kind: 'step_completed',
    provider: session.currentProvider,
  });

  const portal = getPublicKeySystemPortal(session.slug);

  if (session.currentStep >= session.totalSteps) {
    session.callbackVerifiedStep = session.currentStep;
    return {
      ok: true,
      message: 'All checkpoints verified. Ready to generate key.',
      currentStep: session.currentStep,
      totalSteps: session.totalSteps,
      currentProvider: session.currentProvider,
      readyToClaim: true,
    };
  }

  session.currentStep += 1;
  session.currentProvider = resolveStepProvider(
    portal.keySystemConfig,
    session.currentStep
  );
  session.activeNonce = randomBytes(12).toString('hex');
  session.stepStartedAtMs = now;
  return {
    ok: true,
    message: `Checkpoint ${session.currentStep - 1} completed.`,
    currentStep: session.currentStep,
    totalSteps: session.totalSteps,
    currentProvider: session.currentProvider,
    readyToClaim: false,
  };
}

export function claimCheckpointKey(
  sessionToken: string,
  options?: { clickId?: string; clientIp?: string }
): {
  ok: boolean;
  errorCode?: string;
  message: string;
  keyCode?: string;
  expiresAt?: string;
  durationHours?: number;
  projectId?: string;
  projectName?: string;
  slug?: string;
} {
  const registry = getRegistry();
  const session = registry.checkpointSessions.get(sessionToken);
  const now = Date.now();

  if (!session || session.expiresAtMs < now) {
    return {
      ok: false,
      errorCode: 'ZA_CHECKPOINT_EXPIRED',
      message: 'Checkpoint session expired. Please start again.',
    };
  }

  const reqIpHash = options?.clientIp
    ? serverSha256(options.clientIp)
    : session.ipHash;
  if (session.ipHash && reqIpHash && session.ipHash !== reqIpHash) {
    recordAntiBypassStat({
      projectId: session.projectId,
      kind: 'bypass_blocked',
      provider: session.currentProvider,
      reasonCode: 'ZA_IP_MISMATCH',
      ipHash: reqIpHash,
    });
    return {
      ok: false,
      errorCode: 'ZA_IP_MISMATCH',
      message: 'IP mismatch detected on final key claim.',
    };
  }

  if (session.currentStep < session.totalSteps) {
    return {
      ok: false,
      errorCode: 'ZA_CHECKPOINT_INCOMPLETE',
      message: `Complete checkpoint ${session.currentStep} of ${session.totalSteps} first.`,
    };
  }

  const alreadyCallbackVerified =
    session.callbackVerifiedStep >= session.totalSteps;
  const elapsed = now - session.stepStartedAtMs;
  if (!alreadyCallbackVerified && elapsed < session.antiBypassMs) {
    const remainingSeconds = Math.ceil((session.antiBypassMs - elapsed) / 1000);
    recordAntiBypassStat({
      projectId: session.projectId,
      kind: 'bypass_blocked',
      provider: session.currentProvider,
      reasonCode: 'ZA_ANTI_BYPASS',
      ipHash: reqIpHash,
    });
    return {
      ok: false,
      errorCode: 'ZA_ANTI_BYPASS',
      message: `Anti-bypass timer requires ${remainingSeconds}s more on the final checkpoint.`,
    };
  }

  const portal = getPublicKeySystemPortal(session.slug);
  const durationHours = Math.max(
    1,
    portal.keySystemConfig.keyDurationHours || 24
  );
  const expiresAt = new Date(now + durationHours * 3_600_000).toISOString();

  if (session.issuedKey) {
    return {
      ok: false,
      errorCode: 'ZA_KEY_ALREADY_GRANTED',
      message:
        'A key has already been generated for this session. Refreshing cannot mint another key.',
      keyCode: session.issuedKey,
      expiresAt: session.issuedExpiresAt || expiresAt,
      durationHours,
    };
  }

  const seg = () => randomBytes(2).toString('hex').toUpperCase();
  const keyCode = `ZA-KF-${seg()}-${seg()}-${seg()}`;
  session.issuedKey = keyCode;
  session.issuedExpiresAt = expiresAt;

  if (options?.clickId) {
    registry.grantedClickIds.set(`${session.projectId}:${options.clickId}`, {
      keyCode,
      expiresAtMs: now + durationHours * 3_600_000,
    });
  }

  const project = registry.projectsById.get(session.projectId);
  const keyRecord: SyncedKeyState = {
    id: `key_kf_${randomBytes(6).toString('hex')}`,
    projectId: session.projectId,
    ownerId: project?.ownerId || 'demo_owner',
    keyCode,
    type: 'timed',
    status: 'active',
    durationDays: Math.max(1, Math.ceil(durationHours / 24)),
    expiresAt,
    redeemedAt: new Date(now).toISOString(),
    maxDevices: project?.maxDevicesPerKey || 1,
  };
  registry.keysByProjectAndCode.set(
    `${session.projectId}:${keyCode}`,
    keyRecord
  );

  recordAntiBypassStat({
    projectId: session.projectId,
    kind: 'key_issued',
    provider: session.currentProvider,
  });

  return {
    ok: true,
    message: `Key issued for ${durationHours} hours.`,
    keyCode,
    expiresAt,
    durationHours,
    projectId: session.projectId,
    projectName: portal.projectName,
    slug: portal.slug,
  };
}

export function verifyKeySystemKey(params: {
  key: string;
  projectId?: string;
  slug?: string;
}): {
  valid: boolean;
  error?: string;
  expiresAt?: string;
  durationDays?: number;
  projectId?: string;
} {
  const cleanKey = params.key.trim().toUpperCase();
  if (!cleanKey) {
    return { valid: false, error: 'Missing license key.' };
  }

  const registry = getRegistry();
  let resolvedProjectId = params.projectId?.trim() || '';
  if (!resolvedProjectId && params.slug) {
    const cleanSlug = params.slug.trim().toLowerCase();
    if (cleanSlug === 'demo' || cleanSlug === 'demo-hub') {
      resolvedProjectId = 'proj_demo_hub';
    } else {
      resolvedProjectId = registry.projectsBySlug.get(cleanSlug)?.id || '';
    }
  }

  let matched: SyncedKeyState | undefined;
  if (resolvedProjectId) {
    matched = registry.keysByProjectAndCode.get(`${resolvedProjectId}:${cleanKey}`);
  } else {
    for (const candidate of registry.keysByProjectAndCode.values()) {
      if (candidate.keyCode === cleanKey) {
        matched = candidate;
        break;
      }
    }
  }

  if (!matched) {
    return { valid: false, error: 'Key not found or invalid.' };
  }
  if (matched.status === 'revoked') {
    return { valid: false, error: 'Key has been revoked.' };
  }
  if (
    matched.status === 'expired' ||
    (matched.expiresAt && new Date(matched.expiresAt).getTime() <= Date.now())
  ) {
    return { valid: false, error: 'Key has expired.' };
  }

  return {
    valid: true,
    expiresAt: matched.expiresAt || 'never',
    durationDays: matched.durationDays,
    projectId: matched.projectId,
  };
}

// ---------------------------------------------------------------------------
// Discord Bot API Engine Helpers
// ---------------------------------------------------------------------------

export function authenticateBotProject(
  apiKey?: string,
  inlineProject?: SyncedProjectState
): SyncedProjectState | null {
  if (inlineProject) return inlineProject;
  if (!apiKey || !apiKey.trim()) return null;
  const registry = getRegistry();
  const hash = serverSha256(apiKey.trim());
  return registry.projectsByHash.get(hash) || null;
}

export function buildPublicKeyPortalUrl(origin: string, slug: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const cleanSlug = encodeURIComponent((slug || 'demo').trim());
  try {
    const parsed = new URL(cleanOrigin);
    const host = parsed.hostname.toLowerCase();
    if (host === 'zeroauth.qd.je' || host.endsWith('.zeroauth.qd.je')) {
      return `https://key.zeroauth.qd.je/${cleanSlug}`;
    }
    if (host.startsWith('key.')) {
      return `${cleanOrigin}/${cleanSlug}`;
    }
  } catch {
    // Fallback to relative origin path
  }
  return `${cleanOrigin}/get-key/${cleanSlug}`;
}

export function buildScriptApiOrigin(origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  try {
    const parsed = new URL(cleanOrigin);
    const host = parsed.hostname.toLowerCase();
    if (host === 'zeroauth.qd.je' || host.endsWith('.zeroauth.qd.je')) {
      return 'https://api.zeroauth.qd.je';
    }
  } catch {
    // Keep original origin
  }
  return cleanOrigin;
}

export function botGetProjectStatus(project: SyncedProjectState, origin: string) {
  const registry = getRegistry();
  const projectKeys: SyncedKeyState[] = [];
  for (const k of registry.keysByProjectAndCode.values()) {
    if (k.projectId === project.id) {
      projectKeys.push(k);
    }
  }

  let activeKeys = 0;
  let revokedKeys = 0;
  let expiredKeys = 0;
  let boundDevices = 0;
  const now = Date.now();

  for (const k of projectKeys) {
    if (k.status === 'revoked') {
      revokedKeys += 1;
    } else if (
      k.status === 'expired' ||
      (k.expiresAt && new Date(k.expiresAt).getTime() <= now)
    ) {
      expiredKeys += 1;
    } else {
      activeKeys += 1;
    }

    const hwids = registry.hwidsByKeyId.get(k.id) || [];
    boundDevices += hwids.filter((h) => h.status === 'bound').length;
  }

  const scripts: Array<{
    id: string;
    name: string;
    slug: string;
    language: string;
    version: string;
    requireKey: boolean;
    isActive: boolean;
  }> = [];
  for (const s of registry.scriptsById.values()) {
    if (s.projectId === project.id) {
      scripts.push({
        id: s.id,
        name: s.name,
        slug: s.slug,
        language: s.language,
        version: s.version,
        requireKey: s.requireKey,
        isActive: s.isActive,
      });
    }
  }

  const cleanOrigin = origin.replace(/\/+$/, '');
  return {
    ok: true,
    errorCode: 'ZA_OK',
    project: {
      id: project.id,
      name: project.name,
      slug: project.slug,
      isActive: project.isActive,
      hwidLockEnabled: project.hwidLockEnabled,
      maxDevicesPerKey: project.maxDevicesPerKey,
      hwidResetCooldownHours: project.hwidResetCooldownHours,
      antiFetchEnabled: project.antiFetchEnabled ?? true,
    },
    metrics: {
      totalKeys: projectKeys.length,
      activeKeys,
      revokedKeys,
      expiredKeys,
      boundDevices,
      scriptsCount: scripts.length,
    },
    scripts,
    portal: {
      getKeyUrl: buildPublicKeyPortalUrl(cleanOrigin, project.slug),
      keySystemMode: project.keySystemConfig?.mode ?? 'checkpoints',
      checkpointCount: project.keySystemConfig?.checkpointCount ?? 2,
      keyDurationHours: project.keySystemConfig?.keyDurationHours ?? 24,
      provider: project.keySystemConfig?.provider ?? 'lootlabs',
      hubTitle: project.robloxGuiConfig?.hubTitle || project.name,
      discordInvite: project.robloxGuiConfig?.discordInvite || '',
    },
    discordBot: {
      guildId: project.discordBotConfig?.guildId || '',
      ownerDiscordUserId: project.discordBotConfig?.ownerDiscordUserId || '',
      buyerRoleId: project.discordBotConfig?.buyerRoleId || '',
      panelChannelId: project.discordBotConfig?.panelChannelId || '',
      allowMemberSelfService:
        project.discordBotConfig?.allowMemberSelfService ?? true,
      sensitiveCommandsPolicy: 'server_owner_only',
    },
  };
}

export function botMintKeys(
  project: SyncedProjectState,
  opts: {
    count?: number;
    type?: 'permanent' | 'timed' | 'subscription';
    durationDays?: number;
    maxDevices?: number;
    prefix?: string;
    discordUserId?: string;
    discordUsername?: string;
  }
) {
  const registry = getRegistry();
  const count = Math.max(1, Math.min(10, opts.count ?? 1));
  const type = opts.type ?? 'timed';
  const durationDays =
    type === 'permanent' ? 0 : Math.max(1, Math.min(3650, opts.durationDays ?? 30));
  const maxDevices = Math.max(
    1,
    Math.min(project.maxDevicesPerKey || 25, opts.maxDevices ?? 1)
  );
  const cleanPrefix =
    (opts.prefix || 'ZA')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6) || 'ZA';

  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = (len: number) => {
    const buf = randomBytes(len);
    let out = '';
    for (let i = 0; i < len; i++) {
      out += alphabet[buf[i] % alphabet.length];
    }
    return out;
  };

  const nowIso = new Date().toISOString();
  const expiresAt =
    type === 'permanent'
      ? ''
      : new Date(Date.now() + durationDays * 86_400_000).toISOString();

  const minted: SyncedKeyState[] = [];
  for (let i = 0; i < count; i++) {
    const keyCode = `${cleanPrefix}-${seg(4)}-${seg(4)}-${seg(4)}-${seg(4)}`;
    const record: SyncedKeyState = {
      id: `key_bot_${randomBytes(6).toString('hex')}`,
      projectId: project.id,
      ownerId: project.ownerId,
      keyCode,
      type,
      status: 'active',
      durationDays,
      expiresAt,
      redeemedAt: '',
      maxDevices,
    };
    registry.keysByProjectAndCode.set(`${project.id}:${keyCode}`, record);
    minted.push(record);
  }

  let linkedDiscordUserId: string | null = null;
  if (opts.discordUserId && minted[0]) {
    const link: DiscordKeyLink = {
      projectId: project.id,
      discordUserId: opts.discordUserId,
      discordUsername: opts.discordUsername,
      keyCode: minted[0].keyCode,
      linkedAt: nowIso,
    };
    registry.discordLinksByProjectAndUser.set(
      `${project.id}:${opts.discordUserId}`,
      link
    );
    registry.discordLinksByKey.set(`${project.id}:${minted[0].keyCode}`, link);
    linkedDiscordUserId = opts.discordUserId;
  }

  invalidateBotReadCache(project.id);

  return {
    ok: true,
    errorCode: 'ZA_OK',
    message: `Minted ${minted.length} ${type} license key${minted.length === 1 ? '' : 's'}.`,
    linkedDiscordUserId,
    keys: minted.map((k) => ({
      id: k.id,
      keyCode: k.keyCode,
      type: k.type,
      status: k.status,
      durationDays: k.durationDays,
      expiresAt: k.expiresAt || 'never',
      maxDevices: k.maxDevices,
    })),
  };
}

function resolveBotKey(
  project: SyncedProjectState,
  opts: { licenseKey?: string; discordUserId?: string }
): {
  keyDoc?: SyncedKeyState;
  link?: DiscordKeyLink;
} {
  const registry = getRegistry();
  if (opts.licenseKey && opts.licenseKey.trim()) {
    const code = opts.licenseKey.trim().toUpperCase();
    const keyDoc = registry.keysByProjectAndCode.get(`${project.id}:${code}`);
    const link = registry.discordLinksByKey.get(`${project.id}:${code}`);
    return { keyDoc, link };
  }
  if (opts.discordUserId && opts.discordUserId.trim()) {
    const link = registry.discordLinksByProjectAndUser.get(
      `${project.id}:${opts.discordUserId.trim()}`
    );
    if (!link) return {};
    const keyDoc = registry.keysByProjectAndCode.get(
      `${project.id}:${link.keyCode}`
    );
    return { keyDoc, link };
  }
  return {};
}

export function botLookupKey(
  project: SyncedProjectState,
  opts: { licenseKey?: string; discordUserId?: string }
) {
  const registry = getRegistry();
  const { keyDoc, link } = resolveBotKey(project, opts);
  if (!keyDoc) {
    return {
      ok: false,
      httpStatus: 404,
      errorCode: 'ZA_INVALID_KEY',
      message: opts.discordUserId
        ? 'No license key is linked to this Discord user for this project.'
        : 'License key not found in this project.',
    };
  }

  const isExpired =
    keyDoc.status === 'expired' ||
    (keyDoc.expiresAt && new Date(keyDoc.expiresAt).getTime() <= Date.now());
  const effectiveStatus =
    keyDoc.status === 'revoked' ? 'revoked' : isExpired ? 'expired' : 'active';

  const hwids = registry.hwidsByKeyId.get(keyDoc.id) || [];
  const boundHwids = hwids.filter((h) => h.status === 'bound');

  return {
    ok: true,
    httpStatus: 200,
    errorCode: 'ZA_OK',
    message: 'License key record retrieved.',
    key: {
      id: keyDoc.id,
      keyCode: keyDoc.keyCode,
      type: keyDoc.type,
      status: effectiveStatus,
      durationDays: keyDoc.durationDays,
      expiresAt: keyDoc.expiresAt || 'never',
      redeemedAt: keyDoc.redeemedAt || null,
      maxDevices: Math.min(keyDoc.maxDevices, project.maxDevicesPerKey),
      boundDevices: boundHwids.length,
      hwids: boundHwids.map((h) => ({
        id: h.id,
        deviceLabel: h.deviceLabel,
        osInfo: h.osInfo,
        hwidPreview: `${h.hwidHash.slice(0, 8)}...${h.hwidHash.slice(-4)}`,
      })),
    },
    discordLink: link
      ? {
          discordUserId: link.discordUserId,
          discordUsername: link.discordUsername || null,
          linkedAt: link.linkedAt,
        }
      : null,
  };
}

export function botLinkDiscordUser(
  project: SyncedProjectState,
  opts: { licenseKey: string; discordUserId: string; discordUsername?: string }
) {
  const registry = getRegistry();
  const code = opts.licenseKey.trim().toUpperCase();
  const keyDoc = registry.keysByProjectAndCode.get(`${project.id}:${code}`);

  if (!keyDoc) {
    return {
      ok: false,
      httpStatus: 404,
      errorCode: 'ZA_INVALID_KEY',
      message: 'License key does not exist in this project.',
    };
  }
  if (keyDoc.status === 'revoked') {
    return {
      ok: false,
      httpStatus: 403,
      errorCode: 'ZA_KEY_REVOKED',
      message: 'Cannot redeem a revoked license key.',
    };
  }
  if (
    keyDoc.status === 'expired' ||
    (keyDoc.expiresAt && new Date(keyDoc.expiresAt).getTime() <= Date.now())
  ) {
    return {
      ok: false,
      httpStatus: 403,
      errorCode: 'ZA_KEY_EXPIRED',
      message: 'Cannot redeem an expired license key.',
    };
  }

  const existingLink = registry.discordLinksByKey.get(`${project.id}:${code}`);
  if (existingLink && existingLink.discordUserId !== opts.discordUserId) {
    return {
      ok: false,
      httpStatus: 409,
      errorCode: 'ZA_KEY_ALREADY_LINKED',
      message: 'This license key is already linked to another Discord account.',
    };
  }

  if (!keyDoc.redeemedAt) {
    keyDoc.redeemedAt = new Date().toISOString();
    if (keyDoc.durationDays > 0 && !keyDoc.expiresAt) {
      keyDoc.expiresAt = new Date(
        Date.now() + keyDoc.durationDays * 86_400_000
      ).toISOString();
    }
  }

  const link: DiscordKeyLink = {
    projectId: project.id,
    discordUserId: opts.discordUserId,
    discordUsername: opts.discordUsername,
    keyCode: code,
    linkedAt: new Date().toISOString(),
  };
  registry.discordLinksByProjectAndUser.set(
    `${project.id}:${opts.discordUserId}`,
    link
  );
  registry.discordLinksByKey.set(`${project.id}:${code}`, link);

  invalidateBotReadCache(project.id);

  return {
    ok: true,
    httpStatus: 200,
    errorCode: 'ZA_OK',
    message: 'License key verified and linked to your Discord account.',
    key: {
      id: keyDoc.id,
      keyCode: keyDoc.keyCode,
      type: keyDoc.type,
      status: 'active',
      expiresAt: keyDoc.expiresAt || 'never',
      maxDevices: Math.min(keyDoc.maxDevices, project.maxDevicesPerKey),
    },
    discordLink: link,
  };
}

export function botResetHwid(
  project: SyncedProjectState,
  opts: { licenseKey?: string; discordUserId?: string; bypassCooldown?: boolean }
) {
  const registry = getRegistry();
  const { keyDoc } = resolveBotKey(project, opts);
  if (!keyDoc) {
    return {
      ok: false,
      httpStatus: 404,
      errorCode: 'ZA_INVALID_KEY',
      message: 'License key not found for reset.',
    };
  }

  if (keyDoc.status === 'revoked') {
    return {
      ok: false,
      httpStatus: 403,
      errorCode: 'ZA_KEY_REVOKED',
      message: 'Revoked keys cannot reset HWID.',
    };
  }

  const cooldownHours = Math.max(0, project.hwidResetCooldownHours || 0);
  const lastResetMs = registry.hwidResetTimestamps.get(keyDoc.id) || 0;
  const cooldownMs = cooldownHours * 3_600_000;
  const now = Date.now();

  if (!opts.bypassCooldown && cooldownMs > 0 && lastResetMs > 0 && now - lastResetMs < cooldownMs) {
    const remainingMin = Math.ceil((cooldownMs - (now - lastResetMs)) / 60_000);
    return {
      ok: false,
      httpStatus: 429,
      errorCode: 'ZA_HWID_COOLDOWN',
      message: `HWID reset cooldown active. Try again in ${remainingMin} minute(s).`,
      retryAfterMinutes: remainingMin,
    };
  }

  const hwids = registry.hwidsByKeyId.get(keyDoc.id) || [];
  let resetCount = 0;
  for (const h of hwids) {
    if (h.status === 'bound') {
      h.status = 'reset';
      resetCount += 1;
    }
  }
  registry.hwidResetTimestamps.set(keyDoc.id, now);
  invalidateBotReadCache(project.id);

  return {
    ok: true,
    httpStatus: 200,
    errorCode: 'ZA_OK',
    message:
      resetCount > 0
        ? `Cleared ${resetCount} bound hardware device(s) for key ${keyDoc.keyCode}.`
        : `Key ${keyDoc.keyCode} had no active bound hardware devices; reset slot ready.`,
    resetDevicesCount: resetCount,
    keyCode: keyDoc.keyCode,
    cooldownHours,
  };
}

export function botRevokeKey(project: SyncedProjectState, licenseKey: string) {
  const registry = getRegistry();
  const code = licenseKey.trim().toUpperCase();
  const keyDoc = registry.keysByProjectAndCode.get(`${project.id}:${code}`);
  if (!keyDoc) {
    return {
      ok: false,
      httpStatus: 404,
      errorCode: 'ZA_INVALID_KEY',
      message: 'License key not found in this project.',
    };
  }

  keyDoc.status = 'revoked';
  invalidateBotReadCache(project.id);
  return {
    ok: true,
    httpStatus: 200,
    errorCode: 'ZA_OK',
    message: `License key ${code} has been revoked.`,
    keyCode: code,
    status: 'revoked',
  };
}

export function botGetLoader(
  project: SyncedProjectState,
  opts: {
    origin: string;
    scriptId?: string;
    licenseKey?: string;
    discordUserId?: string;
  }
) {
  const registry = getRegistry();
  let targetScript: SyncedHostedScriptState | undefined;

  if (opts.scriptId) {
    const candidate = registry.scriptsById.get(opts.scriptId.trim());
    if (candidate && candidate.projectId === project.id) {
      targetScript = candidate;
    }
  }

  if (!targetScript && project.robloxGuiConfig?.scriptId) {
    const candidate = registry.scriptsById.get(project.robloxGuiConfig.scriptId);
    if (candidate && candidate.projectId === project.id) {
      targetScript = candidate;
    }
  }

  if (!targetScript) {
    for (const s of registry.scriptsById.values()) {
      if (s.projectId === project.id && s.isActive) {
        targetScript = s;
        break;
      }
    }
  }

  const { keyDoc } = resolveBotKey(project, {
    licenseKey: opts.licenseKey,
    discordUserId: opts.discordUserId,
  });

  const cleanOrigin = opts.origin.replace(/\/+$/, '');
  const scriptApiOrigin = buildScriptApiOrigin(cleanOrigin);
  const effectiveScriptId = targetScript?.id || project.robloxGuiConfig?.scriptId || 'scr_YOUR_SCRIPT_ID';
  const keyAssignment = keyDoc ? `getgenv().ZA_KEY = "${keyDoc.keyCode}"; ` : '';
  const loadstring = `${keyAssignment}loadstring((request or http_request or (syn and syn.request) or (fluxus and fluxus.request))({Url="${scriptApiOrigin}/api/v1/scripts/${effectiveScriptId}?format=raw",Method="POST",Headers={["Content-Type"]="application/json",["X-ZeroAuth-Client"]="zeroauth-roblox/1.0"},Body=game:GetService("HttpService"):JSONEncode({projectId="${project.id}",licenseKey=getgenv().ZA_KEY or "",hwid=game:GetService("RbxAnalyticsService"):GetClientId(),raw=true})}).Body)()`;
  const httpGetKeyPrefix = keyDoc ? `(getgenv()).ZA_KEY = "${keyDoc.keyCode}"\n` : '';
  const httpGetLoadstring = `${httpGetKeyPrefix}loadstring(game:HttpGet("${scriptApiOrigin}/api/v1/scripts/${effectiveScriptId}/bootstrap?projectId=${project.id}"))()`;

  return {
    ok: true,
    httpStatus: 200,
    errorCode: 'ZA_OK',
    project: {
      id: project.id,
      name: project.name,
      slug: project.slug,
    },
    script: targetScript
      ? {
          id: targetScript.id,
          name: targetScript.name,
          version: targetScript.version,
          requireKey: targetScript.requireKey,
        }
      : null,
    linkedKey: keyDoc ? keyDoc.keyCode : null,
    getKeyUrl: buildPublicKeyPortalUrl(cleanOrigin, project.slug),
    loadstring,
    httpGetLoadstring,
  };
}

// ---------------------------------------------------------------------------
// HMAC-SHA256 Payload Signing & Live Client Session Heartbeat Engine
// ---------------------------------------------------------------------------

function getServerSigningSecret(): string {
  const envSecret = process.env.ZEROAUTH_SIGNING_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  const registry = getRegistry();
  if (!registry.signingSecret) {
    registry.signingSecret = randomBytes(32).toString('hex');
  }
  return registry.signingSecret;
}

export function signZeroAuthPayload(payload: unknown): string {
  const canonical =
    typeof payload === 'string' ? payload : JSON.stringify(payload);
  return createHmac('sha256', getServerSigningSecret())
    .update(canonical)
    .digest('hex');
}

export function verifyZeroAuthHmac(
  message: unknown,
  providedHex: string,
  secretOverride?: string
): boolean {
  const cleanHex = providedHex.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(cleanHex)) return false;
  const canonical =
    typeof message === 'string' ? message : JSON.stringify(message);
  const expectedHex = createHmac(
    'sha256',
    secretOverride || getServerSigningSecret()
  )
    .update(canonical)
    .digest('hex');
  try {
    return timingSafeEqual(
      Buffer.from(cleanHex, 'hex'),
      Buffer.from(expectedHex, 'hex')
    );
  } catch {
    return false;
  }
}

const SESSION_HEARTBEAT_TIMEOUT_MS = 45_000;
const SESSION_RETENTION_AFTER_CLOSE_MS = 300_000;
const SESSION_FLOOD_MAX_MSG = 20;
const SESSION_FLOOD_WINDOW_MS = 10_000;
const SESSION_FLOOD_BAN_THRESHOLD = 3;
const SESSION_FLOOD_BAN_MS = 60_000;

function cleanupStaleClientSessions() {
  const registry = getRegistry();
  const now = Date.now();
  for (const [id, sess] of registry.activeSessions.entries()) {
    if (
      sess.status === 'active' &&
      now - sess.lastHeartbeatAtMs > SESSION_HEARTBEAT_TIMEOUT_MS
    ) {
      sess.status = 'timed_out';
      sess.disconnectedAtMs = now;
    } else if (
      sess.status !== 'active' &&
      sess.disconnectedAtMs &&
      now - sess.disconnectedAtMs > SESSION_RETENTION_AFTER_CLOSE_MS
    ) {
      registry.activeSessions.delete(id);
    }
  }
}

function checkSessionFloodGuard(sessionId: string): {
  allowed: boolean;
  bannedSecondsRemaining?: number;
  violationCount?: number;
} {
  const registry = getRegistry();
  const now = Date.now();
  const tracker = registry.sessionViolations.get(sessionId) || {
    timestamps: [],
    violations: 0,
    bannedUntilMs: 0,
  };

  if (tracker.bannedUntilMs > now) {
    return {
      allowed: false,
      bannedSecondsRemaining: Math.ceil((tracker.bannedUntilMs - now) / 1000),
      violationCount: tracker.violations,
    };
  }

  tracker.timestamps = tracker.timestamps.filter(
    (t) => now - t < SESSION_FLOOD_WINDOW_MS
  );
  tracker.timestamps.push(now);

  if (tracker.timestamps.length > SESSION_FLOOD_MAX_MSG) {
    tracker.violations += 1;
    if (tracker.violations >= SESSION_FLOOD_BAN_THRESHOLD) {
      tracker.bannedUntilMs = now + SESSION_FLOOD_BAN_MS;
    }
    registry.sessionViolations.set(sessionId, tracker);
    return {
      allowed: false,
      bannedSecondsRemaining:
        tracker.bannedUntilMs > now
          ? Math.ceil((tracker.bannedUntilMs - now) / 1000)
          : undefined,
      violationCount: tracker.violations,
    };
  }

  registry.sessionViolations.set(sessionId, tracker);
  return { allowed: true };
}

function maskLicensePreview(licenseKey?: string): string {
  const clean = (licenseKey || '').trim().toUpperCase();
  if (!clean) return 'KEYLESS';
  if (clean.length <= 8) return `${clean.slice(0, 3)}***`;
  return `${clean.slice(0, 7)}...${clean.slice(-4)}`;
}

export function startClientSession(
  project: SyncedProjectState,
  opts: {
    username?: string;
    executor?: string;
    licenseKey?: string;
    hwid?: string;
    clientIp: string;
  }
) {
  cleanupStaleClientSessions();
  const registry = getRegistry();
  const now = Date.now();
  const sessionId = `sess_${randomBytes(10).toString('hex')}`;
  const challengeToken = randomBytes(24).toString('hex');
  const hwidHash = serverSha256(
    `${project.id}:${(opts.hwid || 'unknown-hwid').trim()}`
  );
  const ipHash = serverSha256(`ip:${opts.clientIp}`);

  const record: ClientSessionRecord = {
    sessionId,
    projectId: project.id,
    ownerId: project.ownerId,
    username: (opts.username || 'RobloxPlayer').trim().slice(0, 48),
    executor: (opts.executor || 'Lua Client').trim().slice(0, 48),
    hwidHash,
    keyCodePreview: maskLicensePreview(opts.licenseKey),
    ipHash,
    status: 'active',
    challengeToken,
    challengeExpiresAtMs: now + 60_000,
    connectedAt: new Date(now).toISOString(),
    lastHeartbeatAtMs: now,
    heartbeatCount: 1,
  };

  registry.activeSessions.set(sessionId, record);

  const payload = {
    ok: true,
    errorCode: 'ZA_OK',
    message: 'Live ZeroAuth session established.',
    sessionId: record.sessionId,
    projectId: record.projectId,
    status: record.status,
    heartbeatIntervalSec: 20,
    challengeToken: record.challengeToken,
    challengeExpiresAt: new Date(record.challengeExpiresAtMs).toISOString(),
  };

  return {
    httpStatus: 200,
    ...payload,
    serverSignature: signZeroAuthPayload(payload),
  };
}

export function heartbeatClientSession(
  project: SyncedProjectState,
  opts: {
    sessionId: string;
    challengeProof?: string;
    executor?: string;
  }
) {
  cleanupStaleClientSessions();
  const registry = getRegistry();
  const sess = registry.activeSessions.get(opts.sessionId.trim());

  if (!sess || sess.projectId !== project.id) {
    return {
      ok: false,
      active: false,
      httpStatus: 404,
      errorCode: 'ZA_SESSION_NOT_FOUND',
      message: 'Session expired or not found. Please re-authenticate.',
      serverSignature: signZeroAuthPayload({
        ok: false,
        errorCode: 'ZA_SESSION_NOT_FOUND',
      }),
    };
  }

  if (sess.status === 'kicked') {
    const payload = {
      ok: false,
      active: false,
      action: 'admin_disconnect',
      errorCode: 'ZA_SESSION_KICKED',
      message:
        sess.kickReason ||
        'Session terminated remotely by project administrator.',
      sessionId: sess.sessionId,
    };
    return {
      httpStatus: 403,
      ...payload,
      serverSignature: signZeroAuthPayload(payload),
    };
  }

  if (sess.status !== 'active') {
    return {
      ok: false,
      active: false,
      httpStatus: 410,
      errorCode: 'ZA_SESSION_EXPIRED',
      message: `Session is ${sess.status}. Reconnect to continue.`,
      serverSignature: signZeroAuthPayload({
        ok: false,
        errorCode: 'ZA_SESSION_EXPIRED',
      }),
    };
  }

  const flood = checkSessionFloodGuard(sess.sessionId);
  if (!flood.allowed) {
    return {
      ok: false,
      active: false,
      httpStatus: 429,
      errorCode: 'ZA_SESSION_RATE_LIMITED',
      message: flood.bannedSecondsRemaining
        ? `Heartbeat flood detected. Temporary ban (${flood.bannedSecondsRemaining}s remaining).`
        : `Heartbeat flood warning (${flood.violationCount}/${SESSION_FLOOD_BAN_THRESHOLD} violations).`,
      serverSignature: signZeroAuthPayload({
        ok: false,
        errorCode: 'ZA_SESSION_RATE_LIMITED',
      }),
    };
  }

  const now = Date.now();
  if (opts.challengeProof) {
    if (now > sess.challengeExpiresAtMs) {
      return {
        ok: false,
        active: false,
        httpStatus: 403,
        errorCode: 'ZA_CHALLENGE_EXPIRED',
        message: 'Rotating session challenge token expired.',
        serverSignature: signZeroAuthPayload({
          ok: false,
          errorCode: 'ZA_CHALLENGE_EXPIRED',
        }),
      };
    }
    const expectedProof = serverSha256(
      `${sess.challengeToken}:${sess.sessionId}`
    );
    const provided = opts.challengeProof.trim().toLowerCase();
    const validProof =
      /^[a-f0-9]{64}$/.test(provided) &&
      timingSafeEqual(
        Buffer.from(provided, 'hex'),
        Buffer.from(expectedProof, 'hex')
      );
    if (!validProof) {
      return {
        ok: false,
        active: false,
        httpStatus: 403,
        errorCode: 'ZA_INVALID_SIGNATURE',
        message: 'Rotating session challenge proof mismatch.',
        serverSignature: signZeroAuthPayload({
          ok: false,
          errorCode: 'ZA_INVALID_SIGNATURE',
        }),
      };
    }
  }

  sess.lastHeartbeatAtMs = now;
  sess.heartbeatCount += 1;
  if (opts.executor?.trim()) {
    sess.executor = opts.executor.trim().slice(0, 48);
  }
  sess.challengeToken = randomBytes(24).toString('hex');
  sess.challengeExpiresAtMs = now + 60_000;

  const payload = {
    ok: true,
    active: true,
    errorCode: 'ZA_OK',
    message: 'Heartbeat acknowledged.',
    sessionId: sess.sessionId,
    heartbeatCount: sess.heartbeatCount,
    nextChallengeToken: sess.challengeToken,
    challengeExpiresAt: new Date(sess.challengeExpiresAtMs).toISOString(),
  };

  return {
    httpStatus: 200,
    ...payload,
    serverSignature: signZeroAuthPayload(payload),
  };
}

export function disconnectClientSession(
  project: SyncedProjectState,
  sessionId: string
) {
  const registry = getRegistry();
  const sess = registry.activeSessions.get(sessionId.trim());
  if (!sess || sess.projectId !== project.id) {
    return {
      ok: false,
      httpStatus: 404,
      errorCode: 'ZA_SESSION_NOT_FOUND',
      message: 'Session not found.',
    };
  }
  sess.status = 'disconnected';
  sess.disconnectedAtMs = Date.now();
  return {
    ok: true,
    httpStatus: 200,
    errorCode: 'ZA_OK',
    message: 'Client session closed cleanly.',
    sessionId: sess.sessionId,
  };
}

export function kickClientSession(
  project: SyncedProjectState,
  sessionId: string,
  reason?: string
) {
  const registry = getRegistry();
  const sess = registry.activeSessions.get(sessionId.trim());
  if (!sess || sess.projectId !== project.id) {
    return {
      ok: false,
      httpStatus: 404,
      errorCode: 'ZA_SESSION_NOT_FOUND',
      message: 'Target session not found in this project.',
    };
  }
  sess.status = 'kicked';
  sess.kickReason =
    reason?.trim().slice(0, 140) ||
    'Disconnected remotely by project administrator.';
  sess.disconnectedAtMs = Date.now();
  return {
    ok: true,
    httpStatus: 200,
    errorCode: 'ZA_OK',
    message: `Session ${sess.sessionId} queued for remote disconnect.`,
    sessionId: sess.sessionId,
    status: sess.status,
  };
}

export function listProjectSessions(
  project: SyncedProjectState,
  includeInactive = true
) {
  cleanupStaleClientSessions();
  const registry = getRegistry();
  const now = Date.now();
  const sessions: Array<{
    sessionId: string;
    projectId: string;
    username: string;
    executor: string;
    hwidPreview: string;
    keyCodePreview: string;
    ipPreview: string;
    status: ClientSessionRecord['status'];
    kickReason: string | null;
    connectedAt: string;
    lastHeartbeatAgoSec: number;
    heartbeatCount: number;
  }> = [];

  let activeCount = 0;
  let timedOutCount = 0;
  let kickedCount = 0;
  const byExecutor: Record<string, number> = {};

  for (const sess of registry.activeSessions.values()) {
    if (sess.projectId !== project.id) continue;
    if (sess.status === 'active') {
      activeCount += 1;
      byExecutor[sess.executor] = (byExecutor[sess.executor] || 0) + 1;
    } else if (sess.status === 'timed_out') {
      timedOutCount += 1;
    } else if (sess.status === 'kicked') {
      kickedCount += 1;
    }

    if (!includeInactive && sess.status !== 'active') continue;

    sessions.push({
      sessionId: sess.sessionId,
      projectId: sess.projectId,
      username: sess.username,
      executor: sess.executor,
      hwidPreview: `${sess.hwidHash.slice(0, 8)}...${sess.hwidHash.slice(-4)}`,
      keyCodePreview: sess.keyCodePreview,
      ipPreview: `${sess.ipHash.slice(0, 8)}...`,
      status: sess.status,
      kickReason: sess.kickReason ?? null,
      connectedAt: sess.connectedAt,
      lastHeartbeatAgoSec: Math.max(
        0,
        Math.round((now - sess.lastHeartbeatAtMs) / 1000)
      ),
      heartbeatCount: sess.heartbeatCount,
    });
  }

  sessions.sort((a, b) => {
    if (a.status === 'active' && b.status !== 'active') return -1;
    if (a.status !== 'active' && b.status === 'active') return 1;
    return a.lastHeartbeatAgoSec - b.lastHeartbeatAgoSec;
  });

  return {
    ok: true,
    httpStatus: 200,
    errorCode: 'ZA_OK',
    projectId: project.id,
    projectName: project.name,
    stats: {
      activeCount,
      timedOutCount,
      kickedCount,
      totalTracked: sessions.length,
      byExecutor,
    },
    sessions,
  };
}

// ---------------------------------------------------------------------------
// Discord Bot API Read-Through TTL Cache (Gateway Layer)
// ---------------------------------------------------------------------------

const MAX_BOT_CACHE_ENTRIES = 5000;

function ensureBotCacheMetric(projectId: string): BotCacheMetric {
  const registry = getRegistry();
  let metric = registry.botCacheMetrics.get(projectId);
  if (!metric) {
    metric = { hits: 0, misses: 0, invalidations: 0 };
    registry.botCacheMetrics.set(projectId, metric);
  }
  return metric;
}

export function invalidateBotReadCache(projectId: string): number {
  const registry = getRegistry();
  let removed = 0;
  for (const [key, entry] of registry.botReadCache.entries()) {
    if (entry.projectId === projectId) {
      registry.botReadCache.delete(key);
      removed += 1;
    }
  }
  const metric = ensureBotCacheMetric(projectId);
  metric.invalidations += 1;
  return removed;
}

export function getBotCacheStats(projectId: string) {
  const registry = getRegistry();
  const now = Date.now();
  let activeEntries = 0;
  for (const [key, entry] of registry.botReadCache.entries()) {
    if (entry.expiresAtMs <= now) {
      registry.botReadCache.delete(key);
    } else if (entry.projectId === projectId) {
      activeEntries += 1;
    }
  }
  const metric = ensureBotCacheMetric(projectId);
  const totalReads = metric.hits + metric.misses;
  return {
    activeEntries,
    hits: metric.hits,
    misses: metric.misses,
    invalidations: metric.invalidations,
    hitRatePct:
      totalReads > 0 ? Math.round((metric.hits / totalReads) * 1000) / 10 : 0,
  };
}

export function withBotReadCache(opts: {
  projectId: string;
  cacheKey: string;
  ttlMs?: number;
  bypassCache?: boolean;
  compute: () => { httpStatus: number; payload: Record<string, unknown> };
}): {
  httpStatus: number;
  payload: Record<string, unknown>;
  cacheHit: boolean;
  cacheBypassed: boolean;
  ttlRemainingSec: number;
  cachedAt: string;
} {
  const registry = getRegistry();
  const now = Date.now();
  const ttlMs = Math.max(1000, Math.min(300_000, opts.ttlMs ?? 30_000));
  const metric = ensureBotCacheMetric(opts.projectId);

  if (!opts.bypassCache) {
    const existing = registry.botReadCache.get(opts.cacheKey);
    if (existing && existing.expiresAtMs > now) {
      metric.hits += 1;
      const ttlRemainingSec = Math.max(
        1,
        Math.ceil((existing.expiresAtMs - now) / 1000)
      );
      return {
        httpStatus: existing.httpStatus,
        payload: existing.payload,
        cacheHit: true,
        cacheBypassed: false,
        ttlRemainingSec,
        cachedAt: new Date(existing.cachedAtMs).toISOString(),
      };
    }
  }

  if (registry.botReadCache.size >= MAX_BOT_CACHE_ENTRIES) {
    for (const [k, entry] of registry.botReadCache.entries()) {
      if (entry.expiresAtMs <= now) {
        registry.botReadCache.delete(k);
      }
    }
    if (registry.botReadCache.size >= MAX_BOT_CACHE_ENTRIES) {
      const oldestKey = registry.botReadCache.keys().next().value;
      if (oldestKey) registry.botReadCache.delete(oldestKey);
    }
  }

  const computed = opts.compute();
  metric.misses += 1;

  if (computed.httpStatus < 500 && !opts.bypassCache) {
    registry.botReadCache.set(opts.cacheKey, {
      projectId: opts.projectId,
      httpStatus: computed.httpStatus,
      payload: computed.payload,
      cachedAtMs: now,
      expiresAtMs: now + ttlMs,
    });
  }

  return {
    httpStatus: computed.httpStatus,
    payload: computed.payload,
    cacheHit: false,
    cacheBypassed: Boolean(opts.bypassCache),
    ttlRemainingSec: Math.ceil(ttlMs / 1000),
    cachedAt: new Date(now).toISOString(),
  };
}

export function hasProjectInRegistry(query: {
  slug?: string;
  projectId?: string;
  apiKey?: string;
  scriptId?: string;
}): boolean {
  const registry = getRegistry();
  if (query.slug) {
    const clean = query.slug.trim().toLowerCase();
    if (clean === 'demo' || clean === 'demo-hub') return true;
    if (registry.projectsBySlug.has(clean)) return true;
  }
  if (query.projectId && registry.projectsById.has(query.projectId)) {
    return true;
  }
  if (query.apiKey) {
    const hash = serverSha256(query.apiKey);
    if (registry.projectsByHash.has(hash)) return true;
  }
  if (query.scriptId && registry.scriptsById.has(query.scriptId)) {
    return true;
  }
  return false;
}

export function hydrateProjectSnapshotIntoRegistry(snapshot: {
  project: SyncedProjectState;
  keys: SyncedKeyState[];
  hwids: SyncedHwidState[];
  releases?: SyncedReleaseState[];
  scripts?: SyncedHostedScriptState[];
}): void {
  const registry = getRegistry();
  const { project } = snapshot;

  registry.projectsById.set(project.id, project);
  registry.projectsBySlug.set(project.slug.toLowerCase(), project);
  registry.projectsByHash.set(project.apiKeyHash, project);
  if (project.deployTokenHash) {
    registry.projectsByDeployHash.set(project.deployTokenHash, project);
  }

  for (const key of snapshot.keys) {
    if (key.projectId !== project.id) continue;
    registry.keysByProjectAndCode.set(`${project.id}:${key.keyCode}`, key);
    const matchingHwids = snapshot.hwids.filter((h) => h.keyId === key.id);
    if (matchingHwids.length > 0) {
      registry.hwidsByKeyId.set(key.id, matchingHwids);
    }
  }

  for (const rel of snapshot.releases || []) {
    if (rel.projectId === project.id && rel.isActive) {
      registry.releasesByProjectId.set(project.id, rel);
    }
  }

  for (const scr of snapshot.scripts || []) {
    if (scr.projectId !== project.id) continue;
    registry.scriptsById.set(scr.id, scr);
    registry.scriptsByProjectAndSlug.set(`${project.id}:${scr.slug}`, scr);
  }
}

export function getSyncedKeyRecord(
  projectId: string,
  keyCode: string
): SyncedKeyState | null {
  const registry = getRegistry();
  return registry.keysByProjectAndCode.get(`${projectId}:${keyCode}`) || null;
}

