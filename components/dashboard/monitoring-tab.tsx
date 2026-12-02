'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Globe,
  HeartPulse,
  Plus,
  Radio,
  RefreshCw,
  ShieldOff,
  Trash2,
  UserX,
} from 'lucide-react';
import { toast } from 'sonner';
import { NeonRealtimePanel } from '@/components/dashboard/neon-realtime-panel';
import { SubdomainLink } from '@/components/subdomain-link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  createServiceIncidentDoc,
  deleteServiceIncidentDoc,
  fetchServiceIncidents,
  updateServiceIncidentDoc,
} from '@/lib/firestore-data';
import { parseJsonSafely } from '@/lib/http';
import type { LiveHealthSnapshot } from '@/lib/service-health';
import type {
  HostedScriptRecord,
  IncidentSeverity,
  IncidentStatus,
  ProjectRecord,
  RequestLogRecord,
  SecurityEventRecord,
  ServiceComponentId,
  ServiceIncidentRecord,
} from '@/lib/plans';
import { cn } from '@/lib/utils';

interface MonitoringTabProps {
  uid: string;
  isAdmin: boolean;
  projects: ProjectRecord[];
  scripts: HostedScriptRecord[];
  logs: RequestLogRecord[];
  securityEvents: SecurityEventRecord[];
  getIdToken: () => Promise<string | null>;
}

interface LiveSessionItem {
  sessionId: string;
  projectId: string;
  username: string;
  executor: string;
  hwidPreview: string;
  keyCodePreview: string;
  ipPreview: string;
  status: 'active' | 'timed_out' | 'kicked' | 'disconnected';
  kickReason: string | null;
  connectedAt: string;
  lastHeartbeatAgoSec: number;
  heartbeatCount: number;
}

interface LiveSessionStats {
  activeCount: number;
  timedOutCount: number;
  kickedCount: number;
  totalTracked: number;
  byExecutor: Record<string, number>;
}

const COMPONENT_OPTIONS: { value: ServiceComponentId; label: string }[] = [
  { value: 'api_gateway', label: 'License Verification API (api.zeroauth.qd.je)' },
  { value: 'roblox_loader', label: 'Roblox & Luau Script Edge' },
  { value: 'hwid_engine', label: 'HWID Fingerprinting & Lock Engine' },
  { value: 'anti_fetch_shield', label: 'Anti-Fetch & Proxy Relay Shield' },
  { value: 'turnstile_gate', label: 'Cloudflare Turnstile Gate' },
  { value: 'docs_portal', label: 'Documentation Portal (docs.zeroauth.qd.je)' },
  { value: 'status_monitor', label: 'Status Monitor (status.zeroauth.qd.je)' },
];

function formatUptimeDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function percentileFromList(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return Math.round(sorted[idx]);
}

export function MonitoringTab({
  uid,
  isAdmin,
  projects,
  scripts,
  logs,
  securityEvents,
  getIdToken,
}: MonitoringTabProps) {
  const [health, setHealth] = useState<LiveHealthSnapshot | null>(null);
  const [clientRttMs, setClientRttMs] = useState<number | null>(null);
  const [probing, setProbing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [incidents, setIncidents] = useState<ServiceIncidentRecord[]>([]);
  const [incidentsLoading, setIncidentsLoading] = useState(true);

  // Live connected client sessions state
  const [sessionProjectId, setSessionProjectId] = useState<string>('');
  const [sessions, setSessions] = useState<LiveSessionItem[]>([]);
  const [sessionStats, setSessionStats] = useState<LiveSessionStats>({
    activeCount: 0,
    timedOutCount: 0,
    kickedCount: 0,
    totalTracked: 0,
    byExecutor: {},
  });
  const [sessionsBusy, setSessionsBusy] = useState(false);

  const activeSessionProject = useMemo(
    () => projects.find((p) => p.id === sessionProjectId) || projects[0] || null,
    [projects, sessionProjectId]
  );

  // Admin incident modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingIncident, setEditingIncident] =
    useState<ServiceIncidentRecord | null>(null);
  const [incTitle, setIncTitle] = useState('');
  const [incComponent, setIncComponent] =
    useState<ServiceComponentId>('api_gateway');
  const [incSeverity, setIncSeverity] = useState<IncidentSeverity>('minor');
  const [incStatus, setIncStatus] = useState<IncidentStatus>('investigating');
  const [incSubdomain, setIncSubdomain] = useState('api.zeroauth.qd.je');
  const [incSummary, setIncSummary] = useState('');
  const [savingIncident, setSavingIncident] = useState(false);

  const runLiveProbe = useCallback(async (withSpinner = true) => {
    if (withSpinner) setProbing(true);
    const start = performance.now();
    try {
      const resp = await fetch('/api/v1/health', { cache: 'no-store' });
      const rtt = Math.max(1, Math.round(performance.now() - start));
      if (resp.ok) {
        const data = await parseJsonSafely<LiveHealthSnapshot>(resp);
        if (data) {
          setHealth(data);
          setClientRttMs(rtt);
        }
      }
    } catch {
      toast.error('Health probe failed to reach /api/v1/health.');
    } finally {
      if (withSpinner) setProbing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const pollOnce = async () => {
      const start = performance.now();
      try {
        const resp = await fetch('/api/v1/health', { cache: 'no-store' });
        const rtt = Math.max(1, Math.round(performance.now() - start));
        if (!cancelled && resp.ok) {
          const data = await parseJsonSafely<LiveHealthSnapshot>(resp);
          if (!cancelled && data) {
            setHealth(data);
            setClientRttMs(rtt);
          }
        }
      } catch {
        // Silent background probe failure; manual probe button surfaces toast
      }
    };

    const loadInitialIncidents = async () => {
      try {
        const list = await fetchServiceIncidents();
        if (!cancelled) setIncidents(list);
      } catch {
        if (!cancelled) setIncidents([]);
      } finally {
        if (!cancelled) setIncidentsLoading(false);
      }
    };

    void pollOnce();
    void loadInitialIncidents();

    if (!autoRefresh) {
      return () => {
        cancelled = true;
      };
    }

    const timer = setInterval(() => {
      void pollOnce();
    }, 10_000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [autoRefresh]);

  const fetchSessions = useCallback(async () => {
    if (!activeSessionProject) return;
    const token = await getIdToken();
    if (!token) return;
    try {
      const resp = await fetch('/api/v1/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'list',
          includeInactive: true,
          sandboxProject: {
            id: activeSessionProject.id,
            ownerId: activeSessionProject.ownerId,
            name: activeSessionProject.name,
            slug: activeSessionProject.slug,
            apiKeyPrefix: activeSessionProject.apiKeyPrefix,
            apiKeyHash: activeSessionProject.apiKeyHash,
            hwidLockEnabled: activeSessionProject.hwidLockEnabled,
            maxDevicesPerKey: activeSessionProject.maxDevicesPerKey,
            hwidResetCooldownHours: activeSessionProject.hwidResetCooldownHours,
            isActive: activeSessionProject.isActive,
          },
        }),
      });
      if (!resp.ok) return;
      const data = await parseJsonSafely<{
        ok?: boolean;
        sessions?: LiveSessionItem[];
        stats?: LiveSessionStats;
      }>(resp);
      if (data?.ok) {
        setSessions(data.sessions || []);
        if (data.stats) setSessionStats(data.stats);
      }
    } catch {
      // Non-blocking session poll
    }
  }, [activeSessionProject, getIdToken]);

  useEffect(() => {
    if (!activeSessionProject) return;
    let cancelled = false;

    const pollSessionsOnce = async () => {
      const token = await getIdToken();
      if (!token || cancelled) return;
      try {
        const resp = await fetch('/api/v1/sessions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: 'list',
            includeInactive: true,
            sandboxProject: {
              id: activeSessionProject.id,
              ownerId: activeSessionProject.ownerId,
              name: activeSessionProject.name,
              slug: activeSessionProject.slug,
              apiKeyPrefix: activeSessionProject.apiKeyPrefix,
              apiKeyHash: activeSessionProject.apiKeyHash,
              hwidLockEnabled: activeSessionProject.hwidLockEnabled,
              maxDevicesPerKey: activeSessionProject.maxDevicesPerKey,
              hwidResetCooldownHours: activeSessionProject.hwidResetCooldownHours,
              isActive: activeSessionProject.isActive,
            },
          }),
        });
        if (!resp.ok || cancelled) return;
        const data = await parseJsonSafely<{
          ok?: boolean;
          sessions?: LiveSessionItem[];
          stats?: LiveSessionStats;
        }>(resp);
        if (!cancelled && data?.ok) {
          setSessions(data.sessions || []);
          if (data.stats) setSessionStats(data.stats);
        }
      } catch {
        // Non-blocking session poll
      }
    };

    void pollSessionsOnce();
    if (!autoRefresh) {
      return () => {
        cancelled = true;
      };
    }

    const t = setInterval(() => {
      void pollSessionsOnce();
    }, 10_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [activeSessionProject, autoRefresh, getIdToken]);

  const handleHeartbeatSession = async (sessionId: string) => {
    if (!activeSessionProject) return;
    const token = await getIdToken();
    if (!token) return;
    setSessionsBusy(true);
    try {
      const resp = await fetch('/api/v1/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'heartbeat',
          sessionId,
          sandboxProject: {
            id: activeSessionProject.id,
            ownerId: activeSessionProject.ownerId,
            name: activeSessionProject.name,
            slug: activeSessionProject.slug,
            apiKeyPrefix: activeSessionProject.apiKeyPrefix,
            apiKeyHash: activeSessionProject.apiKeyHash,
            hwidLockEnabled: activeSessionProject.hwidLockEnabled,
            maxDevicesPerKey: activeSessionProject.maxDevicesPerKey,
            hwidResetCooldownHours: activeSessionProject.hwidResetCooldownHours,
            isActive: activeSessionProject.isActive,
          },
        }),
      });
      const data = await parseJsonSafely<{
        ok?: boolean;
        action?: string;
        message?: string;
      }>(resp);
      if (data?.action === 'admin_disconnect') {
        toast.warning(`Client received admin_disconnect: ${data.message}`);
      } else if (!resp.ok || !data?.ok) {
        toast.error(data?.message || 'Heartbeat rejected.');
      } else {
        toast.success('Heartbeat acknowledged & rotating challenge issued.');
      }
      await fetchSessions();
    } finally {
      setSessionsBusy(false);
    }
  };

  const handleKickSession = async (sessionId: string) => {
    if (!activeSessionProject) return;
    const token = await getIdToken();
    if (!token) return;
    setSessionsBusy(true);
    try {
      const resp = await fetch('/api/v1/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'kick',
          sessionId,
          reason: 'Session terminated from ZeroAuth Monitoring Console.',
          sandboxProject: {
            id: activeSessionProject.id,
            ownerId: activeSessionProject.ownerId,
            name: activeSessionProject.name,
            slug: activeSessionProject.slug,
            apiKeyPrefix: activeSessionProject.apiKeyPrefix,
            apiKeyHash: activeSessionProject.apiKeyHash,
            hwidLockEnabled: activeSessionProject.hwidLockEnabled,
            maxDevicesPerKey: activeSessionProject.maxDevicesPerKey,
            hwidResetCooldownHours: activeSessionProject.hwidResetCooldownHours,
            isActive: activeSessionProject.isActive,
          },
        }),
      });
      const data = await parseJsonSafely<{ ok?: boolean; message?: string }>(resp);
      if (!resp.ok || !data?.ok) {
        toast.error(data?.message || 'Failed to kick session.');
      } else {
        toast.success('Session marked for remote disconnect.');
        await fetchSessions();
      }
    } finally {
      setSessionsBusy(false);
    }
  };

  const loadIncidents = useCallback(async () => {
    try {
      const list = await fetchServiceIncidents();
      setIncidents(list);
    } catch {
      setIncidents([]);
    } finally {
      setIncidentsLoading(false);
    }
  }, []);

  const activeIncidents = useMemo(
    () => incidents.filter((i) => i.status !== 'resolved'),
    [incidents]
  );

  const workspaceLogStats = useMemo(() => {
    const latencies = logs
      .map((l) => l.latencyMs)
      .filter((n) => typeof n === 'number' && n >= 0);
    const avg = latencies.length
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : 0;
    const okLogs = logs.filter((l) => l.outcome === 'success').length;
    return {
      total: logs.length,
      avg,
      p50: percentileFromList(latencies, 50),
      p95: percentileFromList(latencies, 95),
      successRate: logs.length ? Math.round((okLogs / logs.length) * 100) : 100,
    };
  }, [logs]);

  const overallState: 'operational' | 'degraded' | 'outage' = useMemo(() => {
    if (activeIncidents.some((i) => i.severity === 'critical')) return 'outage';
    if (
      activeIncidents.length > 0 ||
      (health && health.status !== 'operational')
    ) {
      return 'degraded';
    }
    return 'operational';
  }, [activeIncidents, health]);

  const openCreateModal = () => {
    setEditingIncident(null);
    setIncTitle('');
    setIncComponent('api_gateway');
    setIncSeverity('minor');
    setIncStatus('investigating');
    setIncSubdomain('api.zeroauth.qd.je');
    setIncSummary('');
    setModalOpen(true);
  };

  const openEditModal = (inc: ServiceIncidentRecord) => {
    setEditingIncident(inc);
    setIncTitle(inc.title);
    setIncComponent(inc.component);
    setIncSeverity(inc.severity);
    setIncStatus(inc.status);
    setIncSubdomain(inc.affectedSubdomain || 'api.zeroauth.qd.je');
    setIncSummary(inc.summary);
    setModalOpen(true);
  };

  const handleSaveIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (incTitle.trim().length < 4 || incSummary.trim().length < 4) {
      toast.error('Title and summary must each be at least 4 characters.');
      return;
    }
    setSavingIncident(true);
    try {
      if (editingIncident) {
        await updateServiceIncidentDoc(editingIncident.id, {
          title: incTitle,
          component: incComponent,
          severity: incSeverity,
          status: incStatus,
          summary: incSummary,
          affectedSubdomain: incSubdomain,
        });
        toast.success('Incident updated.');
      } else {
        await createServiceIncidentDoc(uid, {
          title: incTitle,
          component: incComponent,
          severity: incSeverity,
          status: incStatus,
          summary: incSummary,
          affectedSubdomain: incSubdomain,
        });
        toast.success('Service incident published.');
      }
      setModalOpen(false);
      await loadIncidents();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to save incident.'
      );
    } finally {
      setSavingIncident(false);
    }
  };

  const handleResolveQuick = async (inc: ServiceIncidentRecord) => {
    try {
      await updateServiceIncidentDoc(inc.id, {
        title: inc.title,
        component: inc.component,
        severity: inc.severity,
        status: 'resolved',
        summary: inc.summary,
        affectedSubdomain: inc.affectedSubdomain,
      });
      toast.success(`Resolved "${inc.title}".`);
      await loadIncidents();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to resolve incident.'
      );
    }
  };

  const handleDeleteIncident = async (inc: ServiceIncidentRecord) => {
    try {
      await deleteServiceIncidentDoc(inc.id);
      toast.success('Incident removed.');
      await loadIncidents();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to delete incident.'
      );
    }
  };

  const history = health?.history || [];
  const maxLatency = Math.max(
    10,
    ...history.map((h) => h.latencyMs),
    health?.metrics.p99LatencyMs || 10
  );

  return (
    <div className="min-w-0 space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-white">
            System Monitoring &amp; Uptime
          </h1>
          <p className="mt-1 text-xs text-[#92929D]">
            Live API gateway latency, Roblox Luau loader health, and public
            service incident transparency
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SubdomainLink
            href="/status"
            target="_blank"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#23232D] bg-[#101014] px-3 text-xs font-medium text-[#D4D4DC] hover:text-white transition-colors whitespace-nowrap"
          >
            <span>Public Status Page</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </SubdomainLink>

          <button
            type="button"
            onClick={() => setAutoRefresh((prev) => !prev)}
            className={cn(
              'inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer',
              autoRefresh
                ? 'border-[#8B5CF6]/50 bg-[#8B5CF6]/15 text-white'
                : 'border-[#23232D] bg-[#101014] text-[#92929D] hover:text-white'
            )}
          >
            <Activity className="h-3.5 w-3.5 text-[#A855F7]" />
            <span>{autoRefresh ? 'Auto-Poll 10s: On' : 'Auto-Poll: Off'}</span>
          </button>

          <Button
            type="button"
            size="sm"
            disabled={probing}
            onClick={() => void runLiveProbe()}
          >
            <RefreshCw
              className={cn('h-3.5 w-3.5', probing && 'animate-spin')}
            />
            <span>{probing ? 'Probing...' : 'Run Live Probe'}</span>
          </Button>
        </div>
      </div>

      {/* Global Operational Banner */}
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-4 rounded-xl border px-6 py-4',
          overallState === 'operational'
            ? 'border-[#10B981]/30 bg-[#10B981]/10'
            : overallState === 'degraded'
              ? 'border-[#F59E0B]/30 bg-[#F59E0B]/10'
              : 'border-[#F87171]/30 bg-[#F87171]/10'
        )}
      >
        <div className="flex items-center gap-3">
          {overallState === 'operational' ? (
            <CheckCircle2 className="h-5 w-5 shrink-0 text-[#34D399]" />
          ) : (
            <AlertTriangle
              className={cn(
                'h-5 w-5 shrink-0',
                overallState === 'outage' ? 'text-[#F87171]' : 'text-[#FBBF24]'
              )}
            />
          )}
          <div>
            <p className="text-sm font-semibold text-white">
              {overallState === 'operational'
                ? 'All ZeroAuth Subsystems Operational'
                : overallState === 'degraded'
                  ? 'Partial Service Degradation Detected'
                  : 'Active Critical Service Incident'}
            </p>
            <p className="text-xs text-[#D4D4DC]">
              {health
                ? `Last probe ${new Date(health.timestamp).toLocaleTimeString('en-US')} · Process uptime ${formatUptimeDuration(health.uptimeSeconds)}`
                : 'Running initial health check against /api/v1/health...'}
            </p>
          </div>
        </div>

        <span className="font-mono text-xs font-medium text-white tabular-nums">
          {activeIncidents.length} active incident
          {activeIncidents.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Live Metric Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <p className="text-xs text-[#92929D]">Probe Uptime</p>
          <p className="mt-2 font-mono text-2xl font-bold text-[#34D399] tabular-nums">
            {health ? `${health.uptimePct.toFixed(2)}%` : '—'}
          </p>
          <p className="mt-1 text-[11px] text-[#92929D]">
            {projects.length} projects · {scripts.length} scripts monitored
          </p>
        </div>

        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <p className="text-xs text-[#92929D]">Live Client-to-API RTT</p>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {clientRttMs !== null ? `${clientRttMs} ms` : '—'}
          </p>
          <p className="mt-1 text-[11px] text-[#92929D]">
            Measured round-trip to /api/v1/health
          </p>
        </div>

        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <p className="text-xs text-[#92929D]">Engine p50 / p95 Latency</p>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {health
              ? `${health.metrics.p50LatencyMs} / ${health.metrics.p95LatencyMs} ms`
              : '—'}
          </p>
          <p className="mt-1 text-[11px] text-[#92929D]">
            p99: {health ? `${health.metrics.p99LatencyMs} ms` : '—'} ·{' '}
            {health ? `${health.metrics.sampleCount} samples` : '0 samples'}
          </p>
        </div>

        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <p className="text-xs text-[#92929D]">Shield &amp; Workspace Telemetry</p>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {workspaceLogStats.avg} ms
          </p>
          <p className="mt-1 text-[11px] text-[#92929D]">
            Avg across {workspaceLogStats.total} logs ·{' '}
            {securityEvents.filter((e) => e.blocked).length} blocked probes
          </p>
        </div>
      </div>

      {/* Subdomain Endpoints & Real-Time Probe Latency Sparkline */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#23232D] pb-4">
            <div className="flex items-center gap-2 min-w-0">
              <Globe className="h-4 w-4 shrink-0 text-[#8B5CF6]" />
              <h2 className="text-sm font-semibold text-white truncate">
                Subdomain Routing &amp; Endpoint Health
              </h2>
            </div>
            <span className="font-mono text-xs text-[#92929D]">
              zeroauth.qd.je
            </span>
          </div>

          <div className="mt-4 divide-y divide-[#23232D]">
            {(health?.subdomains || []).map((sub) => (
              <div
                key={sub.id}
                className="flex flex-col gap-1.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <div className="min-w-0">
                  <p className="truncate font-mono font-medium text-white">
                    https://{sub.subdomain}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-[#92929D]">
                    {sub.role}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono tabular-nums text-[#D4D4DC]">
                    {sub.latencyMs} ms
                  </span>
                  <span className="text-[#34D399] font-medium">
                    Operational
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#23232D] pb-4">
            <div className="flex items-center gap-2 min-w-0">
              <HeartPulse className="h-4 w-4 shrink-0 text-[#8B5CF6]" />
              <h2 className="text-sm font-semibold text-white">
                Live Probe Latency Timeline
              </h2>
            </div>
            <span className="font-mono text-xs text-[#92929D] tabular-nums">
              {history.length} / 40 samples
            </span>
          </div>

          <div className="mt-5 flex h-36 min-w-0 items-end gap-1 overflow-hidden rounded-lg border border-[#23232D] bg-[#080808] p-3 sm:gap-1.5 sm:p-4">
            {history.length === 0 ? (
              <p className="m-auto text-xs text-[#92929D]">
                Collecting live latency samples...
              </p>
            ) : (
              history.map((sample, idx) => {
                const heightPct = Math.max(
                  14,
                  Math.min(100, Math.round((sample.latencyMs / maxLatency) * 100))
                );
                return (
                  <div
                    key={`${sample.timestamp}-${idx}`}
                    title={`${sample.latencyMs} ms at ${new Date(sample.timestamp).toLocaleTimeString('en-US')}`}
                    className="flex-1 min-w-[2px] flex flex-col justify-end h-full"
                  >
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={cn(
                        'w-full rounded-sm transition-all',
                        sample.ok ? 'bg-[#8B5CF6]' : 'bg-[#F87171]'
                      )}
                    />
                  </div>
                );
              })
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
            <div className="rounded-lg border border-[#23232D] bg-[#101014] p-3">
              <p className="text-[#92929D]">Avg Engine</p>
              <p className="mt-1 font-mono font-semibold text-white tabular-nums">
                {health ? `${health.metrics.avgLatencyMs} ms` : '—'}
              </p>
            </div>
            <div className="rounded-lg border border-[#23232D] bg-[#101014] p-3">
              <p className="text-[#92929D]">Active Challenges</p>
              <p className="mt-1 font-mono font-semibold text-white tabular-nums">
                {health ? health.metrics.activeChallenges : 0}
              </p>
            </div>
            <div className="rounded-lg border border-[#23232D] bg-[#101014] p-3">
              <p className="text-[#92929D]">Heap Memory</p>
              <p className="mt-1 font-mono font-semibold text-white tabular-nums">
                {health ? `${health.metrics.heapUsedMb} MB` : '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Component Status Matrix */}
      <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-6">
        <h2 className="text-sm font-semibold text-white">
          Core Platform Subsystems
        </h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {(health?.components || []).map((comp) => (
            <div
              key={comp.id}
              className="flex items-start justify-between gap-4 rounded-lg border border-[#23232D] bg-[#101014] p-4"
            >
              <div>
                <p className="text-xs font-semibold text-white">{comp.name}</p>
                <p className="mt-1 text-[11px] text-[#92929D]">
                  {comp.description}
                </p>
                <p className="mt-1.5 font-mono text-[11px] text-[#A855F7]">
                  {comp.subdomain}
                </p>
              </div>
              <div className="text-right shrink-0">
                <span
                  className={cn(
                    'text-xs font-medium',
                    comp.status === 'operational'
                      ? 'text-[#34D399]'
                      : 'text-[#FBBF24]'
                  )}
                >
                  {comp.status === 'operational' ? 'Operational' : 'Degraded'}
                </span>
                <p className="mt-1 font-mono text-[11px] text-[#92929D] tabular-nums">
                  {comp.latencyMs} ms
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Live Connected Clients & Remote Session Control */}
      <div className="min-w-0 overflow-hidden rounded-xl border border-[#23232D] bg-[#15151B]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#23232D] px-4 py-4 sm:px-6">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#8B5CF6]/15 text-[#A855F7] shrink-0">
              <Radio className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white">
                Live Connected Clients &amp; Heartbeat Control
              </h2>
              <p className="mt-0.5 text-xs text-[#92929D]">
                Track active Roblox executor sessions via{' '}
                <code className="font-mono text-[#A855F7]">POST /api/v1/sessions</code>, inspect
                heartbeat telemetry, or issue remote disconnects.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {projects.length > 0 && (
              <select
                aria-label="Select project for live sessions"
                value={activeSessionProject?.id || ''}
                onChange={(e) => setSessionProjectId(e.target.value)}
                className="h-9 flex-1 sm:flex-none rounded-lg border border-[#23232D] bg-[#101014] px-3 text-xs text-white focus-visible:outline-none focus-visible:border-[#8B5CF6]"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!activeSessionProject || sessionsBusy}
              onClick={() => void fetchSessions()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>
        </div>

        <div className="border-b border-[#23232D] bg-[#101014] px-4 py-3 sm:px-6 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-[#92929D]">
              Active:{' '}
              <strong className="font-mono text-[#34D399] tabular-nums">
                {sessionStats.activeCount}
              </strong>
            </span>
            <span className="text-[#92929D]">
              Timed Out:{' '}
              <strong className="font-mono text-[#FBBF24] tabular-nums">
                {sessionStats.timedOutCount}
              </strong>
            </span>
            <span className="text-[#92929D]">
              Kicked:{' '}
              <strong className="font-mono text-[#F87171] tabular-nums">
                {sessionStats.kickedCount}
              </strong>
            </span>
          </div>
          {Object.keys(sessionStats.byExecutor).length > 0 && (
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#D4D4DC]">
              {Object.entries(sessionStats.byExecutor).map(([execName, count]) => (
                <span
                  key={execName}
                  className="rounded border border-[#23232D] bg-[#15151B] px-2 py-0.5"
                >
                  {execName}: {count}
                </span>
              ))}
            </div>
          )}
        </div>

        {!activeSessionProject ? (
          <div className="px-4 py-8 text-center text-xs text-[#92929D] sm:px-6">
            Create a project to monitor live executor sessions.
          </div>
        ) : sessions.length === 0 ? (
          <div className="px-4 py-10 text-center sm:px-6">
            <ShieldOff className="mx-auto h-6 w-6 text-[#636370]" />
            <p className="mt-3 text-sm font-medium text-white">
              No active client sessions connected
            </p>
            <p className="mt-1 text-xs text-[#92929D]">
              Live Roblox clients calling{' '}
              <code className="font-mono text-[#A855F7]">POST /api/v1/sessions</code>{' '}
              with <code className="font-mono">action: &quot;connect&quot;</code> appear here in
              real time.
            </p>
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#23232D] text-[#92929D] whitespace-nowrap">
                  <th className="px-4 py-3 font-medium sm:px-6">Player / Client</th>
                  <th className="px-4 py-3 font-medium">Executor</th>
                  <th className="px-4 py-3 font-medium">Key / HWID</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Heartbeat</th>
                  <th className="px-4 py-3 text-right font-medium sm:px-6">Remote Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#23232D] text-[#D4D4DC]">
                {sessions.map((s) => (
                  <tr key={s.sessionId} className="hover:bg-[#1A1A22] whitespace-nowrap">
                    <td className="px-4 py-3 sm:px-6">
                      <p className="font-medium text-white">{s.username}</p>
                      <p className="font-mono text-[11px] text-[#92929D]">
                        {s.sessionId}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono text-[#A855F7]">{s.executor}</td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      <span className="text-white">{s.keyCodePreview}</span>
                      <span className="block text-[#92929D]">{s.hwidPreview}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          'font-mono text-[11px] font-medium uppercase',
                          s.status === 'active'
                            ? 'text-[#34D399]'
                            : s.status === 'timed_out'
                              ? 'text-[#FBBF24]'
                              : 'text-[#F87171]'
                        )}
                      >
                        {s.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-[11px] text-[#92929D]">
                      {s.lastHeartbeatAgoSec}s ago · #{s.heartbeatCount}
                    </td>
                    <td className="px-6 py-3 text-right space-x-2 whitespace-nowrap">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={sessionsBusy}
                        onClick={() => void handleHeartbeatSession(s.sessionId)}
                      >
                        Ping
                      </Button>
                      {s.status === 'active' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={sessionsBusy}
                          onClick={() => void handleKickSession(s.sessionId)}
                        >
                          <UserX className="h-3.5 w-3.5" />
                          Kick
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <NeonRealtimePanel
        projects={projects}
        isAdmin={isAdmin}
        getIdToken={getIdToken}
      />

      {/* Active Service Incidents & History */}
      <div className="rounded-xl border border-[#23232D] bg-[#15151B]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#23232D] px-6 py-4">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Service Incidents &amp; Maintenance Feed
            </h2>
            <p className="mt-0.5 text-xs text-[#92929D]">
              Synchronized in real time with status.zeroauth.qd.je
            </p>
          </div>

          {isAdmin && (
            <Button type="button" size="sm" onClick={openCreateModal}>
              <Plus className="h-3.5 w-3.5" />
              Publish Incident
            </Button>
          )}
        </div>

        {incidentsLoading ? (
          <div className="px-6 py-8 text-center text-xs text-[#92929D]">
            Loading service incidents...
          </div>
        ) : incidents.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <CheckCircle2 className="mx-auto h-6 w-6 text-[#34D399]" />
            <p className="mt-3 text-sm font-medium text-white">
              No active or recent service incidents
            </p>
            <p className="mt-1 text-xs text-[#92929D]">
              All Roblox Luau script delivery nodes and verification endpoints are
              operating normally.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#23232D]">
            {incidents.map((inc) => (
              <div
                key={inc.id}
                className="flex flex-col justify-between gap-4 px-6 py-5 sm:flex-row sm:items-start"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <span
                      className={cn(
                        'font-mono font-semibold uppercase',
                        inc.status === 'resolved'
                          ? 'text-[#34D399]'
                          : inc.severity === 'critical'
                            ? 'text-[#F87171]'
                            : 'text-[#FBBF24]'
                      )}
                    >
                      {inc.status}
                    </span>
                    <span className="text-[#636370]">·</span>
                    <span className="font-mono text-[#A855F7]">
                      {inc.affectedSubdomain || 'api.zeroauth.qd.je'}
                    </span>
                    <span className="text-[#636370]">·</span>
                    <span className="text-[#92929D] capitalize">
                      {inc.severity}
                    </span>
                  </div>

                  <h3 className="text-sm font-semibold text-white">{inc.title}</h3>
                  <p className="text-xs leading-relaxed text-[#92929D]">
                    {inc.summary}
                  </p>
                  <p className="font-mono text-[11px] text-[#636370]">
                    Started: {inc.startedAt || '—'}
                    {inc.resolvedAt ? ` · Resolved: ${inc.resolvedAt}` : ''}
                  </p>
                </div>

                {isAdmin && (
                  <div className="flex items-center gap-2 shrink-0">
                    {inc.status !== 'resolved' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleResolveQuick(inc)}
                      >
                        Mark Resolved
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openEditModal(inc)}
                    >
                      Edit
                    </Button>
                    <button
                      type="button"
                      aria-label="Delete incident"
                      onClick={() => void handleDeleteIncident(inc)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#23232D] bg-[#101014] text-[#92929D] hover:text-[#F87171] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Admin Publish / Update Incident Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingIncident
                ? 'Update Service Incident'
                : 'Publish Service Incident'}
            </DialogTitle>
            <DialogDescription>
              Broadcast real-time status updates to developers and{' '}
              <code>status.zeroauth.qd.je</code>.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveIncident} className="mt-2 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                Incident Title
              </label>
              <Input
                value={incTitle}
                onChange={(e) => setIncTitle(e.target.value)}
                placeholder="Elevated latency on Roblox Luau script edge"
                required
                minLength={4}
                maxLength={120}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Affected Component
                </label>
                <select
                  value={incComponent}
                  onChange={(e) =>
                    setIncComponent(e.target.value as ServiceComponentId)
                  }
                  className="h-10 w-full rounded-lg border border-[#23232D] bg-[#101014] px-3 text-xs text-white"
                >
                  {COMPONENT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Affected Subdomain
                </label>
                <Input
                  value={incSubdomain}
                  onChange={(e) => setIncSubdomain(e.target.value)}
                  placeholder="api.zeroauth.qd.je"
                  maxLength={80}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Severity
                </label>
                <select
                  value={incSeverity}
                  onChange={(e) =>
                    setIncSeverity(e.target.value as IncidentSeverity)
                  }
                  className="h-10 w-full rounded-lg border border-[#23232D] bg-[#101014] px-3 text-xs text-white"
                >
                  <option value="minor">Minor</option>
                  <option value="major">Major</option>
                  <option value="critical">Critical</option>
                  <option value="maintenance">Maintenance</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Status
                </label>
                <select
                  value={incStatus}
                  onChange={(e) =>
                    setIncStatus(e.target.value as IncidentStatus)
                  }
                  className="h-10 w-full rounded-lg border border-[#23232D] bg-[#101014] px-3 text-xs text-white"
                >
                  <option value="investigating">Investigating</option>
                  <option value="identified">Identified</option>
                  <option value="monitoring">Monitoring</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                Status Update Summary
              </label>
              <Textarea
                rows={3}
                value={incSummary}
                onChange={(e) => setIncSummary(e.target.value)}
                placeholder="Describe root cause, impacted endpoints, and mitigation progress..."
                required
                minLength={4}
                maxLength={500}
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingIncident}>
                {savingIncident ? 'Saving...' : 'Save Incident'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
