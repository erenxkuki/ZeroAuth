'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  createLicenseKeysBatch,
  deleteKeyDoc,
  updateKeyStatusDoc,
} from '@/lib/firestore-data';
import type {
  HwidBindingRecord,
  KeyStatus,
  KeyType,
  LicenseKeyRecord,
  PlanConfig,
  ProjectRecord,
} from '@/lib/plans';

interface KeysTabProps {
  uid: string;
  projects: ProjectRecord[];
  keys: LicenseKeyRecord[];
  hwids: HwidBindingRecord[];
  activePlan: PlanConfig;
  onRefresh: () => Promise<void>;
}

export function KeysTab({
  uid,
  projects,
  keys,
  hwids,
  activePlan,
  onRefresh,
}: KeysTabProps) {
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [busy, setBusy] = useState(false);

  // Create key(s) modal
  const [generateOpen, setGenerateOpen] = useState(false);
  const [targetProjectId, setTargetProjectId] = useState<string>(
    projects[0]?.id || ''
  );
  const [count, setCount] = useState(1);
  const [prefix, setPrefix] = useState('ZA');
  const [label, setLabel] = useState('');
  const [keyType, setKeyType] = useState<KeyType>('timed');
  const [durationDays, setDurationDays] = useState(30);
  const [maxDevices, setMaxDevices] = useState(1);
  const [note, setNote] = useState('');
  const [startsImmediately, setStartsImmediately] = useState(false);

  // Batch output modal & inspection drawer
  const [generatedBatch, setGeneratedBatch] = useState<LicenseKeyRecord[] | null>(
    null
  );
  const [inspectingKey, setInspectingKey] = useState<LicenseKeyRecord | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const projectMap = useMemo(() => {
    const map = new Map<string, ProjectRecord>();
    projects.forEach((p) => map.set(p.id, p));
    return map;
  }, [projects]);

  const filteredKeys = useMemo(() => {
    const q = search.trim().toLowerCase();
    return keys.filter((k) => {
      if (projectFilter !== 'all' && k.projectId !== projectFilter) return false;
      if (statusFilter !== 'all' && k.status !== statusFilter) return false;
      if (q) {
        const matchCode = k.keyCode.toLowerCase().includes(q);
        const matchLabel = k.label.toLowerCase().includes(q);
        const matchNote = k.note.toLowerCase().includes(q);
        if (!matchCode && !matchLabel && !matchNote) return false;
      }
      return true;
    });
  }, [keys, projectFilter, statusFilter, search]);

  const openGenerate = () => {
    if (projects.length === 0) {
      toast.error('Create a project first before generating license keys.');
      return;
    }
    if (!targetProjectId || !projectMap.has(targetProjectId)) {
      setTargetProjectId(projects[0].id);
    }
    setGenerateOpen(true);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const pid = targetProjectId || projects[0]?.id;
    if (!pid) return;

    const existingInProj = keys.filter((k) => k.projectId === pid).length;
    if (existingInProj + count > activePlan.maxKeysPerProject) {
      toast.error(
        `Project key quota exceeded (${activePlan.maxKeysPerProject} keys max on ${activePlan.name}).`
      );
      return;
    }

    setBusy(true);
    try {
      const created = await createLicenseKeysBatch(uid, pid, {
        count,
        prefix,
        label,
        type: keyType,
        durationDays,
        maxDevices,
        note,
        startsImmediately,
      });
      setGenerateOpen(false);
      setLabel('');
      setNote('');
      setGeneratedBatch(created);
      toast.success(
        `Generated ${created.length} license ${created.length === 1 ? 'key' : 'keys'}.`
      );
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate keys.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStatus = async (key: LicenseKeyRecord) => {
    if (key.status === 'expired') {
      toast.error('Expired keys cannot be re-activated via status toggle.');
      return;
    }
    const nextStatus: KeyStatus = key.status === 'revoked' ? 'active' : 'revoked';
    setBusy(true);
    try {
      await updateKeyStatusDoc(key.projectId, key.id, nextStatus);
      toast.success(
        nextStatus === 'revoked' ? 'License key revoked.' : 'License key restored.'
      );
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update key.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteKey = async (key: LicenseKeyRecord) => {
    setBusy(true);
    try {
      await deleteKeyDoc(key.projectId, key.id);
      if (inspectingKey?.id === key.id) setInspectingKey(null);
      toast.success('License key deleted.');
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete key.');
    } finally {
      setBusy(false);
    }
  };

  const copyKey = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1400);
    } catch {
      toast.error('Clipboard unavailable.');
    }
  };

  const exportCsv = () => {
    if (filteredKeys.length === 0) return;
    const header = 'keyCode,project,type,status,durationDays,expiresAt,maxDevices,label';
    const rows = filteredKeys.map((k) => {
      const pName = projectMap.get(k.projectId)?.name || k.projectId;
      return [
        k.keyCode,
        `"${pName.replace(/"/g, '""')}"`,
        k.type,
        k.status,
        k.durationDays,
        k.expiresAt || 'unredeemed',
        k.maxDevices,
        `"${(k.label || '').replace(/"/g, '""')}"`,
      ].join(',');
    });
    const blob = new Blob([[header, ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'zeroauth-keys.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const inspectedHwids = useMemo(() => {
    if (!inspectingKey) return [];
    return hwids.filter((h) => h.keyId === inspectingKey.id);
  }, [hwids, inspectingKey]);

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Key Management</h2>
          <p className="text-xs text-[#92929D] tabular-nums">
            {filteredKeys.length} keys displayed · {keys.length} total across projects
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            disabled={filteredKeys.length === 0}
            onClick={exportCsv}
          >
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          <Button onClick={openGenerate}>
            <Plus className="h-4 w-4" />
            Generate Keys
          </Button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="grid gap-3 md:grid-cols-12">
        <div className="relative md:col-span-6">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#636370]" />
          <Input
            placeholder="Search by key code, label, or note..."
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="md:col-span-3">
          <Select value={projectFilter} onValueChange={setProjectFilter}>
            <SelectTrigger>
              <SelectValue placeholder="All Projects" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Projects</SelectItem>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="md:col-span-3">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger>
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="revoked">Revoked</SelectItem>
              <SelectItem value="expired">Expired</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Key Table */}
      <div className="min-w-0 overflow-hidden rounded-xl border border-[#23232D] bg-[#15151B]">
        {filteredKeys.length === 0 ? (
          <div className="p-8 sm:p-12 text-center">
            <p className="text-sm font-medium text-white">No matching license keys</p>
            <p className="mt-1 text-xs text-[#92929D]">
              Generate single or bulk keys to start distributing licenses.
            </p>
            <Button className="mt-5" onClick={openGenerate}>
              <Plus className="h-4 w-4" />
              Generate Keys
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#23232D] text-[#92929D] whitespace-nowrap">
                  <th className="px-3.5 sm:px-5 py-3.5 font-medium">License Key</th>
                  <th className="px-3.5 sm:px-5 py-3.5 font-medium">Project</th>
                  <th className="px-3.5 sm:px-5 py-3.5 font-medium">Type</th>
                  <th className="px-3.5 sm:px-5 py-3.5 font-medium">Status</th>
                  <th className="px-3.5 sm:px-5 py-3.5 font-medium">Expiry</th>
                  <th className="px-3.5 sm:px-5 py-3.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#23232D] text-[#D4D4DC]">
                {filteredKeys.map((k) => {
                  const projName = projectMap.get(k.projectId)?.name || k.projectId;
                  return (
                    <tr key={k.id} className="hover:bg-[#1A1A22] whitespace-nowrap">
                      <td className="px-3.5 sm:px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setInspectingKey(k)}
                            className="font-mono font-medium text-white hover:text-[#A855F7] transition-colors cursor-pointer"
                          >
                            {k.keyCode}
                          </button>
                          <button
                            type="button"
                            aria-label="Copy license key"
                            onClick={() => copyKey(k.id, k.keyCode)}
                            className="text-[#92929D] hover:text-white cursor-pointer shrink-0"
                          >
                            {copiedId === k.id ? (
                              <Check className="h-3.5 w-3.5 text-[#34D399]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                        {k.label && (
                          <p className="mt-0.5 text-[11px] text-[#92929D]">
                            {k.label}
                          </p>
                        )}
                      </td>
                      <td className="px-3.5 sm:px-5 py-3.5 text-[#D4D4DC]">{projName}</td>
                      <td className="px-3.5 sm:px-5 py-3.5 capitalize text-[#92929D]">
                        {k.type}
                        {k.type !== 'permanent' ? ` · ${k.durationDays}d` : ''}
                      </td>
                      <td className="px-3.5 sm:px-5 py-3.5">
                        <span
                          className={
                            k.status === 'active'
                              ? 'text-[#34D399]'
                              : k.status === 'revoked'
                              ? 'text-[#F87171]'
                              : 'text-[#F59E0B]'
                          }
                        >
                          {k.status}
                        </span>
                      </td>
                      <td className="px-3.5 sm:px-5 py-3.5 font-mono tabular-nums text-[#92929D]">
                        {k.type === 'permanent'
                          ? 'Permanent'
                          : k.expiresAt
                          ? new Date(k.expiresAt).toLocaleDateString('en-US')
                          : 'On first redeem'}
                      </td>
                      <td className="px-3.5 sm:px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {k.status !== 'expired' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={busy}
                              onClick={() => handleToggleStatus(k)}
                            >
                              {k.status === 'revoked' ? (
                                <>
                                  <ShieldCheck className="h-3.5 w-3.5 text-[#34D399]" />
                                  Restore
                                </>
                              ) : (
                                <>
                                  <ShieldAlert className="h-3.5 w-3.5 text-[#F59E0B]" />
                                  Revoke
                                </>
                              )}
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => handleDeleteKey(k)}
                            aria-label={`Delete key ${k.keyCode}`}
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

      {/* Generate Keys Modal */}
      <Dialog open={generateOpen} onOpenChange={setGenerateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Generate License Keys</DialogTitle>
            <DialogDescription>
              Mint a single key or bulk batch up to 50 keys scoped to a project.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleGenerate} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                Project
              </label>
              <Select value={targetProjectId} onValueChange={setTargetProjectId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select project" />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Quantity (1–50)
                </label>
                <Input
                  type="number"
                  min={1}
                  max={50}
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value) || 1)}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Prefix
                </label>
                <Input
                  maxLength={6}
                  value={prefix}
                  onChange={(e) => setPrefix(e.target.value.toUpperCase())}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Max Devices
                </label>
                <Input
                  type="number"
                  min={1}
                  max={25}
                  value={maxDevices}
                  onChange={(e) => setMaxDevices(Number(e.target.value) || 1)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  License Type
                </label>
                <Select
                  value={keyType}
                  onValueChange={(v) => setKeyType(v as KeyType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="timed">Timed</SelectItem>
                    <SelectItem value="subscription">Subscription</SelectItem>
                    <SelectItem value="permanent">Permanent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {keyType !== 'permanent' && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                    Duration (Days)
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={3650}
                    value={durationDays}
                    onChange={(e) => setDurationDays(Number(e.target.value) || 30)}
                  />
                </div>
              )}
            </div>

            {keyType !== 'permanent' && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-[#23232D] bg-[#101014] px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-white">
                    Start Countdown Immediately
                  </p>
                  <p className="text-xs text-[#92929D]">
                    Off = countdown begins on first `/redeem` or `/verify`
                  </p>
                </div>
                <Switch
                  checked={startsImmediately}
                  onCheckedChange={setStartsImmediately}
                  className="shrink-0"
                />
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Label (optional)
                </label>
                <Input
                  maxLength={80}
                  placeholder="e.g. Early Supporter"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Note (optional)
                </label>
                <Input
                  maxLength={240}
                  placeholder="Order or buyer note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end sm:gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setGenerateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Generating...' : `Mint ${count} ${count === 1 ? 'Key' : 'Keys'}`}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Generated Batch Output Modal */}
      <Dialog
        open={Boolean(generatedBatch)}
        onOpenChange={(o) => !o && setGeneratedBatch(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Generated License Keys</DialogTitle>
            <DialogDescription>
              {generatedBatch?.length} keys minted and persisted. Copy all keys below.
            </DialogDescription>
          </DialogHeader>

          <pre className="max-h-60 w-full max-w-full overflow-auto rounded-lg border border-[#23232D] bg-[#080808] p-4 font-mono text-xs text-[#E4E4EB]">
            {generatedBatch?.map((k) => k.keyCode).join('\n')}
          </pre>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button
              variant="secondary"
              onClick={() =>
                generatedBatch &&
                copyKey(
                  'batch',
                  generatedBatch.map((k) => k.keyCode).join('\n')
                )
              }
            >
              {copiedId === 'batch' ? (
                <>
                  <Check className="h-4 w-4 text-[#34D399]" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  Copy All
                </>
              )}
            </Button>
            <Button onClick={() => setGeneratedBatch(null)}>Done</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Key Inspection Modal */}
      <Dialog
        open={Boolean(inspectingKey)}
        onOpenChange={(o) => !o && setInspectingKey(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-mono text-base">
              {inspectingKey?.keyCode}
            </DialogTitle>
            <DialogDescription>
              Key metadata and bound hardware identifiers.
            </DialogDescription>
          </DialogHeader>

          {inspectingKey && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#23232D] bg-[#101014] p-4 sm:grid-cols-2">
                <div>
                  <span className="text-[#92929D]">Status</span>
                  <p className="mt-1 font-medium capitalize text-white">
                    {inspectingKey.status}
                  </p>
                </div>
                <div>
                  <span className="text-[#92929D]">Type</span>
                  <p className="mt-1 font-medium capitalize text-white">
                    {inspectingKey.type}
                  </p>
                </div>
                <div>
                  <span className="text-[#92929D]">Max Devices</span>
                  <p className="mt-1 font-mono text-white tabular-nums">
                    {inspectingKey.maxDevices}
                  </p>
                </div>
                <div>
                  <span className="text-[#92929D]">Redeemed</span>
                  <p className="mt-1 font-mono text-white">
                    {inspectingKey.redeemedAt
                      ? new Date(inspectingKey.redeemedAt).toLocaleDateString('en-US')
                      : 'Not redeemed'}
                  </p>
                </div>
              </div>

              {inspectingKey.note && (
                <div>
                  <p className="text-[#92929D]">Developer Note</p>
                  <p className="mt-1 text-[#D4D4DC] break-words">{inspectingKey.note}</p>
                </div>
              )}

              <div>
                <p className="mb-2 font-medium text-white">
                  Bound Devices ({inspectedHwids.length})
                </p>
                {inspectedHwids.length === 0 ? (
                  <p className="text-[#92929D]">
                    No hardware IDs bound to this key yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {inspectedHwids.map((h) => (
                      <div
                        key={h.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-[#23232D] bg-[#101014] px-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-white truncate">{h.deviceLabel}</p>
                          <p className="font-mono text-[11px] text-[#92929D] truncate">
                            {h.hwidHash.slice(0, 20)}...
                          </p>
                        </div>
                        <span
                          className={`shrink-0 ${
                            h.status === 'bound'
                              ? 'text-[#34D399]'
                              : 'text-[#92929D]'
                          }`}
                        >
                          {h.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
