import Link from 'next/link';
import {
  ShieldCheck,
  KeyRound,
  Fingerprint,
  Terminal,
  BarChart3,
  Lock,
  ArrowRight,
  FileCode2,
} from 'lucide-react';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { SubdomainLink } from '@/components/subdomain-link';
import { MeshGradientBackdrop } from '@/components/motion/mesh-backdrop';
import { SplitText } from '@/components/motion/split-text';
import { MagneticButton } from '@/components/motion/magnetic-button';
import { ScrollReveal, StaggerGroup } from '@/components/motion/scroll-reveal';
import { TiltCard } from '@/components/motion/tilt-card';

const CORE_CAPABILITIES = [
  {
    number: '01',
    title: 'Monetized Key Checkpoints',
    icon: KeyRound,
    summary:
      'Build 1 to 4 verification checkpoints powered by LootLabs, Linkvertise, Work.ink, or Turnstile anti-bypass gates to monetize your Roblox hubs.',
    specs: [
      'Hosted key.zeroauth.qd.je/:slug subdomain portal per project',
      'Configurable key duration (6h, 24h, 48h, or 7 days)',
      'Per-step anti-bypass countdown and session validation',
    ],
  },
  {
    number: '02',
    title: 'In-Game Roblox Key GUI Studio',
    icon: ShieldCheck,
    summary:
      'Customize your executor ScreenGui window with custom hub branding, accent colors, Discord invite links, and one-click Get-Key clipboard copy.',
    specs: [
      'Switch between Built-In Key UI and Silent Keyless mode',
      'Live in-browser Roblox Key GUI preview inside Console',
      'Ready-to-run Roblox Luau loader generation',
    ],
  },
  {
    number: '03',
    title: 'ZeroLua VM Obfuscation',
    icon: FileCode2,
    summary:
      'Validate Roblox Luau AST syntax and harden scripts up to 750,000 characters with ZeroLua VM virtualization, CBC string encryption, and control-flow flattening.',
    specs: [
      'ZeroLua, Fusion, Strong, Balanced, and Custom switches',
      'Differential Lua 5.1 sandbox output verification',
      'Preserves Luau type exports while shielding source logic',
    ],
  },
  {
    number: '04',
    title: 'Single-Line Loadstring Delivery',
    icon: Terminal,
    summary:
      'Distribute a clean single-line Roblox loadstring once and push updates from Script Studio without asking users to re-copy loaders.',
    specs: [
      'POST /api/v1/scripts/:id?format=raw returns executable Luau',
      'Direct HTTP GET dumper requests blocked (HTTP 405)',
      'Automatic SHA-256 integrity verification and runtime vars',
    ],
  },
  {
    number: '05',
    title: 'HWID Locking & Cooldowns',
    icon: Fingerprint,
    summary:
      'Prevent key sharing by binding hardware identifiers to active keys, enforcing device caps, and automating reset cooldowns.',
    specs: [
      'SHA-256 hashed Roblox client hardware fingerprints',
      'Per-key device limits (1 to 25 devices)',
      'Configurable reset cooldown hours with instant owner reset',
    ],
  },
  {
    number: '06',
    title: 'Paid & Batch License Keys',
    icon: KeyRound,
    summary:
      'Sell lifetime or subscription keys alongside free checkpoint keys. Mint up to 50 tokens at a time with custom prefixes and one-click revoke.',
    specs: [
      'Permanent, timed, and subscription-bound license types',
      'Live status filters and CSV/plaintext batch export',
      'Automatic first-redemption countdown timers',
    ],
  },
  {
    number: '07',
    title: 'Anti-Fetch & Proxy Relay Shield',
    icon: Lock,
    summary:
      'Defend hosted Roblox payloads against HTTP spy dumpers, browser fetchers, multi-hop proxy relays, and nonce replay attacks.',
    specs: [
      'Executor anti-hook guard & sealed encrypted payload streaming',
      'Proxy relay and multi-hop X-Forwarded-For blocking',
      'Auto-quarantine strike thresholds & IP hash blocklists',
    ],
  },
  {
    number: '08',
    title: 'Uptime Monitoring & Subdomains',
    icon: BarChart3,
    summary:
      'Inspect real-time API latency (p50/p95/p99), endpoint health, and active incidents on status.zeroauth.qd.je and internal Monitoring.',
    specs: [
      'Dedicated api., docs., and status. subdomains',
      'Live /api/v1/health latency & incident feeds',
      'Filterable per-project execution audit logs',
    ],
  },
  {
    number: '09',
    title: 'CI/CD Releases & Runtime Vars',
    icon: Terminal,
    summary:
      'Push versioned Roblox Luau releases from GitHub Actions with IP-allowlisted deploy tokens and inject server-controlled runtime variables.',
    specs: [
      'Scoped za_deploy_ tokens and runner IP allowlists',
      'Encrypted server-injected runtime variables per project',
      'Deterministic ZA_* verification codes',
    ],
  },
];

export default function FeaturesPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#080808] text-white">
      <SiteHeader />

      <main className="flex-1">
        <section className="relative overflow-hidden border-b border-[#23232D] bg-[#080808] py-20">
          <MeshGradientBackdrop showParticles={false} />
          <div className="relative z-10 mx-auto max-w-6xl px-6">
            <div className="max-w-3xl">
              <p className="text-xs font-medium text-[#A855F7]">
                Platform Capabilities · Exclusively Built for Roblox Script Protection
              </p>
              <SplitText
                as="h1"
                text="Every primitive required to protect and license Roblox scripts"
                className="mt-4 text-balance text-3xl font-bold tracking-tight text-white md:text-5xl"
              />
              <p className="mt-4 text-base leading-relaxed text-[#92929D]">
                Designed around verifiable cryptography, clean API ergonomics, and
                transparent auditability rather than bloated dashboards.
              </p>
              <div className="mt-8 flex flex-wrap gap-4">
                <MagneticButton>
                  <Link
                    href="/dashboard"
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#8B5CF6] px-5 text-sm font-medium text-white transition-colors hover:bg-[#7C3AED] whitespace-nowrap"
                  >
                    <span>Open Developer Console</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </MagneticButton>
                <MagneticButton strength={0.16}>
                  <SubdomainLink
                    href="/status"
                    className="inline-flex h-10 items-center rounded-lg border border-[#23232D] bg-[#101014] px-5 text-sm font-medium text-white transition-colors hover:bg-[#15151B] whitespace-nowrap"
                  >
                    Live API Status
                  </SubdomainLink>
                </MagneticButton>
                <MagneticButton strength={0.16}>
                  <SubdomainLink
                    href="/docs"
                    className="inline-flex h-10 items-center rounded-lg border border-[#23232D] bg-[#101014] px-5 text-sm font-medium text-white transition-colors hover:bg-[#15151B] whitespace-nowrap"
                  >
                    Read API Reference
                  </SubdomainLink>
                </MagneticButton>
              </div>
            </div>
          </div>
        </section>

        <section className="bg-[#101014] py-20">
          <div className="mx-auto max-w-6xl px-6">
            <StaggerGroup className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {CORE_CAPABILITIES.map((item) => {
                const Icon = item.icon;
                return (
                  <TiltCard
                    key={item.number}
                    className="flex flex-col justify-between rounded-xl border border-[#23232D] bg-[#15151B] p-7"
                  >
                    <article className="flex h-full flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs font-medium text-[#A855F7]">
                            {item.number}.
                          </span>
                          <Icon className="h-4 w-4 text-[#8B5CF6]" />
                        </div>
                        <h2 className="mt-3 text-lg font-semibold text-white">
                          {item.title}
                        </h2>
                        <p className="mt-2.5 text-sm leading-relaxed text-[#92929D]">
                          {item.summary}
                        </p>
                      </div>

                      <ul className="mt-6 space-y-2 border-t border-[#23232D] pt-4 text-xs text-[#D4D4DC]">
                        {item.specs.map((spec) => (
                          <li key={spec} className="flex items-start gap-2">
                            <span className="font-mono text-[#8B5CF6]">-</span>
                            <span>{spec}</span>
                          </li>
                        ))}
                      </ul>
                    </article>
                  </TiltCard>
                );
              })}
            </StaggerGroup>

            <ScrollReveal className="mt-12 rounded-xl border border-[#23232D] bg-[#15151B] p-7">
              <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
                <div className="max-w-2xl">
                  <p className="text-xs font-medium text-[#A855F7]">
                    100% Free Forever · Zero Paywalls
                  </p>
                  <h3 className="mt-2 text-lg font-semibold text-white">
                    Discord Bot Orchestration, ZeroLua VM &amp; Edge Verification
                  </h3>
                  <p className="mt-2 text-sm text-[#92929D]">
                    Role-synced Discord server linking (`/za-redeem`, `/za-reset-device`),
                    ZeroLua VM Luau obfuscation, and checkpoint portals are all unlocked
                    free forever for every Roblox hub creator.
                  </p>
                </div>
                <SubdomainLink
                  href="/docs"
                  className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-[#23232D] bg-[#101014] px-5 text-sm font-medium text-white transition-colors hover:bg-[#1C1C24] whitespace-nowrap"
                >
                  Explore SDK Docs
                </SubdomainLink>
              </div>
            </ScrollReveal>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
