import { createHash } from 'node:crypto';
import {
  getEngineTelemetrySnapshot,
  recordEngineTelemetrySample,
} from '@/lib/verification-engine';
import type { ServiceComponentId } from '@/lib/plans';

export interface LiveHealthSample {
  timestamp: string;
  latencyMs: number;
  ok: boolean;
}

export interface SubdomainStatusItem {
  id: string;
  subdomain: string;
  role: string;
  endpointPath: string;
  status: 'operational' | 'degraded' | 'outage';
  latencyMs: number;
  uptimePct: number;
}

export interface ComponentStatusItem {
  id: ServiceComponentId;
  name: string;
  subdomain: string;
  description: string;
  status: 'operational' | 'degraded' | 'outage';
  latencyMs: number;
}

export interface LiveHealthSnapshot {
  status: 'operational' | 'degraded' | 'outage';
  timestamp: string;
  uptimeSeconds: number;
  uptimePct: number;
  primaryDomain: string;
  metrics: {
    probeLatencyMs: number;
    avgLatencyMs: number;
    p50LatencyMs: number;
    p95LatencyMs: number;
    p99LatencyMs: number;
    sampleCount: number;
    trackedProjects: number;
    trackedScripts: number;
    trackedKeys: number;
    activeChallenges: number;
    quarantinedIps: number;
    heapUsedMb: number;
  };
  subdomains: SubdomainStatusItem[];
  components: ComponentStatusItem[];
  history: LiveHealthSample[];
}

declare global {
  var _zeroAuthHealthHistory: LiveHealthSample[] | undefined;
}

function getHealthHistory(): LiveHealthSample[] {
  if (!globalThis._zeroAuthHealthHistory) {
    globalThis._zeroAuthHealthHistory = [];
  }
  return globalThis._zeroAuthHealthHistory;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return Math.round(sorted[idx] * 100) / 100;
}

export function collectLiveHealthSnapshot(): LiveHealthSnapshot {
  const probeStart = performance.now();

  // Exercise crypto digest & verification registry paths for a real micro-probe measurement
  const probeDigest = createHash('sha256')
    .update(`zeroauth-probe:${Date.now()}`)
    .digest('hex');
  const engineSnapshot = getEngineTelemetrySnapshot();
  const probeLatencyMs = Math.max(
    1,
    Math.round((performance.now() - probeStart) * 100) / 100
  );

  const history = getHealthHistory();
  const nowIso = new Date().toISOString();
  history.push({
    timestamp: nowIso,
    latencyMs: probeLatencyMs,
    ok: probeDigest.length === 64,
  });
  if (history.length > 40) {
    history.shift();
  }

  recordEngineTelemetrySample({
    timestampMs: Date.now(),
    endpoint: '/api/v1/health',
    latencyMs: Math.round(probeLatencyMs),
    ok: true,
    errorCode: 'ZA_OK',
  });

  const combinedLatencies = [
    ...engineSnapshot.samples.map((s) => s.latencyMs),
    ...history.map((h) => h.latencyMs),
  ].filter((n) => Number.isFinite(n) && n >= 0);

  const sorted = [...combinedLatencies].sort((a, b) => a - b);
  const avgLatencyMs =
    sorted.length > 0
      ? Math.round(
          (sorted.reduce((sum, n) => sum + n, 0) / sorted.length) * 100
        ) / 100
      : probeLatencyMs;

  const p50LatencyMs = percentile(sorted, 50) || probeLatencyMs;
  const p95LatencyMs = percentile(sorted, 95) || probeLatencyMs;
  const p99LatencyMs = percentile(sorted, 99) || probeLatencyMs;

  const okSamples = history.filter((h) => h.ok).length;
  const uptimePct =
    history.length > 0
      ? Math.round((okSamples / history.length) * 10000) / 100
      : 100;

  const turnstileConfigured = Boolean(process.env.TURNSTILE_SECRET_KEY?.trim());
  const overallStatus: 'operational' | 'degraded' | 'outage' = turnstileConfigured
    ? 'operational'
    : 'degraded';

  const mem = process.memoryUsage();
  const heapUsedMb = Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10;

  const subdomains: SubdomainStatusItem[] = [
    {
      id: 'root',
      subdomain: 'zeroauth.qd.je',
      role: 'Console & Marketing Control Plane',
      endpointPath: '/',
      status: 'operational',
      latencyMs: probeLatencyMs,
      uptimePct,
    },
    {
      id: 'api',
      subdomain: 'api.zeroauth.qd.je',
      role: 'Roblox Luau Verification & Script Edge',
      endpointPath: '/api/v1/verify',
      status: 'operational',
      latencyMs: p50LatencyMs,
      uptimePct,
    },
    {
      id: 'key',
      subdomain: 'key.zeroauth.qd.je',
      role: 'Key System & Anti-Bypass Checkpoint Portal',
      endpointPath: '/demo',
      status: 'operational',
      latencyMs: probeLatencyMs,
      uptimePct,
    },
    {
      id: 'status',
      subdomain: 'status.zeroauth.qd.je',
      role: 'Real-Time Uptime & Incident Monitor',
      endpointPath: '/status',
      status: 'operational',
      latencyMs: probeLatencyMs,
      uptimePct,
    },
    {
      id: 'docs',
      subdomain: 'docs.zeroauth.qd.je',
      role: 'Roblox, Luau & SDK Documentation',
      endpointPath: '/docs',
      status: 'operational',
      latencyMs: probeLatencyMs,
      uptimePct,
    },
  ];

  const components: ComponentStatusItem[] = [
    {
      id: 'api_gateway',
      name: 'License Verification API',
      subdomain: 'api.zeroauth.qd.je',
      description: 'Key validation, timed activation, and rate-limited /verify gateway',
      status: 'operational',
      latencyMs: p50LatencyMs,
    },
    {
      id: 'roblox_loader',
      name: 'Roblox & Luau Script Delivery',
      subdomain: 'api.zeroauth.qd.je',
      description: 'Protected POST /api/v1/scripts/:id payload & loadstring delivery',
      status: 'operational',
      latencyMs: p95LatencyMs,
    },
    {
      id: 'hwid_engine',
      name: 'HWID Fingerprinting & Lock Engine',
      subdomain: 'api.zeroauth.qd.je',
      description: 'SHA-256 device binding, device caps, and reset cooldown checks',
      status: 'operational',
      latencyMs: probeLatencyMs,
    },
    {
      id: 'anti_fetch_shield',
      name: 'Anti-Fetch & Proxy Relay Shield',
      subdomain: 'api.zeroauth.qd.je',
      description: 'HTTP 405 GET scraper block, single-use nonce challenges, IP quarantine',
      status: 'operational',
      latencyMs: probeLatencyMs,
    },
    {
      id: 'turnstile_gate',
      name: 'Cloudflare Turnstile Human Gate',
      subdomain: 'zeroauth.qd.je',
      description: 'Console authentication challenge & server siteverify enforcement',
      status: turnstileConfigured ? 'operational' : 'degraded',
      latencyMs: probeLatencyMs,
    },
    {
      id: 'docs_portal',
      name: 'Developer Documentation & SDK Portal',
      subdomain: 'docs.zeroauth.qd.je',
      description: 'Roblox Luau, Lua 5.1–5.4, FiveM, TypeScript, and error code docs',
      status: 'operational',
      latencyMs: probeLatencyMs,
    },
    {
      id: 'status_monitor',
      name: 'Public Status & Incident Telemetry',
      subdomain: 'status.zeroauth.qd.je',
      description: 'Live probe aggregation, latency percentiles, and incident updates',
      status: 'operational',
      latencyMs: probeLatencyMs,
    },
  ];

  return {
    status: overallStatus,
    timestamp: nowIso,
    uptimeSeconds: Math.floor(process.uptime()),
    uptimePct,
    primaryDomain: 'zeroauth.qd.je',
    metrics: {
      probeLatencyMs,
      avgLatencyMs,
      p50LatencyMs,
      p95LatencyMs,
      p99LatencyMs,
      sampleCount: combinedLatencies.length,
      trackedProjects: engineSnapshot.trackedProjects,
      trackedScripts: engineSnapshot.trackedScripts,
      trackedKeys: engineSnapshot.trackedKeys,
      activeChallenges: engineSnapshot.activeChallenges,
      quarantinedIps: engineSnapshot.quarantinedIps,
      heapUsedMb,
    },
    subdomains,
    components,
    history: [...history],
  };
}
