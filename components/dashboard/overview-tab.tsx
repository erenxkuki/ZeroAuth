'use client';

import React, { useMemo } from 'react';
import { FolderGit2, KeyRound, ShieldCheck, Activity, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AnimatedCounter } from '@/components/motion/animated-counter';
import type {
  HostedScriptRecord,
  HwidBindingRecord,
  LicenseKeyRecord,
  PlanConfig,
  ProjectRecord,
  RequestLogRecord,
} from '@/lib/plans';

interface OverviewTabProps {
  projects: ProjectRecord[];
  scripts?: HostedScriptRecord[];
  keys: LicenseKeyRecord[];
  hwids: HwidBindingRecord[];
  logs: RequestLogRecord[];
  activePlan: PlanConfig;
  onNavigateTab: (
    tab: 'projects' | 'scripts' | 'keys' | 'hwid' | 'api-logs' | 'analytics'
  ) => void;
  onOpenNewProject: () => void;
}

export function OverviewTab({
  projects,
  scripts = [],
  keys,
  hwids,
  logs,
  activePlan,
  onNavigateTab,
  onOpenNewProject,
}: OverviewTabProps) {
  const activeKeysCount = useMemo(
    () => keys.filter((k) => k.status === 'active').length,
    [keys]
  );

  const boundDevicesCount = useMemo(
    () => hwids.filter((h) => h.status === 'bound').length,
    [hwids]
  );

  const successLogsCount = useMemo(
    () => logs.filter((l) => l.outcome === 'success').length,
    [logs]
  );

  const totalRequestsCount = useMemo(() => {
    const projectSum = projects.reduce((acc, p) => acc + (p.totalRequests || 0), 0);
    return Math.max(projectSum, logs.length);
  }, [projects, logs.length]);

  const successRate = logs.length
    ? Math.round((successLogsCount / logs.length) * 100)
    : 100;

  // Build 7-bucket request volume series from actual logs
  const [nowMs, setNowMs] = React.useState<number>(0);
  React.useEffect(() => {
    const raf = window.requestAnimationFrame(() => setNowMs(Date.now()));
    return () => window.cancelAnimationFrame(raf);
  }, []);
  const chartBuckets = useMemo(() => {
    const buckets: { label: string; ok: number; fail: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const date = new Date(nowMs - i * 86_400_000);
      const label = date.toLocaleDateString('en-US', { weekday: 'short' });
      buckets.push({ label, ok: 0, fail: 0 });
    }

    for (const log of logs) {
      let ts = nowMs;
      const raw = log.createdAt as { toDate?: () => Date } | string | undefined;
      if (raw && typeof raw === 'object' && typeof raw.toDate === 'function') {
        ts = raw.toDate().getTime();
      } else if (typeof raw === 'string') {
        ts = new Date(raw).getTime() || nowMs;
      }
      const diffDays = Math.floor((nowMs - ts) / 86_400_000);
      if (diffDays >= 0 && diffDays < 7) {
        const idx = 6 - diffDays;
        if (log.outcome === 'success') {
          buckets[idx].ok += 1;
        } else {
          buckets[idx].fail += 1;
        }
      }
    }
    return buckets;
  }, [logs, nowMs]);

  const maxBucket = Math.max(
    1,
    ...chartBuckets.map((b) => b.ok + b.fail)
  );

  const projectQuotaPct = Math.min(
    100,
    Math.round((projects.length / activePlan.maxProjects) * 100)
  );
  const requestQuotaPct = Math.min(
    100,
    Math.round((totalRequestsCount / activePlan.monthlyRequestLimit) * 100)
  );

  return (
    <div className="min-w-0 space-y-6">
      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#92929D]">Total Projects</span>
            <FolderGit2 className="h-4 w-4 text-[#8B5CF6]" />
          </div>
          <p className="mt-3 font-mono text-2xl font-bold text-white tabular-nums">
            <AnimatedCounter value={projects.length} duration={0.7} />
          </p>
          <p className="mt-1 text-xs text-[#92929D] tabular-nums">
            {activePlan.maxProjects} max ·{' '}
            <button
              type="button"
              onClick={() => onNavigateTab('scripts')}
              className="text-[#A855F7] hover:text-white cursor-pointer"
            >
              {scripts.length} hosted scripts
            </button>
          </p>
        </div>

        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#92929D]">Active Licenses</span>
            <KeyRound className="h-4 w-4 text-[#8B5CF6]" />
          </div>
          <p className="mt-3 font-mono text-2xl font-bold text-white tabular-nums">
            <AnimatedCounter value={activeKeysCount} duration={0.75} />
          </p>
          <p className="mt-1 text-xs text-[#92929D] tabular-nums">
            {keys.length} total generated keys
          </p>
        </div>

        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#92929D]">Bound Devices</span>
            <ShieldCheck className="h-4 w-4 text-[#8B5CF6]" />
          </div>
          <p className="mt-3 font-mono text-2xl font-bold text-white tabular-nums">
            <AnimatedCounter value={boundDevicesCount} duration={0.8} />
          </p>
          <p className="mt-1 text-xs text-[#92929D] tabular-nums">
            {hwids.length} total HWID records
          </p>
        </div>

        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#92929D]">Auth Requests</span>
            <Activity className="h-4 w-4 text-[#8B5CF6]" />
          </div>
          <p className="mt-3 font-mono text-2xl font-bold text-white tabular-nums">
            <AnimatedCounter value={totalRequestsCount} duration={0.85} />
          </p>
          <p className="mt-1 text-xs text-[#92929D] tabular-nums">
            {successRate}% verified pass rate
          </p>
        </div>
      </div>

      {projects.length === 0 ? (
        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-10 text-center">
          <h2 className="text-lg font-semibold text-white">
            Create your first ZeroAuth project
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#92929D]">
            Projects hold your hashed `za_live_` API credentials, HWID locking rules,
            and license key batches.
          </p>
          <Button className="mt-6" onClick={onOpenNewProject}>
            <Plus className="h-4 w-4" />
            Create Project
          </Button>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* 7-Day Request Graph */}
          <div className="min-w-0 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-white">
                  Verification Activity (Last 7 Days)
                </h2>
                <p className="mt-0.5 text-xs text-[#92929D]">
                  Successful vs. rejected authentication requests
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('analytics')}
                className="shrink-0 text-xs font-medium text-[#A855F7] hover:text-white transition-colors cursor-pointer"
              >
                Full analytics &rarr;
              </button>
            </div>

            <div className="mt-6 flex h-44 items-end gap-1.5 sm:gap-3 border-b border-[#23232D] pb-3">
              {chartBuckets.map((bucket) => {
                const total = bucket.ok + bucket.fail;
                const heightPct = total > 0 ? Math.max(8, Math.round((total / maxBucket) * 100)) : 4;
                const okPct = total > 0 ? Math.round((bucket.ok / total) * 100) : 100;
                return (
                  <div
                    key={bucket.label}
                    className="flex flex-1 flex-col items-center justify-end gap-2 h-full"
                  >
                    <span className="font-mono text-[11px] text-[#92929D] tabular-nums">
                      {total}
                    </span>
                    <div
                      className="w-full max-w-[36px] overflow-hidden rounded-t-md bg-[#23232D] flex flex-col justify-end"
                      style={{ height: `${heightPct}%` }}
                      title={`${bucket.label}: ${bucket.ok} verified, ${bucket.fail} rejected`}
                    >
                      {bucket.fail > 0 && (
                        <div
                          className="w-full bg-[#EF4444]/80"
                          style={{ height: `${100 - okPct}%` }}
                        />
                      )}
                      {bucket.ok > 0 && (
                        <div
                          className="w-full bg-[#8B5CF6]"
                          style={{ height: `${okPct}%` }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex gap-1.5 sm:gap-3">
              {chartBuckets.map((bucket) => (
                <div
                  key={bucket.label}
                  className="flex-1 text-center text-[11px] text-[#92929D]"
                >
                  {bucket.label}
                </div>
              ))}
            </div>
          </div>

          {/* Subscription & Quota */}
          <div className="min-w-0 flex flex-col justify-between rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">
                  Current Subscription
                </h2>
                <span className="font-mono text-xs font-medium text-[#A855F7]">
                  {activePlan.name} Tier
                </span>
              </div>
              <p className="mt-1 text-xs text-[#92929D]">{activePlan.tagline}</p>

              <div className="mt-6 space-y-4">
                <div>
                  <div className="flex justify-between text-xs">
                    <span className="text-[#92929D]">Projects</span>
                    <span className="font-mono text-white tabular-nums">
                      {projects.length} / {activePlan.maxProjects}
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#080808]">
                    <div
                      className="h-full bg-[#8B5CF6]"
                      style={{ width: `${projectQuotaPct}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs">
                    <span className="text-[#92929D]">Monthly API Requests</span>
                    <span className="font-mono text-white tabular-nums">
                      {totalRequestsCount.toLocaleString('en-US')} /{' '}
                      {activePlan.monthlyRequestLimit.toLocaleString('en-US')}
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#080808]">
                    <div
                      className="h-full bg-[#A855F7]"
                      style={{ width: `${requestQuotaPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-[#23232D] pt-4 text-xs text-[#92929D]">
              <span>Default HWID Cooldown</span>
              <span className="font-mono text-white tabular-nums">
                {activePlan.hwidResetCooldownHours === 0
                  ? 'Instant'
                  : `${activePlan.hwidResetCooldownHours}h`}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Recent Activity */}
      <div className="min-w-0 overflow-hidden rounded-xl border border-[#23232D] bg-[#15151B]">
        <div className="flex items-center justify-between gap-3 border-b border-[#23232D] px-4 py-4 sm:px-6">
          <h2 className="text-sm font-semibold text-white">Recent Activity</h2>
          <button
            type="button"
            onClick={() => onNavigateTab('api-logs')}
            className="shrink-0 text-xs font-medium text-[#A855F7] hover:text-white transition-colors cursor-pointer"
          >
            View all logs &rarr;
          </button>
        </div>

        {logs.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-[#92929D] sm:px-6">
            No verification requests logged yet. Live calls to{' '}
            <code className="font-mono text-[#D4D4DC]">/api/v1/verify</code> and{' '}
            <code className="font-mono text-[#D4D4DC]">/api/v1/scripts/*</code> appear here automatically.
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#23232D] text-[#92929D] whitespace-nowrap">
                  <th className="px-4 py-3 font-medium sm:px-6">Endpoint</th>
                  <th className="px-4 py-3 font-medium sm:px-6">Key Preview</th>
                  <th className="px-4 py-3 font-medium sm:px-6">Outcome</th>
                  <th className="px-4 py-3 font-medium sm:px-6">Error Code</th>
                  <th className="px-4 py-3 text-right font-medium sm:px-6">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#23232D] text-[#D4D4DC]">
                {logs.slice(0, 8).map((log) => (
                  <tr key={log.id} className="hover:bg-[#1A1A22] whitespace-nowrap">
                    <td className="px-4 py-3 font-mono text-white sm:px-6">
                      {log.endpoint}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#92929D] sm:px-6">
                      {log.keyCodePreview || '—'}
                    </td>
                    <td className="px-4 py-3 sm:px-6">
                      <span
                        className={
                          log.outcome === 'success'
                            ? 'text-[#34D399]'
                            : 'text-[#F87171]'
                        }
                      >
                        {log.outcome === 'success' ? 'Verified' : log.outcome}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[#92929D] sm:px-6">
                      {log.errorCode}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-white sm:px-6">
                      {log.latencyMs} ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
