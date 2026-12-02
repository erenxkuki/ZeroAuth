'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { TurnstileWidget } from '@/components/turnstile-widget';
import { SubdomainLink } from '@/components/subdomain-link';
import { parseJsonSafely } from '@/lib/http';
import type {
  KeyCheckpointProvider,
  KeySystemConfig,
  RobloxGuiConfig,
} from '@/lib/plans';
import { cn } from '@/lib/utils';

interface PortalPayload {
  found: boolean;
  isDemo: boolean;
  projectId: string;
  slug: string;
  projectName: string;
  keySystemConfig: KeySystemConfig;
  robloxGuiConfig: RobloxGuiConfig;
}

const PROVIDER_META: Record<
  KeyCheckpointProvider,
  { label: string; description: string; badge: string; badgeColor: string }
> = {
  lootlabs: {
    label: 'LootLabs Anti-Bypass Gate',
    description:
      'Complete the sponsored LootLabs task step. Referrer, dwell timer, and one-time click_id validation are enforced.',
    badge: 'LootLabs',
    badgeColor: 'bg-[#101014] text-[#10B981] border border-[#10B981]/40',
  },
  linkvertise: {
    label: 'Linkvertise Gateway',
    description:
      'Complete the Linkvertise gateway to verify your cryptographic anti-bypass hash and session signature.',
    badge: 'Linkvertise',
    badgeColor: 'bg-[#101014] text-[#3B82F6] border border-[#3B82F6]/40',
  },
  workink: {
    label: 'Work.ink Checkpoint',
    description:
      'Complete the Work.ink step to validate your single-use token and unlock the next stage.',
    badge: 'Work.ink',
    badgeColor: 'bg-[#101014] text-[#F59E0B] border border-[#F59E0B]/40',
  },
  chained: {
    label: 'ZeroAuth Multi-Service Gate',
    description:
      'Multi-provider checkpoint chain secured with HMAC-SHA256 callback validation.',
    badge: 'ZeroAuth Chain',
    badgeColor: 'bg-[#8B5CF6]/15 text-[#A855F7]',
  },
  turnstile: {
    label: 'ZeroAuth Anti-Bypass Check',
    description:
      'Verified browser challenge with automatic dwell timer and replay protection.',
    badge: 'Turnstile',
    badgeColor: 'bg-[#8B5CF6]/15 text-[#A855F7]',
  },
  custom: {
    label: 'Creator Sponsor Checkpoint',
    description:
      'Complete the creator checkpoint step and confirm cryptographic verification.',
    badge: 'Custom URL',
    badgeColor: 'bg-[#23232D] text-[#D4D4DC]',
  },
};

function getStepProvider(
  cfg: KeySystemConfig,
  step: number
): KeyCheckpointProvider {
  if (cfg.provider === 'chained') {
    const chain = cfg.providerChain || [];
    const candidate = chain[Math.max(0, step - 1)];
    if (candidate && candidate !== 'chained') return candidate;
    const cycle: KeyCheckpointProvider[] = [
      'lootlabs',
      'linkvertise',
      'workink',
      'turnstile',
    ];
    return cycle[(Math.max(1, step) - 1) % cycle.length];
  }
  return cfg.provider;
}

export function GetKeyPortal({ slug }: { slug: string }) {
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [portal, setPortal] = useState<PortalPayload | null>(null);
  const [sessionToken, setSessionToken] = useState<string>('');
  const [currentStep, setCurrentStep] = useState(1);
  const [totalSteps, setTotalSteps] = useState(2);
  const [activeProvider, setActiveProvider] =
    useState<KeyCheckpointProvider>('lootlabs');
  const [countdown, setCountdown] = useState(0);
  const [readyToClaimCallback, setReadyToClaimCallback] = useState(false);
  const [bypassAlert, setBypassAlert] = useState<{
    code: string;
    message: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string>('');
  const [turnstileReady, setTurnstileReady] = useState(false);
  const [issuedKey, setIssuedKey] = useState<{
    keyCode: string;
    expiresAt: string;
    durationHours: number;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    const init = async () => {
      setLoading(true);
      setNotFound(false);

      const sp =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search)
          : new URLSearchParams();
      const returnedSession = sp.get('session') || '';
      const verifiedStep = sp.get('verified_step') || '';
      const readyFlag = sp.get('ready_to_claim') === '1';
      const bypassError = sp.get('bypass_error') || '';
      const bypassMsg = sp.get('bypass_msg') || '';

      if (bypassError) {
        setBypassAlert({
          code: bypassError,
          message:
            bypassMsg ||
            'Anti-bypass shield rejected this attempt. Please complete the checkpoint normally.',
        });
      }

      try {
        // Restore existing session when returning from LootLabs/Linkvertise/Work.ink callback
        if (returnedSession) {
          const restoreRes = await fetch(
            `/api/v1/keysystem?slug=${encodeURIComponent(slug)}&session=${encodeURIComponent(
              returnedSession
            )}`
          );
          if (restoreRes.ok) {
            const restoreData = await parseJsonSafely<{
              ok?: boolean;
              portal?: PortalPayload;
              session?: {
                ok?: boolean;
                sessionToken?: string;
                currentStep?: number;
                totalSteps?: number;
                currentProvider?: KeyCheckpointProvider;
                remainingSeconds?: number;
                issuedKey?: string;
                issuedExpiresAt?: string;
              } | null;
            }>(restoreRes);
            if (active && restoreData?.ok && restoreData.portal && restoreData.session?.ok) {
              const s = restoreData.session;
              setPortal(restoreData.portal);
              setSessionToken(s.sessionToken || returnedSession);
              setCurrentStep(s.currentStep || 1);
              setTotalSteps(s.totalSteps || 2);
              setActiveProvider(
                s.currentProvider ||
                  getStepProvider(restoreData.portal.keySystemConfig, s.currentStep || 1)
              );
              setCountdown(readyFlag ? 0 : s.remainingSeconds ?? 0);
              setReadyToClaimCallback(readyFlag);
              setTurnstileReady(false);
              if (s.issuedKey) {
                setIssuedKey({
                  keyCode: s.issuedKey,
                  expiresAt: s.issuedExpiresAt || '',
                  durationHours:
                    restoreData.portal.keySystemConfig.keyDurationHours || 24,
                });
              }
              if (verifiedStep && !bypassError) {
                toast.success(`Checkpoint ${verifiedStep} verified via callback.`);
              }
              setLoading(false);
              return;
            }
          }
        }

        const res = await fetch('/api/v1/keysystem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'start', slug }),
        });
        const data = await parseJsonSafely<{
          ok?: boolean;
          sessionToken?: string;
          currentStep?: number;
          totalSteps?: number;
          currentProvider?: KeyCheckpointProvider;
          antiBypassSeconds?: number;
          portal?: PortalPayload;
        }>(res);
        if (!active) return;
        if (!res.ok || !data?.ok || !data.portal) {
          setNotFound(true);
          return;
        }
        setPortal(data.portal);
        setSessionToken(data.sessionToken || '');
        setCurrentStep(data.currentStep || 1);
        setTotalSteps(data.totalSteps || 2);
        setActiveProvider(
          data.currentProvider ||
            getStepProvider(data.portal.keySystemConfig, data.currentStep || 1)
        );
        setCountdown(data.antiBypassSeconds || 5);
        setTurnstileReady(false);
      } catch {
        if (active) setNotFound(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  const handleContinueCheckpoint = async () => {
    if (!sessionToken || !portal) return;
    setBypassAlert(null);
    setBusy(true);

    try {
      const cfg = portal.keySystemConfig;
      const stepProv = getStepProvider(cfg, currentStep);
      const hasExternalTarget =
        !readyToClaimCallback &&
        ((stepProv === 'linkvertise' && Boolean(cfg.linkvertiseUserId || cfg.checkpointUrl)) ||
          ((stepProv === 'lootlabs' ||
            stepProv === 'workink' ||
            stepProv === 'custom') &&
            Boolean(cfg.checkpointUrl)));

      // Generate LinkForge / LootLabs encrypted monetized link when external provider is configured
      if (hasExternalTarget && (currentStep < totalSteps || !readyToClaimCallback)) {
        const linkRes = await fetch('/api/v1/keysystem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'create_checkpoint_link',
            slug: portal.slug,
            sessionToken,
            step: currentStep,
          }),
        });
        const linkData = await parseJsonSafely<{
          ok?: boolean;
          mode?: string;
          monetizedUrl?: string;
        }>(linkRes);
        if (
          linkRes.ok &&
          linkData?.ok &&
          linkData.monetizedUrl &&
          linkData.mode !== 'internal_signed_gate'
        ) {
          window.location.href = linkData.monetizedUrl;
          return;
        }
      }

      if (currentStep < totalSteps) {
        const res = await fetch('/api/v1/keysystem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'advance', sessionToken }),
        });
        const data = await parseJsonSafely<{
          ok?: boolean;
          errorCode?: string;
          message?: string;
          currentStep?: number;
          currentProvider?: KeyCheckpointProvider;
          remainingSeconds?: number;
        }>(res);
        if (!res.ok || !data?.ok) {
          if (data?.remainingSeconds) setCountdown(data.remainingSeconds);
          setBypassAlert({
            code: data?.errorCode || 'ZA_ANTI_BYPASS',
            message: data?.message || 'Please complete the anti-bypass timer.',
          });
          toast.error(data?.message || 'Please complete the anti-bypass timer.');
          return;
        }
        const nextStep = data.currentStep || currentStep + 1;
        setCurrentStep(nextStep);
        setActiveProvider(
          data.currentProvider || getStepProvider(portal.keySystemConfig, nextStep)
        );
        setCountdown(portal.keySystemConfig.antiBypassSeconds || 5);
        toast.success(data.message || 'Checkpoint verified.');
      } else {
        const res = await fetch('/api/v1/keysystem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'claim',
            sessionToken,
            turnstileToken: turnstileToken || undefined,
          }),
        });
        const data = await parseJsonSafely<{
          ok?: boolean;
          errorCode?: string;
          message?: string;
          keyCode?: string;
          expiresAt?: string;
          durationHours?: number;
        }>(res);
        if (!res.ok || !data?.ok || !data.keyCode) {
          setBypassAlert({
            code: data?.errorCode || 'ZA_ANTI_BYPASS',
            message: data?.message || 'Unable to mint key yet.',
          });
          toast.error(data?.message || 'Unable to mint key yet.');
          return;
        }
        setIssuedKey({
          keyCode: data.keyCode,
          expiresAt: data.expiresAt || '',
          durationHours: data.durationHours || 24,
        });
        toast.success('24-hour Roblox script key generated.');
      }
    } catch {
      toast.error('Network error verifying checkpoint.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyKey = async () => {
    if (!issuedKey) return;
    try {
      await navigator.clipboard.writeText(issuedKey.keyCode);
      setCopied(true);
      toast.success('Key copied! Paste it into your Roblox script UI.');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Clipboard unavailable.');
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-[#23232D] bg-[#15151B] p-10 text-center">
        <p className="text-sm text-[#92929D]">
          Initializing anti-bypass checkpoint session...
        </p>
      </div>
    );
  }

  if (notFound || !portal) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-[#23232D] bg-[#15151B] p-10 text-center">
        <Lock className="mx-auto h-8 w-8 text-[#92929D]" />
        <h1 className="mt-4 text-xl font-bold text-white">
          Key System Not Found
        </h1>
        <p className="mt-2 text-sm text-[#92929D]">
          No active project matched slug &ldquo;{slug}&rdquo;. Ask the script
          creator for their <code className="font-mono text-white">key.zeroauth.qd.je/&lt;slug&gt;</code> link or try <strong className="text-white">Zero Hub (DEMO)</strong>.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <SubdomainLink
            href="/get-key/demo"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#8B5CF6] px-5 text-sm font-medium text-white hover:bg-[#7C3AED]"
          >
            Open Zero Hub (DEMO)
            <ArrowRight className="h-4 w-4" />
          </SubdomainLink>
          <SubdomainLink
            href="/"
            className="inline-flex h-10 items-center rounded-lg border border-[#23232D] bg-[#101014] px-5 text-sm font-medium text-white hover:bg-[#1C1C24]"
          >
            Back Home
          </SubdomainLink>
        </div>
      </div>
    );
  }

  const accent = portal.robloxGuiConfig.accentColor || '#8B5CF6';
  const providerInfo =
    PROVIDER_META[activeProvider] || PROVIDER_META[portal.keySystemConfig.provider];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto max-w-xl rounded-xl border border-[#23232D] bg-[#15151B] overflow-hidden"
    >
      <div className="h-1 w-full" style={{ backgroundColor: accent }} />

      <div className="p-7 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {portal.isDemo && (
                <span className="rounded bg-[#F59E0B]/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#F59E0B]">
                  DEMO
                </span>
              )}
              <p className="text-xs font-medium text-[#92929D]">
                {portal.isDemo
                  ? 'ZeroAuth Key System Demo'
                  : 'ZeroAuth Script Key Portal'}
                <span aria-hidden="true"> · </span>
                <span className="tabular-nums">
                  {portal.keySystemConfig.keyDurationHours}h Key
                </span>
              </p>
            </div>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white">
              {portal.isDemo
                ? 'Zero Hub (DEMO)'
                : portal.robloxGuiConfig.hubTitle || portal.projectName}
            </h1>
            <p className="mt-1 text-sm text-[#92929D]">
              {portal.robloxGuiConfig.subtitle}
            </p>
          </div>

          {portal.robloxGuiConfig.discordInvite && (
            <a
              href={portal.robloxGuiConfig.discordInvite}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#23232D] bg-[#101014] px-3 text-xs font-medium text-[#D4D4DC] hover:text-white transition-colors whitespace-nowrap"
            >
              <span>Discord</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        {portal.isDemo && (
          <div className="mt-5 rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-4 py-3 text-xs text-[#FDE68A]">
            <span className="font-semibold text-[#F59E0B]">DEMO MODE:</span>{' '}
            This is <strong className="text-white">Zero Hub (DEMO)</strong>. Live
            projects use <code className="font-mono text-white">key.zeroauth.qd.je/&lt;slug&gt;</code>{' '}
            for keys and <code className="font-mono text-white">api.zeroauth.qd.je</code> for script loadstrings.
          </div>
        )}

        {/* Step Progress Strip */}
        <div className="mt-7">
          <div className="flex items-center justify-between text-xs text-[#92929D]">
            <span>
              {issuedKey
                ? 'Verification complete'
                : `Checkpoint ${currentStep} of ${totalSteps}`}
            </span>
            <span className="font-mono tabular-nums text-white">
              {issuedKey
                ? '100%'
                : `${Math.round(((currentStep - 1) / totalSteps) * 100)}%`}
            </span>
          </div>
          <div
            className="mt-2 grid gap-2"
            style={{ gridTemplateColumns: `repeat(${totalSteps}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: totalSteps }).map((_, idx) => {
              const stepNum = idx + 1;
              const completed = Boolean(issuedKey) || stepNum < currentStep;
              const active = !issuedKey && stepNum === currentStep;
              return (
                <div
                  key={stepNum}
                  className={cn(
                    'h-2 rounded-full transition-colors',
                    completed ? 'bg-[#34D399]' : active ? 'bg-[#8B5CF6]' : 'bg-[#080808]'
                  )}
                  style={active ? { backgroundColor: accent } : undefined}
                />
              );
            })}
          </div>
        </div>

        {bypassAlert && (
          <div className="mt-6 flex items-start gap-3 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-4 text-xs">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
            <div>
              <p className="font-mono font-semibold text-[#F87171]">
                {bypassAlert.code}
              </p>
              <p className="mt-0.5 text-[#FCA5A5]">{bypassAlert.message}</p>
            </div>
          </div>
        )}

        {issuedKey ? (
          <div className="mt-8 space-y-5">
            <div className="rounded-xl border border-[#34D399]/30 bg-[#080808] p-6">
              <div className="flex items-center gap-2 text-xs font-medium text-[#34D399]">
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {portal.isDemo ? 'DEMO License Key Forged' : 'License Key Forged'} · Valid for {issuedKey.durationHours} Hours
                </span>
              </div>
              <p className="mt-4 break-all font-mono text-lg font-bold tracking-wider text-white">
                {issuedKey.keyCode}
              </p>
              <p className="mt-2 text-xs text-[#92929D] tabular-nums">
                Expires {new Date(issuedKey.expiresAt).toLocaleString('en-US')} · HWID
                locks on first Roblox execution
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Button className="flex-1" size="lg" onClick={handleCopyKey}>
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-[#34D399]" />
                    Copied Key
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Copy License Key
                  </>
                )}
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-8 space-y-5">
            <div className="rounded-xl border border-[#23232D] bg-[#080808] p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-white flex flex-wrap items-center gap-2">
                  <span>{providerInfo.label}</span>
                  <span className={cn('rounded px-2 py-0.5 font-mono text-[10px] font-semibold', providerInfo.badgeColor)}>
                    {providerInfo.badge}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#92929D] tabular-nums">
                  <Clock className="h-3.5 w-3.5" />
                  {countdown > 0 ? `${countdown}s anti-bypass` : 'Ready'}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#92929D]">
                {providerInfo.description}
              </p>
            </div>

            {currentStep === totalSteps &&
              Boolean((process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '').trim()) && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#D4D4DC]">
                  Complete Cloudflare Turnstile Verification:
                </p>
                <TurnstileWidget
                  action="get_key_checkpoint"
                  onToken={(tok) => {
                    setTurnstileToken(tok);
                    setTurnstileReady(true);
                  }}
                  onExpire={() => {
                    setTurnstileToken('');
                    setTurnstileReady(false);
                  }}
                  onError={() => {
                    setTurnstileToken('');
                    setTurnstileReady(false);
                  }}
                />
              </div>
            )}

            <Button
              size="lg"
              className="w-full"
              disabled={
                busy ||
                countdown > 0 ||
                (currentStep === totalSteps &&
                  Boolean((process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '').trim()) &&
                  !turnstileReady)
              }
              onClick={() => void handleContinueCheckpoint()}
            >
              {busy ? (
                'Verifying checkpoint...'
              ) : countdown > 0 ? (
                `Please wait ${countdown}s...`
              ) : currentStep < totalSteps ? (
                <>
                  <span>
                    Continue to Checkpoint {currentStep + 1} of {totalSteps}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </>
              ) : (
                <>
                  <KeyRound className="h-4 w-4" />
                  <span>
                    {portal.isDemo
                      ? `Generate Demo ${portal.keySystemConfig.keyDurationHours}h Key`
                      : `Generate ${portal.keySystemConfig.keyDurationHours}h Roblox Key`}
                  </span>
                </>
              )}
            </Button>

            <div className="flex items-center justify-between border-t border-[#23232D] pt-4 text-xs text-[#92929D]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[#8B5CF6]" />
                <span>HMAC Anti-Bypass &amp; HWID Lock Active</span>
              </span>
              <SubdomainLink href="/dashboard" className="hover:text-white transition-colors">
                Creator Console
              </SubdomainLink>
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
}
