'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ExternalLink,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DiscordOnboardingGate } from '@/components/discord-onboarding-gate';
import { useAuth } from '@/components/auth-context';

export function DiscordFailoverCard() {
  const { profile, discordServerConfig } = useAuth();
  const [relinkModalOpen, setRelinkModalOpen] = useState(false);

  return (
    <>
      <div className="min-w-0 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#8B5CF6]/15 text-[#A855F7]">
              <Bot className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-white">
                Discord Account &amp; Server Failover
              </h3>
              <p className="mt-0.5 text-xs text-[#92929D]">
                Install the ZeroAuth app to your Discord account, verify via 6-digit DM
                OTP, and access our Main or Backup community server.
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant={profile?.discordVerified ? 'outline' : 'default'}
            size="sm"
            onClick={() => setRelinkModalOpen(true)}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>
              {profile?.discordVerified
                ? 'Relink Discord via OTP'
                : 'Verify Discord Account'}
            </span>
          </Button>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="min-w-0 rounded-lg border border-[#23232D] bg-[#080808] p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#92929D]">Linked Discord Identity</span>
              {profile?.discordVerified ? (
                <span className="inline-flex shrink-0 items-center gap-1 text-[#34D399]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Verified
                </span>
              ) : (
                <span className="shrink-0 text-[#FBBF24]">Not Linked</span>
              )}
            </div>
            <p className="mt-2 font-mono text-sm font-medium text-white break-all">
              {profile?.discordVerified && profile.discordUserId
                ? `${profile.discordUsername || 'Discord User'} (${profile.discordUserId})`
                : 'No Discord account attached yet'}
            </p>
            {profile?.discordJoinedServer && profile.discordJoinedServer !== 'none' && (
              <p className="mt-1 text-[11px] text-[#92929D]">
                Assigned server slot:{' '}
                <span className="font-mono uppercase text-[#A855F7]">
                  {profile.discordJoinedServer}
                </span>
              </p>
            )}
          </div>

          <div className="min-w-0 rounded-lg border border-[#23232D] bg-[#080808] p-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#92929D]">Server Continuity</span>
              {discordServerConfig.mainGuildStatus === 'deleted' ? (
                <span className="inline-flex items-center gap-1 text-[#FBBF24]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Backup Failover Active
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[#34D399]">
                  <Server className="h-3.5 w-3.5" />
                  Main Online + Backup Ready
                </span>
              )}
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {discordServerConfig.mainInviteUrl &&
                discordServerConfig.mainGuildStatus !== 'deleted' && (
                  <a
                    href={discordServerConfig.mainInviteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#23232D] bg-[#15151B] px-3 py-1.5 text-[11px] font-medium text-white hover:border-[#8B5CF6]"
                  >
                    <span>Join {discordServerConfig.mainGuildName}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              {discordServerConfig.backupInviteUrl && (
                <a
                  href={discordServerConfig.backupInviteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-[11px] font-medium ${
                    discordServerConfig.mainGuildStatus === 'deleted'
                      ? 'border-[#FBBF24]/50 bg-[#FBBF24]/15 text-[#FBBF24]'
                      : 'border-[#23232D] bg-[#15151B] text-[#92929D] hover:text-white'
                  }`}
                >
                  <span>Backup: {discordServerConfig.backupGuildName}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {!discordServerConfig.mainInviteUrl &&
                !discordServerConfig.backupInviteUrl && (
                  <span className="text-[11px] text-[#92929D]">
                    Server invites can be configured by an administrator below or via
                    server environment variables.
                  </span>
                )}
            </div>
          </div>
        </div>
      </div>

      <Dialog open={relinkModalOpen} onOpenChange={setRelinkModalOpen}>
        <DialogContent className="max-w-xl border-[#23232D] bg-[#080808] p-4">
          <DialogHeader className="px-2">
            <DialogTitle className="text-base font-semibold text-white">
              Install ZeroAuth Bot &amp; Verify OTP
            </DialogTitle>
          </DialogHeader>
          <DiscordOnboardingGate
            mode="settings_modal"
            onCompleted={() => setRelinkModalOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
