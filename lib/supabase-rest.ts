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

const ALLOWED_TABLES = new Set([
  'zeroauth_projects',
  'zeroauth_keys',
  'zeroauth_hwids',
  'zeroauth_scripts',
  'zeroauth_releases',
  'zeroauth_verification_logs',
] as const);

type AllowedTable =
  | 'zeroauth_projects'
  | 'zeroauth_keys'
  | 'zeroauth_hwids'
  | 'zeroauth_scripts'
  | 'zeroauth_releases'
  | 'zeroauth_verification_logs';

export interface SupabasePublicConfig {
  restUrl: string;
  projectRef: string;
  hasServiceKey: boolean;
  configured: boolean;
}

export interface SupabaseConnectionTestResult {
  ok: boolean;
  httpStatus: number;
  restUrl: string;
  hasServiceKey: boolean;
  schemaReady: boolean;
  projectCount: number;
  message: string;
}

function resolveValidatedSupabaseRestUrl(): string {
  const rawRest = (process.env.SUPABASE_REST_URL || '').trim();
  const rawBase = (process.env.SUPABASE_URL || '').trim();
  const candidate = rawRest || (rawBase ? `${rawBase.replace(/\/+$/, '')}/rest/v1` : '');
  if (!candidate) return '';

  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname.endsWith('.supabase.co') &&
      !parsed.username &&
      !parsed.password
    ) {
      const normalizedPath = parsed.pathname.replace(/\/+$/, '');
      const restPath = normalizedPath.endsWith('/rest/v1') ? normalizedPath : '/rest/v1';
      return `${parsed.origin}${restPath}`;
    }
  } catch {
    // Invalid URL
  }

  return '';
}

function getSupabaseServiceKey(): string {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
}

export function getPublicSupabaseConfig(): SupabasePublicConfig {
  const restUrl = resolveValidatedSupabaseRestUrl();
  const hasServiceKey = Boolean(getSupabaseServiceKey());
  let projectRef = '';
  if (restUrl) {
    try {
      const u = new URL(restUrl);
      projectRef = u.hostname.split('.')[0] || '';
    } catch {
      projectRef = '';
    }
  }

  return {
    restUrl,
    projectRef,
    hasServiceKey,
    configured: Boolean(restUrl && hasServiceKey),
  };
}

function buildRestHeaders(extra?: Record<string, string>): Record<string, string> {
  const serviceKey = getSupabaseServiceKey();
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function supabaseRestGet<T>(
  table: AllowedTable,
  queryParams: Record<string, string>
): Promise<{ ok: boolean; status: number; data: T[] }> {
  if (!ALLOWED_TABLES.has(table)) {
    return { ok: false, status: 400, data: [] };
  }
  const serviceKey = getSupabaseServiceKey();
  const restUrl = resolveValidatedSupabaseRestUrl();
  if (!serviceKey || !restUrl) {
    return { ok: false, status: 0, data: [] };
  }

  const url = new URL(`${restUrl}/${table}`);
  for (const [k, v] of Object.entries(queryParams)) {
    url.searchParams.set(k, v);
  }

  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: buildRestHeaders({ Accept: 'application/json' }),
      signal: AbortSignal.timeout(4500),
      cache: 'no-store',
    });
    if (!res.ok) {
      return { ok: false, status: res.status, data: [] };
    }
    const json = (await res.json()) as unknown;
    return {
      ok: true,
      status: res.status,
      data: Array.isArray(json) ? (json as T[]) : [],
    };
  } catch {
    return { ok: false, status: 0, data: [] };
  }
}

async function supabaseRestUpsert(
  table: AllowedTable,
  rows: Record<string, unknown>[],
  onConflict = 'id'
): Promise<{ ok: boolean; status: number }> {
  if (!ALLOWED_TABLES.has(table) || rows.length === 0) {
    return { ok: true, status: 200 };
  }
  const serviceKey = getSupabaseServiceKey();
  const restUrl = resolveValidatedSupabaseRestUrl();
  if (!serviceKey || !restUrl) {
    return { ok: false, status: 0 };
  }

  const url = new URL(`${restUrl}/${table}`);
  if (onConflict) {
    url.searchParams.set('on_conflict', onConflict);
  }

  try {
    const res = await fetch(url.toString(), {
      method: 'POST',
      headers: buildRestHeaders({
        Prefer: 'resolution=merge-duplicates,return=minimal',
      }),
      body: JSON.stringify(rows),
      signal: AbortSignal.timeout(5000),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

async function supabaseRestInsert(
  table: AllowedTable,
  rows: Record<string, unknown>[]
): Promise<{ ok: boolean; status: number }> {
  if (!ALLOWED_TABLES.has(table) || rows.length === 0) {
    return { ok: true, status: 200 };
  }
  const serviceKey = getSupabaseServiceKey();
  const restUrl = resolveValidatedSupabaseRestUrl();
  if (!serviceKey || !restUrl) {
    return { ok: false, status: 0 };
  }

  const url = new URL(`${restUrl}/${table}`);

  try {
    const res = await fetch(url.toString(), {
      method: 'POST',
      headers: buildRestHeaders({
        Prefer: 'return=minimal',
      }),
      body: JSON.stringify(rows),
      signal: AbortSignal.timeout(4000),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

export async function testSupabaseRestConnection(): Promise<SupabaseConnectionTestResult> {
  const restUrl = resolveValidatedSupabaseRestUrl();
  const serviceKey = getSupabaseServiceKey();

  if (!restUrl || !serviceKey) {
    return {
      ok: false,
      httpStatus: 0,
      restUrl,
      hasServiceKey: Boolean(serviceKey),
      schemaReady: false,
      projectCount: 0,
      message:
        'Configure SUPABASE_REST_URL (or SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY in environment secrets.',
    };
  }

  try {
    const rootRes = await fetch(`${restUrl}/`, {
      method: 'GET',
      headers: buildRestHeaders({ Accept: 'application/openapi+json' }),
      signal: AbortSignal.timeout(4500),
      cache: 'no-store',
    });

    if (!rootRes.ok) {
      return {
        ok: false,
        httpStatus: rootRes.status,
        restUrl,
        hasServiceKey: true,
        schemaReady: false,
        projectCount: 0,
        message: `Supabase REST returned HTTP ${rootRes.status}. Verify SUPABASE_SERVICE_ROLE_KEY in Secrets.`,
      };
    }

    const projectsProbe = await supabaseRestGet<{ id: string }>(
      'zeroauth_projects',
      { select: 'id', limit: '50' }
    );

    if (!projectsProbe.ok) {
      return {
        ok: true,
        httpStatus: rootRes.status,
        restUrl,
        hasServiceKey: true,
        schemaReady: false,
        projectCount: 0,
        message:
          'Connected to Supabase REST API, but ZeroAuth tables are not created yet. Run supabase/schema.sql in Supabase SQL Editor.',
      };
    }

    return {
      ok: true,
      httpStatus: 200,
      restUrl,
      hasServiceKey: true,
      schemaReady: true,
      projectCount: projectsProbe.data.length,
      message: `Connected to Supabase PostgREST (${projectsProbe.data.length} synced project${
        projectsProbe.data.length === 1 ? '' : 's'
      }).`,
    };
  } catch {
    return {
      ok: false,
      httpStatus: 0,
      restUrl,
      hasServiceKey: true,
      schemaReady: false,
      projectCount: 0,
      message: 'Network timeout contacting Supabase REST endpoint.',
    };
  }
}

interface SupabaseProjectRow {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  api_key_prefix: string;
  api_key_hash: string;
  hwid_lock_enabled: boolean;
  max_devices_per_key: number;
  hwid_reset_cooldown_hours: number;
  is_active: boolean;
  config?: {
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
  };
}

interface SupabaseKeyRow {
  id: string;
  project_id: string;
  owner_id: string;
  key_code: string;
  key_type: 'permanent' | 'timed' | 'subscription';
  status: 'active' | 'revoked' | 'expired';
  duration_days: number;
  expires_at: string;
  redeemed_at: string;
  max_devices: number;
}

interface SupabaseHwidRow {
  id: string;
  project_id: string;
  key_id: string;
  hwid_hash: string;
  device_label: string;
  os_info: string;
  status: 'bound' | 'reset';
}

interface SupabaseScriptRow {
  id: string;
  project_id: string;
  owner_id: string;
  name: string;
  slug: string;
  language: 'lua' | 'luau' | 'typescript' | 'javascript' | 'python';
  version: string;
  script_content: string;
  checksum_sha256: string;
  require_key: boolean;
  anti_fetch_enabled: boolean;
  is_active: boolean;
}

interface SupabaseReleaseRow {
  id: string;
  project_id: string;
  owner_id: string;
  version: string;
  changelog: string;
  script_content: string;
  checksum_sha256: string;
  is_active: boolean;
  deploy_source: 'console' | 'ci_action';
}

export async function persistSnapshotToSupabase(
  projects: SyncedProjectState[],
  keys: SyncedKeyState[],
  hwids: SyncedHwidState[],
  releases: SyncedReleaseState[] = [],
  scripts: SyncedHostedScriptState[] = []
): Promise<{ attempted: boolean; persisted: boolean }> {
  if (!getSupabaseServiceKey() || !resolveValidatedSupabaseRestUrl()) {
    return { attempted: false, persisted: false };
  }

  const nowIso = new Date().toISOString();

  const projectRows = projects.map((p) => ({
    id: p.id,
    owner_id: p.ownerId,
    name: p.name,
    slug: p.slug.toLowerCase(),
    api_key_prefix: p.apiKeyPrefix,
    api_key_hash: p.apiKeyHash,
    hwid_lock_enabled: p.hwidLockEnabled,
    max_devices_per_key: p.maxDevicesPerKey,
    hwid_reset_cooldown_hours: p.hwidResetCooldownHours,
    is_active: p.isActive,
    config: {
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
    },
    updated_at: nowIso,
  }));

  const projRes = await supabaseRestUpsert('zeroauth_projects', projectRows);
  if (!projRes.ok) {
    return { attempted: true, persisted: false };
  }

  const keyRows = keys.map((k) => ({
    id: k.id,
    project_id: k.projectId,
    owner_id: k.ownerId,
    key_code: k.keyCode,
    key_type: k.type,
    status: k.status,
    duration_days: k.durationDays,
    expires_at: k.expiresAt,
    redeemed_at: k.redeemedAt,
    max_devices: k.maxDevices,
    updated_at: nowIso,
  }));

  const hwidRows = hwids.map((h) => ({
    id: h.id,
    project_id: h.projectId,
    key_id: h.keyId,
    hwid_hash: h.hwidHash,
    device_label: h.deviceLabel,
    os_info: h.osInfo,
    status: h.status,
    updated_at: nowIso,
  }));

  const scriptRows = scripts.map((s) => ({
    id: s.id,
    project_id: s.projectId,
    owner_id: s.ownerId,
    name: s.name,
    slug: s.slug,
    language: s.language,
    version: s.version,
    script_content: s.scriptContent,
    checksum_sha256: s.checksumSha256,
    require_key: s.requireKey,
    anti_fetch_enabled: s.antiFetchEnabled,
    is_active: s.isActive,
    updated_at: nowIso,
  }));

  const releaseRows = releases.map((r) => ({
    id: r.id,
    project_id: r.projectId,
    owner_id: r.ownerId,
    version: r.version,
    changelog: r.changelog,
    script_content: r.scriptContent,
    checksum_sha256: r.checksumSha256,
    is_active: r.isActive,
    deploy_source: r.deploySource,
    updated_at: nowIso,
  }));

  await Promise.all([
    supabaseRestUpsert('zeroauth_keys', keyRows),
    supabaseRestUpsert('zeroauth_hwids', hwidRows),
    supabaseRestUpsert('zeroauth_scripts', scriptRows),
    supabaseRestUpsert('zeroauth_releases', releaseRows),
  ]);

  return { attempted: true, persisted: true };
}

export async function persistIssuedKeyToSupabase(
  key: SyncedKeyState
): Promise<boolean> {
  if (!getSupabaseServiceKey() || !resolveValidatedSupabaseRestUrl()) return false;
  const res = await supabaseRestUpsert('zeroauth_keys', [
    {
      id: key.id,
      project_id: key.projectId,
      owner_id: key.ownerId,
      key_code: key.keyCode,
      key_type: key.type,
      status: key.status,
      duration_days: key.durationDays,
      expires_at: key.expiresAt,
      redeemed_at: key.redeemedAt,
      max_devices: key.maxDevices,
      updated_at: new Date().toISOString(),
    },
  ]);
  return res.ok;
}

export async function persistVerificationLogToSupabase(entry: {
  projectId: string;
  keyId?: string;
  outcome: string;
  errorCode: string;
  hwidHash?: string;
  ipHash?: string;
  latencyMs: number;
}): Promise<void> {
  if (!getSupabaseServiceKey() || !resolveValidatedSupabaseRestUrl() || !entry.projectId) return;
  await supabaseRestInsert('zeroauth_verification_logs', [
    {
      project_id: entry.projectId,
      key_id: entry.keyId || '',
      outcome: entry.outcome,
      error_code: entry.errorCode,
      hwid_hash: entry.hwidHash || '',
      ip_hash: entry.ipHash || '',
      latency_ms: Math.max(0, Math.round(entry.latencyMs)),
    },
  ]);
}

export async function hydrateProjectFromSupabase(query: {
  slug?: string;
  projectId?: string;
  apiKey?: string;
  scriptId?: string;
}): Promise<boolean> {
  if (!getSupabaseServiceKey() || !resolveValidatedSupabaseRestUrl()) return false;
  if (hasProjectInRegistry(query)) return true;

  let targetProjectId = query.projectId?.trim() || '';

  if (!targetProjectId && query.scriptId) {
    const scrRes = await supabaseRestGet<{ project_id: string }>('zeroauth_scripts', {
      select: 'project_id',
      id: `eq.${query.scriptId}`,
      limit: '1',
    });
    if (scrRes.ok && scrRes.data[0]?.project_id) {
      targetProjectId = scrRes.data[0].project_id;
    }
  }

  let projectRow: SupabaseProjectRow | undefined;
  if (targetProjectId) {
    const res = await supabaseRestGet<SupabaseProjectRow>('zeroauth_projects', {
      select: '*',
      id: `eq.${targetProjectId}`,
      limit: '1',
    });
    projectRow = res.data[0];
  } else if (query.slug) {
    const cleanSlug = query.slug.trim().toLowerCase();
    if (cleanSlug === 'demo' || cleanSlug === 'demo-hub') return true;
    const res = await supabaseRestGet<SupabaseProjectRow>('zeroauth_projects', {
      select: '*',
      slug: `eq.${cleanSlug}`,
      limit: '1',
    });
    projectRow = res.data[0];
  } else if (query.apiKey) {
    const apiKeyHash = serverSha256(query.apiKey);
    const res = await supabaseRestGet<SupabaseProjectRow>('zeroauth_projects', {
      select: '*',
      api_key_hash: `eq.${apiKeyHash}`,
      limit: '1',
    });
    projectRow = res.data[0];
  }

  if (!projectRow) return false;

  const projectId = projectRow.id;
  const [keysRes, hwidsRes, scriptsRes, releasesRes] = await Promise.all([
    supabaseRestGet<SupabaseKeyRow>('zeroauth_keys', {
      select: '*',
      project_id: `eq.${projectId}`,
    }),
    supabaseRestGet<SupabaseHwidRow>('zeroauth_hwids', {
      select: '*',
      project_id: `eq.${projectId}`,
    }),
    supabaseRestGet<SupabaseScriptRow>('zeroauth_scripts', {
      select: '*',
      project_id: `eq.${projectId}`,
    }),
    supabaseRestGet<SupabaseReleaseRow>('zeroauth_releases', {
      select: '*',
      project_id: `eq.${projectId}`,
      is_active: 'eq.true',
    }),
  ]);

  const cfg = projectRow.config || {};
  const project: SyncedProjectState = {
    id: projectRow.id,
    ownerId: projectRow.owner_id,
    name: projectRow.name,
    slug: projectRow.slug,
    apiKeyPrefix: projectRow.api_key_prefix,
    apiKeyHash: projectRow.api_key_hash,
    hwidLockEnabled: projectRow.hwid_lock_enabled,
    maxDevicesPerKey: projectRow.max_devices_per_key,
    hwidResetCooldownHours: projectRow.hwid_reset_cooldown_hours,
    isActive: projectRow.is_active,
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
    keys: keysRes.data.map((k) => ({
      id: k.id,
      projectId: k.project_id,
      ownerId: k.owner_id,
      keyCode: k.key_code,
      type: k.key_type,
      status: k.status,
      durationDays: k.duration_days,
      expiresAt: k.expires_at,
      redeemedAt: k.redeemed_at,
      maxDevices: k.max_devices,
    })),
    hwids: hwidsRes.data.map((h) => ({
      id: h.id,
      projectId: h.project_id,
      keyId: h.key_id,
      hwidHash: h.hwid_hash,
      deviceLabel: h.device_label,
      osInfo: h.os_info,
      status: h.status,
    })),
    scripts: scriptsRes.data.map((s) => ({
      id: s.id,
      projectId: s.project_id,
      ownerId: s.owner_id,
      name: s.name,
      slug: s.slug,
      language: s.language,
      version: s.version,
      scriptContent: s.script_content,
      checksumSha256: s.checksum_sha256,
      requireKey: s.require_key,
      antiFetchEnabled: s.anti_fetch_enabled,
      isActive: s.is_active,
    })),
    releases: releasesRes.data.map((r) => ({
      id: r.id,
      projectId: r.project_id,
      ownerId: r.owner_id,
      version: r.version,
      changelog: r.changelog,
      scriptContent: r.script_content,
      checksumSha256: r.checksum_sha256,
      isActive: r.is_active,
      deploySource: r.deploy_source,
    })),
  });

  return true;
}
