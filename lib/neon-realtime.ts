import { desc, eq } from 'drizzle-orm';
import { createRealtime } from '@neon/realtime/server';
import { drizzleAdapter } from '@neon/realtime-drizzle';
import { getDb, getNeonDatabaseName, type ZeroAuthNeonDb } from '@/lib/db';
import { zeroauthProjects, zeroauthVerificationLogs } from '@/lib/db/schema';

type ZeroAuthDrizzleQuery = ReturnType<typeof buildLiveVerificationLogsQuery> | ReturnType<typeof buildLiveProjectsSummaryQuery>;

declare global {
  var __zeroauthNeonRealtime: ReturnType<typeof createRealtime<ZeroAuthDrizzleQuery>> | undefined;
  var __zeroauthNeonRealtimeDb: string | undefined;
}

export function getPublicNeonRealtimeUrl(): string {
  return (
    process.env.NEXT_PUBLIC_NEON_REALTIME_URL ||
    process.env.NEON_REALTIME_URL ||
    ''
  ).trim();
}

export function isNeonRealtimeConfigured(): boolean {
  const secret = (process.env.NEON_REALTIME_SECRET || '').trim();
  const url = getPublicNeonRealtimeUrl();
  return Boolean(secret && url);
}

export function getNeonRealtimeServer() {
  const secret = (process.env.NEON_REALTIME_SECRET || '').trim();
  if (!secret) return null;
  const dbName = getNeonDatabaseName();

  if (!globalThis.__zeroauthNeonRealtime || globalThis.__zeroauthNeonRealtimeDb !== dbName) {
    globalThis.__zeroauthNeonRealtime = createRealtime({
      secret,
      db: dbName,
      adapter: drizzleAdapter(),
    });
    globalThis.__zeroauthNeonRealtimeDb = dbName;
  }

  return globalThis.__zeroauthNeonRealtime;
}

export function buildLiveVerificationLogsQuery(db: ZeroAuthNeonDb, projectId: string) {
  return db
    .select({
      id: zeroauthVerificationLogs.id,
      projectId: zeroauthVerificationLogs.projectId,
      keyId: zeroauthVerificationLogs.keyId,
      outcome: zeroauthVerificationLogs.outcome,
      errorCode: zeroauthVerificationLogs.errorCode,
      hwidHash: zeroauthVerificationLogs.hwidHash,
      ipHash: zeroauthVerificationLogs.ipHash,
      latencyMs: zeroauthVerificationLogs.latencyMs,
      createdAt: zeroauthVerificationLogs.createdAt,
    })
    .from(zeroauthVerificationLogs)
    .where(eq(zeroauthVerificationLogs.projectId, projectId))
    .orderBy(desc(zeroauthVerificationLogs.id))
    .limit(30);
}

export function buildLiveProjectsSummaryQuery(db: ZeroAuthNeonDb, ownerId: string) {
  return db
    .select({
      id: zeroauthProjects.id,
      name: zeroauthProjects.name,
      slug: zeroauthProjects.slug,
      isActive: zeroauthProjects.isActive,
      updatedAt: zeroauthProjects.updatedAt,
    })
    .from(zeroauthProjects)
    .where(eq(zeroauthProjects.ownerId, ownerId));
}

export async function sealVerificationLogsQuery(projectId: string) {
  const realtimeUrl = getPublicNeonRealtimeUrl();
  const db = getDb();
  const realtime = getNeonRealtimeServer();

  if (!db || !realtime || !realtimeUrl) {
    return {
      ok: false as const,
      configured: false as const,
      realtimeUrl,
      message:
        'Neon Realtime requires DATABASE_URL, NEON_REALTIME_URL, and NEON_REALTIME_SECRET in runtime env.',
    };
  }

  const sealedQuery = await realtime.seal({
    query: buildLiveVerificationLogsQuery(db, projectId),
  });

  return {
    ok: true as const,
    configured: true as const,
    realtimeUrl,
    sealedQuery,
  };
}

export async function probeNeonRealtimeConfig(): Promise<{
  ok: boolean;
  configured: boolean;
  dbName: string;
  realtimeUrl: string;
  message: string;
}> {
  const dbName = getNeonDatabaseName();
  const realtimeUrl = getPublicNeonRealtimeUrl();
  const db = getDb();
  const realtime = getNeonRealtimeServer();

  if (!db || !realtime || !realtimeUrl) {
    return {
      ok: false,
      configured: false,
      dbName,
      realtimeUrl,
      message:
        'NEON_REALTIME_URL, NEON_REALTIME_SECRET, and DATABASE_URL are not configured in runtime env yet.',
    };
  }

  try {
    const sealed = await realtime.seal({
      query: buildLiveVerificationLogsQuery(db, 'probe_health_check'),
    });
    return {
      ok: Boolean(sealed?.capability),
      configured: true,
      dbName,
      realtimeUrl,
      message: `Neon Realtime sealing active for "${dbName}" (${realtimeUrl}).`,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      dbName,
      realtimeUrl,
      message:
        err instanceof Error ? err.message : 'Failed to seal test Realtime query.',
    };
  }
}
