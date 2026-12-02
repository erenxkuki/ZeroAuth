'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LayoutTemplate,
  Link2,
  Save,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { updateProjectKeySystemDoc } from '@/lib/firestore-data';
import { parseJsonSafely } from '@/lib/http';
import type {
  AntiBypassAnalyticsSnapshot,
  HostedScriptRecord,
  KeyCheckpointProvider,
  KeySystemConfig,
  KeySystemMode,
  ProjectRecord,
  RobloxGuiConfig,
} from '@/lib/plans';
import { cn } from '@/lib/utils';

interface KeySystemTabProps {
  projects: ProjectRecord[];
  scripts: HostedScriptRecord[];
  onRefresh: () => Promise<void>;
}

const ACCENT_SWATCHES = ['#8B5CF6', '#F59E0B', '#3B82F6', '#10B981', '#EC4899'];

const PROVIDERS: { id: KeyCheckpointProvider; label: string }[] = [
  { id: 'chained', label: 'Multi-Service Chain (ZeroAuth)' },
  { id: 'lootlabs', label: 'LootLabs (Anti-Bypass & Locker API)' },
  { id: 'linkvertise', label: 'Linkvertise (Dynamic + Hash Check)' },
  { id: 'workink', label: 'Work.ink (Token API)' },
  { id: 'turnstile', label: 'ZeroAuth Turnstile' },
  { id: 'custom', label: 'Custom Sponsor URL' },
];

const STEP_PROVIDERS: { id: KeyCheckpointProvider; label: string }[] = [
  { id: 'lootlabs', label: 'LootLabs' },
  { id: 'linkvertise', label: 'Linkvertise' },
  { id: 'workink', label: 'Work.ink' },
  { id: 'turnstile', label: 'ZeroAuth Turnstile' },
  { id: 'custom', label: 'Custom URL' },
];

const DEFAULT_CHAIN: KeyCheckpointProvider[] = [
  'lootlabs',
  'linkvertise',
  'workink',
  'turnstile',
];

export function KeySystemTab({ projects, scripts, onRefresh }: KeySystemTabProps) {
  const [selectedProjectId, setSelectedProjectId] = useState(projects[0]?.id || '');
  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || projects[0] || null,
    [projects, selectedProjectId]
  );

  const projectScripts = useMemo(
    () =>
      activeProject
        ? scripts.filter((s) => s.projectId === activeProject.id)
        : [],
    [scripts, activeProject]
  );

  const [ksConfig, setKsConfig] = useState<KeySystemConfig>(() => ({
    mode: activeProject?.keySystemConfig?.mode ?? 'checkpoints',
    checkpointCount: activeProject?.keySystemConfig?.checkpointCount ?? 2,
    provider: activeProject?.keySystemConfig?.provider ?? 'chained',
    providerChain:
      activeProject?.keySystemConfig?.providerChain ?? [...DEFAULT_CHAIN],
    checkpointUrl: activeProject?.keySystemConfig?.checkpointUrl ?? '',
    linkvertiseUserId: activeProject?.keySystemConfig?.linkvertiseUserId ?? '',
    linkvertiseAntiBypassToken:
      activeProject?.keySystemConfig?.linkvertiseAntiBypassToken ?? '',
    lootlabsApiToken: activeProject?.keySystemConfig?.lootlabsApiToken ?? '',
    workinkApiKey: activeProject?.keySystemConfig?.workinkApiKey ?? '',
    antiBypassWebhookUrl:
      activeProject?.keySystemConfig?.antiBypassWebhookUrl ?? '',
    lootlabsTasks: activeProject?.keySystemConfig?.lootlabsTasks ?? 3,
    lootlabsTheme: activeProject?.keySystemConfig?.lootlabsTheme ?? 1,
    keyDurationHours: activeProject?.keySystemConfig?.keyDurationHours ?? 24,
    antiBypassSeconds: activeProject?.keySystemConfig?.antiBypassSeconds ?? 15,
    requireTurnstile: activeProject?.keySystemConfig?.requireTurnstile ?? true,
    strictReferrerCheck:
      activeProject?.keySystemConfig?.strictReferrerCheck ?? false,
    oneKeyPerClickId: activeProject?.keySystemConfig?.oneKeyPerClickId ?? true,
  }));

  const [guiConfig, setGuiConfig] = useState<RobloxGuiConfig>(() => ({
    mode: activeProject?.robloxGuiConfig?.mode ?? 'builtin_ui',
    hubTitle:
      activeProject?.robloxGuiConfig?.hubTitle ??
      (activeProject?.name || 'ZeroAuth Hub'),
    subtitle:
      activeProject?.robloxGuiConfig?.subtitle ??
      'Complete verification to unlock script execution',
    accentColor: activeProject?.robloxGuiConfig?.accentColor ?? '#8B5CF6',
    discordInvite: activeProject?.robloxGuiConfig?.discordInvite ?? '',
    scriptId:
      activeProject?.robloxGuiConfig?.scriptId || projectScripts[0]?.id || '',
  }));

  const [saving, setSaving] = useState(false);
  const [showProviderSecrets, setShowProviderSecrets] = useState(false);
  const [copiedType, setCopiedType] = useState<'url' | 'gui' | null>(null);
  const [antiBypassStats, setAntiBypassStats] =
    useState<AntiBypassAnalyticsSnapshot | null>(null);
  const [testingLink, setTestingLink] = useState(false);
  const [testLinkResult, setTestLinkResult] = useState<{
    mode: string;
    provider: string;
    monetizedUrl: string;
    message: string;
  } | null>(null);

  const activeSlug = activeProject?.slug || '';

  useEffect(() => {
    if (!activeSlug) return;
    let mounted = true;
    const loadStats = async () => {
      try {
        const res = await fetch(
          `/api/v1/keysystem?slug=${encodeURIComponent(activeSlug)}`
        );
        if (!res.ok) return;
        const json = await parseJsonSafely<{
          ok?: boolean;
          stats?: AntiBypassAnalyticsSnapshot;
        }>(res);
        if (mounted && json?.ok && json.stats) {
          setAntiBypassStats(json.stats);
        }
      } catch {
        // Non-blocking telemetry load
      }
    };
    void loadStats();
    return () => {
      mounted = false;
    };
  }, [activeSlug]);

  const selectProject = (id: string) => {
    setSelectedProjectId(id);
    const next = projects.find((p) => p.id === id);
    if (!next) return;
    const nextScripts = scripts.filter((s) => s.projectId === id);
    setKsConfig({
      mode: next.keySystemConfig?.mode ?? 'checkpoints',
      checkpointCount: next.keySystemConfig?.checkpointCount ?? 2,
      provider: next.keySystemConfig?.provider ?? 'chained',
      providerChain: next.keySystemConfig?.providerChain ?? [...DEFAULT_CHAIN],
      checkpointUrl: next.keySystemConfig?.checkpointUrl ?? '',
      linkvertiseUserId: next.keySystemConfig?.linkvertiseUserId ?? '',
      linkvertiseAntiBypassToken:
        next.keySystemConfig?.linkvertiseAntiBypassToken ?? '',
      lootlabsApiToken: next.keySystemConfig?.lootlabsApiToken ?? '',
      workinkApiKey: next.keySystemConfig?.workinkApiKey ?? '',
      antiBypassWebhookUrl: next.keySystemConfig?.antiBypassWebhookUrl ?? '',
      lootlabsTasks: next.keySystemConfig?.lootlabsTasks ?? 3,
      lootlabsTheme: next.keySystemConfig?.lootlabsTheme ?? 1,
      keyDurationHours: next.keySystemConfig?.keyDurationHours ?? 24,
      antiBypassSeconds: next.keySystemConfig?.antiBypassSeconds ?? 15,
      requireTurnstile: next.keySystemConfig?.requireTurnstile ?? true,
      strictReferrerCheck: next.keySystemConfig?.strictReferrerCheck ?? false,
      oneKeyPerClickId: next.keySystemConfig?.oneKeyPerClickId ?? true,
    });
    setGuiConfig({
      mode: next.robloxGuiConfig?.mode ?? 'builtin_ui',
      hubTitle: next.robloxGuiConfig?.hubTitle ?? next.name,
      subtitle:
        next.robloxGuiConfig?.subtitle ??
        'Complete verification to unlock script execution',
      accentColor: next.robloxGuiConfig?.accentColor ?? '#8B5CF6',
      discordInvite: next.robloxGuiConfig?.discordInvite ?? '',
      scriptId: next.robloxGuiConfig?.scriptId || nextScripts[0]?.id || '',
    });
    setTestLinkResult(null);
  };

  if (!activeProject) {
    return (
      <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-12 text-center">
        <p className="text-sm font-medium text-white">No projects configured</p>
        <p className="mt-1 text-xs text-[#92929D]">
          Create a project first to set up monetized key checkpoints, anti-bypass
          shields, and Roblox Key GUI templates.
        </p>
      </div>
    );
  }

  const publicKeyPortalPath = `/get-key/${activeProject.slug}`;
  const publicKeyPortalFull = `https://key.zeroauth.qd.je/${activeProject.slug}`;
  const targetScriptId =
    guiConfig.scriptId || projectScripts[0]?.id || 'scr_YOUR_SCRIPT_ID';

  const usesLootLabs =
    ksConfig.provider === 'lootlabs' ||
    (ksConfig.provider === 'chained' &&
      (ksConfig.providerChain || DEFAULT_CHAIN)
        .slice(0, ksConfig.checkpointCount)
        .includes('lootlabs'));

  const usesLinkvertise =
    ksConfig.provider === 'linkvertise' ||
    (ksConfig.provider === 'chained' &&
      (ksConfig.providerChain || DEFAULT_CHAIN)
        .slice(0, ksConfig.checkpointCount)
        .includes('linkvertise'));

  const usesWorkink =
    ksConfig.provider === 'workink' ||
    (ksConfig.provider === 'chained' &&
      (ksConfig.providerChain || DEFAULT_CHAIN)
        .slice(0, ksConfig.checkpointCount)
        .includes('workink'));

  const generatedGuiLuau = `-- ZeroAuth Roblox Loader (${guiConfig.hubTitle})
local Players = game:GetService("Players")
local HttpService = game:GetService("HttpService")
local req = request or http_request or (syn and syn.request) or (fluxus and fluxus.request)
assert(req, "ZeroAuth: Executor HTTP request function missing")

local KEY_PORTAL = "${publicKeyPortalFull}"
local SCRIPT_URL = "https://api.zeroauth.qd.je/api/v1/scripts/${targetScriptId}?format=raw"
local API_KEY = "YOUR_ZA_LIVE_KEY"
local HWID = game:GetService("RbxAnalyticsService"):GetClientId()

local function runPayload(key)
  local res = req({
    Url = SCRIPT_URL,
    Method = "POST",
    Headers = { ["Content-Type"] = "application/json", ["X-ZeroAuth-Client"] = "zeroauth-roblox/1.0" },
    Body = HttpService:JSONEncode({ apiKey = API_KEY, licenseKey = key, hwid = HWID, raw = true })
  })
  return loadstring(res.Body)()
end

${
  ksConfig.mode === 'keyless' || guiConfig.mode === 'keyless_silent'
    ? `runPayload("") -- Keyless / Silent execution`
    : `-- ZeroAuth Built-In ScreenGui (${guiConfig.accentColor})
local gui = Instance.new("ScreenGui", Players.LocalPlayer:WaitForChild("PlayerGui"))
gui.Name = "ZeroAuthKeyUI"
local frame = Instance.new("Frame", gui)
frame.Size = UDim2.fromOffset(360, 210)
frame.Position = UDim2.new(0.5, -180, 0.5, -105)
frame.BackgroundColor3 = Color3.fromRGB(16, 16, 20)
local title = Instance.new("TextLabel", frame)
title.Size = UDim2.new(1, -24, 0, 32)
title.Position = UDim2.fromOffset(12, 10)
title.Text = "${guiConfig.hubTitle}"
title.TextColor3 = Color3.new(1, 1, 1)
title.BackgroundTransparency = 1
local box = Instance.new("TextBox", frame)
box.Size = UDim2.new(1, -24, 0, 36)
box.Position = UDim2.fromOffset(12, 58)
box.PlaceholderText = "Paste 24h key from " .. KEY_PORTAL
local getBtn = Instance.new("TextButton", frame)
getBtn.Size = UDim2.new(0.46, 0, 0, 36)
getBtn.Position = UDim2.fromOffset(12, 112)
getBtn.Text = "Get Key"
getBtn.MouseButton1Click:Connect(function() if setclipboard then setclipboard(KEY_PORTAL) end end)
local verifyBtn = Instance.new("TextButton", frame)
verifyBtn.Size = UDim2.new(0.46, 0, 0, 36)
verifyBtn.Position = UDim2.new(0.54, -12, 0, 112)
verifyBtn.Text = "Verify Key"
verifyBtn.MouseButton1Click:Connect(function()
  gui:Destroy()
  runPayload(box.Text)
end)`
}`;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProjectKeySystemDoc(activeProject.id, {
        keySystemConfig: ksConfig,
        robloxGuiConfig: guiConfig,
      });
      toast.success('Key system, anti-bypass rules & Roblox UI saved.');
      await onRefresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to save key system settings.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTestMonetizedLink = async () => {
    setTestingLink(true);
    setTestLinkResult(null);
    try {
      const res = await fetch('/api/v1/keysystem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_checkpoint_link',
          slug: activeProject.slug,
          step: 1,
        }),
      });
      const json = await parseJsonSafely<{
        ok?: boolean;
        mode?: string;
        provider?: string;
        monetizedUrl?: string;
        message?: string;
      }>(res);
      if (!res.ok || !json?.ok || !json.monetizedUrl) {
        toast.error(json?.message || 'Unable to generate monetized checkpoint URL.');
        return;
      }
      setTestLinkResult({
        mode: json.mode || 'internal_signed_gate',
        provider: json.provider || ksConfig.provider,
        monetizedUrl: json.monetizedUrl,
        message: json.message || 'Signed checkpoint URL generated.',
      });
      toast.success('Signed anti-bypass checkpoint URL generated.');
    } catch {
      toast.error('Failed to test checkpoint generator.');
    } finally {
      setTestingLink(false);
    }
  };

  const handleCopy = async (kind: 'url' | 'gui', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(kind);
      toast.success(kind === 'url' ? 'Get-Key URL copied.' : 'Roblox GUI loader copied.');
      setTimeout(() => setCopiedType(null), 1600);
    } catch {
      toast.error('Clipboard unavailable.');
    }
  };

  const updateChainStep = (index: number, prov: KeyCheckpointProvider) => {
    setKsConfig((prev) => {
      const next = [...(prev.providerChain || DEFAULT_CHAIN)];
      while (next.length < 4) {
        next.push(DEFAULT_CHAIN[next.length] || 'lootlabs');
      }
      next[index] = prov;
      return { ...prev, providerChain: next.slice(0, 4) };
    });
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-white">
            Key System, Anti-Bypass &amp; Roblox GUI Studio
          </h2>
          <p className="text-xs text-[#92929D]">
            Chain LootLabs, Linkvertise, and Work.ink checkpoints with HMAC-signed
            callbacks, referrer verification, and 24-hour key locks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          {projects.length > 1 && (
            <select
              value={activeProject.id}
              onChange={(e) => selectProject(e.target.value)}
              className="h-9 flex-1 sm:flex-none rounded-lg border border-[#23232D] bg-[#15151B] px-3 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          <Link
            href={publicKeyPortalPath}
            target="_blank"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#23232D] bg-[#101014] px-3 text-xs font-medium text-white hover:bg-[#1C1C24] whitespace-nowrap"
          >
            <span>Open Get-Key Portal</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <form onSubmit={handleSave} className="grid gap-6 lg:grid-cols-12">
        {/* Left: Checkpoint, Multi-Service & Anti-Bypass Config */}
        <div className="min-w-0 space-y-5 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#23232D] pb-4">
            <div className="flex items-center gap-2 min-w-0">
              <KeyRound className="h-4 w-4 shrink-0 text-[#8B5CF6]" />
              <h3 className="text-sm font-semibold text-white">
                Checkpoints &amp; Multi-Service Monetization
              </h3>
            </div>
            <span className="font-mono text-xs text-[#92929D] truncate max-w-full">
              {publicKeyPortalPath}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-[#23232D] bg-[#080808] px-3.5 sm:px-4 py-2.5">
            <p className="min-w-0 flex-1 truncate font-mono text-xs text-[#D4D4DC]">
              {publicKeyPortalFull}
            </p>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="shrink-0"
              onClick={() => void handleCopy('url', publicKeyPortalFull)}
            >
              {copiedType === 'url' ? (
                <Check className="h-3.5 w-3.5 text-[#34D399]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copy Link
            </Button>
          </div>

          {/* Access Mode */}
          <div>
            <label className="mb-2 block text-xs font-medium text-[#D4D4DC]">
              Access Gate Mode
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(
                [
                  { id: 'checkpoints', label: 'Key Checkpoints' },
                  { id: 'paid_only', label: 'Paid Keys Only' },
                  { id: 'keyless', label: 'Keyless Free' },
                ] as { id: KeySystemMode; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setKsConfig((prev) => ({ ...prev, mode: m.id }))}
                  className={cn(
                    'h-9 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap px-3',
                    ksConfig.mode === m.id
                      ? 'border-[#8B5CF6] bg-[#8B5CF6]/15 text-white'
                      : 'border-[#23232D] bg-[#080808] text-[#92929D] hover:text-white'
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {ksConfig.mode === 'checkpoints' && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                    Monetization Provider
                  </label>
                  <select
                    value={ksConfig.provider}
                    onChange={(e) =>
                      setKsConfig((prev) => ({
                        ...prev,
                        provider: e.target.value as KeyCheckpointProvider,
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-[#23232D] bg-[#080808] px-3 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                  >
                    {PROVIDERS.map((prov) => (
                      <option key={prov.id} value={prov.id}>
                        {prov.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                    Checkpoints (1–4)
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={4}
                    value={ksConfig.checkpointCount}
                    onChange={(e) =>
                      setKsConfig((prev) => ({
                        ...prev,
                        checkpointCount: Math.max(
                          1,
                          Math.min(4, Number(e.target.value) || 1)
                        ),
                      }))
                    }
                  />
                </div>
              </div>

              {ksConfig.provider === 'chained' && (
                <div className="rounded-lg border border-[#23232D] bg-[#080808] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-white">
                      ZeroAuth Per-Checkpoint Provider Chain
                    </span>
                    <span className="font-mono text-[11px] text-[#92929D]">
                      {ksConfig.checkpointCount} stages
                    </span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {Array.from({ length: ksConfig.checkpointCount }).map((_, idx) => {
                      const val =
                        (ksConfig.providerChain || DEFAULT_CHAIN)[idx] || 'lootlabs';
                      return (
                        <div key={idx}>
                          <label className="mb-1 block text-[11px] text-[#92929D]">
                            Step {idx + 1}
                          </label>
                          <select
                            value={val}
                            onChange={(e) =>
                              updateChainStep(
                                idx,
                                e.target.value as KeyCheckpointProvider
                              )
                            }
                            className="h-9 w-full rounded-lg border border-[#23232D] bg-[#101014] px-2.5 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                          >
                            {STEP_PROVIDERS.map((sp) => (
                              <option key={sp.id} value={sp.id}>
                                {sp.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Base Shortlink / Destination URL (LootLabs, Work.ink, or Custom)
                </label>
                <Input
                  placeholder="https://loot-link.com/s?qo0f or https://work.ink/..."
                  value={ksConfig.checkpointUrl}
                  onChange={(e) =>
                    setKsConfig((prev) => ({ ...prev, checkpointUrl: e.target.value }))
                  }
                />
                <p className="mt-1 text-[11px] text-[#92929D]">
                  Enter your own LootLabs, Linkvertise, or Work.ink credentials below for this
                  project. ZeroAuth uses your tokens dynamically per checkpoint and never exposes
                  them on public <code className="text-[#D4D4DC]">key.zeroauth.qd.je</code> pages.
                </p>
              </div>

              {(usesLinkvertise || usesLootLabs) && (
                <div className="grid gap-4 sm:grid-cols-3">
                  {usesLinkvertise && (
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                        Linkvertise User ID
                      </label>
                      <Input
                        placeholder="e.g. 1122334"
                        value={ksConfig.linkvertiseUserId || ''}
                        onChange={(e) =>
                          setKsConfig((prev) => ({
                            ...prev,
                            linkvertiseUserId: e.target.value.replace(/[^0-9]/g, ''),
                          }))
                        }
                      />
                    </div>
                  )}

                  {usesLootLabs && (
                    <>
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                          LootLabs Tasks (1–5)
                        </label>
                        <Input
                          type="number"
                          min={1}
                          max={5}
                          value={ksConfig.lootlabsTasks ?? 3}
                          onChange={(e) =>
                            setKsConfig((prev) => ({
                              ...prev,
                              lootlabsTasks: Math.max(
                                1,
                                Math.min(5, Number(e.target.value) || 3)
                              ),
                            }))
                          }
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                          LootLabs Theme (1–5)
                        </label>
                        <Input
                          type="number"
                          min={1}
                          max={5}
                          value={ksConfig.lootlabsTheme ?? 1}
                          onChange={(e) =>
                            setKsConfig((prev) => ({
                              ...prev,
                              lootlabsTheme: Math.max(
                                1,
                                Math.min(5, Number(e.target.value) || 1)
                              ),
                            }))
                          }
                        />
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Per-Project Monetization API Credentials */}
              <div className="rounded-lg border border-[#23232D] bg-[#080808] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-white">
                      Your Monetization Provider API Credentials
                    </p>
                    <p className="text-[11px] text-[#92929D]">
                      Configured per project by you — stored privately for server-side validation.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowProviderSecrets((prev) => !prev)}
                    className="inline-flex items-center gap-1 rounded-md border border-[#23232D] bg-[#101014] px-2.5 py-1 text-[11px] text-[#D4D4DC] hover:text-white cursor-pointer"
                  >
                    {showProviderSecrets ? (
                      <>
                        <EyeOff className="h-3 w-3" />
                        <span>Hide</span>
                      </>
                    ) : (
                      <>
                        <Eye className="h-3 w-3" />
                        <span>Show</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {usesLootLabs && (
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#D4D4DC]">
                        LootLabs API Token
                      </label>
                      <Input
                        type={showProviderSecrets ? 'text' : 'password'}
                        autoComplete="off"
                        placeholder="Your LootLabs publisher API token"
                        value={ksConfig.lootlabsApiToken || ''}
                        onChange={(e) =>
                          setKsConfig((prev) => ({
                            ...prev,
                            lootlabsApiToken: e.target.value,
                          }))
                        }
                        className="font-mono text-xs"
                      />
                    </div>
                  )}

                  {usesLinkvertise && (
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#D4D4DC]">
                        Linkvertise Anti-Bypass Token
                      </label>
                      <Input
                        type={showProviderSecrets ? 'text' : 'password'}
                        autoComplete="off"
                        placeholder="Your Linkvertise anti-bypassing token"
                        value={ksConfig.linkvertiseAntiBypassToken || ''}
                        onChange={(e) =>
                          setKsConfig((prev) => ({
                            ...prev,
                            linkvertiseAntiBypassToken: e.target.value,
                          }))
                        }
                        className="font-mono text-xs"
                      />
                    </div>
                  )}

                  {usesWorkink && (
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#D4D4DC]">
                        Work.ink API Key
                      </label>
                      <Input
                        type={showProviderSecrets ? 'text' : 'password'}
                        autoComplete="off"
                        placeholder="Your Work.ink API key"
                        value={ksConfig.workinkApiKey || ''}
                        onChange={(e) =>
                          setKsConfig((prev) => ({
                            ...prev,
                            workinkApiKey: e.target.value,
                          }))
                        }
                        className="font-mono text-xs"
                      />
                    </div>
                  )}

                  <div className={!usesLootLabs && !usesLinkvertise && !usesWorkink ? 'sm:col-span-2' : ''}>
                    <label className="mb-1 block text-[11px] font-medium text-[#D4D4DC]">
                      Anti-Bypass Discord Webhook (Optional)
                    </label>
                    <Input
                      type={showProviderSecrets ? 'text' : 'password'}
                      autoComplete="off"
                      placeholder="https://discord.com/api/webhooks/..."
                      value={ksConfig.antiBypassWebhookUrl || ''}
                      onChange={(e) =>
                        setKsConfig((prev) => ({
                          ...prev,
                          antiBypassWebhookUrl: e.target.value,
                        }))
                      }
                      className="font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                    Issued Key Duration (Hours)
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={720}
                    value={ksConfig.keyDurationHours}
                    onChange={(e) =>
                      setKsConfig((prev) => ({
                        ...prev,
                        keyDurationHours: Math.max(
                          1,
                          Math.min(720, Number(e.target.value) || 24)
                        ),
                      }))
                    }
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                    Min Anti-Bypass Wait (Seconds)
                  </label>
                  <Input
                    type="number"
                    min={3}
                    max={120}
                    value={ksConfig.antiBypassSeconds}
                    onChange={(e) =>
                      setKsConfig((prev) => ({
                        ...prev,
                        antiBypassSeconds: Math.max(
                          3,
                          Math.min(120, Number(e.target.value) || 15)
                        ),
                      }))
                    }
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-3 rounded-lg border border-[#23232D] bg-[#080808] px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-white">
                      Strict Ad-Network Referrer Verification
                    </p>
                    <p className="text-[11px] text-[#92929D]">
                      Block callbacks whose HTTP Referer does not match LootLabs,
                      Linkvertise, or Work.ink
                    </p>
                  </div>
                  <Switch
                    className="shrink-0"
                    checked={Boolean(ksConfig.strictReferrerCheck)}
                    onCheckedChange={(v) =>
                      setKsConfig((prev) => ({ ...prev, strictReferrerCheck: v }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-3 rounded-lg border border-[#23232D] bg-[#080808] px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-white">
                      One Key Per Click ID / Anti-Refresh Abuse
                    </p>
                    <p className="text-[11px] text-[#92929D]">
                      Reject duplicate callback replays and unreplaced template tags
                      like &#123;CLICK_ID&#125;
                    </p>
                  </div>
                  <Switch
                    className="shrink-0"
                    checked={ksConfig.oneKeyPerClickId !== false}
                    onCheckedChange={(v) =>
                      setKsConfig((prev) => ({ ...prev, oneKeyPerClickId: v }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-3 rounded-lg border border-[#23232D] bg-[#080808] px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-white">
                      Enforce Turnstile Challenge Before Key Mint
                    </p>
                    <p className="text-[11px] text-[#92929D]">
                      Verify human completion on final step before issuing 24h key
                    </p>
                  </div>
                  <Switch
                    className="shrink-0"
                    checked={ksConfig.requireTurnstile}
                    onCheckedChange={(v) =>
                      setKsConfig((prev) => ({ ...prev, requireTurnstile: v }))
                    }
                  />
                </div>
              </div>
            </>
          )}

          {/* In-Game Roblox GUI Settings */}
          <div className="border-t border-[#23232D] pt-5 space-y-4">
            <div className="flex items-center gap-2">
              <LayoutTemplate className="h-4 w-4 text-[#8B5CF6]" />
              <h3 className="text-sm font-semibold text-white">
                In-Game Roblox Executor GUI
              </h3>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Hub Window Title
                </label>
                <Input
                  maxLength={48}
                  value={guiConfig.hubTitle}
                  onChange={(e) =>
                    setGuiConfig((prev) => ({ ...prev, hubTitle: e.target.value }))
                  }
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Target Hosted Script
                </label>
                <select
                  value={guiConfig.scriptId}
                  onChange={(e) =>
                    setGuiConfig((prev) => ({ ...prev, scriptId: e.target.value }))
                  }
                  className="h-10 w-full rounded-lg border border-[#23232D] bg-[#080808] px-3 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                >
                  {projectScripts.length === 0 ? (
                    <option value="">Create a script in Script Hosting first</option>
                  ) : (
                    projectScripts.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.version})
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                Prompt Subtitle
              </label>
              <Input
                maxLength={80}
                value={guiConfig.subtitle}
                onChange={(e) =>
                  setGuiConfig((prev) => ({ ...prev, subtitle: e.target.value }))
                }
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Accent Color
                </label>
                <div className="flex items-center gap-2">
                  {ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Select color ${hex}`}
                      onClick={() =>
                        setGuiConfig((prev) => ({ ...prev, accentColor: hex }))
                      }
                      className={cn(
                        'h-7 w-7 rounded-md border transition-transform cursor-pointer',
                        guiConfig.accentColor === hex
                          ? 'scale-110 border-white'
                          : 'border-[#23232D]'
                      )}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
                  Discord Invite URL
                </label>
                <Input
                  placeholder="https://discord.gg/yourhub"
                  value={guiConfig.discordInvite}
                  onChange={(e) =>
                    setGuiConfig((prev) => ({ ...prev, discordInvite: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-[#23232D] bg-[#080808] px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-white">
                  Show Built-In Roblox Key UI
                </p>
                <p className="text-[11px] text-[#92929D]">
                  Toggle off to run headless / keyless directly inside Roblox
                </p>
              </div>
              <Switch
                className="shrink-0"
                checked={guiConfig.mode === 'builtin_ui'}
                onCheckedChange={(checked) =>
                  setGuiConfig((prev) => ({
                    ...prev,
                    mode: checked ? 'builtin_ui' : 'keyless_silent',
                  }))
                }
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={testingLink}
              onClick={() => void handleTestMonetizedLink()}
            >
              <Link2 className="h-4 w-4" />
              {testingLink ? 'Generating...' : 'Generate Checkpoint Link'}
            </Button>

            <Button type="submit" disabled={saving}>
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Key System & UI'}
            </Button>
          </div>

          {testLinkResult && (
            <div className="rounded-lg border border-[#23232D] bg-[#080808] p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[#D4D4DC]">
                <span className="font-semibold text-white">
                  Signed Link ({testLinkResult.provider})
                </span>
                <span className="font-mono text-[11px] text-[#8B5CF6]">
                  {testLinkResult.mode}
                </span>
              </div>
              <p className="text-[11px] text-[#92929D]">{testLinkResult.message}</p>
              <p className="break-all font-mono text-[11px] text-[#34D399]">
                {testLinkResult.monetizedUrl}
              </p>
            </div>
          )}
        </div>

        {/* Right: Anti-Bypass Shield Telemetry + Roblox GUI Config Summary + Luau Loader Output */}
        <div className="min-w-0 space-y-5 lg:col-span-5">
          {/* Anti-Bypass Telemetry */}
          <div className="min-w-0 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldAlert className="h-4 w-4 shrink-0 text-[#8B5CF6]" />
                <h3 className="text-sm font-semibold text-white">
                  Anti-Bypass Shield Telemetry
                </h3>
              </div>
              <span className="font-mono text-[11px] text-[#92929D]">Live Edge</span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-[#23232D] bg-[#080808] p-3">
                <p className="text-[11px] text-[#92929D]">Initial Requests</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                  {antiBypassStats?.initialRequests ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-[#23232D] bg-[#080808] p-3">
                <p className="text-[11px] text-[#92929D]">Steps Verified</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#34D399]">
                  {antiBypassStats?.completedSteps ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-[#23232D] bg-[#080808] p-3">
                <p className="text-[11px] text-[#92929D]">Bypasses Blocked</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#F87171]">
                  {antiBypassStats?.bypassBlocked ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-[#23232D] bg-[#080808] p-3">
                <p className="text-[11px] text-[#92929D]">24h Keys Minted</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                  {antiBypassStats?.keysIssued ?? 0}
                </p>
              </div>
            </div>

            {antiBypassStats && antiBypassStats.recentBlocked.length > 0 && (
              <div className="mt-4 space-y-1.5 border-t border-[#23232D] pt-3">
                <p className="text-[11px] font-medium text-[#92929D]">
                  Latest Blocked Bypass Attempts
                </p>
                {antiBypassStats.recentBlocked.slice(0, 3).map((evt, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between text-[11px] font-mono text-[#D4D4DC]"
                  >
                    <span className="text-[#F87171]">{evt.reasonCode}</span>
                    <span className="text-[#92929D]">
                      {evt.provider} · {evt.ipHashPreview || 'edge'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="min-w-0 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">
                Roblox GUI Configuration
              </h3>
              <span className="text-xs text-[#92929D]">
                {guiConfig.mode === 'builtin_ui' ? 'ScreenGui' : 'Silent Loader'}
              </span>
            </div>

            <div className="mt-4 rounded-xl border border-[#23232D] bg-[#080808] p-4 sm:p-5">
              {guiConfig.mode === 'keyless_silent' || ksConfig.mode === 'keyless' ? (
                <div className="py-6 text-center">
                  <ShieldCheck
                    className="mx-auto h-7 w-7"
                    style={{ color: guiConfig.accentColor }}
                  />
                  <p className="mt-3 text-sm font-semibold text-white">
                    {guiConfig.hubTitle} · Keyless Execution
                  </p>
                  <p className="mt-1 text-xs text-[#92929D]">
                    Script executes immediately on injection with ZeroAuth Anti-Fetch
                    active.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div
                    className="h-1 w-full rounded-full"
                    style={{ backgroundColor: guiConfig.accentColor }}
                  />
                  <div>
                    <p className="text-sm font-bold text-white">
                      {guiConfig.hubTitle}
                    </p>
                    <p className="text-[11px] text-[#92929D]">
                      {guiConfig.subtitle}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#23232D] pt-3 text-[11px] text-[#92929D]">
                    <span>Checkpoints: {ksConfig.checkpointCount}</span>
                    <span>Duration: {ksConfig.keyDurationHours}h</span>
                    <span className="font-mono text-[#D4D4DC]">
                      {ksConfig.requireTurnstile ? 'Turnstile On' : 'Turnstile Off'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="min-w-0 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">
                Roblox GUI Loader Code
              </h3>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => void handleCopy('gui', generatedGuiLuau)}
              >
                {copiedType === 'gui' ? (
                  <Check className="h-3.5 w-3.5 text-[#34D399]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                Copy Luau
              </Button>
            </div>
            <pre className="mt-3 max-h-64 w-full max-w-full overflow-x-auto rounded-lg border border-[#23232D] bg-[#080808] p-3.5 text-[11px] leading-relaxed text-[#D4D4DC]">
              <code>{generatedGuiLuau}</code>
            </pre>
          </div>
        </div>
      </form>
    </div>
  );
}
