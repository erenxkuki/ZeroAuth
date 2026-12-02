'use client';

import React, { useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { SubdomainLink } from '@/components/subdomain-link';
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
  createScriptReleaseDoc,
  deleteScriptReleaseDoc,
  rotateDeployTokenDoc,
  rotateProjectApiKeyDoc,
  toggleScriptReleaseActiveDoc,
  updateAllowedDeployIpsDoc,
  updateProjectDiscordBotDoc,
  updateRuntimeVarsDoc,
} from '@/lib/firestore-data';
import {
  ZEROAUTH_DISCORD_BOT_INVITE_URL,
  type DiscordBotProjectConfig,
  type ProjectRecord,
  type ScriptReleaseRecord,
} from '@/lib/plans';

interface DeployTabProps {
  uid: string;
  projects: ProjectRecord[];
  releases: ScriptReleaseRecord[];
  onRefresh: () => Promise<void>;
}

function DeployProjectPanel({
  uid,
  project,
  projectReleases,
  onRefresh,
}: {
  uid: string;
  project: ProjectRecord;
  projectReleases: ScriptReleaseRecord[];
  onRefresh: () => Promise<void>;
}) {
  const [allowedIpsText, setAllowedIpsText] = useState(
    (project.allowedDeployIps || []).join(', ')
  );
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);
  const [copiedYaml, setCopiedYaml] = useState(false);

  const [revealedBotApiKey, setRevealedBotApiKey] = useState<string | null>(null);
  const [copiedBotApiKey, setCopiedBotApiKey] = useState(false);
  const [rotatingBotKey, setRotatingBotKey] = useState(false);

  // Per-project Discord Bot server & owner-only config
  const [botConfig, setBotConfig] = useState<DiscordBotProjectConfig>(() => ({
    guildId: project.discordBotConfig?.guildId ?? '',
    ownerDiscordUserId: project.discordBotConfig?.ownerDiscordUserId ?? '',
    buyerRoleId: project.discordBotConfig?.buyerRoleId ?? '',
    panelChannelId: project.discordBotConfig?.panelChannelId ?? '',
    allowMemberSelfService:
      project.discordBotConfig?.allowMemberSelfService ?? true,
  }));
  const [savingBotConfig, setSavingBotConfig] = useState(false);

  // Runtime vars
  const [varsList, setVarsList] = useState<{ k: string; v: string }[]>(() => {
    const entries = Object.entries(project.runtimeVars || {});
    return entries.length
      ? entries.map(([k, v]) => ({ k, v }))
      : [{ k: 'CHANNEL', v: 'stable' }];
  });

  // Publish release dialog
  const [publishOpen, setPublishOpen] = useState(false);
  const [relVersion, setRelVersion] = useState('v1.0.0');
  const [relChangelog, setRelChangelog] = useState('');
  const [relScript, setRelScript] = useState(
    `-- ZeroAuth Protected Release\nlocal env = ...\nprint("ZeroAuth verified release active.")`
  );
  const [relActive, setRelActive] = useState(true);
  const [busy, setBusy] = useState(false);

  const parsedIps = allowedIpsText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const handleRotateDeployToken = async () => {
    setBusy(true);
    try {
      const { rawDeployToken } = await rotateDeployTokenDoc(project.id, parsedIps);
      setRevealedToken(rawDeployToken);
      toast.success('Deploy token generated.');
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to rotate deploy token.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateBotApiKey = async () => {
    setRotatingBotKey(true);
    try {
      const { rawApiKey } = await rotateProjectApiKeyDoc(project.id);
      setRevealedBotApiKey(rawApiKey);
      toast.success('ZEROAUTH_API_KEY generated. Save it now — shown once.');
      await onRefresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to generate ZEROAUTH_API_KEY.'
      );
    } finally {
      setRotatingBotKey(false);
    }
  };

  const handleSaveIps = async () => {
    setBusy(true);
    try {
      await updateAllowedDeployIpsDoc(project.id, parsedIps);
      toast.success('Allowed CI runner IPs saved.');
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update deploy IPs.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveVars = async () => {
    setBusy(true);
    try {
      const record: Record<string, string> = {};
      for (const pair of varsList) {
        if (pair.k.trim()) {
          record[pair.k.trim()] = pair.v;
        }
      }
      await updateRuntimeVarsDoc(project.id, record);
      toast.success('Runtime variables updated.');
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save runtime vars.');
    } finally {
      setBusy(false);
    }
  };

  const handlePublishRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const prevActiveIds = projectReleases
        .filter((r) => r.isActive)
        .map((r) => r.id);
      await createScriptReleaseDoc(
        uid,
        project.id,
        {
          version: relVersion,
          changelog: relChangelog,
          scriptContent: relScript,
          isActive: relActive,
          deploySource: 'console',
        },
        prevActiveIds
      );
      setPublishOpen(false);
      toast.success(`Published release ${relVersion}.`);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to publish release.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBotConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const guildId = botConfig.guildId.trim();
    const ownerDiscordUserId = botConfig.ownerDiscordUserId.trim();
    if (guildId && !/^[0-9]{17,21}$/.test(guildId)) {
      toast.error('Discord Server (Guild) ID must be a 17-21 digit numeric ID.');
      return;
    }
    if (ownerDiscordUserId && !/^[0-9]{17,21}$/.test(ownerDiscordUserId)) {
      toast.error('Server Owner Discord User ID must be a 17-21 digit numeric ID.');
      return;
    }
    setSavingBotConfig(true);
    try {
      await updateProjectDiscordBotDoc(project.id, {
        guildId,
        ownerDiscordUserId,
        buyerRoleId: (botConfig.buyerRoleId || '').trim(),
        panelChannelId: (botConfig.panelChannelId || '').trim(),
        allowMemberSelfService: botConfig.allowMemberSelfService,
      });
      toast.success('Discord bot server configuration saved.');
      await onRefresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to save Discord bot configuration.'
      );
    } finally {
      setSavingBotConfig(false);
    }
  };

  const origin = React.useSyncExternalStore(
    () => () => {},
    () =>
      window.location.hostname.endsWith('zeroauth.qd.je')
        ? 'https://api.zeroauth.qd.je'
        : window.location.origin,
    () => 'https://api.zeroauth.qd.je'
  );

  const ghaYaml = `name: Deploy ZeroAuth Release
on:
  push:
    tags: ["v*"]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Push script to ZeroAuth
        run: |
          curl -X POST ${origin}/api/v1/deploy \\
            -H "Authorization: Bearer \${{ secrets.ZEROAUTH_DEPLOY_TOKEN }}" \\
            -H "Content-Type: application/json" \\
            -d "$(jq -n --arg pid "${project.id}" --arg ver "\${{ github.ref_name }}" --rawfile src ./dist/loader.lua '{projectId: $pid, version: $ver, scriptContent: $src}')"`;

  return (
    <div className="space-y-6 min-w-0">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Deploy Token & IP Allowlist */}
        <div className="min-w-0 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6 lg:col-span-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23232D] pb-4">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white">CI/CD Deploy Token</h2>
              <p className="mt-0.5 text-xs text-[#92929D]">
                Scoped bearer credential for GitHub Actions release pushes.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void handleRotateDeployToken()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {project.deployTokenPrefix ? 'Rotate Token' : 'Generate Token'}
            </Button>
          </div>

          <div className="rounded-lg border border-[#23232D] bg-[#080808] px-4 py-3 text-xs">
            <span className="text-[#92929D]">Active Prefix: </span>
            <span className="font-mono text-white">
              {project.deployTokenPrefix
                ? `${project.deployTokenPrefix}...`
                : 'Not configured'}
            </span>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#92929D]">
              Allowed CI Runner IPs (comma-separated, optional)
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                value={allowedIpsText}
                onChange={(e) => setAllowedIpsText(e.target.value)}
                placeholder="198.51.100.10, 203.0.113.5"
                className="font-mono text-xs min-w-0"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="shrink-0"
                disabled={busy}
                onClick={() => void handleSaveIps()}
              >
                Save IPs
              </Button>
            </div>
          </div>

          <div className="rounded-lg border border-[#23232D] bg-[#080808] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#23232D] bg-[#101014] px-4 py-2">
              <span className="font-mono text-xs text-[#92929D]">
                .github/workflows/zeroauth.yml
              </span>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(ghaYaml).catch(() => {});
                  setCopiedYaml(true);
                  setTimeout(() => setCopiedYaml(false), 1500);
                }}
                className="inline-flex items-center gap-1 text-xs text-[#92929D] hover:text-white cursor-pointer"
              >
                {copiedYaml ? <Check className="h-3.5 w-3.5 text-[#34D399]" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedYaml ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="w-full max-w-full overflow-x-auto p-3 text-xs leading-relaxed text-[#D4D4DC]">
              <code>{ghaYaml}</code>
            </pre>
          </div>
        </div>

        {/* Runtime Variables */}
        <div className="min-w-0 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6 lg:col-span-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23232D] pb-4">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white">Runtime Variables</h2>
              <p className="mt-0.5 text-xs text-[#92929D]">
                Injected securely into authenticated loader &amp; hosted script payloads.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setVarsList((prev) => [...prev, { k: '', v: '' }])}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Var
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => void handleSaveVars()}
              >
                <Save className="h-3.5 w-3.5" />
                Save Vars
              </Button>
            </div>
          </div>

          <div className="space-y-2.5">
            {varsList.map((pair, idx) => (
              <div key={idx} className="flex items-center gap-2 min-w-0">
                <Input
                  value={pair.k}
                  onChange={(e) => {
                    const next = [...varsList];
                    next[idx] = { ...next[idx], k: e.target.value };
                    setVarsList(next);
                  }}
                  placeholder="KEY_NAME"
                  className="font-mono text-xs min-w-0 flex-1"
                />
                <Input
                  value={pair.v}
                  onChange={(e) => {
                    const next = [...varsList];
                    next[idx] = { ...next[idx], v: e.target.value };
                    setVarsList(next);
                  }}
                  placeholder="value"
                  className="font-mono text-xs min-w-0 flex-1"
                />
                <button
                  type="button"
                  aria-label="Remove variable"
                  onClick={() =>
                    setVarsList((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="shrink-0 rounded-lg border border-[#23232D] p-2.5 text-[#92929D] hover:text-[#F87171] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Script Releases */}
      <div className="min-w-0 overflow-hidden rounded-xl border border-[#23232D] bg-[#15151B]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23232D] px-4 py-4 sm:px-6">
          <div>
            <h2 className="text-sm font-semibold text-white">Loader Releases</h2>
            <p className="mt-0.5 text-xs text-[#92929D]">
              Versioned loader payloads served via POST /api/v1/loader.
            </p>
          </div>
          <Button type="button" size="sm" onClick={() => setPublishOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Publish Release
          </Button>
        </div>

        {projectReleases.length === 0 ? (
          <div className="px-4 py-10 sm:px-6 text-center text-sm text-[#92929D]">
            No loader releases deployed yet for {project.name}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#23232D] text-[#92929D] whitespace-nowrap">
                  <th className="px-4 sm:px-6 py-3 font-medium">Version</th>
                  <th className="px-4 sm:px-6 py-3 font-medium">Source</th>
                  <th className="px-4 sm:px-6 py-3 font-medium">SHA-256 Checksum</th>
                  <th className="px-4 sm:px-6 py-3 font-medium">Status</th>
                  <th className="px-4 sm:px-6 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#23232D] text-[#D4D4DC]">
                {projectReleases.map((rel) => (
                  <tr key={rel.id} className="hover:bg-[#1A1A22] whitespace-nowrap">
                    <td className="px-4 sm:px-6 py-3 font-mono font-semibold text-white">
                      {rel.version}
                    </td>
                    <td className="px-4 sm:px-6 py-3 text-[#92929D]">{rel.deploySource}</td>
                    <td className="px-4 sm:px-6 py-3 font-mono text-[#92929D]">
                      {rel.checksumSha256.slice(0, 16)}...
                    </td>
                    <td className="px-4 sm:px-6 py-3">
                      <span
                        className={rel.isActive ? 'text-[#34D399]' : 'text-[#92929D]'}
                      >
                        {rel.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 sm:px-6 py-3 text-right space-x-2">
                      {!rel.isActive && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={async () => {
                            await toggleScriptReleaseActiveDoc(
                              project.id,
                              rel.id,
                              true,
                              projectReleases.filter((r) => r.isActive).map((r) => r.id)
                            );
                            await onRefresh();
                          }}
                        >
                          Activate
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={async () => {
                          await deleteScriptReleaseDoc(project.id, rel.id);
                          await onRefresh();
                        }}
                      >
                        Delete
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Discord Bot Server & Owner-Only Configuration */}
      <form
        onSubmit={handleSaveBotConfig}
        className="min-w-0 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23232D] pb-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#8B5CF6]/15 text-[#A855F7] shrink-0">
              <Bot className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white">
                Discord Bot Server Configuration
              </h2>
              <p className="mt-0.5 text-xs text-[#92929D]">
                Bind your project to your Discord server and restrict sensitive commands (
                <code className="font-mono text-white">/panel</code>,{' '}
                <code className="font-mono text-white">/genkey</code>,{' '}
                <code className="font-mono text-white">/revoke</code>) strictly to the{' '}
                <span className="font-medium text-white">Server Owner only</span>.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {ZEROAUTH_DISCORD_BOT_INVITE_URL && (
              <a
                href={ZEROAUTH_DISCORD_BOT_INVITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#8B5CF6] px-3 text-xs font-medium text-white hover:bg-[#7C3AED] transition-colors"
              >
                <Bot className="h-3.5 w-3.5" />
                <span>Invite Bot</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <SubdomainLink
              href="/docs/discord-bot"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#23232D] bg-[#101014] px-3 text-xs font-medium text-[#D4D4DC] hover:border-[#8B5CF6] hover:text-white transition-colors"
            >
              <span>Bot Setup Guide</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </SubdomainLink>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="min-w-0 rounded-lg border border-[#23232D] bg-[#080808] p-3">
            <p className="text-[#92929D]">Bot Endpoint</p>
            <p className="mt-1 font-mono text-[#A855F7] truncate">{origin}/api/v1/bot</p>
          </div>
          <div className="min-w-0 rounded-lg border border-[#23232D] bg-[#080808] p-3">
            <p className="text-[#92929D]">ZEROAUTH_API_KEY Prefix</p>
            <p className="mt-1 font-mono text-white truncate">
              {project.apiKeyPrefix || 'za_live_...'}
            </p>
          </div>
          <div className="min-w-0 rounded-lg border border-[#23232D] bg-[#080808] p-3">
            <p className="text-[#92929D]">Project ID / Portal Slug</p>
            <p className="mt-1 font-mono text-white truncate">
              {project.id} · /{project.slug}
            </p>
          </div>
          <div className="min-w-0 rounded-lg border border-[#23232D] bg-[#080808] p-3">
            <p className="text-[#92929D]">Sensitive Command Policy</p>
            <p className="mt-1 font-mono text-[#34D399] truncate">
              Server Owner Only
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#23232D] bg-[#080808] px-4 py-3 text-xs">
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="font-medium text-white">
              Generate <code className="font-mono text-[#A855F7]">ZEROAUTH_API_KEY</code> for Discord Bot
            </p>
            <p className="text-[11px] text-[#92929D] break-words">
              Generates a project <code className="font-mono text-white">za_live_...</code> key for{' '}
              <code className="font-mono text-white break-all">https://api.zeroauth.qd.je/api/v1/bot</code>{' '}
              (for global OTP DMs &amp; server failover, set <code className="font-mono text-white">ZEROAUTH_API_KEY</code> or{' '}
              <code className="font-mono text-white">DISCORD_BOT_API_SECRET</code> in server Secrets when deploying).
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={rotatingBotKey}
            onClick={() => void handleGenerateBotApiKey()}
          >
            <KeyRound className="h-3.5 w-3.5" />
            {rotatingBotKey ? 'Generating...' : 'Generate ZEROAUTH_API_KEY'}
          </Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
              Discord Server (Guild) ID
            </label>
            <Input
              value={botConfig.guildId}
              onChange={(e) =>
                setBotConfig((prev) => ({
                  ...prev,
                  guildId: e.target.value.replace(/[^0-9]/g, ''),
                }))
              }
              placeholder="e.g. 123456789012345678"
              className="font-mono text-xs"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
              Server Owner Discord User ID (Required for Sensitive Commands)
            </label>
            <Input
              value={botConfig.ownerDiscordUserId}
              onChange={(e) =>
                setBotConfig((prev) => ({
                  ...prev,
                  ownerDiscordUserId: e.target.value.replace(/[^0-9]/g, ''),
                }))
              }
              placeholder="e.g. 987654321098765432"
              className="font-mono text-xs"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
              Buyer Role ID (Optional)
            </label>
            <Input
              value={botConfig.buyerRoleId || ''}
              onChange={(e) =>
                setBotConfig((prev) => ({
                  ...prev,
                  buyerRoleId: e.target.value.replace(/[^0-9]/g, ''),
                }))
              }
              placeholder="Auto-assigned on /redeem"
              className="font-mono text-xs"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
              Panel Channel ID (Optional)
            </label>
            <Input
              value={botConfig.panelChannelId || ''}
              onChange={(e) =>
                setBotConfig((prev) => ({
                  ...prev,
                  panelChannelId: e.target.value.replace(/[^0-9]/g, ''),
                }))
              }
              placeholder="Channel for /panel buttons"
              className="font-mono text-xs"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 rounded-lg border border-[#23232D] bg-[#080808] px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-white">
              Allow Member Self-Service Commands
            </p>
            <p className="text-[11px] text-[#92929D]">
              Members can use /redeem, /getscript, and /resethwid on their own keys. Sensitive admin
              commands remain Server Owner Only.
            </p>
          </div>
          <Switch
            checked={botConfig.allowMemberSelfService}
            onCheckedChange={(checked) =>
              setBotConfig((prev) => ({ ...prev, allowMemberSelfService: checked }))
            }
            className="shrink-0"
          />
        </div>

        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={savingBotConfig}>
            <Save className="h-3.5 w-3.5" />
            {savingBotConfig ? 'Saving...' : 'Save Bot Configuration'}
          </Button>
        </div>
      </form>

      {/* One-Time Token Reveal Modal */}
      <Dialog
        open={Boolean(revealedToken)}
        onOpenChange={(open) => {
          if (!open) setRevealedToken(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#8B5CF6]" />
              Save Your CI/CD Deploy Token
            </DialogTitle>
            <DialogDescription>
              This credential is shown once and stored exclusively as a SHA-256 hash.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border border-[#23232D] bg-[#080808] p-3 font-mono text-xs text-white break-all">
            {revealedToken}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={async () => {
                if (!revealedToken) return;
                await navigator.clipboard.writeText(revealedToken).catch(() => {});
                setCopiedToken(true);
                setTimeout(() => setCopiedToken(false), 1500);
              }}
            >
              {copiedToken ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedToken ? 'Copied' : 'Copy Token'}
            </Button>
            <Button type="button" onClick={() => setRevealedToken(null)}>
              Done
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* One-Time ZEROAUTH_API_KEY Reveal Modal */}
      <Dialog
        open={Boolean(revealedBotApiKey)}
        onOpenChange={(open) => {
          if (!open) setRevealedBotApiKey(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#8B5CF6]" />
              Save Your ZEROAUTH_API_KEY
            </DialogTitle>
            <DialogDescription>
              Use this key in your Discord bot&apos;s <code className="font-mono">ZEROAUTH_API_KEY</code> env var for{' '}
              <code className="font-mono">https://api.zeroauth.qd.je/api/v1/bot</code>. Shown once and stored as a SHA-256 hash.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 rounded-lg border border-[#23232D] bg-[#080808] p-3 font-mono text-xs text-white break-all">
            <p className="text-[#A855F7]">ZEROAUTH_API_URL=https://api.zeroauth.qd.je/api/v1/bot</p>
            <p>ZEROAUTH_API_KEY={revealedBotApiKey}</p>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={async () => {
                if (!revealedBotApiKey) return;
                await navigator.clipboard
                  .writeText(
                    `ZEROAUTH_API_URL=https://api.zeroauth.qd.je/api/v1/bot\nZEROAUTH_API_KEY=${revealedBotApiKey}`
                  )
                  .catch(() => {});
                setCopiedBotApiKey(true);
                setTimeout(() => setCopiedBotApiKey(false), 1500);
              }}
            >
              {copiedBotApiKey ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedBotApiKey ? 'Copied Env Vars' : 'Copy Env Vars'}
            </Button>
            <Button type="button" onClick={() => setRevealedBotApiKey(null)}>
              Done
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Publish Release Modal */}
      <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Publish Loader Release</DialogTitle>
            <DialogDescription>
              Create an immutable SHA-256 checksummed release for {project.name}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handlePublishRelease} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-[#92929D]">Version</label>
                <Input
                  required
                  value={relVersion}
                  onChange={(e) => setRelVersion(e.target.value)}
                  maxLength={32}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#92929D]">Changelog</label>
                <Input
                  value={relChangelog}
                  onChange={(e) => setRelChangelog(e.target.value)}
                  placeholder="Security & stability update"
                  maxLength={240}
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#92929D]">
                Release Payload
              </label>
              <Textarea
                required
                rows={7}
                value={relScript}
                onChange={(e) => setRelScript(e.target.value)}
                className="font-mono text-xs"
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-[#23232D] bg-[#101014] px-3 py-2.5">
              <span className="text-xs text-white">Promote as Active Release</span>
              <Switch checked={relActive} onCheckedChange={setRelActive} className="shrink-0" />
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPublishOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Publishing...' : 'Publish'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function DeployTab({
  uid,
  projects,
  releases,
  onRefresh,
}: DeployTabProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');

  if (projects.length === 0) {
    return (
      <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-10 text-center">
        <Rocket className="mx-auto h-8 w-8 text-[#8B5CF6]" />
        <h2 className="mt-4 text-lg font-semibold text-white">No projects configured</h2>
        <p className="mt-2 text-sm text-[#92929D]">
          Create a project first to manage CI/CD deploy tokens, runtime variables, and
          releases.
        </p>
      </div>
    );
  }

  const activeProject =
    projects.find((p) => p.id === selectedProjectId) || projects[0];
  const projectReleases = releases.filter((r) => r.projectId === activeProject.id);

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-white">Deploy &amp; SDK</h1>
          <p className="mt-1 text-xs text-[#92929D]">
            Manage GitHub Actions deploy credentials, runtime environment vars, and
            loader releases.
          </p>
        </div>

        <select
          aria-label="Select project"
          value={activeProject.id}
          onChange={(e) => setSelectedProjectId(e.target.value)}
          className="h-10 w-full sm:w-auto rounded-lg border border-[#23232D] bg-[#101014] px-3 text-sm text-white focus-visible:outline-none focus-visible:border-[#8B5CF6]"
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      <DeployProjectPanel
        key={activeProject.id}
        uid={uid}
        project={activeProject}
        projectReleases={projectReleases}
        onRefresh={onRefresh}
      />
    </div>
  );
}
