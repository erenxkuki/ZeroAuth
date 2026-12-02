'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/components/auth-context';
import { parseJsonSafely } from '@/lib/http';
import { ZEROAUTH_DISCORD_BOT_USER_INSTALL_URL } from '@/lib/plans';
import { cn } from '@/lib/utils';

interface GuildStatusResponse {
  activeSlot: 'main' | 'backup';
  isFailover: boolean;
  failoverReason: string | null;
  mainGuildName: string;
  mainInviteUrl: string;
  mainGuildStatus: 'active' | 'deleted' | 'degraded';
  backupGuildName: string;
  backupInviteUrl: string;
  activeGuildId: string;
  activeGuildName: string;
  activeInviteUrl: string;
  autoFailoverEnabled: boolean;
  botUsername: string;
  directBotConfigured: boolean;
}

interface AttachStateResponse {
  ok?: boolean;
  status?: 'none' | 'waiting_bot' | 'otp_dispatched';
  pairCode?: string;
  maskedDiscordId?: string;
  discordUsername?: string;
  deliveryMode?: 'direct_dm_sent' | 'queued_for_bot_dm' | 'dm_blocked_queued_for_bot';
  botInviteUrl?: string;
  expiresAt?: string;
  guildStatus?: GuildStatusResponse;
}

interface DiscordOnboardingGateProps {
  mode?: 'gate' | 'settings_modal';
  onCompleted?: () => void;
  onSkipForNow?: () => void;
}

const OTP_BOX_COUNT = 6;

export function DiscordOnboardingGate({
  mode = 'gate',
  onCompleted,
  onSkipForNow,
}: DiscordOnboardingGateProps) {
  const { user, discordServerConfig, completeDiscordOnboarding, getIdToken } =
    useAuth();

  const [step, setStep] = useState<'attach' | 'verify_otp' | 'verified'>('attach');
  const [pairCode, setPairCode] = useState<string>('');
  const [botInviteUrl, setBotInviteUrl] = useState<string>(
    ZEROAUTH_DISCORD_BOT_USER_INSTALL_URL
  );
  const [pairedLabel, setPairedLabel] = useState<string>('');
  const [otpDigits, setOtpDigits] = useState<string[]>(() =>
    Array.from({ length: OTP_BOX_COUNT }, () => '')
  );
  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const [initializingAttach, setInitializingAttach] = useState(true);
  const [checkingOtp, setCheckingOtp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [probingGuild, setProbingGuild] = useState(false);
  const [copiedCommand, setCopiedCommand] = useState(false);
  const [deliveryNotice, setDeliveryNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [guildStatus, setGuildStatus] = useState<GuildStatusResponse>({
    activeSlot:
      discordServerConfig.mainGuildStatus === 'deleted' &&
      discordServerConfig.autoFailoverEnabled
        ? 'backup'
        : 'main',
    isFailover:
      discordServerConfig.mainGuildStatus === 'deleted' &&
      discordServerConfig.autoFailoverEnabled,
    failoverReason: null,
    mainGuildName: discordServerConfig.mainGuildName,
    mainInviteUrl: discordServerConfig.mainInviteUrl,
    mainGuildStatus: discordServerConfig.mainGuildStatus,
    backupGuildName: discordServerConfig.backupGuildName,
    backupInviteUrl: discordServerConfig.backupInviteUrl,
    activeGuildId:
      discordServerConfig.mainGuildStatus === 'deleted'
        ? discordServerConfig.backupGuildId
        : discordServerConfig.mainGuildId,
    activeGuildName:
      discordServerConfig.mainGuildStatus === 'deleted'
        ? discordServerConfig.backupGuildName
        : discordServerConfig.mainGuildName,
    activeInviteUrl:
      discordServerConfig.mainGuildStatus === 'deleted'
        ? discordServerConfig.backupInviteUrl
        : discordServerConfig.mainInviteUrl,
    autoFailoverEnabled: discordServerConfig.autoFailoverEnabled,
    botUsername: discordServerConfig.botUsername,
    directBotConfigured: false,
  });

  const [verifiedSummary, setVerifiedSummary] = useState<{
    discordLabel: string;
    activeGuildName: string;
    activeInviteUrl: string;
    isFailover: boolean;
  } | null>(null);

  const applyAttachState = useCallback(
    (attach: AttachStateResponse | undefined, notifyOtpReady = false) => {
      if (!attach) return;
      if (attach.guildStatus) {
        setGuildStatus(attach.guildStatus);
      }
      if (attach.botInviteUrl) {
        setBotInviteUrl(attach.botInviteUrl);
      }
      if (attach.pairCode) {
        setPairCode(attach.pairCode);
      }
      if (attach.status === 'otp_dispatched') {
        const label = attach.discordUsername
          ? `@${attach.discordUsername}`
          : attach.maskedDiscordId || 'your Discord DM';
        setPairedLabel(label);
        setDeliveryNotice(
          `Bot paired with ${label}. Enter the 6-digit OTP sent to your Discord DM.`
        );
        setStep((prev) => {
          if (prev !== 'verify_otp' && notifyOtpReady) {
            toast.success('6-digit OTP sent to your Discord DM!');
          }
          return prev === 'verified' ? 'verified' : 'verify_otp';
        });
      }
    },
    []
  );

  const initBotAttach = useCallback(
    async (regenerate = false) => {
      if (regenerate) {
        setInitializingAttach(true);
        setErrorMsg(null);
      }
      try {
        const token = await getIdToken();
        if (!token) return;
        const res = await fetch('/api/v1/discord/onboarding', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: 'init_bot_attach',
            regenerate,
          }),
        });
        const data = await parseJsonSafely<
          AttachStateResponse & { message?: string }
        >(res);
        if (!res.ok || !data?.ok) {
          setErrorMsg(data?.message || 'Unable to prepare bot installation.');
          return;
        }
        applyAttachState(data, false);
        if (regenerate) {
          setOtpDigits(Array.from({ length: OTP_BOX_COUNT }, () => ''));
          setStep('attach');
          setDeliveryNotice(null);
          toast.success('Generated a fresh pairing code.');
        }
      } catch {
        setErrorMsg('Failed to initialize Discord bot pairing.');
      } finally {
        setInitializingAttach(false);
      }
    },
    [getIdToken, applyAttachState]
  );

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        return initBotAttach(false);
      }
    });
    return () => {
      active = false;
    };
  }, [initBotAttach]);

  // Background poll every 3s while waiting for the user to attach the bot and pair
  useEffect(() => {
    if (step !== 'attach') return;
    let active = true;

    const timer = setInterval(async () => {
      try {
        const token = await getIdToken();
        if (!token || !active) return;
        const res = await fetch('/api/v1/discord/onboarding', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || !active) return;
        const data = await parseJsonSafely<{
          ok?: boolean;
          attachState?: AttachStateResponse;
        }>(res);
        if (active && data?.ok && data.attachState) {
          applyAttachState(data.attachState, true);
        }
      } catch {
        // Silent background poll retry
      }
    }, 3000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [step, getIdToken, applyAttachState]);

  useEffect(() => {
    if (step === 'verify_otp') {
      const id = setTimeout(() => {
        otpInputRefs.current[0]?.focus();
      }, 60);
      return () => clearTimeout(id);
    }
  }, [step]);

  const handleRefreshGuildHealth = async () => {
    setProbingGuild(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch('/api/v1/discord/onboarding?probe=true', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await parseJsonSafely<{
        ok?: boolean;
        guildStatus?: GuildStatusResponse;
        attachState?: AttachStateResponse;
      }>(res);
      if (data?.ok && data.attachState) {
        applyAttachState(data.attachState, true);
      } else if (data?.ok && data.guildStatus) {
        setGuildStatus(data.guildStatus);
      }
      if (data?.ok && data.guildStatus) {
        toast.success(
          data.guildStatus.isFailover
            ? 'Main server unavailable — Backup Server failover active.'
            : 'Main Discord server online.'
        );
      }
    } finally {
      setProbingGuild(false);
    }
  };

  const handleCheckAttachAndOpenOtp = async () => {
    setCheckingOtp(true);
    setErrorMsg(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication expired. Sign in again.');
      const res = await fetch('/api/v1/discord/onboarding', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'attach_status' }),
      });
      const data = await parseJsonSafely<{
        ok?: boolean;
        message?: string;
        attachState?: AttachStateResponse;
      }>(res);
      if (!res.ok || !data?.ok || !data.attachState) {
        setErrorMsg(data?.message || 'Unable to check bot pairing status.');
        return;
      }

      if (data.attachState.status === 'otp_dispatched') {
        applyAttachState(data.attachState, true);
        return;
      }

      setErrorMsg(
        `Waiting for ${guildStatus.botUsername} to pair your account. Install the app on your Discord account and run /verify ${pairCode || '...'} in DMs first.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to check pairing status.'
      );
    } finally {
      setCheckingOtp(false);
    }
  };

  const handleCopyCommand = async () => {
    if (!pairCode) return;
    try {
      await navigator.clipboard.writeText(`/verify ${pairCode}`);
      setCopiedCommand(true);
      toast.success('Copied /verify command!');
      setTimeout(() => setCopiedCommand(false), 1600);
    } catch {
      toast.error('Clipboard access unavailable.');
    }
  };

  const otpCode = otpDigits.join('');

  const handleOtpDigitChange = (index: number, rawValue: string) => {
    const clean = rawValue.replace(/[^0-9]/g, '');
    setErrorMsg(null);

    if (clean.length > 1) {
      const chars = clean.slice(0, OTP_BOX_COUNT).split('');
      setOtpDigits((prev) => {
        const next = [...prev];
        if (chars.length >= OTP_BOX_COUNT) {
          for (let i = 0; i < OTP_BOX_COUNT; i++) {
            next[i] = chars[i] || '';
          }
        } else {
          for (let i = 0; i < chars.length && index + i < OTP_BOX_COUNT; i++) {
            next[index + i] = chars[i];
          }
        }
        return next;
      });
      const nextFocus =
        clean.length >= OTP_BOX_COUNT
          ? OTP_BOX_COUNT - 1
          : Math.min(OTP_BOX_COUNT - 1, index + clean.length);
      otpInputRefs.current[nextFocus]?.focus();
      return;
    }

    setOtpDigits((prev) => {
      const next = [...prev];
      next[index] = clean;
      return next;
    });

    if (clean && index < OTP_BOX_COUNT - 1) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === 'Backspace') {
      if (otpDigits[index]) {
        e.preventDefault();
        setOtpDigits((prev) => {
          const next = [...prev];
          next[index] = '';
          return next;
        });
      } else if (index > 0) {
        e.preventDefault();
        setOtpDigits((prev) => {
          const next = [...prev];
          next[index - 1] = '';
          return next;
        });
        otpInputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < OTP_BOX_COUNT - 1) {
      e.preventDefault();
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData
      .getData('text')
      .replace(/[^0-9]/g, '')
      .slice(0, OTP_BOX_COUNT);
    if (!pasted) return;
    setErrorMsg(null);
    const next = Array.from({ length: OTP_BOX_COUNT }, (_, idx) => pasted[idx] || '');
    setOtpDigits(next);
    const focusIdx = Math.min(OTP_BOX_COUNT - 1, pasted.length);
    otpInputRefs.current[focusIdx]?.focus();
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!/^[0-9]{6}$/.test(otpCode)) {
      setErrorMsg('Fill all 6 OTP cubes with the code from your Discord DM.');
      return;
    }

    setBusy(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication expired. Sign in again.');

      const res = await fetch('/api/v1/discord/onboarding', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'verify_otp',
          otpCode,
        }),
      });

      const data = await parseJsonSafely<{
        ok?: boolean;
        message?: string;
        verifiedDiscord?: {
          discordUserId: string;
          discordUsername: string;
          discordJoinedServer: 'main' | 'backup';
          discordLinkedAt: string;
          activeGuildName: string;
          activeInviteUrl: string;
          isFailover: boolean;
        };
      }>(res);

      if (!res.ok || !data?.ok || !data.verifiedDiscord) {
        setErrorMsg(data?.message || 'Invalid or expired OTP.');
        return;
      }

      await completeDiscordOnboarding({
        discordUserId: data.verifiedDiscord.discordUserId,
        discordUsername: data.verifiedDiscord.discordUsername,
        discordJoinedServer: data.verifiedDiscord.discordJoinedServer,
        discordLinkedAt: data.verifiedDiscord.discordLinkedAt,
      });

      setVerifiedSummary({
        discordLabel:
          data.verifiedDiscord.discordUsername ||
          data.verifiedDiscord.discordUserId,
        activeGuildName: data.verifiedDiscord.activeGuildName,
        activeInviteUrl: data.verifiedDiscord.activeInviteUrl,
        isFailover: data.verifiedDiscord.isFailover,
      });
      setStep('verified');
      toast.success('Discord account verified and linked!');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to verify Discord OTP.'
      );
    } finally {
      setBusy(false);
    }
  };

  const containerClass =
    mode === 'gate'
      ? 'flex min-h-screen flex-col items-center justify-center bg-[#080808] px-4 sm:px-6 py-10'
      : 'w-full';

  return (
    <div className={containerClass}>
      <div className="w-full max-w-lg rounded-xl border border-[#23232D] bg-[#15151B] p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#8B5CF6]/15 text-[#A855F7]">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">
                Install ZeroAuth Bot &amp; Verify
              </h1>
              <p className="text-xs text-[#92929D]">
                Google account ready ({user?.email || 'verified'}) · Discord Account Install + DM OTP
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleRefreshGuildHealth()}
            disabled={probingGuild}
            title="Check Main & Backup Discord server status"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#23232D] bg-[#080808] px-2.5 py-1.5 text-[11px] font-medium text-[#D4D4DC] hover:border-[#8B5CF6] hover:text-white cursor-pointer"
          >
            <RefreshCw
              className={`h-3 w-3 ${probingGuild ? 'animate-spin text-[#A855F7]' : ''}`}
            />
            <span>Check Server</span>
          </button>
        </div>

        {/* Main & Backup Server Status Card */}
        <div
          className={`mt-5 rounded-lg border p-4 text-xs ${
            guildStatus.isFailover
              ? 'border-[#FBBF24]/40 bg-[#FBBF24]/10'
              : 'border-[#23232D] bg-[#080808]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-medium text-white">
              {guildStatus.isFailover ? (
                <AlertTriangle className="h-4 w-4 text-[#FBBF24]" />
              ) : (
                <Server className="h-4 w-4 text-[#34D399]" />
              )}
              <span>
                {guildStatus.isFailover
                  ? `Backup Failover Active: ${guildStatus.activeGuildName}`
                  : `Target Server: ${guildStatus.activeGuildName}`}
              </span>
            </div>
            <span
              className={`rounded px-2 py-0.5 font-mono text-[10px] ${
                guildStatus.isFailover
                  ? 'bg-[#FBBF24]/20 text-[#FBBF24]'
                  : 'bg-[#34D399]/15 text-[#34D399]'
              }`}
            >
              {guildStatus.isFailover ? 'BACKUP ACTIVE' : 'MAIN ONLINE'}
            </span>
          </div>

          <p className="mt-1.5 text-[11px] leading-relaxed text-[#92929D]">
            {guildStatus.isFailover
              ? guildStatus.failoverReason ||
                'Main Discord server was deleted or unreachable. Automatically failed over to our Backup Server.'
              : `Install ${guildStatus.botUsername} onto your Discord account (Add to My Apps) to receive a 6-digit verification OTP directly in your Discord DM.`}
          </p>

          {guildStatus.activeInviteUrl && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <a
                href={guildStatus.activeInviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-[#23232D] bg-[#15151B] px-3 py-1.5 text-[11px] font-medium text-[#A855F7] hover:border-[#8B5CF6] hover:text-white"
              >
                <span>
                  Join {guildStatus.isFailover ? 'Backup' : 'Main'} Server
                </span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-[#F87171]/30 bg-[#F87171]/10 px-3.5 py-2.5 text-xs text-[#F87171]"
          >
            {errorMsg}
          </div>
        )}

        {deliveryNotice && step !== 'verified' && (
          <div className="mt-4 rounded-lg border border-[#8B5CF6]/40 bg-[#8B5CF6]/10 px-3.5 py-2.5 text-xs text-[#E4E4EB]">
            {deliveryNotice}
          </div>
        )}

        {step === 'attach' && (
          <div className="mt-5 space-y-4">
            {/* Step 1: Attach Bot via Discord OAuth2 */}
            <div className="rounded-lg border border-[#23232D] bg-[#080808] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">
                  1. Install ZeroAuth Bot to Your Discord Profile
                </span>
                <span className="rounded bg-[#8B5CF6]/15 px-2 py-0.5 font-mono text-[10px] text-[#A855F7]">
                  Add to My Apps
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-[#92929D]">
                Install <span className="text-white">{guildStatus.botUsername}</span>{' '}
                onto your personal Discord profile (choose &quot;Add to My Apps&quot; — no server or manual Discord ID needed).
              </p>
              {botInviteUrl ? (
                <a
                  href={botInviteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#8B5CF6] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#7C3AED]"
                >
                  <Bot className="h-4 w-4" />
                  <span>Install Bot to My Discord Profile</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : (
                <div className="rounded-lg border border-[#23232D] bg-[#101014] px-3 py-2 text-[11px] text-[#92929D]">
                  Set <code className="font-mono text-[#D4D4DC]">NEXT_PUBLIC_DISCORD_CLIENT_ID</code> in{' '}
                  <code className="font-mono text-[#D4D4DC]">.env.local</code> to enable one-click bot installation, or skip this step for now.
                </div>
              )}
            </div>

            {/* Step 2: Pair with Bot to trigger DM OTP */}
            <div className="rounded-lg border border-[#23232D] bg-[#080808] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">
                  2. Receive 6-Digit OTP via Bot DM
                </span>
                <button
                  type="button"
                  onClick={() => void initBotAttach(true)}
                  disabled={initializingAttach}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A855F7] hover:text-white cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${initializingAttach ? 'animate-spin' : ''}`}
                  />
                  <span>New Code</span>
                </button>
              </div>
              <p className="text-[11px] leading-relaxed text-[#92929D]">
                After installing the app on your Discord account, run this one-time command in DMs (or any chat) to receive your 6-digit OTP:
              </p>

              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#23232D] bg-[#15151B] px-3 py-2.5">
                <code className="font-mono text-xs font-semibold text-[#34D399] truncate">
                  {pairCode ? `/verify ${pairCode}` : 'Generating code...'}
                </code>
                <button
                  type="button"
                  disabled={!pairCode}
                  onClick={() => void handleCopyCommand()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[#23232D] bg-[#080808] px-2.5 py-1 text-[11px] font-medium text-[#D4D4DC] hover:border-[#8B5CF6] hover:text-white cursor-pointer"
                >
                  {copiedCommand ? (
                    <>
                      <Check className="h-3 w-3 text-[#34D399]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#92929D]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#34D399] animate-pulse" />
                  Waiting for bot pairing &amp; OTP dispatch...
                </span>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              className="w-full"
              size="lg"
              disabled={checkingOtp}
              onClick={() => void handleCheckAttachAndOpenOtp()}
            >
              <KeyRound className="h-4 w-4" />
              <span>
                {checkingOtp
                  ? 'Checking Bot Pairing...'
                  : 'I Installed the Bot — Enter 6-Digit OTP'}
              </span>
            </Button>
          </div>
        )}

        {step === 'verify_otp' && (
          <form onSubmit={handleVerifyOtp} className="mt-5 space-y-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-[#D4D4DC]">
                  Enter 6-Digit OTP from {guildStatus.botUsername} DM
                </label>
                {pairedLabel && (
                  <span className="font-mono text-[11px] text-[#34D399]">
                    Paired: {pairedLabel}
                  </span>
                )}
              </div>

              {/* 6 Individual Cube Boxes for OTP */}
              <div
                className="grid grid-cols-6 gap-2 sm:gap-3"
                role="group"
                aria-label="6-digit verification code"
              >
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      otpInputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                    aria-label={`OTP digit ${idx + 1}`}
                    value={digit}
                    onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                    onPaste={handleOtpPaste}
                    onFocus={(e) => e.target.select()}
                    className={cn(
                      'aspect-square w-full rounded-xl border-2 bg-[#080808] text-center font-mono text-xl sm:text-2xl font-bold text-white transition-all focus:outline-none',
                      digit
                        ? 'border-[#8B5CF6] bg-[#101018] shadow-[0_0_14px_rgba(139,92,246,0.22)]'
                        : 'border-[#23232D] hover:border-[#3A3A4A]',
                      'focus:border-[#A855F7] focus:ring-2 focus:ring-[#8B5CF6]/30'
                    )}
                  />
                ))}
              </div>

              <p className="text-center text-[11px] text-[#92929D]">
                Tip: Paste the full 6-digit code into any box to fill all cubes automatically.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Button
                type="submit"
                className="flex-1"
                size="lg"
                disabled={busy || otpCode.length !== OTP_BOX_COUNT}
              >
                <KeyRound className="h-4 w-4" />
                <span>
                  {busy ? 'Verifying OTP...' : 'Verify OTP & Link Discord'}
                </span>
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setOtpDigits(Array.from({ length: OTP_BOX_COUNT }, () => ''));
                  setStep('attach');
                  setErrorMsg(null);
                }}
              >
                Reinstall / Back
              </Button>
            </div>
          </form>
        )}

        {step === 'verified' && verifiedSummary && (
          <div className="mt-5 space-y-4">
            <div className="rounded-lg border border-[#34D399]/30 bg-[#34D399]/10 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#34D399]">
                <CheckCircle2 className="h-4 w-4" />
                <span>Discord Verified &amp; Server Access Ready</span>
              </div>
              <p className="mt-1.5 text-xs text-[#E4E4EB]">
                Your Google account is now linked to{' '}
                <span className="font-mono font-medium">
                  {verifiedSummary.discordLabel}
                </span>
                .
                {verifiedSummary.isFailover
                  ? ` Main server was unavailable, so you have been assigned to Backup Server (${verifiedSummary.activeGuildName}).`
                  : ` Assigned server: ${verifiedSummary.activeGuildName}.`}
              </p>
              {verifiedSummary.activeInviteUrl && (
                <a
                  href={verifiedSummary.activeInviteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[#8B5CF6] px-4 py-2 text-xs font-medium text-white hover:bg-[#7C3AED]"
                >
                  <span>Join {verifiedSummary.activeGuildName}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>

            {onCompleted && (
              <Button
                type="button"
                className="w-full"
                size="lg"
                onClick={onCompleted}
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Continue to Developer Console</span>
              </Button>
            )}
          </div>
        )}

        {step !== 'verified' && onSkipForNow && (
          <div className="mt-6 flex items-center justify-between border-t border-[#23232D] pt-4 text-xs text-[#92929D]">
            <span>You can also install the bot &amp; verify Discord anytime in Settings.</span>
            <button
              type="button"
              onClick={onSkipForNow}
              className="font-medium text-[#A855F7] hover:text-white cursor-pointer whitespace-nowrap"
            >
              Link Later &rarr;
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
