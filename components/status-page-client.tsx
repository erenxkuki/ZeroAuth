'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Globe,
  RefreshCw,
} from 'lucide-react';
import { fetchServiceIncidents } from '@/lib/firestore-data';
import { parseJsonSafely } from '@/lib/http';
import { SubdomainLink } from '@/components/subdomain-link';
import type { LiveHealthSnapshot } from '@/lib/service-health';
import type { ServiceIncidentRecord } from '@/lib/plans';
import { cn } from '@/lib/utils';

export function StatusPageClient() {
  const [health, setHealth] = useState<LiveHealthSnapshot | null>(null);
  const [clientRttMs, setClientRttMs] = useState<number | null>(null);
  const [incidents, setIncidents] = useState<ServiceIncidentRecord[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const refreshStatus = useCallback(async () => {
    setRefreshing(true);
    const t0 = performance.now();
    try {
      const [healthRes, incidentList] = await Promise.all([
        fetch('/api/v1/health', { cache: 'no-store' }),
        fetchServiceIncidents().catch(() => [] as ServiceIncidentRecord[]),
      ]);
      const rtt = Math.max(1, Math.round(performance.now() - t0));
      if (healthRes.ok) {
        const snap = await parseJsonSafely<LiveHealthSnapshot>(healthRes);
        if (snap) {
          setHealth(snap);
          setClientRttMs(rtt);
        }
      }
      setIncidents(incidentList);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      const t0 = performance.now();
      try {
        const [healthRes, incidentList] = await Promise.all([
          fetch('/api/v1/health', { cache: 'no-store' }),
          fetchServiceIncidents().catch(() => [] as ServiceIncidentRecord[]),
        ]);
        const rtt = Math.max(1, Math.round(performance.now() - t0));
        if (!cancelled && healthRes.ok) {
          const snap = await parseJsonSafely<LiveHealthSnapshot>(healthRes);
          if (!cancelled && snap) {
            setHealth(snap);
            setClientRttMs(rtt);
          }
        }
        if (!cancelled) {
          setIncidents(incidentList);
        }
      } catch {
        // Ignore transient poll errors
      }
    };

    void poll();
    const interval = setInterval(() => {
      void poll();
    }, 15_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  const activeIncidents = useMemo(
    () => incidents.filter((i) => i.status !== 'resolved'),
    [incidents]
  );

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

  const history = health?.history || [];
  const maxLatency = Math.max(
    10,
    ...history.map((h) => h.latencyMs),
    health?.metrics.p99LatencyMs || 10
  );

  return (
    <div className="mx-auto max-w-5xl px-6 py-14 space-y-8">
      {/* Top Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs text-[#A855F7]">
            status.zeroauth.qd.je · Public Service Telemetry
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-white">
            ZeroAuth System Status
          </h1>
          <p className="mt-1 text-sm text-[#92929D]">
            Real-time availability, Roblox Luau loader latency, and active
            incident notices.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refreshStatus()}
          disabled={refreshing}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#23232D] bg-[#15151B] px-4 text-xs font-medium text-white hover:bg-[#1C1C24] transition-colors cursor-pointer"
        >
          <RefreshCw
            className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')}
          />
          <span>{refreshing ? 'Probing...' : 'Refresh Live Ping'}</span>
        </button>
      </div>

      {/* Operational Banner */}
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-4 rounded-xl border px-6 py-5',
          overallState === 'operational'
            ? 'border-[#10B981]/30 bg-[#10B981]/10'
            : overallState === 'degraded'
              ? 'border-[#F59E0B]/30 bg-[#F59E0B]/10'
              : 'border-[#F87171]/30 bg-[#F87171]/10'
        )}
      >
        <div className="flex items-center gap-3">
          {overallState === 'operational' ? (
            <CheckCircle2 className="h-5 w-5 text-[#34D399]" />
          ) : (
            <AlertTriangle
              className={cn(
                'h-5 w-5',
                overallState === 'outage' ? 'text-[#F87171]' : 'text-[#FBBF24]'
              )}
            />
          )}
          <div>
            <p className="text-base font-semibold text-white">
              {overallState === 'operational'
                ? 'All Systems Operational'
                : overallState === 'degraded'
                  ? 'Degraded Service Performance'
                  : 'Active Service Disruption'}
            </p>
            <p className="mt-0.5 text-xs text-[#D4D4DC]">
              {health
                ? `Updated ${new Date(health.timestamp).toLocaleTimeString('en-US')} · ${health.uptimePct.toFixed(2)}% measured uptime`
                : 'Connecting to live health telemetry...'}
            </p>
          </div>
        </div>

        <SubdomainLink
          href="/dashboard"
          className="text-xs font-medium text-[#A855F7] hover:text-white transition-colors"
        >
          Developer Monitoring View &rarr;
        </SubdomainLink>
      </div>

      {/* Latency Metrics Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <p className="text-xs text-[#92929D]">Measured Uptime</p>
          <p className="mt-2 font-mono text-2xl font-bold text-[#34D399] tabular-nums">
            {health ? `${health.uptimePct.toFixed(2)}%` : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <p className="text-xs text-[#92929D]">Live Ping RTT</p>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {clientRttMs !== null ? `${clientRttMs} ms` : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <p className="text-xs text-[#92929D]">API p50 Latency</p>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {health ? `${health.metrics.p50LatencyMs} ms` : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <p className="text-xs text-[#92929D]">API p95 / p99</p>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {health
              ? `${health.metrics.p95LatencyMs} / ${health.metrics.p99LatencyMs} ms`
              : '—'}
          </p>
        </div>
      </div>

      {/* Subdomain Endpoints */}
      <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-6">
        <div className="flex items-center gap-2 border-b border-[#23232D] pb-4">
          <Globe className="h-4 w-4 text-[#8B5CF6]" />
          <h2 className="text-sm font-semibold text-white">
            ZeroAuth Subdomains &amp; Core Components
          </h2>
        </div>

        <div className="mt-4 divide-y divide-[#23232D]">
          {(health?.subdomains || []).map((sub) => (
            <div
              key={sub.id}
              className="flex flex-wrap items-center justify-between gap-4 py-3.5 text-xs"
            >
              <div>
                <p className="font-mono font-medium text-white">
                  https://{sub.subdomain}
                </p>
                <p className="mt-0.5 text-[#92929D]">{sub.role}</p>
              </div>
              <div className="flex items-center gap-4">
                <span className="font-mono tabular-nums text-[#D4D4DC]">
                  {sub.latencyMs} ms
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#34D399]">
                  <span className="h-2 w-2 rounded-full bg-[#34D399]" />
                  Operational
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Probe bar graph */}
        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between text-xs text-[#92929D]">
            <span>Recent Edge Probe Latency</span>
            <span className="font-mono tabular-nums">
              {history.length} samples
            </span>
          </div>
          <div className="flex h-20 items-end gap-1 rounded-lg border border-[#23232D] bg-[#080808] p-3">
            {history.length === 0 ? (
              <p className="m-auto text-xs text-[#92929D]">
                Running initial probe...
              </p>
            ) : (
              history.map((s, idx) => {
                const h = Math.max(
                  15,
                  Math.min(100, Math.round((s.latencyMs / maxLatency) * 100))
                );
                return (
                  <div
                    key={`${s.timestamp}-${idx}`}
                    title={`${s.latencyMs} ms`}
                    className="flex-1 flex flex-col justify-end h-full"
                  >
                    <div
                      style={{ height: `${h}%` }}
                      className={cn(
                        'w-full rounded-sm',
                        s.ok ? 'bg-[#8B5CF6]' : 'bg-[#F87171]'
                      )}
                    />
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Component Breakdown */}
      <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-6">
        <h2 className="text-sm font-semibold text-white">Service Components</h2>
        <div className="mt-4 divide-y divide-[#23232D]">
          {(health?.components || []).map((comp) => (
            <div
              key={comp.id}
              className="flex flex-wrap items-center justify-between gap-4 py-3.5 text-xs"
            >
              <div>
                <p className="font-medium text-white">{comp.name}</p>
                <p className="mt-0.5 text-[#92929D]">{comp.description}</p>
              </div>
              <div className="flex items-center gap-4">
                <span className="font-mono text-[#92929D] tabular-nums">
                  {comp.latencyMs} ms
                </span>
                <span
                  className={cn(
                    'font-medium',
                    comp.status === 'operational'
                      ? 'text-[#34D399]'
                      : 'text-[#FBBF24]'
                  )}
                >
                  {comp.status === 'operational' ? 'Operational' : 'Degraded'}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Service Incidents */}
      <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-6">
        <h2 className="text-sm font-semibold text-white">
          Active &amp; Recent Incidents
        </h2>
        {incidents.length === 0 ? (
          <p className="mt-4 text-xs text-[#92929D]">
            No active or recent service incidents reported across ZeroAuth
            infrastructure.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-[#23232D]">
            {incidents.map((inc) => (
              <div key={inc.id} className="py-4 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={cn(
                      'font-mono font-semibold uppercase',
                      inc.status === 'resolved'
                        ? 'text-[#34D399]'
                        : 'text-[#FBBF24]'
                    )}
                  >
                    {inc.status}
                  </span>
                  <span className="text-[#636370]">·</span>
                  <span className="font-mono text-[#A855F7]">
                    {inc.affectedSubdomain}
                  </span>
                </div>
                <p className="text-sm font-semibold text-white">{inc.title}</p>
                <p className="text-xs leading-relaxed text-[#92929D]">
                  {inc.summary}
                </p>
                <p className="font-mono text-[11px] text-[#636370]">
                  Started: {inc.startedAt || '—'}
                  {inc.resolvedAt ? ` · Resolved: ${inc.resolvedAt}` : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
