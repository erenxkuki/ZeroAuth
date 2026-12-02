export type PlanSlug = 'free' | 'pro' | 'business';

const DISCORD_CLIENT_ID = (
  process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID || ''
).trim();

export const ZEROAUTH_DISCORD_BOT_INVITE_URL = DISCORD_CLIENT_ID
  ? `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(
      DISCORD_CLIENT_ID
    )}&permissions=8&integration_type=0&scope=bot`
  : '';

export const ZEROAUTH_DISCORD_BOT_USER_INSTALL_URL = DISCORD_CLIENT_ID
  ? `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(
      DISCORD_CLIENT_ID
    )}`
  : '';

export interface PlanConfig {
  slug: PlanSlug;
  name: string;
  tagline: string;
  monthlyPriceCents: number;
  maxProjects: number;
  maxKeysPerProject: number;
  monthlyRequestLimit: number;
  hwidResetCooldownHours: number;
  features: string[];
  highlighted: boolean;
  sortOrder: number;
}

export interface UserProfileRecord {
  uid: string;
  email: string;
  displayName: string;
  company?: string;
  role: 'developer' | 'admin';
  planSlug: PlanSlug;
  status: 'active' | 'suspended';
  discordUserId?: string;
  discordUsername?: string;
  discordVerified?: boolean;
  discordJoinedServer?: 'none' | 'main' | 'backup';
  discordLinkedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type SubscriptionStatus = 'active' | 'trialing' | 'past_due' | 'canceled';
export type BillingCycle = 'monthly' | 'annual' | 'lifetime';

export interface SubscriptionRecord {
  id: string;
  userId: string;
  planSlug: PlanSlug;
  status: SubscriptionStatus;
  billingCycle: BillingCycle;
  monthlyPriceCents: number;
  maxProjects: number;
  maxKeysPerProject: number;
  monthlyRequestLimit: number;
  hwidResetCooldownHours: number;
  requestsUsedThisPeriod: number;
  cancelAtPeriodEnd: boolean;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  providerCustomerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DiscordServerConfigRecord {
  mainGuildId: string;
  mainGuildName: string;
  mainInviteUrl: string;
  mainGuildStatus: 'active' | 'deleted' | 'degraded';
  backupGuildId: string;
  backupGuildName: string;
  backupInviteUrl: string;
  autoFailoverEnabled: boolean;
  botUsername: string;
  updatedBy?: string;
  updatedAt?: unknown;
}

export type KeySystemMode = 'checkpoints' | 'paid_only' | 'keyless';
export type KeyCheckpointProvider =
  | 'turnstile'
  | 'lootlabs'
  | 'linkvertise'
  | 'workink'
  | 'chained'
  | 'custom';

export interface KeySystemConfig {
  mode: KeySystemMode;
  checkpointCount: number;
  provider: KeyCheckpointProvider;
  providerChain?: KeyCheckpointProvider[];
  checkpointUrl: string;
  linkvertiseUserId?: string;
  linkvertiseAntiBypassToken?: string;
  lootlabsApiToken?: string;
  workinkApiKey?: string;
  antiBypassWebhookUrl?: string;
  lootlabsTasks?: number;
  lootlabsTheme?: number;
  keyDurationHours: number;
  antiBypassSeconds: number;
  requireTurnstile: boolean;
  strictReferrerCheck?: boolean;
  oneKeyPerClickId?: boolean;
}

export interface DiscordBotProjectConfig {
  guildId: string;
  ownerDiscordUserId: string;
  buyerRoleId?: string;
  panelChannelId?: string;
  allowMemberSelfService: boolean;
}

export interface AntiBypassAnalyticsSnapshot {
  initialRequests: number;
  completedSteps: number;
  bypassBlocked: number;
  keysIssued: number;
  byProvider: Record<string, { started: number; completed: number; blocked: number }>;
  recentBlocked: Array<{
    reasonCode: string;
    provider: string;
    ipHashPreview: string;
    timestamp: string;
  }>;
}

export interface RobloxGuiConfig {
  mode: 'builtin_ui' | 'keyless_silent';
  hubTitle: string;
  subtitle: string;
  accentColor: string;
  discordInvite: string;
  scriptId: string;
}

export interface ProjectRecord {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  description: string;
  hwidLockEnabled: boolean;
  maxDevicesPerKey: number;
  hwidResetCooldownHours: number;
  apiKeyPrefix: string;
  apiKeyHash: string;
  isActive: boolean;
  totalKeys: number;
  totalRequests: number;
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
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type KeyType = 'permanent' | 'timed' | 'subscription';
export type KeyStatus = 'active' | 'revoked' | 'expired';

export interface LicenseKeyRecord {
  id: string;
  projectId: string;
  ownerId: string;
  keyCode: string;
  label: string;
  type: KeyType;
  status: KeyStatus;
  durationDays: number;
  expiresAt: string;
  redeemedAt: string;
  maxDevices: number;
  note: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HwidBindingRecord {
  id: string;
  projectId: string;
  ownerId: string;
  keyId: string;
  keyCode: string;
  hwidHash: string;
  deviceLabel: string;
  osInfo: string;
  status: 'bound' | 'reset';
  resetCount: number;
  lastResetAt: string;
  lastVerifiedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type LogOutcome =
  | 'success'
  | 'invalid_key'
  | 'expired'
  | 'revoked'
  | 'hwid_mismatch'
  | 'device_limit'
  | 'rate_limited'
  | 'fetcher_blocked'
  | 'proxy_blocked'
  | 'replay_blocked';

export interface RequestLogRecord {
  id: string;
  projectId: string;
  ownerId: string;
  keyId: string;
  keyCodePreview: string;
  endpoint: string;
  outcome: LogOutcome;
  errorCode: string;
  hwidHash: string;
  latencyMs: number;
  source: 'sandbox' | 'api';
  createdAt?: unknown;
}

export interface ScriptReleaseRecord {
  id: string;
  projectId: string;
  ownerId: string;
  version: string;
  changelog: string;
  scriptContent: string;
  checksumSha256: string;
  isActive: boolean;
  deploySource: 'console' | 'ci_action';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ScriptLanguage =
  | 'lua'
  | 'luau'
  | 'typescript'
  | 'javascript'
  | 'python';

export interface HostedScriptRecord {
  id: string;
  projectId: string;
  ownerId: string;
  name: string;
  slug: string;
  language: ScriptLanguage;
  version: string;
  scriptContent: string;
  checksumSha256: string;
  requireKey: boolean;
  antiFetchEnabled: boolean;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type SecurityEventType =
  | 'fetcher_blocked'
  | 'proxy_relay_blocked'
  | 'replay_attack'
  | 'challenge_failed'
  | 'ip_quarantined'
  | 'deploy_pushed';

export interface SecurityEventRecord {
  id: string;
  projectId: string;
  ownerId: string;
  eventType: SecurityEventType;
  severity: 'low' | 'medium' | 'high' | 'critical';
  reasonCode: string;
  ipHash: string;
  userAgentPreview: string;
  endpoint: string;
  blocked: boolean;
  createdAt?: unknown;
}

export type ServiceComponentId =
  | 'api_gateway'
  | 'roblox_loader'
  | 'hwid_engine'
  | 'anti_fetch_shield'
  | 'turnstile_gate'
  | 'docs_portal'
  | 'status_monitor';

export type IncidentSeverity = 'minor' | 'major' | 'critical' | 'maintenance';
export type IncidentStatus =
  | 'investigating'
  | 'identified'
  | 'monitoring'
  | 'resolved';

export interface ServiceIncidentRecord {
  id: string;
  title: string;
  component: ServiceComponentId;
  severity: IncidentSeverity;
  status: IncidentStatus;
  summary: string;
  affectedSubdomain: string;
  createdBy: string;
  startedAt: string;
  resolvedAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// Validation boundaries synced verbatim with firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  idRegex: /^[a-zA-Z0-9_-]+$/,
  slugRegex: /^[a-z0-9-]+$/,
  keyCodeRegex: /^[A-Z0-9\-_]+$/,
  sha256Regex: /^[a-f0-9]{64}$/,
  hwidHashRegex: /^[a-f0-9]+$/,
  projectName: { min: 2, max: 64 },
  projectSlug: { min: 2, max: 64 },
  projectDescription: { max: 240 },
  keyLabel: { max: 80 },
  keyNote: { max: 240 },
  deviceLabel: { min: 1, max: 80 },
  osInfo: { max: 80 },
  displayName: { min: 1, max: 80 },
  company: { max: 80 },
  maxDevices: { min: 1, max: 25 },
  resetCooldownHours: { min: 0, max: 720 },
  durationDays: { min: 0, max: 3650 },
  discordUserIdRegex: /^[0-9]{17,21}$/,
  discordUsername: { max: 64 },
  discordInviteMax: 200,
} as const;

export const DEFAULT_DISCORD_SERVER_CONFIG: DiscordServerConfigRecord = {
  mainGuildId: '',
  mainGuildName: 'ZeroAuth Main Community',
  mainInviteUrl: '',
  mainGuildStatus: 'active',
  backupGuildId: '',
  backupGuildName: 'ZeroAuth Backup Vault Server',
  backupInviteUrl: '',
  autoFailoverEnabled: true,
  botUsername: 'ZeroAuth Bot',
};

export const DEFAULT_PLANS: PlanConfig[] = [
  {
    slug: 'free',
    name: 'Free Forever',
    tagline: '100% Free for every Roblox script creator with full features',
    monthlyPriceCents: 0,
    maxProjects: 100,
    maxKeysPerProject: 50000,
    monthlyRequestLimit: 5000000,
    hwidResetCooldownHours: 0,
    highlighted: true,
    sortOrder: 1,
    features: [
      'Unlimited Roblox hub projects',
      '50,000 license keys per project',
      '5,000,000 monthly verification requests',
      'ZeroLua VM multi-layer obfuscation (up to 750 KB)',
      'LootLabs, Linkvertise & Work.ink checkpoint portals',
      'Instant HWID locks & zero-cooldown resets',
      'Discord Bot verification & buyer role sync',
      'Anti-fetcher protection & dumper blocking',
      '100% Free Forever — no credit card or paywalls',
    ],
  },
  {
    slug: 'pro',
    name: 'Pro (Included Free)',
    tagline: 'All Pro capabilities granted automatically at zero cost',
    monthlyPriceCents: 0,
    maxProjects: 100,
    maxKeysPerProject: 50000,
    monthlyRequestLimit: 5000000,
    hwidResetCooldownHours: 0,
    highlighted: false,
    sortOrder: 2,
    features: [
      'Included Free Forever ($0/month)',
      'All Pro & Enterprise security features unlocked',
      'Bulk key generation & CSV instant export',
      'Custom Roblox ScreenGui key prompt styling',
      'Full anti-bypass analytics & real-time telemetry',
      'Community Discord bot self-service commands',
    ],
  },
  {
    slug: 'business',
    name: 'Enterprise (Included Free)',
    tagline: 'Maximum throughput and limits for high-volume creator hubs',
    monthlyPriceCents: 0,
    maxProjects: 250,
    maxKeysPerProject: 250000,
    monthlyRequestLimit: 25000000,
    hwidResetCooldownHours: 0,
    highlighted: false,
    sortOrder: 3,
    features: [
      'Included Free Forever ($0/month)',
      '250 active projects & 250,000 keys per project',
      '25,000,000 monthly request capacity',
      'Instant HWID resets & multi-device licensing',
      'Dedicated API gateway throughput & high availability',
      'Priority open community support',
    ],
  },
];

export function formatPriceDollars(cents: number): string {
  if (cents === 0) return '$0';
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}
