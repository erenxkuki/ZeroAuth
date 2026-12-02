'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  BarChart3,
  FileCode2,
  Fingerprint,
  FolderGit2,
  HeartPulse,
  KeyRound,
  LayoutGrid,
  LayoutTemplate,
  LogOut,
  Menu,
  Rocket,
  Settings,
  ShieldAlert,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '@/components/auth-context';
import { AppErrorBoundary } from '@/components/error-boundary';
import { TurnstileWidget } from '@/components/turnstile-widget';
import { DiscordOnboardingGate } from '@/components/discord-onboarding-gate';
import { SubdomainLink } from '@/components/subdomain-link';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import dynamic from 'next/dynamic';
import { OverviewTab } from '@/components/dashboard/overview-tab';
import type { ScriptUnsavedGuard } from '@/components/dashboard/scripts-tab';
import {
  fetchOwnerWorkspace,
  type WorkspaceSnapshot,
} from '@/lib/firestore-data';
import { parseJsonSafely } from '@/lib/http';
import { DEFAULT_PLANS } from '@/lib/plans';
import { cn } from '@/lib/utils';

const TabLoadingSkeleton = () => (
  <div className="space-y-4">
    <div className="h-24 animate-pulse rounded-xl border border-[#23232D] bg-[#15151B]" />
    <div className="h-64 animate-pulse rounded-xl border border-[#23232D] bg-[#15151B]" />
  </div>
);

const ProjectsTab = dynamic(
  () => import('@/components/dashboard/projects-tab').then((m) => m.ProjectsTab),
  { loading: TabLoadingSkeleton }
);
const ScriptsTab = dynamic(
  () => import('@/components/dashboard/scripts-tab').then((m) => m.ScriptsTab),
  { loading: TabLoadingSkeleton }
);
const KeySystemTab = dynamic(
  () => import('@/components/dashboard/key-system-tab').then((m) => m.KeySystemTab),
  { loading: TabLoadingSkeleton }
);
const KeysTab = dynamic(
  () => import('@/components/dashboard/keys-tab').then((m) => m.KeysTab),
  { loading: TabLoadingSkeleton }
);
const HwidTab = dynamic(
  () => import('@/components/dashboard/hwid-tab').then((m) => m.HwidTab),
  { loading: TabLoadingSkeleton }
);
const ApiLogsTab = dynamic(
  () => import('@/components/dashboard/api-logs-tab').then((m) => m.ApiLogsTab),
  { loading: TabLoadingSkeleton }
);
const AntiFetchTab = dynamic(
  () => import('@/components/dashboard/anti-fetch-tab').then((m) => m.AntiFetchTab),
  { loading: TabLoadingSkeleton }
);
const DeployTab = dynamic(
  () => import('@/components/dashboard/deploy-tab').then((m) => m.DeployTab),
  { loading: TabLoadingSkeleton }
);
const MonitoringTab = dynamic(
  () => import('@/components/dashboard/monitoring-tab').then((m) => m.MonitoringTab),
  { loading: TabLoadingSkeleton }
);
const AnalyticsTab = dynamic(
  () => import('@/components/dashboard/analytics-tab').then((m) => m.AnalyticsTab),
  { loading: TabLoadingSkeleton }
);
const SettingsTab = dynamic(
  () => import('@/components/dashboard/settings-tab').then((m) => m.SettingsTab),
  { loading: TabLoadingSkeleton }
);

type TabId =
  | 'overview'
  | 'projects'
  | 'scripts'
  | 'key-system'
  | 'keys'
  | 'hwid'
  | 'shield'
  | 'deploy'
  | 'api-logs'
  | 'monitoring'
  | 'analytics'
  | 'settings';

const NAV_ITEMS: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'projects', label: 'Projects', icon: FolderGit2 },
  { id: 'scripts', label: 'Script Hosting', icon: FileCode2 },
  { id: 'key-system', label: 'Key System & UI', icon: LayoutTemplate },
  { id: 'keys', label: 'Key Management', icon: KeyRound },
  { id: 'hwid', label: 'HWID Management', icon: Fingerprint },
  { id: 'shield', label: 'Anti-Fetch Shield', icon: ShieldAlert },
  { id: 'deploy', label: 'Deploy & SDK', icon: Rocket },
  { id: 'api-logs', label: 'API & Logs', icon: Activity },
  { id: 'monitoring', label: 'Monitoring', icon: HeartPulse },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function DashboardShell() {
  const {
    user,
    profile,
    isAdmin,
    plans,
    loading,
    authBusy,
    signInWithGoogle,
    signOutUser,
    getIdToken,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [createProjectModalOpen, setCreateProjectModalOpen] = useState(false);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const turnstileConfigured = Boolean(
    (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '').trim()
  );
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [turnstileVerifying, setTurnstileVerifying] = useState(false);
  const [turnstileGatePassed, setTurnstileGatePassed] = useState(
    !turnstileConfigured
  );
  const [turnstileError, setTurnstileError] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [discordGateSkipped, setDiscordGateSkipped] = useState(false);
  const scriptUnsavedGuardRef = useRef<ScriptUnsavedGuard | null>(null);
  const [pendingNavAction, setPendingNavAction] = useState<(() => void) | null>(null);
  const [resolvingUnsavedNav, setResolvingUnsavedNav] = useState(false);

  const handleScriptUnsavedGuardChange = useCallback(
    (guard: ScriptUnsavedGuard | null) => {
      scriptUnsavedGuardRef.current = guard;
    },
    []
  );

  const navigateWithLeaveGuard = useCallback(
    (next: () => void) => {
      if (activeTab === 'scripts' && scriptUnsavedGuardRef.current?.isDirty) {
        setPendingNavAction(() => next);
        return;
      }
      next();
    },
    [activeTab]
  );
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot>({
    projects: [],
    keys: [],
    hwids: [],
    logs: [],
    releases: [],
    scripts: [],
    securityEvents: [],
  });

  const activePlan = useMemo(() => {
    const slug = profile?.planSlug || 'free';
    return plans.find((p) => p.slug === slug) || DEFAULT_PLANS[0];
  }, [plans, profile?.planSlug]);

  const syncWithServerEngine = useCallback(
    async (snap: WorkspaceSnapshot) => {
      const token = await getIdToken();
      if (!token) return;
      try {
        await fetch('/api/v1/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            projects: snap.projects.map((p) => ({
              id: p.id,
              ownerId: p.ownerId,
              name: p.name,
              slug: p.slug,
              apiKeyPrefix: p.apiKeyPrefix,
              apiKeyHash: p.apiKeyHash,
              hwidLockEnabled: p.hwidLockEnabled,
              maxDevicesPerKey: p.maxDevicesPerKey,
              hwidResetCooldownHours: p.hwidResetCooldownHours,
              isActive: p.isActive,
              antiFetchEnabled: p.antiFetchEnabled ?? true,
              blockBrowserFetchers: p.blockBrowserFetchers ?? true,
              blockProxyRelays: p.blockProxyRelays ?? true,
              requireChallengeHandshake: p.requireChallengeHandshake ?? false,
              autoQuarantineThreshold: p.autoQuarantineThreshold ?? 5,
              deployTokenPrefix: p.deployTokenPrefix ?? '',
              deployTokenHash: p.deployTokenHash ?? '',
              allowedDeployIps: p.allowedDeployIps ?? [],
              blockedIpHashes: p.blockedIpHashes ?? [],
              runtimeVars: p.runtimeVars ?? {},
              keySystemConfig: p.keySystemConfig,
              robloxGuiConfig: p.robloxGuiConfig,
              discordBotConfig: p.discordBotConfig,
            })),
            keys: snap.keys.map((k) => ({
              id: k.id,
              projectId: k.projectId,
              ownerId: k.ownerId,
              keyCode: k.keyCode,
              type: k.type,
              status: k.status,
              durationDays: k.durationDays,
              expiresAt: k.expiresAt,
              redeemedAt: k.redeemedAt,
              maxDevices: k.maxDevices,
            })),
            hwids: snap.hwids.map((h) => ({
              id: h.id,
              projectId: h.projectId,
              keyId: h.keyId,
              hwidHash: h.hwidHash,
              deviceLabel: h.deviceLabel,
              osInfo: h.osInfo,
              status: h.status,
            })),
            releases: snap.releases
              .filter((r) => r.isActive)
              .map((r) => ({
                id: r.id,
                projectId: r.projectId,
                ownerId: r.ownerId,
                version: r.version,
                changelog: r.changelog,
                scriptContent: r.scriptContent,
                checksumSha256: r.checksumSha256,
                isActive: r.isActive,
                deploySource: r.deploySource,
              })),
            scripts: (snap.scripts || []).map((s) => ({
              id: s.id,
              projectId: s.projectId,
              ownerId: s.ownerId,
              name: s.name,
              slug: s.slug,
              language: s.language,
              version: s.version,
              scriptContent: s.scriptContent,
              checksumSha256: s.checksumSha256,
              requireKey: s.requireKey,
              antiFetchEnabled: s.antiFetchEnabled,
              isActive: s.isActive,
            })),
          }),
        });
      } catch {
        // Non-blocking background sync
      }
    },
    [getIdToken]
  );

  const loadWorkspace = useCallback(async () => {
    if (!user) return;
    setWorkspaceLoading(true);
    try {
      const snap = await fetchOwnerWorkspace(user.uid);
      setWorkspace(snap);
      void syncWithServerEngine(snap);
    } finally {
      setWorkspaceLoading(false);
    }
  }, [user, syncWithServerEngine]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetchOwnerWorkspace(user.uid)
      .then((snap) => {
        if (cancelled) return;
        setWorkspace(snap);
        void syncWithServerEngine(snap);
      })
      .catch((err) => {
        console.error('Failed to load workspace:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [user, syncWithServerEngine]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#080808] text-sm text-[#92929D]">
        Loading ZeroAuth console...
      </div>
    );
  }

  const verifyTurnstileChallenge = async (token: string) => {
    setTurnstileError(null);
    setTurnstileVerifying(true);
    try {
      const resp = await fetch('/api/v1/turnstile/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          action: 'console_signin',
        }),
      });
      const data = await parseJsonSafely<{
        ok?: boolean;
        message?: string;
      }>(resp);

      if (!resp.ok || !data?.ok) {
        setTurnstileGatePassed(false);
        setTurnstileResetKey((prev) => prev + 1);
        setTurnstileError(
          data?.message || 'Turnstile verification failed. Please try again.'
        );
        return;
      }

      setTurnstileGatePassed(true);
    } catch {
      setTurnstileGatePassed(false);
      setTurnstileError('Unable to verify security check. Please try again.');
    } finally {
      setTurnstileVerifying(false);
    }
  };

  const handleProtectedSignIn = async () => {
    setTurnstileError(null);
    if (!termsAccepted) {
      setTurnstileError('You must agree to the Terms of Service and Privacy Policy to continue.');
      return;
    }
    if (turnstileConfigured && !turnstileGatePassed) {
      setTurnstileError('Complete the Turnstile security check to continue.');
      return;
    }

    try {
      await signInWithGoogle();
    } catch (err) {
      const code =
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        typeof (err as { code?: unknown }).code === 'string'
          ? (err as { code: string }).code
          : '';
      if (code === 'auth/popup-blocked') {
        setTurnstileError(
          'Sign-in popup was blocked by your browser. Allow popups for this preview and click Continue with Google again.'
        );
      } else if (code === 'auth/popup-closed-by-user') {
        setTurnstileError('Google sign-in popup was closed before completion.');
      } else if (code === 'auth/unauthorized-domain') {
        const activeHost =
          typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setTurnstileError(
          `Firebase Authentication blocked "${activeHost}" (auth/unauthorized-domain). Add "${activeHost}" in Firebase Console -> Authentication -> Settings -> Authorized domains.`
        );
      } else {
        setTurnstileError(
          err instanceof Error
            ? err.message
            : 'Google sign-in failed. Please try again.'
        );
      }
    }
  };

  if (!user) {
    const isUnauthorizedDomainError = Boolean(
      turnstileError && turnstileError.includes('auth/unauthorized-domain')
    );
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#080808] px-4 py-8 sm:px-6">
        <div className="w-full max-w-md rounded-xl border border-[#23232D] bg-[#15151B] p-5 sm:p-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-base font-bold tracking-tight text-white"
          >
            <span className="font-mono text-[#8B5CF6]">&gt;_</span>
            <span>ZeroAuth</span>
          </Link>

          <h1 className="mt-6 text-2xl font-bold tracking-tight text-white">
            Sign in to Developer Console
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#92929D]">
            Authenticate with Google to manage projects, host protected scripts, mint
            license keys, and inspect HWID verification telemetry.
          </p>

          <div className="mt-6">
            <TurnstileWidget
              action="console_signin"
              resetKey={turnstileResetKey}
              onToken={(token) => {
                void verifyTurnstileChallenge(token);
              }}
              onExpire={() => {
                setTurnstileGatePassed(false);
              }}
              onError={() => {
                setTurnstileGatePassed(false);
              }}
            />
          </div>

          {turnstileError && (
            <div
              role="alert"
              className="mt-3 rounded-lg border border-[#F87171]/30 bg-[#F87171]/10 px-3 py-2.5 text-xs text-[#F87171] space-y-1.5"
            >
              <p>{turnstileError}</p>
              {isUnauthorizedDomainError && (
                <a
                  href="https://console.firebase.google.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center font-medium text-white underline underline-offset-4 hover:text-[#D4D4DC]"
                >
                  Open Firebase Console &rarr;
                </a>
              )}
            </div>
          )}

          <div className="mt-5 flex items-start gap-2.5">
            <input
              type="checkbox"
              id="terms-checkbox"
              checked={termsAccepted}
              onChange={(e) => setTermsAccepted(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-[#23232D] bg-[#080808] text-[#8B5CF6] focus:ring-[#8B5CF6] cursor-pointer"
            />
            <label
              htmlFor="terms-checkbox"
              className="text-xs text-[#92929D] leading-relaxed cursor-pointer"
            >
              I have read and agree to the{' '}
              <Link href="/terms" target="_blank" className="text-[#8B5CF6] hover:underline">
                Terms of Service
              </Link>{' '}
              and{' '}
              <Link href="/privacy" target="_blank" className="text-[#8B5CF6] hover:underline">
                Privacy Policy
              </Link>
              .
            </label>
          </div>

          <Button
            className="mt-5 w-full"
            size="lg"
            disabled={authBusy || turnstileVerifying || !turnstileGatePassed || !termsAccepted}
            onClick={() => void handleProtectedSignIn()}
          >
            {turnstileVerifying
              ? 'Verifying security check...'
              : authBusy
                ? 'Signing in...'
                : 'Continue with Google'}
          </Button>

          <div className="mt-6 flex items-center justify-between border-t border-[#23232D] pt-5 text-xs text-[#92929D]">
            <SubdomainLink href="/docs" className="hover:text-white transition-colors">
              API Documentation
            </SubdomainLink>
            <Link href="/" className="hover:text-white transition-colors">
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (profile && !profile.discordVerified && !discordGateSkipped) {
    return (
      <DiscordOnboardingGate
        mode="gate"
        onCompleted={() => setDiscordGateSkipped(true)}
        onSkipForNow={() => setDiscordGateSkipped(true)}
      />
    );
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab);

  return (
    <div className="flex min-h-screen w-full overflow-x-hidden bg-[#080808] text-white">
      {/* Desktop Sidebar (248px) */}
      <aside className="hidden w-[248px] shrink-0 flex-col justify-between border-r border-[#23232D] bg-[#101014] lg:flex">
        <div>
          <div className="flex h-16 items-center border-b border-[#23232D] px-6">
            <Link
              href="/"
              className="flex items-center gap-2 text-base font-bold tracking-tight text-white whitespace-nowrap"
            >
              <span className="font-mono text-[#8B5CF6]">&gt;_</span>
              <span>ZeroAuth</span>
            </Link>
          </div>

          <nav aria-label="Console navigation" className="space-y-1 p-3">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateWithLeaveGuard(() => setActiveTab(item.id))}
                  className={cn(
                    'relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer',
                    isActive
                      ? 'text-white'
                      : 'text-[#92929D] hover:bg-[#15151B] hover:text-white'
                  )}
                >
                  {isActive && (
                    <motion.span
                      layoutId="dashboardActiveNav"
                      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-[#8B5CF6]/15"
                    />
                  )}
                  <Icon
                    className={cn(
                      'relative z-10 h-4 w-4 shrink-0',
                      isActive ? 'text-[#A855F7]' : 'text-[#92929D]'
                    )}
                  />
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-[#23232D] p-4">
          <div className="mb-3">
            <p className="truncate text-xs font-medium text-white">
              {profile?.displayName || user.displayName || 'Developer'}
            </p>
            <p className="truncate text-[11px] text-[#92929D]">
              {activePlan.name} Plan · {user.email}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-start"
            onClick={() => void signOutUser()}
          >
            <LogOut className="h-3.5 w-3.5" />
            Log Out
          </Button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex lg:hidden"
          >
            <div
              className="fixed inset-0 bg-black/70"
              onClick={() => setSidebarOpen(false)}
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 flex h-full w-64 max-w-[85vw] flex-col justify-between overflow-y-auto border-r border-[#23232D] bg-[#101014]"
            >
              <div>
                <div className="flex h-14 items-center justify-between border-b border-[#23232D] px-5 sm:h-16">
                  <Link
                    href="/"
                    className="flex items-center gap-2 text-base font-bold text-white"
                  >
                    <span className="font-mono text-[#8B5CF6]">&gt;_</span>
                    <span>ZeroAuth</span>
                  </Link>
                  <button
                    type="button"
                    aria-label="Close sidebar"
                    onClick={() => setSidebarOpen(false)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#92929D] hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <nav className="space-y-1 p-3">
                  {NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSidebarOpen(false);
                          navigateWithLeaveGuard(() => setActiveTab(item.id));
                        }}
                        className={cn(
                          'flex min-h-[42px] w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium',
                          activeTab === item.id
                            ? 'bg-[#8B5CF6]/15 text-white'
                            : 'text-[#92929D] hover:text-white'
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>
              <div className="border-t border-[#23232D] p-4">
                <div className="mb-3">
                  <p className="truncate text-xs font-medium text-white">
                    {profile?.displayName || user.displayName || 'Developer'}
                  </p>
                  <p className="truncate text-[11px] text-[#92929D]">
                    {activePlan.name} Plan · {user.email}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full justify-start"
                  onClick={() => {
                    setSidebarOpen(false);
                    void signOutUser();
                  }}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Log Out
                </Button>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex h-14 items-center justify-between gap-2 border-b border-[#23232D] bg-[#080808] px-3.5 sm:h-16 sm:gap-4 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setSidebarOpen(true)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#23232D] bg-[#101014] text-white lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-xs text-[#92929D]">
              <span className="hidden sm:inline shrink-0">Console</span>
              <span className="hidden sm:inline shrink-0" aria-hidden="true">/</span>
              <span className="truncate font-medium text-white">
                {currentNav?.label || 'Overview'}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5 sm:gap-4">
            <SubdomainLink
              href="/status"
              className="hidden sm:inline-flex text-xs font-medium text-[#92929D] hover:text-white transition-colors whitespace-nowrap"
            >
              Status
            </SubdomainLink>
            <SubdomainLink
              href="/docs"
              className="text-xs font-medium text-[#92929D] hover:text-white transition-colors whitespace-nowrap"
            >
              Docs
            </SubdomainLink>
            <Button
              size="sm"
              className="whitespace-nowrap"
              onClick={() =>
                navigateWithLeaveGuard(() => {
                  setActiveTab('projects');
                  setCreateProjectModalOpen(true);
                })
              }
            >
              <span className="sm:hidden">+ Project</span>
              <span className="hidden sm:inline">New Project</span>
            </Button>
          </div>
        </header>

        <main className="flex-1 min-w-0 p-3.5 sm:p-6 lg:p-8">
          <div className="mx-auto w-full min-w-0 max-w-6xl">
            <AppErrorBoundary>
              {workspaceLoading && workspace.projects.length === 0 ? (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {[1, 2, 3, 4].map((idx) => (
                      <div
                        key={idx}
                        className="h-28 animate-pulse rounded-xl border border-[#23232D] bg-[#15151B]"
                      />
                    ))}
                  </div>
                  <div className="h-64 animate-pulse rounded-xl border border-[#23232D] bg-[#15151B]" />
                </div>
              ) : (
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={activeTab}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  >
                    {activeTab === 'overview' && (
                      <OverviewTab
                        projects={workspace.projects}
                        scripts={workspace.scripts}
                        keys={workspace.keys}
                        hwids={workspace.hwids}
                        logs={workspace.logs}
                        activePlan={activePlan}
                        onNavigateTab={(tab) => setActiveTab(tab)}
                        onOpenNewProject={() => {
                          setActiveTab('projects');
                          setCreateProjectModalOpen(true);
                        }}
                      />
                    )}
                    {activeTab === 'projects' && (
                      <ProjectsTab
                        uid={user.uid}
                        projects={workspace.projects}
                        activePlan={activePlan}
                        createModalOpen={createProjectModalOpen}
                        setCreateModalOpen={setCreateProjectModalOpen}
                        onRefresh={loadWorkspace}
                      />
                    )}
                    {activeTab === 'scripts' && (
                      <ScriptsTab
                        uid={user.uid}
                        projects={workspace.projects}
                        scripts={workspace.scripts}
                        getIdToken={getIdToken}
                        onRefresh={loadWorkspace}
                        onUnsavedGuardChange={handleScriptUnsavedGuardChange}
                      />
                    )}
                    {activeTab === 'key-system' && (
                      <KeySystemTab
                        projects={workspace.projects}
                        scripts={workspace.scripts}
                        onRefresh={loadWorkspace}
                      />
                    )}
                    {activeTab === 'keys' && (
                      <KeysTab
                        uid={user.uid}
                        projects={workspace.projects}
                        keys={workspace.keys}
                        hwids={workspace.hwids}
                        activePlan={activePlan}
                        onRefresh={loadWorkspace}
                      />
                    )}
                    {activeTab === 'hwid' && (
                      <HwidTab
                        projects={workspace.projects}
                        hwids={workspace.hwids}
                        onRefresh={loadWorkspace}
                      />
                    )}
                    {activeTab === 'shield' && (
                      <AntiFetchTab
                        projects={workspace.projects}
                        securityEvents={workspace.securityEvents}
                        onRefresh={loadWorkspace}
                      />
                    )}
                    {activeTab === 'deploy' && (
                      <DeployTab
                        uid={user.uid}
                        projects={workspace.projects}
                        releases={workspace.releases}
                        onRefresh={loadWorkspace}
                      />
                    )}
                    {activeTab === 'api-logs' && (
                      <ApiLogsTab
                        logs={workspace.logs}
                        activePlan={activePlan}
                      />
                    )}
                    {activeTab === 'monitoring' && (
                      <MonitoringTab
                        uid={user.uid}
                        isAdmin={isAdmin}
                        projects={workspace.projects}
                        scripts={workspace.scripts}
                        logs={workspace.logs}
                        securityEvents={workspace.securityEvents}
                        getIdToken={getIdToken}
                      />
                    )}
                    {activeTab === 'analytics' && (
                      <AnalyticsTab
                        projects={workspace.projects}
                        keys={workspace.keys}
                        logs={workspace.logs}
                      />
                    )}
                    {activeTab === 'settings' && <SettingsTab />}
                  </motion.div>
                </AnimatePresence>
              )}
            </AppErrorBoundary>
          </div>
        </main>
      </div>

      <Dialog
        open={Boolean(pendingNavAction)}
        onOpenChange={(open) => {
          if (!open && !resolvingUnsavedNav) setPendingNavAction(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Unsaved Script Changes</DialogTitle>
            <DialogDescription>
              You have unsaved edits or obfuscated output in Script Hosting Studio. Do
              you want to save your changes or discard them before leaving?
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:flex-wrap sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={resolvingUnsavedNav}
              onClick={() => setPendingNavAction(null)}
            >
              Stay in Editor
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={resolvingUnsavedNav}
              onClick={() => {
                scriptUnsavedGuardRef.current?.discard();
                const next = pendingNavAction;
                setPendingNavAction(null);
                next?.();
              }}
            >
              Discard Changes
            </Button>
            <Button
              type="button"
              disabled={resolvingUnsavedNav}
              onClick={async () => {
                setResolvingUnsavedNav(true);
                const ok = await scriptUnsavedGuardRef.current?.save();
                setResolvingUnsavedNav(false);
                if (ok) {
                  const next = pendingNavAction;
                  setPendingNavAction(null);
                  next?.();
                }
              }}
            >
              {resolvingUnsavedNav ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
