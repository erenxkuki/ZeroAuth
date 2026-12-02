'use client';

import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  KeyRound,
  Lock,
  Play,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { SubdomainLink } from '@/components/subdomain-link';
import { cn } from '@/lib/utils';

type ShowcaseTab = 'gui' | 'loadstring' | 'checkpoints' | 'obfuscation';

const SHOWCASE_TABS: { id: ShowcaseTab; label: string }[] = [
  { id: 'gui', label: 'In-Game Key UI' },
  { id: 'loadstring', label: '1-Line Loadstring' },
  { id: 'checkpoints', label: 'Key Checkpoints' },
  { id: 'obfuscation', label: 'ZeroLua Obfuscator' },
];

const SINGLE_LOADSTRING = `(getgenv and getgenv() or _G).Key = "YOUR-KEY-HERE"
loadstring(game:HttpGet("https://api.zeroauth.qd.je/api/v1/scripts/scr_hub_01/bootstrap?projectId=proj_hub_01"))()`;

const RAW_LUAU_SAMPLE = `--!strict
local Players = game:GetService("Players")
local LocalPlayer = Players.LocalPlayer
print("Loaded Zero Hub (DEMO) for", LocalPlayer.Name)`;

const OBFUSCATED_SAMPLE = `--Protected Using ZeroLua
local v0=setmetatable({},{__index=getfenv()})
local v1={"\\90\\101\\114\\111\\76\\117\\97","\\80\\108\\97\\121\\101\\114\\115"}
local function _vm(pc,stack)
  local st=0x4F while st~=0 do
    if st==0x4F then stack[1]=v0[v1[2]]:GetService("Players");st=0x1A
    elseif st==0x1A then return stack[1].LocalPlayer end
  end
end`;

const ACCENT_OPTIONS = [
  { name: 'Violet', hex: '#8B5CF6' },
  { name: 'Amber', hex: '#F59E0B' },
  { name: 'Cobalt', hex: '#3B82F6' },
  { name: 'Emerald', hex: '#10B981' },
];

export function LandingProductPreview() {
  const [tab, setTab] = useState<ShowcaseTab>('gui');
  const [copiedCode, setCopiedCode] = useState(false);

  // Interactive Roblox Key UI simulator state
  const [accent, setAccent] = useState('#8B5CF6');
  const [simKey, setSimKey] = useState('');
  const [simUnlocked, setSimUnlocked] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [copiedPortal, setCopiedPortal] = useState(false);

  // Interactive Checkpoint preview step
  const [demoStep, setDemoStep] = useState(1);

  const handleCopyLoadstring = async () => {
    try {
      await navigator.clipboard.writeText(SINGLE_LOADSTRING);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // Clipboard restricted
    }
  };

  const handleCopyPortalLink = async () => {
    try {
      await navigator.clipboard.writeText('https://key.zeroauth.qd.je/demo');
      setCopiedPortal(true);
      setTimeout(() => setCopiedPortal(false), 1600);
    } catch {
      // Clipboard restricted
    }
  };

  const handleVerifySim = () => {
    setSimError(null);
    if (!simKey.trim()) {
      setSimError('Paste a key or click "Fill Demo Key" to test.');
      return;
    }
    setSimUnlocked(true);
  };

  return (
    <div className="rounded-xl border border-[#23232D] bg-[#101014] overflow-hidden">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#23232D] bg-[#15151B] px-5 py-3">
        <div className="flex items-center gap-3 text-xs text-[#92929D]">
          <Terminal className="h-3.5 w-3.5 text-[#8B5CF6]" />
          <span className="font-mono font-medium text-white">
            {tab === 'loadstring' || tab === 'obfuscation'
              ? 'api.zeroauth.qd.je/api/v1'
              : 'key.zeroauth.qd.je/demo'}
          </span>
          <span aria-hidden="true">·</span>
          <span>Roblox Luau Studio</span>
        </div>

        <div
          role="tablist"
          aria-label="ZeroAuth workflow previews"
          className="flex flex-wrap items-center gap-1 rounded-lg border border-[#23232D] bg-[#080808] p-1"
        >
          {SHOWCASE_TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={cn(
                  'relative rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                  active ? 'text-white' : 'text-[#92929D] hover:text-white'
                )}
              >
                {active && (
                  <motion.span
                    layoutId="previewScenarioTab"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-md bg-[#8B5CF6]"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >
          {tab === 'gui' && (
            <div className="grid divide-y divide-[#23232D] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
              <div className="flex flex-col justify-between p-6 lg:col-span-5">
                <div>
                  <p className="text-xs font-medium text-[#A855F7]">
                    In-Game Executor ScreenGui
                  </p>
                  <h3 className="mt-2 text-lg font-semibold text-white">
                    Customizable Roblox Key Prompt
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-[#92929D]">
                    Style your hub title, accent color, and checkpoint portal link once
                    in the console. When a player executes your script, ZeroAuth renders
                    your key window or runs silently in keyless mode.
                  </p>

                  <div className="mt-5">
                    <p className="mb-2 text-xs font-medium text-[#D4D4DC]">
                      Preview Accent Color
                    </p>
                    <div className="flex items-center gap-2">
                      {ACCENT_OPTIONS.map((opt) => (
                        <button
                          key={opt.hex}
                          type="button"
                          onClick={() => setAccent(opt.hex)}
                          className={cn(
                            'h-7 rounded-md border px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                            accent === opt.hex
                              ? 'border-white text-white bg-[#15151B]'
                              : 'border-[#23232D] text-[#92929D] hover:text-white'
                          )}
                        >
                          <span
                            className="mr-1.5 inline-block h-2 w-2 rounded-full"
                            style={{ backgroundColor: opt.hex }}
                          />
                          {opt.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-[#23232D] pt-4 text-xs text-[#92929D]">
                  <span>Supports Synapse Z, Wave, Solara, Fluxus</span>
                  <SubdomainLink
                    href="/get-key/demo"
                    className="inline-flex items-center gap-1 font-medium text-[#A855F7] hover:text-white"
                  >
                    <span>Try Get-Key</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </SubdomainLink>
                </div>
              </div>

              {/* Right: Interactive Simulated Roblox Executor ScreenGui */}
              <div className="flex items-center justify-center bg-[#080808] p-6 lg:col-span-7">
                <div className="w-full max-w-md rounded-xl border border-[#23232D] bg-[#15151B] overflow-hidden">
                  <div className="h-1 w-full" style={{ backgroundColor: accent }} />
                  <div className="p-6">
                    {simUnlocked ? (
                      <div className="space-y-4 py-4 text-center">
                        <CheckCircle2 className="mx-auto h-8 w-8 text-[#34D399]" />
                        <div>
                          <p className="text-base font-bold text-white">
                            Zero Hub (DEMO) Unlocked
                          </p>
                          <p className="mt-1 font-mono text-xs text-[#92929D]">
                            HWID bound · Loaded obfuscated Luau payload (14 ms)
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSimUnlocked(false);
                            setSimKey('');
                          }}
                          className="rounded-lg border border-[#23232D] bg-[#101014] px-4 py-2 text-xs font-medium text-white hover:bg-[#1C1C24] cursor-pointer"
                        >
                          Reset Simulator
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-white">
                              Zero Hub (DEMO) · Key System
                            </p>
                            <p className="mt-0.5 text-xs text-[#92929D]">
                              Complete 2 demo checkpoints to get a 24-hour key
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSimKey('ZA-PRO-9F2A-4C81-7E03');
                              setSimError(null);
                            }}
                            className="text-xs font-medium text-[#A855F7] hover:text-white cursor-pointer whitespace-nowrap"
                          >
                            Fill Demo Key
                          </button>
                        </div>

                        <input
                          type="text"
                          value={simKey}
                          onChange={(e) => {
                            setSimKey(e.target.value);
                            setSimError(null);
                          }}
                          placeholder="ZA-PRO-XXXX-XXXX-XXXX"
                          className="h-10 w-full rounded-lg border border-[#23232D] bg-[#080808] px-3 font-mono text-xs text-white placeholder:text-[#636370] focus:border-[#8B5CF6] focus:outline-none"
                        />

                        {simError && (
                          <p className="text-xs text-[#F87171]">{simError}</p>
                        )}

                        <div className="grid grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => void handleCopyPortalLink()}
                            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#23232D] bg-[#101014] text-xs font-medium text-white hover:bg-[#1C1C24] cursor-pointer"
                          >
                            {copiedPortal ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-[#34D399]" />
                                <span>Link Copied</span>
                              </>
                            ) : (
                              <>
                                <KeyRound className="h-3.5 w-3.5" />
                                <span>Get Key</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={handleVerifySim}
                            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-medium text-white transition-opacity hover:opacity-90 cursor-pointer"
                            style={{ backgroundColor: accent }}
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>Verify &amp; Load</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'loadstring' && (
            <div className="p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-semibold text-white">
                    Single-Line Roblox Executor Loadstring
                  </h3>
                  <p className="mt-1 text-xs text-[#92929D]">
                    Clean one-line <code className="text-[#D4D4DC]">game:HttpGet</code>{' '}
                    loader on <code className="text-[#D4D4DC]">api.zeroauth.qd.je</code>{' '}
                    that enforces executor anti-hook checks and sealed POST script delivery
                    while blocking browser and print-hook dumps.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyLoadstring()}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#8B5CF6] px-4 text-xs font-medium text-white hover:bg-[#7C3AED] cursor-pointer whitespace-nowrap"
                >
                  {copiedCode ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Copied Loadstring</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy 1-Line Loader</span>
                    </>
                  )}
                </button>
              </div>

              <pre className="overflow-x-auto rounded-lg border border-[#23232D] bg-[#080808] p-4 font-mono text-xs leading-relaxed text-[#E4E4EB]">
                <code>{SINGLE_LOADSTRING}</code>
              </pre>

              <div className="grid gap-4 border-t border-[#23232D] pt-4 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-[#92929D]">Delivery Mode</span>
                  <p className="mt-1 font-mono text-white">?format=raw (text/plain)</p>
                </div>
                <div>
                  <span className="text-[#92929D]">Anti-Fetch Guard</span>
                  <p className="mt-1 font-mono text-white">GET Blocked · POST Only</p>
                </div>
                <div>
                  <span className="text-[#92929D]">Max Script Payload</span>
                  <p className="mt-1 font-mono text-white tabular-nums">750,000 chars</p>
                </div>
              </div>
            </div>
          )}

          {tab === 'checkpoints' && (
            <div className="grid divide-y divide-[#23232D] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
              <div className="p-6 lg:col-span-6 space-y-4">
                <p className="text-xs font-medium text-[#A855F7]">
                  Ad-Monetized Key System
                </p>
                <h3 className="text-lg font-semibold text-white">
                  LootLabs, Linkvertise &amp; Work.ink Checkpoints
                </h3>
                <p className="text-xs leading-relaxed text-[#92929D]">
                  Monetize free scripts with 1 to 4 verification steps. ZeroAuth enforces
                  per-step anti-bypass timers and Cloudflare Turnstile checks before
                  forging a timed key locked to the player&apos;s Roblox HWID.
                </p>
                <div className="pt-2">
                  <SubdomainLink
                    href="/get-key/demo"
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#8B5CF6] px-4 text-xs font-medium text-white hover:bg-[#7C3AED]"
                  >
                    <span>Launch Zero Hub (DEMO)</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </SubdomainLink>
                </div>
              </div>

              <div className="bg-[#080808] p-6 lg:col-span-6 space-y-3">
                {[
                  {
                    step: 1,
                    title: 'Checkpoint 1 · LootLabs Gateway',
                    meta: 'Anti-bypass timer verified',
                  },
                  {
                    step: 2,
                    title: 'Checkpoint 2 · Linkvertise / Turnstile Check',
                    meta: 'Human verification passed',
                  },
                  {
                    step: 3,
                    title: 'Key Forged · ZA-PRO-9F2A-4C81-7E03',
                    meta: '24h expiry · Binds HWID on execution',
                  },
                ].map((row) => {
                  const active = demoStep === row.step;
                  return (
                    <button
                      key={row.step}
                      type="button"
                      onClick={() => setDemoStep(row.step)}
                      className={cn(
                        'flex w-full items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors cursor-pointer',
                        active
                          ? 'border-[#8B5CF6] bg-[#15151B]'
                          : 'border-[#23232D] bg-[#101014] hover:border-[#3A3A4A]'
                      )}
                    >
                      <div>
                        <p className="text-xs font-semibold text-white">{row.title}</p>
                        <p className="mt-0.5 text-[11px] text-[#92929D]">{row.meta}</p>
                      </div>
                      <ShieldCheck
                        className={cn(
                          'h-4 w-4 shrink-0',
                          active ? 'text-[#34D399]' : 'text-[#636370]'
                        )}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'obfuscation' && (
            <div className="grid divide-y divide-[#23232D] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
              <div className="p-6 lg:col-span-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#92929D]">
                    Raw Roblox Luau Input
                  </span>
                  <span className="font-mono text-xs text-[#92929D]">target: luau</span>
                </div>
                <pre className="mt-3 overflow-x-auto rounded-lg border border-[#23232D] bg-[#080808] p-4 text-xs leading-relaxed text-[#D4D4DC]">
                  <code>{RAW_LUAU_SAMPLE}</code>
                </pre>
                <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-[#23232D] bg-[#080808] p-3">
                    <span className="text-[#92929D]">Preset</span>
                    <p className="mt-1 font-mono text-white">ZeroLua VM</p>
                  </div>
                  <div className="rounded-lg border border-[#23232D] bg-[#080808] p-3">
                    <span className="text-[#92929D]">Control Flow</span>
                    <p className="mt-1 font-mono text-white">BST Jump States</p>
                  </div>
                </div>
              </div>

              <div className="p-6 lg:col-span-7">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#34D399]">
                    ZeroLua Protected Output
                  </span>
                  <span className="font-mono text-xs text-[#92929D]">
                    CBC String Pool · Env Proxy
                  </span>
                </div>
                <pre className="mt-3 overflow-x-auto rounded-lg border border-[#23232D] bg-[#080808] p-4 text-xs leading-relaxed text-[#E4E4EB]">
                  <code>{OBFUSCATED_SAMPLE}</code>
                </pre>
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

const FAQ_ITEMS = [
  {
    q: 'What does ZeroAuth include for Roblox script creators?',
    a: 'ZeroAuth provides monetized Get-Key checkpoints (LootLabs, Linkvertise, Work.ink, and Turnstile anti-bypass), an in-game Roblox ScreenGui builder, ZeroLua VM obfuscation, single-line loadstring delivery, and strict HWID locking in one unified console.',
  },
  {
    q: 'How do players get a key when executing my Roblox script?',
    a: 'When your loader runs in an executor, clicking Get Key copies your checkpoint portal link (key.zeroauth.qd.je/your-hub). Players complete your configured checkpoints with anti-bypass timing to receive a timed key, while your Roblox loadstring always connects strictly to api.zeroauth.qd.je.',
  },
  {
    q: 'Does ZeroAuth obfuscate Roblox Luau scripts before hosting?',
    a: 'Yes. Inside Script Hosting Studio you can validate Luau AST syntax and obfuscate scripts up to 750,000 characters using ZeroLua presets including ZeroLua VM, Fusion, Strong, and Custom transform switches before saving.',
  },
  {
    q: 'Can I sell paid lifetime keys alongside free checkpoint keys?',
    a: 'Yes. You can switch a project between Checkpoint Key System, Paid Keys Only, or Keyless Free, and mint permanent or subscription batches in Key Management with per-key device limits.',
  },
  {
    q: 'How are scripts protected from browser dumpers and HTTP spy tools?',
    a: 'Direct HTTP GET requests to script endpoints are rejected with HTTP 405 ZA_FETCHER_BLOCKED. Your single-line loader delivers rolling-XOR sealed payloads with runtime executor anti-hook checks and proxy relay filtering.',
  },
];

export function FaqAccordion() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="divide-y divide-[#23232D] rounded-xl border border-[#23232D] bg-[#15151B]">
      {FAQ_ITEMS.map((item, index) => {
        const isOpen = openIndex === index;
        return (
          <div key={item.q}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenIndex(isOpen ? null : index)}
              className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left text-sm font-medium text-white transition-colors hover:bg-[#1A1A22] cursor-pointer"
            >
              <span>{item.q}</span>
              <ChevronDown
                className={cn(
                  'h-4 w-4 shrink-0 text-[#92929D] transition-transform duration-200',
                  isOpen && 'rotate-180 text-[#8B5CF6]'
                )}
              />
            </button>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                  <div className="px-6 pb-5 text-sm leading-relaxed text-[#92929D]">
                    {item.a}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
