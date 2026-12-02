import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from '@/lib/db/schema';

export type ZeroAuthNeonDb = NodePgDatabase<typeof schema>;

declare global {
  var __zeroauthNeonPool: Pool | undefined;
  var __zeroauthNeonDb: ZeroAuthNeonDb | undefined;
}

function resolveConnectionString(): string {
  const raw = (
    process.env.DATABASE_URL ||
    process.env.DATABASE_URL_UNPOOLED ||
    ''
  ).trim();
  if (!raw) return '';

  try {
    const parsed = new URL(raw);
    const isLocal =
      parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (!isLocal) {
      parsed.searchParams.set('sslmode', 'verify-full');
    }
    return parsed.toString();
  } catch {
    return raw;
  }
}

export function isNeonPostgresConfigured(): boolean {
  return Boolean(resolveConnectionString());
}

export function getNeonDatabaseName(): string {
  const raw = resolveConnectionString();
  if (!raw) return 'neondb';
  try {
    const parsed = new URL(raw);
    const dbName = parsed.pathname.replace(/^\/+/, '').trim();
    return dbName || 'neondb';
  } catch {
    return 'neondb';
  }
}

export function getPool(): Pool | null {
  const connectionString = resolveConnectionString();
  if (!connectionString) return null;

  if (!globalThis.__zeroauthNeonPool) {
    const pool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 6_000,
    });
    pool.on('error', () => {
      // Prevent unhandled idle client errors from crashing the Next.js server
    });
    globalThis.__zeroauthNeonPool = pool;
  }

  return globalThis.__zeroauthNeonPool;
}

export function getDb(): ZeroAuthNeonDb | null {
  const pool = getPool();
  if (!pool) return null;

  if (!globalThis.__zeroauthNeonDb) {
    globalThis.__zeroauthNeonDb = drizzle(pool, { schema });
  }
  return globalThis.__zeroauthNeonDb;
}
