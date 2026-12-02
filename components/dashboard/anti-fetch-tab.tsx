'use client';

import React, { useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { updateProjectAntiFetchDoc } from '@/lib/firestore-data';
import type {
  ProjectRecord,
  SecurityEventRecord,
} from '@/lib/plans';

interface AntiFetchTabProps {
  projects: ProjectRecord[];
  securityEvents: SecurityEventRecord[];
  onRefresh: () => Promise<void>;
}

function AntiFetchProjectPanel({
  project,
  projectEvents,
  onRefresh,
}: {
  project: ProjectRecord;
  projectEvents: SecurityEventRecord[];
  onRefresh: () => Promise<void>;
}) {
  const [antiFetchEnabled, setAntiFetchEnabled] = useState(
    project.antiFetchEnabled ?? true
  );
  const [blockBrowserFetchers, setBlockBrowserFetchers] = useState(
    project.blockBrowserFetchers ?? true
  );
  const [blockProxyRelays, setBlockProxyRelays] = useState(
    project.blockProxyRelays ?? true
  );
  const [requireChallengeHandshake, setRequireChallengeHandshake] = useState(
    project.requireChallengeHandshake ?? false
  );
  const [autoQuarantineThreshold, setAutoQuarantineThreshold] = useState(
    project.autoQuarantineThreshold ?? 5
  );
  const [blockedIpHashes, setBlockedIpHashes] = useState<string[]>(
    project.blockedIpHashes || []
  );
  const [newIpHash, setNewIpHash] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateProjectAntiFetchDoc(project.id, {
        antiFetchEnabled,
        blockBrowserFetchers,
        blockProxyRelays,
        requireChallengeHandshake,
        autoQuarantineThreshold,
        blockedIpHashes,
      });
      toast.success(`Anti-Fetch policy saved for ${project.name}.`);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save shield rules.');
    } finally {
      setSaving(false);
    }
  };

  const addBlockedHash = () => {
    const clean = newIpHash.trim();
    if (!clean) return;
    if (!blockedIpHashes.includes(clean)) {
      setBlockedIpHashes((prev) => [...prev, clean]);
    }
    setNewIpHash('');
  };

  return (
    <div className="min-w-0 space-y-6">
      {/* Policy Rules */}
      <div className="min-w-0 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23232D] pb-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-white">
              Anti-Fetch &amp; Proxy Relay Policy
            </h2>
            <p className="mt-0.5 text-xs text-[#92929D]">
              Block automated fetchers, multi-hop proxies, and replay attacks.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Policy'}
          </Button>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-white">Enable Anti-Fetch &amp; Executor Shield</p>
              <p className="text-[11px] text-[#92929D]">
                Master toggle for sealed payload encryption, executor anti-hook checks, proxy filtering, and quarantine
              </p>
            </div>
            <Switch
              className="shrink-0"
              checked={antiFetchEnabled}
              onCheckedChange={setAntiFetchEnabled}
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-white">
                Block Browser Dumps &amp; CLI Scrapers
              </p>
              <p className="text-[11px] text-[#92929D]">
                Reject curl, wget, headless browsers, and missing SDK headers
              </p>
            </div>
            <Switch
              className="shrink-0"
              checked={blockBrowserFetchers}
              onCheckedChange={setBlockBrowserFetchers}
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-white">
                Block Multi-Hop Proxy Relays
              </p>
              <p className="text-[11px] text-[#92929D]">
                Deny Via, Forwarded, and &gt;2 X-Forwarded-For proxy hops
              </p>
            </div>
            <Switch
              className="shrink-0"
              checked={blockProxyRelays}
              onCheckedChange={setBlockProxyRelays}
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-white">
                Require Signed Challenge Nonce (30s)
              </p>
              <p className="text-[11px] text-[#92929D]">
                Mandate single-use SHA256-NONCE proof from /api/v1/challenge
              </p>
            </div>
            <Switch
              className="shrink-0"
              checked={requireChallengeHandshake}
              onCheckedChange={setRequireChallengeHandshake}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#92929D]">
              Auto-Quarantine Strike Threshold (0 disables)
            </label>
            <Input
              type="number"
              min={0}
              max={100}
              value={autoQuarantineThreshold}
              onChange={(e) =>
                setAutoQuarantineThreshold(Number(e.target.value) || 0)
              }
              className="max-w-[140px] font-mono tabular-nums"
            />
          </div>

          <div className="border-t border-[#23232D] pt-4 space-y-2.5">
            <p className="text-xs font-medium text-white">Blocked IP SHA-256 Hashes</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                value={newIpHash}
                onChange={(e) => setNewIpHash(e.target.value)}
                placeholder="Paste SHA-256 IP hash..."
                className="font-mono text-xs"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="shrink-0"
                onClick={addBlockedHash}
              >
                <Plus className="h-3.5 w-3.5" />
                Block
              </Button>
            </div>
            {blockedIpHashes.length > 0 && (
              <div className="space-y-1.5">
                {blockedIpHashes.map((h) => (
                  <div
                    key={h}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#23232D] bg-[#080808] px-3 py-2 text-xs"
                  >
                    <span className="min-w-0 truncate font-mono text-[#D4D4DC]">{h}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setBlockedIpHashes((prev) => prev.filter((item) => item !== h))
                      }
                      className="shrink-0 text-[#92929D] hover:text-[#F87171] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Security Events Table */}
      <div className="min-w-0 overflow-hidden rounded-xl border border-[#23232D] bg-[#15151B]">
        <div className="border-b border-[#23232D] px-4 py-4 sm:px-6">
          <h2 className="text-sm font-semibold text-white">Security &amp; Block Events</h2>
        </div>

        {projectEvents.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-[#92929D] sm:px-6">
            No anti-fetch or proxy security events recorded for {project.name}.
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#23232D] text-[#92929D] whitespace-nowrap">
                  <th className="px-4 py-3 font-medium sm:px-6">Event Type</th>
                  <th className="px-4 py-3 font-medium sm:px-6">Reason Code</th>
                  <th className="px-4 py-3 font-medium sm:px-6">User Agent</th>
                  <th className="px-4 py-3 font-medium sm:px-6">IP Hash</th>
                  <th className="px-4 py-3 font-medium sm:px-6">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#23232D] text-[#D4D4DC]">
                {projectEvents.slice(0, 20).map((evt) => (
                  <tr key={evt.id} className="hover:bg-[#1A1A22] whitespace-nowrap">
                    <td className="px-4 py-3 font-mono text-white sm:px-6">
                      {evt.eventType}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#A855F7] sm:px-6">
                      {evt.reasonCode}
                    </td>
                    <td className="px-4 py-3 text-[#92929D] sm:px-6 max-w-[220px] truncate">
                      {evt.userAgentPreview || '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#92929D] sm:px-6">
                      {evt.ipHash.slice(0, 14)}...
                    </td>
                    <td className="px-4 py-3 sm:px-6">
                      {evt.blocked ? (
                        <span className="inline-flex items-center gap-1 text-[#F87171]">
                          <Ban className="h-3.5 w-3.5" />
                          Blocked
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#34D399]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Allowed
                        </span>
                      )}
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

export function AntiFetchTab({
  projects,
  securityEvents,
  onRefresh,
}: AntiFetchTabProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');

  if (projects.length === 0) {
    return (
      <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-8 text-center sm:p-10">
        <ShieldAlert className="mx-auto h-8 w-8 text-[#8B5CF6]" />
        <h2 className="mt-4 text-lg font-semibold text-white">No projects configured</h2>
        <p className="mt-2 text-sm text-[#92929D]">
          Create a project first to manage Anti-Fetch Shield rules and inspect block events.
        </p>
      </div>
    );
  }

  const activeProject =
    projects.find((p) => p.id === selectedProjectId) || projects[0];
  const projectEvents = securityEvents.filter(
    (e) => e.projectId === activeProject.id
  );

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-white">Anti-Fetch &amp; Executor Shield</h1>
          <p className="mt-1 text-xs text-[#92929D]">
            Configure sealed Lua delivery, executor hook/dump defenses, proxy blocking, and replay protection.
          </p>
        </div>

        <select
          aria-label="Select project"
          value={activeProject.id}
          onChange={(e) => setSelectedProjectId(e.target.value)}
          className="h-10 w-full rounded-lg border border-[#23232D] bg-[#101014] px-3 text-sm text-white focus-visible:outline-none focus-visible:border-[#8B5CF6] sm:w-auto"
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      <AntiFetchProjectPanel
        key={activeProject.id}
        project={activeProject}
        projectEvents={projectEvents}
        onRefresh={onRefresh}
      />
    </div>
  );
}
