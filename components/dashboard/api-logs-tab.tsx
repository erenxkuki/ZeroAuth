'use client';

import React, { useMemo, useState } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type {
  PlanConfig,
  RequestLogRecord,
} from '@/lib/plans';

interface ApiLogsTabProps {
  logs: RequestLogRecord[];
  activePlan: PlanConfig;
}

export function ApiLogsTab({
  logs,
  activePlan,
}: ApiLogsTabProps) {
  const [outcomeFilter, setOutcomeFilter] = useState<string>('all');

  const filteredLogs = useMemo(() => {
    if (outcomeFilter === 'all') return logs;
    return logs.filter((l) => l.outcome === outcomeFilter);
  }, [logs, outcomeFilter]);

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-white">API &amp; Request Logs</h2>
          <p className="text-xs text-[#92929D] tabular-nums">
            Plan request quota: {activePlan.monthlyRequestLimit.toLocaleString('en-US')} / month
            · 60 req/min sliding window per IP
          </p>
        </div>
      </div>

      {/* Request Logs Table */}
      <div className="min-w-0 overflow-hidden rounded-xl border border-[#23232D] bg-[#15151B]">
        <div className="flex flex-col gap-3 border-b border-[#23232D] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <h3 className="text-sm font-semibold text-white">Request Audit Logs</h3>
          <div className="w-full sm:w-48">
            <Select value={outcomeFilter} onValueChange={setOutcomeFilter}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="All outcomes" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Outcomes</SelectItem>
                <SelectItem value="success">Verified</SelectItem>
                <SelectItem value="hwid_mismatch">HWID Mismatch</SelectItem>
                <SelectItem value="revoked">Revoked</SelectItem>
                <SelectItem value="expired">Expired</SelectItem>
                <SelectItem value="invalid_key">Invalid Key</SelectItem>
                <SelectItem value="device_limit">Device Limit</SelectItem>
                <SelectItem value="fetcher_blocked">Fetcher Blocked</SelectItem>
                <SelectItem value="proxy_blocked">Proxy Blocked</SelectItem>
                <SelectItem value="replay_blocked">Replay Blocked</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#92929D] sm:p-10">
            No request logs matching the selected filter.
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#23232D] text-[#92929D] whitespace-nowrap">
                  <th className="px-4 py-3 font-medium sm:px-5">Endpoint</th>
                  <th className="px-4 py-3 font-medium sm:px-5">Key Preview</th>
                  <th className="px-4 py-3 font-medium sm:px-5">HWID Hash</th>
                  <th className="px-4 py-3 font-medium sm:px-5">Outcome</th>
                  <th className="px-4 py-3 font-medium sm:px-5">Error Code</th>
                  <th className="px-4 py-3 text-right font-medium sm:px-5">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#23232D] text-[#D4D4DC]">
                {filteredLogs.slice(0, 50).map((log) => (
                  <tr key={log.id} className="hover:bg-[#1A1A22] whitespace-nowrap">
                    <td className="px-4 py-3 font-mono text-white sm:px-5">
                      {log.endpoint}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#92929D] sm:px-5">
                      {log.keyCodePreview || '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#92929D] sm:px-5">
                      {log.hwidHash ? `${log.hwidHash.slice(0, 14)}...` : '—'}
                    </td>
                    <td className="px-4 py-3 sm:px-5">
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
                    <td className="px-4 py-3 font-mono text-[#D4D4DC] sm:px-5">
                      {log.errorCode}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-white sm:px-5">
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
