'use client';

import React, { useMemo, useState } from 'react';
import { RotateCcw, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  deleteHwidBindingDoc,
  resetHwidBindingDoc,
} from '@/lib/firestore-data';
import type { HwidBindingRecord, ProjectRecord } from '@/lib/plans';

interface HwidTabProps {
  projects: ProjectRecord[];
  hwids: HwidBindingRecord[];
  onRefresh: () => Promise<void>;
}

export function HwidTab({ projects, hwids, onRefresh }: HwidTabProps) {
  const [search, setSearch] = useState('');
  const [overrideCooldown, setOverrideCooldown] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(0);

  React.useEffect(() => {
    const raf = window.requestAnimationFrame(() => setNowMs(Date.now()));
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => {
      window.cancelAnimationFrame(raf);
      clearInterval(id);
    };
  }, []);

  const projectMap = useMemo(() => {
    const map = new Map<string, ProjectRecord>();
    projects.forEach((p) => map.set(p.id, p));
    return map;
  }, [projects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return hwids;
    return hwids.filter(
      (h) =>
        h.keyCode.toLowerCase().includes(q) ||
        h.deviceLabel.toLowerCase().includes(q) ||
        h.hwidHash.toLowerCase().includes(q)
    );
  }, [hwids, search]);

  const getCooldownRemainingHours = (binding: HwidBindingRecord): number => {
    const proj = projectMap.get(binding.projectId);
    const cooldownHours = proj?.hwidResetCooldownHours ?? 24;
    if (!binding.lastResetAt || cooldownHours === 0) return 0;
    const elapsedMs = nowMs - new Date(binding.lastResetAt).getTime();
    const cooldownMs = cooldownHours * 3_600_000;
    if (elapsedMs >= cooldownMs) return 0;
    return Math.ceil((cooldownMs - elapsedMs) / 3_600_000);
  };

  const handleReset = async (binding: HwidBindingRecord) => {
    const remaining = getCooldownRemainingHours(binding);
    if (remaining > 0 && !overrideCooldown) {
      toast.error(
        `Reset cooldown active (${remaining}h remaining). Enable owner override to force reset.`
      );
      return;
    }

    setBusyId(binding.id);
    try {
      await resetHwidBindingDoc(
        binding.projectId,
        binding.id,
        binding.resetCount
      );
      toast.success(`HWID binding reset for ${binding.keyCode}.`);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to reset HWID.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (binding: HwidBindingRecord) => {
    setBusyId(binding.id);
    try {
      await deleteHwidBindingDoc(binding.projectId, binding.id);
      toast.success('HWID binding removed.');
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove HWID.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-white">HWID Management</h2>
          <p className="text-xs text-[#92929D]">
            Inspect locked hardware fingerprints, device limits, and reset cooldowns
          </p>
        </div>

        <div className="flex w-full items-center justify-between gap-3 rounded-lg border border-[#23232D] bg-[#15151B] px-4 py-2 sm:w-auto">
          <span className="text-xs text-[#D4D4DC]">Owner Cooldown Override</span>
          <Switch
            className="shrink-0"
            checked={overrideCooldown}
            onCheckedChange={setOverrideCooldown}
          />
        </div>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#636370]" />
        <Input
          placeholder="Search by key code, device label, or HWID hash..."
          className="pl-9"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="min-w-0 overflow-hidden rounded-xl border border-[#23232D] bg-[#15151B]">
        {filtered.length === 0 ? (
          <div className="p-8 text-center sm:p-12">
            <p className="text-sm font-medium text-white">No HWID bindings recorded</p>
            <p className="mt-1 text-xs text-[#92929D]">
              Devices automatically appear here when keys authenticate against `/api/v1/verify`.
            </p>
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#23232D] text-[#92929D] whitespace-nowrap">
                  <th className="px-4 py-3.5 font-medium sm:px-5">Device</th>
                  <th className="px-4 py-3.5 font-medium sm:px-5">License Key</th>
                  <th className="px-4 py-3.5 font-medium sm:px-5">HWID Hash</th>
                  <th className="px-4 py-3.5 font-medium sm:px-5">Status</th>
                  <th className="px-4 py-3.5 font-medium sm:px-5">Resets / Cooldown</th>
                  <th className="px-4 py-3.5 text-right font-medium sm:px-5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#23232D] text-[#D4D4DC]">
                {filtered.map((h) => {
                  const cooldownLeft = getCooldownRemainingHours(h);
                  const proj = projectMap.get(h.projectId);
                  return (
                    <tr key={h.id} className="hover:bg-[#1A1A22] whitespace-nowrap">
                      <td className="px-4 py-3.5 sm:px-5">
                        <p className="font-medium text-white">{h.deviceLabel}</p>
                        <p className="mt-0.5 text-[11px] text-[#92929D]">
                          {h.osInfo || 'Unknown OS'} · {proj?.name || h.projectId}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-white sm:px-5">
                        {h.keyCode}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[#92929D] sm:px-5">
                        {h.hwidHash.slice(0, 16)}...
                      </td>
                      <td className="px-4 py-3.5 sm:px-5">
                        <span
                          className={
                            h.status === 'bound'
                              ? 'text-[#34D399]'
                              : 'text-[#92929D]'
                          }
                        >
                          {h.status === 'bound' ? 'Bound' : 'Reset'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono tabular-nums text-[#92929D] sm:px-5">
                        {h.resetCount} resets
                        {cooldownLeft > 0 ? ` · ${cooldownLeft}h cooldown` : ''}
                      </td>
                      <td className="px-4 py-3.5 text-right sm:px-5">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={busyId === h.id || h.status === 'reset'}
                            onClick={() => handleReset(h)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reset HWID
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busyId === h.id}
                            onClick={() => handleDelete(h)}
                            aria-label="Remove HWID record"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[#F87171]" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
