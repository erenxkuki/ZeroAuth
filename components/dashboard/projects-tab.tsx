'use client';

import React, { useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Plus,
  RefreshCw,
  Settings2,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  createProjectDoc,
  deleteProjectCascadeDoc,
  rotateProjectApiKeyDoc,
  updateProjectSettingsDoc,
} from '@/lib/firestore-data';
import type { PlanConfig, ProjectRecord } from '@/lib/plans';

interface ProjectsTabProps {
  uid: string;
  projects: ProjectRecord[];
  activePlan: PlanConfig;
  createModalOpen: boolean;
  setCreateModalOpen: (open: boolean) => void;
  onRefresh: () => Promise<void>;
}

export function ProjectsTab({
  uid,
  projects,
  activePlan,
  createModalOpen,
  setCreateModalOpen,
  onRefresh,
}: ProjectsTabProps) {
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [hwidLockEnabled, setHwidLockEnabled] = useState(true);
  const [maxDevicesPerKey, setMaxDevicesPerKey] = useState(1);
  const [cooldownHours, setCooldownHours] = useState(
    activePlan.hwidResetCooldownHours
  );

  // One-time revealed API key state
  const [revealedKey, setRevealedKey] = useState<{
    projectName: string;
    rawKey: string;
  } | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Edit project modal
  const [editing, setEditing] = useState<ProjectRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editSlug, setEditSlug] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editHwidLock, setEditHwidLock] = useState(true);
  const [editMaxDevices, setEditMaxDevices] = useState(1);
  const [editCooldown, setEditCooldown] = useState(24);
  const [editActive, setEditActive] = useState(true);

  // Delete confirmation modal
  const [deleting, setDeleting] = useState<ProjectRecord | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (projects.length >= activePlan.maxProjects) {
      toast.error(
        `Project limit reached (${activePlan.maxProjects} on ${activePlan.name} plan).`
      );
      return;
    }

    setBusy(true);
    try {
      const { project, rawApiKey } = await createProjectDoc(uid, {
        name,
        description,
        hwidLockEnabled,
        maxDevicesPerKey,
        hwidResetCooldownHours: cooldownHours,
      });
      setCreateModalOpen(false);
      setName('');
      setDescription('');
      setRevealedKey({ projectName: project.name, rawKey: rawApiKey });
      toast.success(`Project "${project.name}" created.`);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create project.');
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (proj: ProjectRecord) => {
    setEditing(proj);
    setEditName(proj.name);
    setEditSlug(proj.slug);
    setEditDesc(proj.description);
    setEditHwidLock(proj.hwidLockEnabled);
    setEditMaxDevices(proj.maxDevicesPerKey);
    setEditCooldown(proj.hwidResetCooldownHours);
    setEditActive(proj.isActive);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      await updateProjectSettingsDoc(editing.id, {
        name: editName,
        slug: editSlug,
        description: editDesc,
        hwidLockEnabled: editHwidLock,
        maxDevicesPerKey: editMaxDevices,
        hwidResetCooldownHours: editCooldown,
        isActive: editActive,
      });
      setEditing(null);
      toast.success('Project settings updated.');
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update project.');
    } finally {
      setBusy(false);
    }
  };

  const handleRotateKey = async (proj: ProjectRecord) => {
    setBusy(true);
    try {
      const { rawApiKey } = await rotateProjectApiKeyDoc(proj.id);
      setRevealedKey({ projectName: proj.name, rawKey: rawApiKey });
      toast.success('Project API key rotated. Previous credential is now invalid.');
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to rotate API key.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await deleteProjectCascadeDoc(deleting.id);
      toast.success(`Deleted "${deleting.name}".`);
      setDeleting(null);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete project.');
    } finally {
      setBusy(false);
    }
  };

  const copySecret = async () => {
    if (!revealedKey) return;
    try {
      await navigator.clipboard.writeText(revealedKey.rawKey);
      setCopiedSecret(true);
      toast.success('API key copied to clipboard.');
      setTimeout(() => setCopiedSecret(false), 1800);
    } catch {
      toast.error('Unable to access clipboard.');
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-white">Projects</h2>
          <p className="text-xs text-[#92929D] tabular-nums">
            {projects.length} of {activePlan.maxProjects} project slots used
          </p>
        </div>
        <Button onClick={() => setCreateModalOpen(true)}>
          <Plus className="h-4 w-4" />
          New Project
        </Button>
      </div>

      {projects.length === 0 ? (
        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-8 text-center sm:p-12">
          <p className="text-sm font-medium text-white">No projects yet</p>
          <p className="mt-1 text-xs text-[#92929D]">
            Create a project to generate hashed API credentials and start minting keys.
          </p>
          <Button className="mt-5" onClick={() => setCreateModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Create First Project
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {projects.map((proj) => (
            <div
              key={proj.id}
              className="min-w-0 flex flex-col justify-between rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-base font-semibold text-white">
                      {proj.name}
                    </h3>
                    <p className="mt-0.5 truncate font-mono text-xs text-[#92929D]">
                      {proj.slug} ·{' '}
                      <span
                        className={
                          proj.isActive ? 'text-[#34D399]' : 'text-[#F59E0B]'
                        }
                      >
                        {proj.isActive ? 'Active' : 'Paused'}
                      </span>
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => openEdit(proj)}
                      aria-label={`Configure ${proj.name}`}
                    >
                      <Settings2 className="h-4 w-4" />
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleting(proj)}
                      aria-label={`Delete ${proj.name}`}
                    >
                      <Trash2 className="h-4 w-4 text-[#F87171]" />
                    </Button>
                  </div>
                </div>

                {proj.description && (
                  <p className="mt-3 text-xs leading-relaxed text-[#92929D]">
                    {proj.description}
                  </p>
                )}

                <div className="mt-5 grid grid-cols-2 gap-3 border-t border-[#23232D] pt-4 text-xs sm:grid-cols-3">
                  <div>
                    <span className="text-[#92929D]">HWID Lock</span>
                    <p className="mt-1 font-mono text-white">
                      {proj.hwidLockEnabled ? 'Enabled' : 'Disabled'}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#92929D]">Max Devices</span>
                    <p className="mt-1 font-mono text-white tabular-nums">
                      {proj.maxDevicesPerKey} / key
                    </p>
                  </div>
                  <div>
                    <span className="text-[#92929D]">Reset Cooldown</span>
                    <p className="mt-1 font-mono text-white tabular-nums">
                      {proj.hwidResetCooldownHours === 0
                        ? 'Instant'
                        : `${proj.hwidResetCooldownHours}h`}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#23232D] pt-4">
                <div className="flex items-center gap-2 font-mono text-xs text-[#92929D]">
                  <KeyRound className="h-3.5 w-3.5 text-[#8B5CF6]" />
                  <span>{proj.apiKeyPrefix}••••••••</span>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => handleRotateKey(proj)}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Rotate Key
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Project Dialog */}
      <Dialog open={createModalOpen} onOpenChange={setCreateModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Authentication Project</DialogTitle>
            <DialogDescription>
              Configure hardware locking rules and mint a hashed project API key.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                Project Name
              </label>
              <Input
                required
                minLength={2}
                maxLength={64}
                placeholder="e.g. Obsidian Loader"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                Description (optional)
              </label>
              <Textarea
                maxLength={240}
                placeholder="Short internal description of this script or tool"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-[#23232D] bg-[#101014] px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-white">Enforce HWID Lock</p>
                <p className="text-xs text-[#92929D]">
                  Bind license keys to client hardware fingerprints
                </p>
              </div>
              <Switch
                className="shrink-0"
                checked={hwidLockEnabled}
                onCheckedChange={setHwidLockEnabled}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Max Devices / Key
                </label>
                <Input
                  type="number"
                  min={1}
                  max={25}
                  value={maxDevicesPerKey}
                  onChange={(e) => setMaxDevicesPerKey(Number(e.target.value) || 1)}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Reset Cooldown (Hours)
                </label>
                <Input
                  type="number"
                  min={0}
                  max={720}
                  value={cooldownHours}
                  onChange={(e) => setCooldownHours(Number(e.target.value) || 0)}
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Creating...' : 'Create Project'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Project Dialog */}
      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Project Settings</DialogTitle>
            <DialogDescription>
              Update project authentication policies and device limits.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Name
                </label>
                <Input
                  required
                  minLength={2}
                  maxLength={64}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Slug
                </label>
                <Input
                  required
                  minLength={2}
                  maxLength={64}
                  value={editSlug}
                  onChange={(e) => setEditSlug(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                Description
              </label>
              <Textarea
                maxLength={240}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-[#23232D] bg-[#101014] px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-white">Authentication Active</p>
                <p className="text-xs text-[#92929D]">
                  Pause to reject all incoming verification requests
                </p>
              </div>
              <Switch className="shrink-0" checked={editActive} onCheckedChange={setEditActive} />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-[#23232D] bg-[#101014] px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-white">Enforce HWID Lock</p>
                <p className="text-xs text-[#92929D]">
                  Require matching hardware identifier on verify
                </p>
              </div>
              <Switch className="shrink-0" checked={editHwidLock} onCheckedChange={setEditHwidLock} />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Max Devices / Key
                </label>
                <Input
                  type="number"
                  min={1}
                  max={25}
                  value={editMaxDevices}
                  onChange={(e) => setEditMaxDevices(Number(e.target.value) || 1)}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Reset Cooldown (Hours)
                </label>
                <Input
                  type="number"
                  min={0}
                  max={720}
                  value={editCooldown}
                  onChange={(e) => setEditCooldown(Number(e.target.value) || 0)}
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditing(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Saving...' : 'Save Settings'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* One-Time API Key Reveal Dialog */}
      <Dialog
        open={Boolean(revealedKey)}
        onOpenChange={(o) => !o && setRevealedKey(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Project API Credential Generated</DialogTitle>
            <DialogDescription>
              Copy this credential for {revealedKey?.projectName} now. ZeroAuth stores
              only a SHA-256 hash and will not show this plaintext key again.
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-lg border border-[#23232D] bg-[#080808] p-4">
            <p className="break-all font-mono text-xs text-[#A855F7]">
              {revealedKey?.rawKey}
            </p>
          </div>

          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={copySecret}>
              {copiedSecret ? (
                <>
                  <Check className="h-4 w-4 text-[#34D399]" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  Copy Key
                </>
              )}
            </Button>
            <Button onClick={() => setRevealedKey(null)}>Done</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Project Confirmation */}
      <Dialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Project &ldquo;{deleting?.name}&rdquo;?</DialogTitle>
            <DialogDescription>
              This permanently removes the project, all generated license keys, bound
              HWIDs, and verification logs.
            </DialogDescription>
          </DialogHeader>

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={busy} onClick={handleDelete}>
              {busy ? 'Deleting...' : 'Delete Permanently'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
