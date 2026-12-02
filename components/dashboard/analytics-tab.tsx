'use client';

import React, { useMemo } from 'react';
import type {
  LicenseKeyRecord,
  ProjectRecord,
  RequestLogRecord,
} from '@/lib/plans';

interface AnalyticsTabProps {
  projects: ProjectRecord[];
  keys: LicenseKeyRecord[];
  logs: RequestLogRecord[];
}

export function AnalyticsTab({ projects, keys, logs }: AnalyticsTabProps) {
  const outcomeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const log of logs) {
      counts.set(log.errorCode || 'ZA_UNKNOWN', (counts.get(log.errorCode || 'ZA_UNKNOWN') || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [logs]);

  const projectBreakdown = useMemo(() => {
    return projects
      .map((p) => {
        const projLogs = logs.filter((l) => l.projectId === p.id);
        const ok = projLogs.filter((l) => l.outcome === 'success').length;
        const projKeys = keys.filter((k) => k.projectId === p.id).length;
        return {
          id: p.id,
          name: p.name,
          requests: Math.max(p.totalRequests || 0, projLogs.length),
          ok,
          failed: projLogs.length - ok,
          keysCount: projKeys,
        };
      })
      .sort((a, b) => b.requests - a.requests);
  }, [projects, keys, logs]);

  const keyTypeCounts = useMemo(() => {
    const types = { permanent: 0, timed: 0, subscription: 0 };
    for (const k of keys) {
      types[k.type] += 1;
    }
    return types;
  }, [keys]);

  const totalLogs = logs.length;
  const okCount = logs.filter((l) => l.outcome === 'success').length;
  const failCount = totalLogs - okCount;
  const avgLatency = totalLogs
    ? Math.round(logs.reduce((acc, l) => acc + (l.latencyMs || 0), 0) / totalLogs)
    : 0;

  return (
    <div className="space-y-6 min-w-0">
      <div>
        <h2 className="text-lg font-semibold text-white">Analytics</h2>
        <p className="text-xs text-[#92929D]">
          Verification throughput, error distribution, and per-project telemetry
        </p>
      </div>

      {/* Top Metric Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <p className="text-xs text-[#92929D]">Successful Verifications</p>
          <p className="mt-2 font-mono text-2xl font-bold text-[#34D399] tabular-nums">
            {okCount}
          </p>
        </div>
        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <p className="text-xs text-[#92929D]">Rejected Attempts</p>
          <p className="mt-2 font-mono text-2xl font-bold text-[#F87171] tabular-nums">
            {failCount}
          </p>
        </div>
        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <p className="text-xs text-[#92929D]">Average Latency</p>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {avgLatency} ms
          </p>
        </div>
        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <p className="text-xs text-[#92929D]">Redeemed Keys</p>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {keys.filter((k) => Boolean(k.redeemedAt)).length}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Error Code Breakdown */}
        <div className="min-w-0 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6 lg:col-span-6">
          <h3 className="text-sm font-semibold text-white">
            Verification Outcome Codes
          </h3>
          {outcomeCounts.length === 0 ? (
            <p className="mt-6 text-xs text-[#92929D]">
              Run API verification requests to populate outcome statistics.
            </p>
          ) : (
            <div className="mt-5 space-y-4">
              {outcomeCounts.map(([code, count]) => {
                const pct = totalLogs ? Math.round((count / totalLogs) * 100) : 0;
                return (
                  <div key={code}>
                    <div className="flex justify-between text-xs">
                      <span className="font-mono text-white">{code}</span>
                      <span className="font-mono text-[#92929D] tabular-nums">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#080808]">
                      <div
                        className={
                          code === 'ZA_OK'
                            ? 'h-full bg-[#34D399]'
                            : 'h-full bg-[#8B5CF6]'
                        }
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Key Type Distribution */}
        <div className="min-w-0 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6 lg:col-span-6">
          <h3 className="text-sm font-semibold text-white">
            License Key Distribution
          </h3>
          <div className="mt-5 space-y-4">
            {(
              [
                ['Permanent Keys', keyTypeCounts.permanent],
                ['Timed Keys', keyTypeCounts.timed],
                ['Subscription Keys', keyTypeCounts.subscription],
              ] as const
            ).map(([label, count]) => {
              const pct = keys.length ? Math.round((count / keys.length) * 100) : 0;
              return (
                <div key={label}>
                  <div className="flex justify-between text-xs">
                    <span className="text-[#D4D4DC]">{label}</span>
                    <span className="font-mono text-white tabular-nums">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#080808]">
                    <div
                      className="h-full bg-[#A855F7]"
                      style={{ width: `${keys.length ? Math.max(3, pct) : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Per-Project Breakdown */}
      <div className="min-w-0 overflow-hidden rounded-xl border border-[#23232D] bg-[#15151B]">
        <div className="border-b border-[#23232D] px-4 py-4 sm:px-6">
          <h3 className="text-sm font-semibold text-white">Project Usage</h3>
        </div>
        {projectBreakdown.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#92929D]">
            No projects created yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#23232D] text-[#92929D] whitespace-nowrap">
                  <th className="px-4 sm:px-6 py-3 font-medium">Project</th>
                  <th className="px-4 sm:px-6 py-3 text-right font-medium">Keys</th>
                  <th className="px-4 sm:px-6 py-3 text-right font-medium">Verified</th>
                  <th className="px-4 sm:px-6 py-3 text-right font-medium">Rejected</th>
                  <th className="px-4 sm:px-6 py-3 text-right font-medium">Total Requests</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#23232D] text-[#D4D4DC]">
                {projectBreakdown.map((row) => (
                  <tr key={row.id} className="hover:bg-[#1A1A22] whitespace-nowrap">
                    <td className="px-4 sm:px-6 py-3 font-medium text-white">{row.name}</td>
                    <td className="px-4 sm:px-6 py-3 text-right font-mono tabular-nums">
                      {row.keysCount}
                    </td>
                    <td className="px-4 sm:px-6 py-3 text-right font-mono tabular-nums text-[#34D399]">
                      {row.ok}
                    </td>
                    <td className="px-4 sm:px-6 py-3 text-right font-mono tabular-nums text-[#F87171]">
                      {row.failed}
                    </td>
                    <td className="px-4 sm:px-6 py-3 text-right font-mono tabular-nums text-white">
                      {row.requests}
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
