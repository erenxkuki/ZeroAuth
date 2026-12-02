import { desc, eq, sql } from 'drizzle-orm';
import {
  getDb,
  getNeonDatabaseName,
  getPool,
  isNeonPostgresConfigured,
} from '@/lib/db';
import {
  zeroauthHwids,
  zeroauthKeys,
  zeroauthProjects,
  zeroauthReleases,
  zeroauthScripts,
  zeroauthVerificationLogs,
  type NeonProjectConfigColumn,
} from '@/lib/db/schema';
import {
  hasProjectInRegistry,
  hydrateProjectSnapshotIntoRegistry,
  serverSha256,
  type SyncedHostedScriptState,
  type SyncedHwidState,
  type SyncedKeyState,
  type SyncedProjectState,
  type SyncedReleaseState,
} from '@/lib/verification-engine';

export interface NeonPostgresProbeResult {
  ok: boolean;
  configured: boolean;
  database: string;
  latencyMs: number;
  projectCount: number;
  message: string;
}

export async function testNeonPostgresConnection(): Promise<NeonPostgresProbeResult> {
  const database = getNeonDatabaseName();
  const db = getDb();
  const pool = getPool();
  if (!db || !pool || !isNeonPostgresConfigured()) {
    return {
      ok: false,
      configured: false,
      database,
      latencyMs: 0,
      projectCount: 0,
      message: 'DATABASE_URL is not configured in runtime env yet.',
    };
  }

  const startedAt = performance.now();
  try {
    await pool.query('SELECT 1');
    const countRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(zeroauthProjects);
    const projectCount = Number(countRows[0]?.count ?? 0);
    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));

    return {
      ok: true,
      configured: true,
      database,
      latencyMs,
      projectCount,
      message: `Connected to Neon Postgres "${database}" in ${latencyMs}ms (${projectCount} project${
        projectCount === 1 ? '' : 's'
      }).`,
    };
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
    return {
      ok: false,
      configured: true,
      database,
      latencyMs,
      projectCount: 0,
      message:
        err instanceof Error
          ? err.message
          : 'Failed connecting to Neon Postgres.',
    };
  }
}

export async function persistSnapshotToNeon(
  projects: SyncedProjectState[],
  keys: SyncedKeyState[],
  hwids: SyncedHwidState[],
  releases: SyncedReleaseState[] = [],
  scripts: SyncedHostedScriptState[] = []
): Promise<{ attempted: boolean; persisted: boolean; txid?: string }> {
  const db = getDb();
  if (!db) {
    return { attempted: false, persisted: false };
  }

  try {
    let txid = '';
    await db.transaction(async (tx) => {
      const txRow = await tx.execute(sql`SELECT txid_current()::text AS txid`);
      const firstRow = txRow.rows[0] as { txid?: string } | undefined;
      txid = firstRow?.txid || '';
      const now = new Date();

      for (const p of projects) {
        const configCol: NeonProjectConfigColumn = {
          antiFetchEnabled: p.antiFetchEnabled ?? true,
          blockBrowserFetchers: p.blockBrowserFetchers ?? true,
          blockProxyRelays: p.blockProxyRelays ?? true,
          requireChallengeHandshake: p.requireChallengeHandshake ?? false,
          autoQuarantineThreshold: p.autoQuarantineThreshold ?? 5,
          deployTokenPrefix: p.deployTokenPrefix ?? '',
          deployTokenHash: p.deployTokenHash ?? '',
          allowedDeployIps: p.allowedDeployIps ?? [],
          blockedIpHashes: p.blockedIpHashes ?? [],
          runtimeVars: p.runtimeVars ?? {},
          keySystemConfig: p.keySystemConfig,
          robloxGuiConfig: p.robloxGuiConfig,
          discordBotConfig: p.discordBotConfig,
        };

        await tx
          .insert(zeroauthProjects)
          .values({
            id: p.id,
            ownerId: p.ownerId,
            name: p.name,
            slug: p.slug.toLowerCase(),
            apiKeyPrefix: p.apiKeyPrefix,
            apiKeyHash: p.apiKeyHash,
            hwidLockEnabled: p.hwidLockEnabled,
            maxDevicesPerKey: p.maxDevicesPerKey,
            hwidResetCooldownHours: p.hwidResetCooldownHours,
            isActive: p.isActive,
            config: configCol,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: zeroauthProjects.id,
            set: {
              ownerId: p.ownerId,
              name: p.name,
              slug: p.slug.toLowerCase(),
              apiKeyPrefix: p.apiKeyPrefix,
              apiKeyHash: p.apiKeyHash,
              hwidLockEnabled: p.hwidLockEnabled,
              maxDevicesPerKey: p.maxDevicesPerKey,
              hwidResetCooldownHours: p.hwidResetCooldownHours,
              isActive: p.isActive,
              config: configCol,
              updatedAt: now,
            },
          });
      }

      for (const k of keys) {
        await tx
          .insert(zeroauthKeys)
          .values({
            id: k.id,
            projectId: k.projectId,
            ownerId: k.ownerId,
            keyCode: k.keyCode,
            keyType: k.type,
            status: k.status,
            durationDays: k.durationDays,
            expiresAt: k.expiresAt,
            redeemedAt: k.redeemedAt,
            maxDevices: k.maxDevices,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: zeroauthKeys.id,
            set: {
              status: k.status,
              durationDays: k.durationDays,
              expiresAt: k.expiresAt,
              redeemedAt: k.redeemedAt,
              maxDevices: k.maxDevices,
              updatedAt: now,
            },
          });
      }

      for (const h of hwids) {
        await tx
          .insert(zeroauthHwids)
          .values({
            id: h.id,
            projectId: h.projectId,
            keyId: h.keyId,
            hwidHash: h.hwidHash,
            deviceLabel: h.deviceLabel,
            osInfo: h.osInfo,
            status: h.status,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: zeroauthHwids.id,
            set: {
              deviceLabel: h.deviceLabel,
              osInfo: h.osInfo,
              status: h.status,
              updatedAt: now,
            },
          });
      }

      for (const s of scripts) {
        await tx
          .insert(zeroauthScripts)
          .values({
            id: s.id,
            projectId: s.projectId,
            ownerId: s.ownerId,
            name: s.name,
            slug: s.slug,
            language: s.language,
            version: s.version,
            scriptContent: s.scriptContent,
            checksumSha256: s.checksumSha256,
            requireKey: s.requireKey,
            antiFetchEnabled: s.antiFetchEnabled,
            isActive: s.isActive,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: zeroauthScripts.id,
            set: {
              name: s.name,
              slug: s.slug,
              language: s.language,
              version: s.version,
              scriptContent: s.scriptContent,
              checksumSha256: s.checksumSha256,
              requireKey: s.requireKey,
              antiFetchEnabled: s.antiFetchEnabled,
              isActive: s.isActive,
              updatedAt: now,
            },
          });
      }

      for (const r of releases) {
        await tx
          .insert(zeroauthReleases)
          .values({
            id: r.id,
            projectId: r.projectId,
            ownerId: r.ownerId,
            version: r.version,
            changelog: r.changelog,
            scriptContent: r.scriptContent,
            checksumSha256: r.checksumSha256,
            isActive: r.isActive,
            deploySource: r.deploySource,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: zeroauthReleases.id,
            set: {
              version: r.version,
              changelog: r.changelog,
              scriptContent: r.scriptContent,
              checksumSha256: r.checksumSha256,
              isActive: r.isActive,
              deploySource: r.deploySource,
              updatedAt: now,
            },
          });
      }
    });

    return { attempted: true, persisted: true, txid: txid || undefined };
  } catch {
    return { attempted: true, persisted: false };
  }
}

export async function persistIssuedKeyToNeon(
  key: SyncedKeyState
): Promise<boolean> {
  const db = getDb();
  if (!db) return false;

  try {
    await db
      .insert(zeroauthKeys)
      .values({
        id: key.id,
        projectId: key.projectId,
        ownerId: key.ownerId,
        keyCode: key.keyCode,
        keyType: key.type,
        status: key.status,
        durationDays: key.durationDays,
        expiresAt: key.expiresAt,
        redeemedAt: key.redeemedAt,
        maxDevices: key.maxDevices,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: zeroauthKeys.id,
        set: {
          status: key.status,
          expiresAt: key.expiresAt,
          redeemedAt: key.redeemedAt,
          maxDevices: key.maxDevices,
          updatedAt: new Date(),
        },
      });
    return true;
  } catch {
    return false;
  }
}

export async function persistVerificationLogToNeon(entry: {
  projectId: string;
  keyId?: string;
  outcome: string;
  errorCode: string;
  hwidHash?: string;
  ipHash?: string;
  latencyMs: number;
}): Promise<void> {
  const db = getDb();
  if (!db || !entry.projectId) return;

  try {
    await db.insert(zeroauthVerificationLogs).values({
      projectId: entry.projectId,
      keyId: entry.keyId || '',
      outcome: entry.outcome,
      errorCode: entry.errorCode,
      hwidHash: entry.hwidHash || '',
      ipHash: entry.ipHash || '',
      latencyMs: Math.max(0, Math.round(entry.latencyMs)),
    });
  } catch {
    // Non-blocking telemetry log write
  }
}

export async function hydrateProjectFromNeon(query: {
  slug?: string;
  projectId?: string;
  apiKey?: string;
  scriptId?: string;
}): Promise<boolean> {
  if (hasProjectInRegistry(query)) return true;

  const db = getDb();
  if (!db) return false;

  try {
    let targetProjectId = query.projectId?.trim() || '';

    if (!targetProjectId && query.scriptId) {
      const scriptRows = await db
        .select({ projectId: zeroauthScripts.projectId })
        .from(zeroauthScripts)
        .where(eq(zeroauthScripts.id, query.scriptId))
        .limit(1);
      if (scriptRows[0]?.projectId) {
        targetProjectId = scriptRows[0].projectId;
      }
    }

    let projectRow: typeof zeroauthProjects.$inferSelect | undefined;

    if (targetProjectId) {
      const rows = await db
        .select()
        .from(zeroauthProjects)
        .where(eq(zeroauthProjects.id, targetProjectId))
        .limit(1);
      projectRow = rows[0];
    } else if (query.slug) {
      const cleanSlug = query.slug.trim().toLowerCase();
      if (cleanSlug === 'demo' || cleanSlug === 'demo-hub') return true;
      const rows = await db
        .select()
        .from(zeroauthProjects)
        .where(eq(zeroauthProjects.slug, cleanSlug))
        .limit(1);
      projectRow = rows[0];
    } else if (query.apiKey) {
      const apiKeyHash = serverSha256(query.apiKey);
      const rows = await db
        .select()
        .from(zeroauthProjects)
        .where(eq(zeroauthProjects.apiKeyHash, apiKeyHash))
        .limit(1);
      projectRow = rows[0];
    }

    if (!projectRow) return false;

    const projectId = projectRow.id;
    const [keysRows, hwidsRows, scriptsRows, releasesRows] = await Promise.all([
      db.select().from(zeroauthKeys).where(eq(zeroauthKeys.projectId, projectId)),
      db.select().from(zeroauthHwids).where(eq(zeroauthHwids.projectId, projectId)),
      db.select().from(zeroauthScripts).where(eq(zeroauthScripts.projectId, projectId)),
      db.select().from(zeroauthReleases).where(eq(zeroauthReleases.projectId, projectId)),
    ]);

    const cfg = projectRow.config || {};
    const project: SyncedProjectState = {
      id: projectRow.id,
      ownerId: projectRow.ownerId,
      name: projectRow.name,
      slug: projectRow.slug,
      apiKeyPrefix: projectRow.apiKeyPrefix,
      apiKeyHash: projectRow.apiKeyHash,
      hwidLockEnabled: projectRow.hwidLockEnabled,
      maxDevicesPerKey: projectRow.maxDevicesPerKey,
      hwidResetCooldownHours: projectRow.hwidResetCooldownHours,
      isActive: projectRow.isActive,
      antiFetchEnabled: cfg.antiFetchEnabled,
      blockBrowserFetchers: cfg.blockBrowserFetchers,
      blockProxyRelays: cfg.blockProxyRelays,
      requireChallengeHandshake: cfg.requireChallengeHandshake,
      autoQuarantineThreshold: cfg.autoQuarantineThreshold,
      deployTokenPrefix: cfg.deployTokenPrefix,
      deployTokenHash: cfg.deployTokenHash,
      allowedDeployIps: cfg.allowedDeployIps,
      blockedIpHashes: cfg.blockedIpHashes,
      runtimeVars: cfg.runtimeVars,
      keySystemConfig: cfg.keySystemConfig,
      robloxGuiConfig: cfg.robloxGuiConfig,
      discordBotConfig: cfg.discordBotConfig,
    };

    hydrateProjectSnapshotIntoRegistry({
      project,
      keys: keysRows.map((k) => ({
        id: k.id,
        projectId: k.projectId,
        ownerId: k.ownerId,
        keyCode: k.keyCode,
        type: k.keyType as SyncedKeyState['type'],
        status: k.status as SyncedKeyState['status'],
        durationDays: k.durationDays,
        expiresAt: k.expiresAt,
        redeemedAt: k.redeemedAt,
        maxDevices: k.maxDevices,
      })),
      hwids: hwidsRows.map((h) => ({
        id: h.id,
        projectId: h.projectId,
        keyId: h.keyId,
        hwidHash: h.hwidHash,
        deviceLabel: h.deviceLabel,
        osInfo: h.osInfo,
        status: h.status as SyncedHwidState['status'],
      })),
      scripts: scriptsRows.map((s) => ({
        id: s.id,
        projectId: s.projectId,
        ownerId: s.ownerId,
        name: s.name,
        slug: s.slug,
        language: s.language as SyncedHostedScriptState['language'],
        version: s.version,
        scriptContent: s.scriptContent,
        checksumSha256: s.checksumSha256,
        requireKey: s.requireKey,
        antiFetchEnabled: s.antiFetchEnabled,
        isActive: s.isActive,
      })),
      releases: releasesRows
        .filter((r) => r.isActive)
        .map((r) => ({
          id: r.id,
          projectId: r.projectId,
          ownerId: r.ownerId,
          version: r.version,
          changelog: r.changelog,
          scriptContent: r.scriptContent,
          checksumSha256: r.checksumSha256,
          isActive: r.isActive,
          deploySource: r.deploySource as SyncedReleaseState['deploySource'],
        })),
    });

    return true;
  } catch {
    return false;
  }
}

export async function isProjectOwnedByUserInNeon(
  projectId: string,
  ownerUid: string
): Promise<boolean> {
  const db = getDb();
  if (!db || !projectId || !ownerUid) return false;

  try {
    const rows = await db
      .select({ ownerId: zeroauthProjects.ownerId })
      .from(zeroauthProjects)
      .where(eq(zeroauthProjects.id, projectId))
      .limit(1);
    return rows[0]?.ownerId === ownerUid;
  } catch {
    return false;
  }
}

export async function fetchRecentVerificationLogsFromNeon(
  projectId: string,
  limit = 20
) {
  const db = getDb();
  if (!db || !projectId) return [];

  try {
    return await db
      .select()
      .from(zeroauthVerificationLogs)
      .where(eq(zeroauthVerificationLogs.projectId, projectId))
      .orderBy(desc(zeroauthVerificationLogs.id))
      .limit(limit);
  } catch {
    return [];
  }
}
