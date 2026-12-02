'use client';

import React, { useState } from 'react';
import { Database, RefreshCw, Server } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/components/auth-context';
import { safeFetchJson } from '@/lib/http';
import type { DiscordServerConfigRecord, PlanConfig } from '@/lib/plans';

export function AdminIntegrationsPanel() {
  const {
    plans,
    discordServerConfig,
    updatePlanConfig,
    updateDiscordServerConfig,
    getIdToken,
  } = useAuth();

  const [discordDraft, setDiscordDraft] =
    useState<DiscordServerConfigRecord>(discordServerConfig);
  const [savingDiscordConfig, setSavingDiscordConfig] = useState(false);

  const [editingPlans, setEditingPlans] = useState<PlanConfig[]>(plans);
  const [savingPlanSlug, setSavingPlanSlug] = useState<string | null>(null);

  const [testingSupabase, setTestingSupabase] = useState(false);
  const [supabaseStatus, setSupabaseStatus] = useState<{
    ok: boolean;
    restUrl: string;
    hasServiceKey: boolean;
    schemaReady: boolean;
    projectCount: number;
    message: string;
  } | null>(null);

  const [testingNeon, setTestingNeon] = useState(false);
  const [neonStatus, setNeonStatus] = useState<{
    ok: boolean;
    branch: string;
    services: {
      postgres: { ok: boolean; database: string; latencyMs: number; message: string };
      auth: {
        ok: boolean;
        jwksReachable: boolean;
        hasActiveSession: boolean;
        message: string;
      };
      aiGateway: {
        ok: boolean;
        totalModels: number;
        enabledModels: number;
        message: string;
      };
      realtime: { ok: boolean; dbName: string; message: string };
    };
  } | null>(null);

  const handlePlanFieldChange = (
    slug: string,
    field: keyof PlanConfig,
    value: number
  ) => {
    setEditingPlans((prev) =>
      prev.map((p) => (p.slug === slug ? { ...p, [field]: value } : p))
    );
  };

  const handleSavePlan = async (plan: PlanConfig) => {
    setSavingPlanSlug(plan.slug);
    try {
      await updatePlanConfig({ ...plan, monthlyPriceCents: 0 });
      toast.success(`${plan.name} configuration saved to Firestore.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save plan.');
    } finally {
      setSavingPlanSlug(null);
    }
  };

  return (
    <>
      {/* Admin-Only Supabase PostgREST Verification */}
      <div className="space-y-4 border-t border-[#23232D] pt-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[#34D399]" />
              <h3 className="text-base font-semibold text-white">
                Admin Supabase PostgREST Edge Persistence
              </h3>
            </div>
            <p className="mt-1 text-xs text-[#92929D]">
              Test server-side{' '}
              <code className="font-mono text-[#D4D4DC]">SUPABASE_SERVICE_ROLE_KEY</code>{' '}
              for cold-start project hydration, minted keys, and verification logs.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={testingSupabase}
            onClick={async () => {
              setTestingSupabase(true);
              try {
                const token = await getIdToken();
                if (!token) throw new Error('Sign in required.');
                const res = await safeFetchJson<{
                  ok?: boolean;
                  message?: string;
                  connection?: {
                    ok: boolean;
                    restUrl: string;
                    hasServiceKey: boolean;
                    schemaReady: boolean;
                    projectCount: number;
                    message: string;
                  };
                }>('/api/v1/integrations/supabase', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                  },
                  body: JSON.stringify({ action: 'test_connection' }),
                });

                const conn = res.data?.connection;
                if (conn) {
                  setSupabaseStatus(conn);
                  if (conn.ok && conn.schemaReady) {
                    toast.success('Supabase PostgREST connected & schema ready!');
                  } else if (conn.ok) {
                    toast.warning(conn.message);
                  } else {
                    toast.error(conn.message);
                  }
                } else {
                  toast.error(res.errorMessage || 'Supabase probe failed.');
                }
              } catch (err) {
                toast.error(
                  err instanceof Error ? err.message : 'Unable to probe Supabase REST API.'
                );
              } finally {
                setTestingSupabase(false);
              }
            }}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${testingSupabase ? 'animate-spin' : ''}`}
            />
            <span>{testingSupabase ? 'Testing Supabase...' : 'Test Supabase REST'}</span>
          </Button>
        </div>

        {supabaseStatus && (
          <div
            className={`rounded-lg border p-3.5 text-xs ${
              supabaseStatus.ok && supabaseStatus.schemaReady
                ? 'border-[#34D399]/30 bg-[#34D399]/10 text-[#E4E4EB]'
                : supabaseStatus.ok
                  ? 'border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#FDE68A]'
                  : 'border-[#F87171]/30 bg-[#F87171]/10 text-[#F87171]'
            }`}
          >
            <p className="font-medium">{supabaseStatus.message}</p>
            <p className="mt-1 font-mono text-[11px] text-[#92929D]">
              Endpoint: {supabaseStatus.restUrl} · Schema:{' '}
              {supabaseStatus.schemaReady ? 'ready' : 'pending supabase/schema.sql'} ·
              Projects mirrored: {supabaseStatus.projectCount}
            </p>
          </div>
        )}
      </div>

      {/* Admin-Only Neon Platform Stack Verification */}
      <div className="space-y-4 border-t border-[#23232D] pt-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-[#34D399]" />
              <h3 className="text-base font-semibold text-white">
                Admin Neon Serverless Stack (Postgres, Auth, AI Gateway, Realtime)
              </h3>
            </div>
            <p className="mt-1 text-xs text-[#92929D]">
              Verify live connectivity across Neon Postgres (Drizzle), Managed Better
              Auth, AI Gateway model catalog, and Realtime WebSocket query sealing.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={testingNeon}
            onClick={async () => {
              setTestingNeon(true);
              try {
                const token = await getIdToken();
                if (!token) throw new Error('Sign in required.');
                const res = await safeFetchJson<{
                  ok?: boolean;
                  branch?: string;
                  message?: string;
                  services?: {
                    postgres: {
                      ok: boolean;
                      database: string;
                      latencyMs: number;
                      message: string;
                    };
                    auth: {
                      ok: boolean;
                      jwksReachable: boolean;
                      hasActiveSession: boolean;
                      message: string;
                    };
                    aiGateway: {
                      ok: boolean;
                      totalModels: number;
                      enabledModels: number;
                      message: string;
                    };
                    realtime: { ok: boolean; dbName: string; message: string };
                  };
                }>('/api/v1/integrations/neon', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                  },
                  body: JSON.stringify({ action: 'test_connection' }),
                });

                if (res.data?.services) {
                  setNeonStatus({
                    ok: Boolean(res.data.ok),
                    branch: res.data.branch || 'production',
                    services: res.data.services,
                  });
                  if (res.data.ok) {
                    toast.success('All 4 Neon services verified!');
                  } else {
                    toast.warning('Neon probe completed with warnings.');
                  }
                } else {
                  toast.error(res.errorMessage || 'Neon probe failed.');
                }
              } catch (err) {
                toast.error(
                  err instanceof Error ? err.message : 'Unable to probe Neon stack.'
                );
              } finally {
                setTestingNeon(false);
              }
            }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${testingNeon ? 'animate-spin' : ''}`} />
            <span>{testingNeon ? 'Testing Neon...' : 'Test Neon Stack'}</span>
          </Button>
        </div>

        {neonStatus && (
          <div className="grid gap-3 md:grid-cols-2">
            {[
              { label: 'Neon Postgres', item: neonStatus.services.postgres },
              { label: 'Neon Auth', item: neonStatus.services.auth },
              { label: 'Neon AI Gateway', item: neonStatus.services.aiGateway },
              { label: 'Neon Realtime', item: neonStatus.services.realtime },
            ].map(({ label, item }) => (
              <div
                key={label}
                className={`rounded-lg border p-3.5 text-xs ${
                  item.ok
                    ? 'border-[#34D399]/30 bg-[#34D399]/10 text-[#E4E4EB]'
                    : 'border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#FDE68A]'
                }`}
              >
                <p className="font-semibold text-white">
                  {label} ({item.ok ? 'OK' : 'Attention'})
                </p>
                <p className="mt-1 font-mono text-[11px] text-[#D4D4DC]">
                  {item.message}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Admin-Only Discord Main & Backup Failover Config */}
      <div className="space-y-4 border-t border-[#23232D] pt-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-white">
              Admin Discord Server &amp; Backup Failover
            </h3>
            <p className="text-xs text-[#92929D]">
              Configure your Main Server and Backup Vault Server. If the Main Server is
              deleted, onboarding and bot lookups automatically route users to the Backup
              Server.
            </p>
          </div>
          <div className="flex items-center gap-2.5 text-xs text-[#D4D4DC]">
            <span>Auto Failover</span>
            <Switch
              checked={discordDraft.autoFailoverEnabled}
              onCheckedChange={(checked) =>
                setDiscordDraft((prev) => ({
                  ...prev,
                  autoFailoverEnabled: checked,
                }))
              }
            />
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="min-w-0 space-y-3 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-white">Main Discord Server</h4>
              <select
                value={discordDraft.mainGuildStatus}
                onChange={(e) =>
                  setDiscordDraft((prev) => ({
                    ...prev,
                    mainGuildStatus: e.target.value as 'active' | 'degraded' | 'deleted',
                  }))
                }
                className="rounded-md border border-[#23232D] bg-[#080808] px-2.5 py-1 font-mono text-[11px] text-white"
              >
                <option value="active">active</option>
                <option value="degraded">degraded</option>
                <option value="deleted">deleted (trigger failover)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[#92929D]">Main Server Name</label>
              <Input
                maxLength={80}
                value={discordDraft.mainGuildName}
                onChange={(e) =>
                  setDiscordDraft((prev) => ({
                    ...prev,
                    mainGuildName: e.target.value,
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-[#92929D]">
                Main Guild ID (17–21 digits)
              </label>
              <Input
                placeholder="123456789012345678"
                value={discordDraft.mainGuildId}
                onChange={(e) =>
                  setDiscordDraft((prev) => ({
                    ...prev,
                    mainGuildId: e.target.value,
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-[#92929D]">Main Server Invite URL</label>
              <Input
                placeholder="https://discord.gg/main-invite"
                value={discordDraft.mainInviteUrl}
                onChange={(e) =>
                  setDiscordDraft((prev) => ({
                    ...prev,
                    mainInviteUrl: e.target.value,
                  }))
                }
              />
            </div>
          </div>

          <div className="min-w-0 space-y-3 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-white">Backup Failover Server</h4>
              <span className="rounded bg-[#8B5CF6]/15 px-2 py-0.5 font-mono text-[10px] text-[#A855F7]">
                Failover Vault
              </span>
            </div>
            <div>
              <label className="mb-1 block text-[#92929D]">Backup Server Name</label>
              <Input
                maxLength={80}
                value={discordDraft.backupGuildName}
                onChange={(e) =>
                  setDiscordDraft((prev) => ({
                    ...prev,
                    backupGuildName: e.target.value,
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-[#92929D]">
                Backup Guild ID (17–21 digits)
              </label>
              <Input
                placeholder="987654321098765432"
                value={discordDraft.backupGuildId}
                onChange={(e) =>
                  setDiscordDraft((prev) => ({
                    ...prev,
                    backupGuildId: e.target.value,
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-[#92929D]">Backup Server Invite URL</label>
              <Input
                placeholder="https://discord.gg/backup-invite"
                value={discordDraft.backupInviteUrl}
                onChange={(e) =>
                  setDiscordDraft((prev) => ({
                    ...prev,
                    backupInviteUrl: e.target.value,
                  }))
                }
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="w-full max-w-xs text-xs">
            <label className="mb-1 block text-[#92929D]">Bot Display Name</label>
            <Input
              maxLength={64}
              value={discordDraft.botUsername}
              onChange={(e) =>
                setDiscordDraft((prev) => ({
                  ...prev,
                  botUsername: e.target.value,
                }))
              }
            />
          </div>

          <Button
            type="button"
            disabled={savingDiscordConfig}
            onClick={async () => {
              setSavingDiscordConfig(true);
              try {
                await updateDiscordServerConfig(discordDraft);
                toast.success('Discord Main & Backup server failover settings saved.');
              } catch (err) {
                toast.error(
                  err instanceof Error
                    ? err.message
                    : 'Failed to save Discord server config.'
                );
              } finally {
                setSavingDiscordConfig(false);
              }
            }}
          >
            {savingDiscordConfig
              ? 'Saving Failover Settings...'
              : 'Save Discord Failover Config'}
          </Button>
        </div>
      </div>

      {/* Admin-Only Configurable Plan Quotas */}
      <div className="space-y-4 border-t border-[#23232D] pt-8">
        <div>
          <h3 className="text-base font-semibold text-white">
            Admin Free-Forever Tier Quotas
          </h3>
          <p className="text-xs text-[#92929D]">
            Configure resource limits persisted in Firestore{' '}
            <code className="font-mono text-[#D4D4DC]">/plans</code> (all plans stay $0).
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {editingPlans.map((plan) => (
            <div
              key={plan.slug}
              className="min-w-0 space-y-3 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-white">{plan.name}</h4>
                <span className="font-mono text-xs text-[#A855F7]">{plan.slug}</span>
              </div>

              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[#92929D]">Max Projects</label>
                  <Input
                    type="number"
                    min={1}
                    value={plan.maxProjects}
                    onChange={(e) =>
                      handlePlanFieldChange(
                        plan.slug,
                        'maxProjects',
                        Number(e.target.value) || 1
                      )
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#92929D]">Keys / Project</label>
                  <Input
                    type="number"
                    min={1}
                    value={plan.maxKeysPerProject}
                    onChange={(e) =>
                      handlePlanFieldChange(
                        plan.slug,
                        'maxKeysPerProject',
                        Number(e.target.value) || 1
                      )
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#92929D]">Cooldown (Hours)</label>
                  <Input
                    type="number"
                    min={0}
                    max={720}
                    value={plan.hwidResetCooldownHours}
                    onChange={(e) =>
                      handlePlanFieldChange(
                        plan.slug,
                        'hwidResetCooldownHours',
                        Number(e.target.value) || 0
                      )
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#92929D]">Monthly Requests</label>
                  <Input
                    type="number"
                    min={100}
                    value={plan.monthlyRequestLimit}
                    onChange={(e) =>
                      handlePlanFieldChange(
                        plan.slug,
                        'monthlyRequestLimit',
                        Number(e.target.value) || 100
                      )
                    }
                  />
                </div>
              </div>

              <Button
                size="sm"
                className="w-full"
                disabled={savingPlanSlug === plan.slug}
                onClick={() => handleSavePlan(plan)}
              >
                {savingPlanSlug === plan.slug ? 'Saving...' : `Save ${plan.name}`}
              </Button>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
