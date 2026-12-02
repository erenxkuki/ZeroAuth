import {
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { SyncedProjectState } from '@/lib/verification-engine';

export interface NeonProjectConfigColumn {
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
  keySystemConfig?: SyncedProjectState['keySystemConfig'];
  robloxGuiConfig?: SyncedProjectState['robloxGuiConfig'];
  discordBotConfig?: SyncedProjectState['discordBotConfig'];
}

export const zeroauthProjects = pgTable(
  'zeroauth_projects',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id').notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    apiKeyPrefix: text('api_key_prefix').notNull(),
    apiKeyHash: text('api_key_hash').notNull().unique(),
    hwidLockEnabled: boolean('hwid_lock_enabled').notNull().default(true),
    maxDevicesPerKey: integer('max_devices_per_key').notNull().default(1),
    hwidResetCooldownHours: integer('hwid_reset_cooldown_hours').notNull().default(24),
    isActive: boolean('is_active').notNull().default(true),
    config: jsonb('config').$type<NeonProjectConfigColumn>().notNull().default({}),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_zeroauth_projects_owner').on(table.ownerId),
    index('idx_zeroauth_projects_slug').on(table.slug),
  ]
);

export const zeroauthKeys = pgTable(
  'zeroauth_keys',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => zeroauthProjects.id, { onDelete: 'cascade' }),
    ownerId: text('owner_id').notNull(),
    keyCode: text('key_code').notNull(),
    keyType: text('key_type').notNull().default('timed'),
    status: text('status').notNull().default('active'),
    durationDays: integer('duration_days').notNull().default(1),
    expiresAt: text('expires_at').notNull().default(''),
    redeemedAt: text('redeemed_at').notNull().default(''),
    maxDevices: integer('max_devices').notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_zeroauth_keys_project_code').on(table.projectId, table.keyCode),
    index('idx_zeroauth_keys_project').on(table.projectId),
  ]
);

export const zeroauthHwids = pgTable(
  'zeroauth_hwids',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => zeroauthProjects.id, { onDelete: 'cascade' }),
    keyId: text('key_id').notNull(),
    hwidHash: text('hwid_hash').notNull(),
    deviceLabel: text('device_label').notNull().default(''),
    osInfo: text('os_info').notNull().default(''),
    status: text('status').notNull().default('bound'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_zeroauth_hwids_key').on(table.keyId)]
);

export const zeroauthScripts = pgTable(
  'zeroauth_scripts',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => zeroauthProjects.id, { onDelete: 'cascade' }),
    ownerId: text('owner_id').notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    language: text('language').notNull().default('luau'),
    version: text('version').notNull().default('1.0.0'),
    scriptContent: text('script_content').notNull(),
    checksumSha256: text('checksum_sha256').notNull(),
    requireKey: boolean('require_key').notNull().default(true),
    antiFetchEnabled: boolean('anti_fetch_enabled').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_zeroauth_scripts_project').on(table.projectId)]
);

export const zeroauthReleases = pgTable(
  'zeroauth_releases',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => zeroauthProjects.id, { onDelete: 'cascade' }),
    ownerId: text('owner_id').notNull(),
    version: text('version').notNull(),
    changelog: text('changelog').notNull().default(''),
    scriptContent: text('script_content').notNull(),
    checksumSha256: text('checksum_sha256').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    deploySource: text('deploy_source').notNull().default('console'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_zeroauth_releases_project').on(table.projectId)]
);

export const zeroauthVerificationLogs = pgTable(
  'zeroauth_verification_logs',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    projectId: text('project_id').notNull(),
    keyId: text('key_id').notNull().default(''),
    outcome: text('outcome').notNull(),
    errorCode: text('error_code').notNull(),
    hwidHash: text('hwid_hash').notNull().default(''),
    ipHash: text('ip_hash').notNull().default(''),
    latencyMs: integer('latency_ms').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_zeroauth_logs_project_created').on(table.projectId, table.createdAt),
  ]
);

export type ZeroAuthVerificationLogRow = typeof zeroauthVerificationLogs.$inferSelect;
export type ZeroAuthProjectRow = typeof zeroauthProjects.$inferSelect;
