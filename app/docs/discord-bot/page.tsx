'use client';

import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  ExternalLink,
  KeyRound,
  Lock,
  Settings2,
  ShieldCheck,
} from 'lucide-react';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { SubdomainLink } from '@/components/subdomain-link';
import { SplitText } from '@/components/motion/split-text';
import { ZEROAUTH_DISCORD_BOT_INVITE_URL } from '@/lib/plans';

const BOT_ACTIONS = [
  {
    action: 'status',
    access: 'Public / Member',
    method: 'GET or POST',
    purpose:
      'Returns project health, script list, and Get-Key portal config. Cached for 20s (X-ZeroAuth-Cache).',
  },
  {
    action: 'link_discord',
    access: 'Member Self-Service',
    method: 'POST',
    purpose:
      'Validates a license key, redeems it if unredeemed, and binds it to the caller Discord User ID (/redeem). Automatically invalidates affected read caches.',
  },
  {
    action: 'get_loader',
    access: 'Member Self-Service',
    method: 'POST',
    purpose:
      'Generates a personalized 1-line Roblox loadstring pre-populated with the user linked key + project Get-Key URL (/getscript). Cached for 30s.',
  },
  {
    action: 'reset_hwid',
    access: 'Member (Self) / Owner (Bypass)',
    method: 'POST',
    purpose:
      'Clears bound hardware devices for the caller Discord ID while enforcing hwidResetCooldownHours. Passing bypassCooldown or another user key is Server Owner Only.',
  },
  {
    action: 'lookup_key',
    access: 'Member (Self) / Owner (Any)',
    method: 'POST',
    purpose:
      'Inspects key type, expiration, bound device count, and masked HWID previews. Looking up another user or raw key is Server Owner Only.',
  },
  {
    action: 'panel_info',
    access: 'Server Owner Only',
    method: 'POST',
    purpose:
      'Fetches full deployment metrics and panel configuration for spawning or updating the interactive buyer panel (/panel). Restricted strictly to the Server Owner.',
  },
  {
    action: 'mint_key',
    access: 'Server Owner Only',
    method: 'POST',
    purpose:
      'Mints 1-10 permanent, timed, or subscription keys directly from Discord (/genkey) and optionally binds the first key to a Discord user. Server Owner Only.',
  },
  {
    action: 'revoke_key',
    access: 'Server Owner Only',
    method: 'POST',
    purpose:
      'Immediately revokes a license key (/revoke) so subsequent executor authentication requests fail with ZA_KEY_REVOKED. Server Owner Only.',
  },
];

export default function DiscordBotDocsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#080808] text-white">
      <SiteHeader />
      <main className="flex-1">
        <div className="mx-auto max-w-5xl px-6 py-12 space-y-10">
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-medium text-[#A855F7]">
              <Bot className="h-4 w-4" />
              <span>ZeroAuth Discord Bot Integration &amp; Server Setup</span>
            </div>

            <SplitText
              as="h1"
              text="Add &amp; Configure the Discord Bot"
              className="text-3xl font-bold tracking-tight text-white md:text-4xl"
            />

            <p className="max-w-3xl text-base leading-relaxed text-[#92929D]">
              Add the official ZeroAuth Discord bot to your community server, save your Guild ID
              and Server Owner Discord ID inside your project&apos;s{' '}
              <span className="font-medium text-white">Deploy &amp; SDK</span> settings, and
              manage buyers cleanly. Sensitive server commands are strictly restricted to the{' '}
              <span className="font-medium text-white">Discord Server Owner only</span>.
            </p>
          </div>

          {/* Official Bot Invite Card */}
          <section className="rounded-xl border border-[#23232D] bg-[#101014] p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5 max-w-2xl">
                <div className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-[#A855F7]" />
                  <h2 className="text-base font-semibold text-white">
                    Invite ZeroAuth Bot to Your Discord Server
                  </h2>
                  <span className="rounded bg-[#34D399]/15 px-2 py-0.5 font-mono text-[10px] font-medium text-[#34D399]">
                    OAuth2 Invite Active
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#92929D]">
                  Authorize the official ZeroAuth Discord bot on your main and backup Discord
                  servers. Administrator / role permissions let the bot deliver buyer panels, assign
                  verified roles, and trigger automatic backup failover.
                </p>
              </div>

              {ZEROAUTH_DISCORD_BOT_INVITE_URL ? (
                <a
                  href={ZEROAUTH_DISCORD_BOT_INVITE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#8B5CF6] px-5 text-xs font-medium text-white transition-colors hover:bg-[#7C3AED] shrink-0"
                >
                  <Bot className="h-4 w-4" />
                  <span>Add ZeroAuth Bot</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : (
                <span className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#23232D] bg-[#080808] px-4 text-xs text-[#92929D] shrink-0">
                  Set NEXT_PUBLIC_DISCORD_CLIENT_ID
                </span>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#23232D] bg-[#080808] px-4 py-3 text-xs">
              <span className="font-mono text-[#92929D] break-all">
                Official Invite URL:{' '}
                {ZEROAUTH_DISCORD_BOT_INVITE_URL ? (
                  <a
                    href={ZEROAUTH_DISCORD_BOT_INVITE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#D4D4DC] hover:text-white underline-offset-4 hover:underline"
                  >
                    {ZEROAUTH_DISCORD_BOT_INVITE_URL}
                  </a>
                ) : (
                  <span className="text-[#D4D4DC]">
                    Configure NEXT_PUBLIC_DISCORD_CLIENT_ID in .env.local
                  </span>
                )}
              </span>
              <SubdomainLink
                href="/dashboard"
                className="inline-flex items-center gap-1.5 font-medium text-[#A855F7] hover:text-white transition-colors shrink-0"
              >
                <span>Open Deploy &amp; SDK</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </SubdomainLink>
            </div>
          </section>

          {/* 3-Step User Setup Guide */}
          <div className="grid gap-5 md:grid-cols-3">
            <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5 space-y-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#8B5CF6]/15 text-[#8B5CF6]">
                <Bot className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-semibold text-white">1. Add Bot to Your Server</h2>
              <p className="text-xs leading-relaxed text-[#92929D]">
                Use the invite button above once enabled and grant{' '}
                <code className="font-mono text-white">Send Messages</code>,{' '}
                <code className="font-mono text-white">Embed Links</code>, and{' '}
                <code className="font-mono text-white">Manage Roles</code> so buyer roles can be
                assigned automatically.
              </p>
            </div>

            <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5 space-y-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#8B5CF6]/15 text-[#8B5CF6]">
                <Settings2 className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-semibold text-white">2. Configure Server Settings</h2>
              <p className="text-xs leading-relaxed text-[#92929D]">
                Open <span className="text-white font-medium">Dashboard → Deploy &amp; SDK</span>{' '}
                and enter your Discord <code className="font-mono text-[#A855F7]">Guild ID</code>,{' '}
                <code className="font-mono text-[#A855F7]">Server Owner Discord ID</code>, Buyer
                Role ID, and Panel Channel ID.
              </p>
            </div>

            <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5 space-y-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F87171]/15 text-[#F87171]">
                <Lock className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-semibold text-white">3. Server Owner Only Enforcement</h2>
              <p className="text-xs leading-relaxed text-[#92929D]">
                Sensitive commands (<code className="font-mono text-[#F87171]">/panel</code>,{' '}
                <code className="font-mono text-[#F87171]">/genkey</code>,{' '}
                <code className="font-mono text-[#F87171]">/revoke</code>, cross-user{' '}
                <code className="font-mono text-[#F87171]">/lookup</code>, and cooldown bypasses)
                reject anyone except the verified{' '}
                <span className="text-white font-medium">Server Owner</span>.
              </p>
            </div>
          </div>

          {/* Command Permissions Matrix */}
          <div className="grid gap-5 md:grid-cols-2">
            <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-6 space-y-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#34D399]" />
                <h2 className="text-sm font-semibold text-white">
                  Member Self-Service Commands
                </h2>
              </div>
              <p className="text-xs text-[#92929D]">
                Available to community members inside your server when self-service is enabled:
              </p>
              <ul className="space-y-2 text-xs text-[#D4D4DC]">
                <li>
                  <code className="font-mono text-[#A855F7]">/redeem &lt;key&gt;</code> — Links
                  your license key to your own Discord User ID.
                </li>
                <li>
                  <code className="font-mono text-[#A855F7]">/getscript</code> — Fetches your
                  private 1-line Roblox <code className="font-mono text-white">loadstring</code>.
                </li>
                <li>
                  <code className="font-mono text-[#A855F7]">/resethwid</code> — Clears your own
                  bound HWID slot respecting the project cooldown.
                </li>
                <li>
                  <code className="font-mono text-[#A855F7]">/mykey</code> — Checks your own key
                  status and expiration timestamp.
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-[#F87171]/30 bg-[#15151B] p-6 space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#F87171]" />
                <h2 className="text-sm font-semibold text-white">
                  Server Owner Only Sensitive Commands
                </h2>
              </div>
              <p className="text-xs text-[#92929D]">
                Strictly blocked for staff, moderators, and members — only{' '}
                <code className="font-mono text-white">guild.ownerId</code> / your configured{' '}
                <code className="font-mono text-white">ownerDiscordUserId</code> can run these:
              </p>
              <ul className="space-y-2 text-xs text-[#D4D4DC]">
                <li>
                  <code className="font-mono text-[#F87171]">/panel</code> — Spawns or refreshes
                  the server verification panel (
                  <code className="font-mono text-white">panel_info</code>).
                </li>
                <li>
                  <code className="font-mono text-[#F87171]">/genkey</code> — Mints new permanent,
                  timed, or subscription keys (
                  <code className="font-mono text-white">mint_key</code>).
                </li>
                <li>
                  <code className="font-mono text-[#F87171]">/revoke &lt;key&gt;</code> —
                  Immediately revokes any license key (
                  <code className="font-mono text-white">revoke_key</code>).
                </li>
                <li>
                  <code className="font-mono text-[#F87171]">/lookup</code> &amp;{' '}
                  <code className="font-mono text-[#F87171]">/adminresethwid</code> — Inspects
                  other users&apos; keys or resets HWID without cooldown.
                </li>
              </ul>
            </div>
          </div>

          {/* Endpoint Actions Matrix */}
          <section className="space-y-4">
            <h2 className="text-xl font-bold text-white">
              Endpoint Reference: <span className="font-mono text-[#A855F7]">/api/v1/bot</span>
            </h2>
            <div className="overflow-x-auto rounded-xl border border-[#23232D] bg-[#15151B]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#23232D] text-[#92929D]">
                    <th className="px-5 py-3.5 font-medium">Action</th>
                    <th className="px-5 py-3.5 font-medium">Permission</th>
                    <th className="px-5 py-3.5 font-medium">Method</th>
                    <th className="px-5 py-3.5 font-medium">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#23232D] text-[#D4D4DC]">
                  {BOT_ACTIONS.map((row) => (
                    <tr key={row.action}>
                      <td className="whitespace-nowrap px-5 py-3.5 font-mono font-semibold text-[#A855F7]">
                        {row.action}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <span
                          className={
                            row.access.includes('Owner Only')
                              ? 'font-medium text-[#F87171]'
                              : 'text-[#D4D4DC]'
                          }
                        >
                          {row.access}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 font-mono text-white">
                        {row.method}
                      </td>
                      <td className="px-5 py-3.5 text-[#92929D]">{row.purpose}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#23232D] pt-6">
              <SubdomainLink
                href="/docs"
                className="inline-flex items-center gap-2 text-xs font-medium text-[#92929D] transition-colors hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back to Documentation</span>
              </SubdomainLink>
              <SubdomainLink
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-lg bg-[#8B5CF6] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#7C3AED]"
              >
                <span>Configure in Deploy &amp; SDK</span>
                <ArrowRight className="h-4 w-4" />
              </SubdomainLink>
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
