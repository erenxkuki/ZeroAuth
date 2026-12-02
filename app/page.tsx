import Link from 'next/link';
import {
  ArrowRight,
  Cpu,
  FileCode2,
  KeyRound,
  LayoutTemplate,
} from 'lucide-react';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { SubdomainLink } from '@/components/subdomain-link';
import { PricingPreviewSection } from '@/components/pricing-preview-section';
import {
  FaqAccordion,
  LandingProductPreview,
} from '@/components/landing-preview';
import {
  MeshGradientBackdrop,
  SecurityPipelineSvg,
} from '@/components/motion/mesh-backdrop';
import { SplitText } from '@/components/motion/split-text';
import { MagneticButton } from '@/components/motion/magnetic-button';
import {
  ScrollReveal,
  StaggerGroup,
} from '@/components/motion/scroll-reveal';
import { TiltCard } from '@/components/motion/tilt-card';
import { AnimatedCounter } from '@/components/motion/animated-counter';

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#080808] text-white">
      <SiteHeader />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden border-b border-[#23232D] bg-[#080808]">
          <MeshGradientBackdrop />

          <div className="relative z-10 mx-auto max-w-6xl px-6 pb-20 pt-20 md:pt-28">
            <div className="max-w-3xl">
              <ScrollReveal delay={0.02} y={12}>
                <p className="text-xs font-medium text-[#A855F7]">
                  ZeroAuth Engine · Built Exclusively for Roblox Luau
                </p>
              </ScrollReveal>
              <SplitText
                as="h1"
                text="Protect, Monetize &amp; Load Roblox Scripts."
                className="mt-4 text-balance text-[clamp(2.25rem,4vw,3.75rem)] font-bold leading-[1.08] tracking-tight text-white"
              />
              <ScrollReveal delay={0.12} y={16}>
                <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#92929D] md:text-lg">
                  Create ad-monetized key checkpoints with LootLabs, Linkvertise, and
                  Work.ink, style your in-game Roblox executor Key UI, obfuscate Luau with
                  ZeroLua VM, and ship via a single protected loadstring.
                </p>
              </ScrollReveal>

              <ScrollReveal delay={0.2} y={16}>
                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <MagneticButton>
                    <Link
                      href="/dashboard"
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#8B5CF6] px-6 text-sm font-medium text-white transition-colors hover:bg-[#7C3AED] whitespace-nowrap shrink-0"
                    >
                      <span>Open Developer Console</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </MagneticButton>
                  <MagneticButton strength={0.16}>
                    <SubdomainLink
                      href="/get-key/demo"
                      className="inline-flex h-11 items-center justify-center rounded-lg border border-[#23232D] bg-[#101014] px-6 text-sm font-medium text-white transition-colors hover:bg-[#15151B] whitespace-nowrap shrink-0"
                    >
                      Try Get-Key Demo
                    </SubdomainLink>
                  </MagneticButton>
                </div>
              </ScrollReveal>
            </div>

            {/* Interactive ZeroAuth Studio Showcase */}
            <ScrollReveal className="mt-14" delay={0.18}>
              <LandingProductPreview />
            </ScrollReveal>
          </div>
        </section>

        {/* Key Vault & Script Delivery Architecture */}
        <section className="border-b border-[#23232D] bg-[#101014] py-20">
          <div className="mx-auto max-w-6xl px-6 space-y-10">
            <ScrollReveal className="flex flex-col justify-between rounded-xl border border-[#23232D] bg-[#15151B] p-8">
              <div>
                <p className="text-xs font-medium text-[#A855F7]">
                  Roblox Key Checkpoints &amp; Luau Protection
                </p>
                <SplitText
                  as="h2"
                  triggerOnScroll
                  text="One console for key checkpoints, obfuscation, and HWID locks"
                  className="mt-3 text-balance text-2xl font-bold tracking-tight text-white md:text-3xl"
                />
                <p className="mt-4 max-w-3xl text-sm leading-relaxed text-[#92929D] md:text-base">
                  Paste raw Roblox Luau into the Script Hosting Studio, run AST
                  validation and ZeroLua VM obfuscation up to 750,000 characters,
                  attach your LootLabs or Linkvertise checkpoint portal, and distribute
                  a single loadstring that never needs changing when you update code.
                </p>
              </div>

              <div className="mt-8 grid grid-cols-2 gap-5 border-t border-[#23232D] pt-6 sm:grid-cols-4">
                <div>
                  <p className="font-mono text-xl font-bold text-white tabular-nums">
                    <AnimatedCounter value={1} suffix="-Line" duration={0.7} />
                  </p>
                  <p className="mt-1 text-xs text-[#92929D]">Roblox loadstring</p>
                </div>
                <div>
                  <p className="font-mono text-xl font-bold text-white tabular-nums">
                    <AnimatedCounter value={750} suffix=" KB" duration={0.9} />
                  </p>
                  <p className="mt-1 text-xs text-[#92929D]">Luau script cap</p>
                </div>
                <div>
                  <p className="font-mono text-xl font-bold text-white tabular-nums">
                    <AnimatedCounter value={4} suffix=" Steps" duration={0.8} />
                  </p>
                  <p className="mt-1 text-xs text-[#92929D]">Max checkpoints</p>
                </div>
                <div>
                  <p className="font-mono text-xl font-bold text-white tabular-nums">
                    <AnimatedCounter value={256} suffix="-bit" duration={0.9} />
                  </p>
                  <p className="mt-1 text-xs text-[#92929D]">SHA HWID lock</p>
                </div>
              </div>
            </ScrollReveal>

            <SecurityPipelineSvg />
          </div>
        </section>

        {/* Asymmetric Capability Highlights */}
        <section className="border-b border-[#23232D] bg-[#080808] py-20">
          <div className="mx-auto max-w-6xl px-6">
            <ScrollReveal className="max-w-2xl">
              <h2 className="text-balance text-2xl font-bold tracking-tight text-white md:text-3xl">
                Built for Roblox hub creators who need real protection and revenue
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#92929D] md:text-base">
                Monetize free users with checkpoints, whitelist lifetime buyers,
                obfuscate Luau source code, and block HTTP dumper tools in one console.
              </p>
            </ScrollReveal>

            <StaggerGroup className="mt-12 grid gap-6 md:grid-cols-12">
              <TiltCard className="rounded-xl border border-[#23232D] bg-[#15151B] p-7 md:col-span-7">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#A855F7]">
                    01. Monetized Key Checkpoints
                  </span>
                  <KeyRound className="h-4 w-4 text-[#8B5CF6]" />
                </div>
                <h3 className="mt-3 text-xl font-semibold text-white">
                  LootLabs, Linkvertise &amp; Work.ink key portal out of the box
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#92929D]">
                  Configure 1 to 4 verification steps per hub with custom anti-bypass
                  countdowns and Cloudflare Turnstile enforcement. Issue 6-hour,
                  24-hour, or 7-day keys automatically bound to each player&apos;s HWID.
                </p>
                <div className="mt-6 grid grid-cols-3 gap-4 border-t border-[#23232D] pt-5">
                  <div>
                    <p className="text-xs text-[#92929D]">Providers</p>
                    <p className="mt-1 font-mono text-sm font-medium text-white">
                      LootLabs · Linkvertise
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#92929D]">Anti-Bypass</p>
                    <p className="mt-1 font-mono text-sm font-medium text-white">
                      Timer + Turnstile
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#92929D]">Access Modes</p>
                    <p className="mt-1 font-mono text-sm font-medium text-white">
                      Free · Paid · Keyless
                    </p>
                  </div>
                </div>
              </TiltCard>

              <TiltCard className="rounded-xl border border-[#23232D] bg-[#15151B] p-7 md:col-span-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#A855F7]">
                    02. In-Game Roblox Key GUI
                  </span>
                  <LayoutTemplate className="h-4 w-4 text-[#8B5CF6]" />
                </div>
                <h3 className="mt-3 text-xl font-semibold text-white">
                  Customize your executor prompt or run keyless
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#92929D]">
                  Pick your hub title, accent theme, Discord button, and Get-Key link.
                  ZeroAuth generates a ready-to-run ScreenGui loader with `setclipboard`
                  support or headless keyless execution.
                </p>
              </TiltCard>

              <TiltCard className="rounded-xl border border-[#23232D] bg-[#15151B] p-7 md:col-span-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#A855F7]">
                    03. ZeroLua VM
                  </span>
                  <Cpu className="h-4 w-4 text-[#8B5CF6]" />
                </div>
                <h3 className="mt-3 text-xl font-semibold text-white">
                  Multi-layer Luau obfuscation built into Script Studio
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#92929D]">
                  Validate AST syntax and compile Roblox Luau through ZeroLua VM
                  virtualization, CBC string pools, and BST control-flow flattening before
                  saving payloads up to 750 KB.
                </p>
              </TiltCard>

              <TiltCard className="rounded-xl border border-[#23232D] bg-[#15151B] p-7 md:col-span-7">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#A855F7]">
                    04. Single-Line Loadstring &amp; HWID Shield
                  </span>
                  <FileCode2 className="h-4 w-4 text-[#8B5CF6]" />
                </div>
                <h3 className="mt-3 text-xl font-semibold text-white">
                  Update scripts live without redistributing loaders
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#92929D]">
                  Distribute a single-line Roblox `loadstring` once. ZeroAuth blocks
                  browser `GET` dumps with HTTP 405, verifies SHA-256 hardware locks,
                  and delivers updated obfuscated payloads instantly.
                </p>
              </TiltCard>
            </StaggerGroup>
          </div>
        </section>

        {/* How ZeroAuth Works */}
        <section className="border-b border-[#23232D] bg-[#101014] py-20">
          <div className="mx-auto max-w-6xl px-6">
            <ScrollReveal className="max-w-2xl">
              <h2 className="text-balance text-2xl font-bold tracking-tight text-white md:text-3xl">
                Go live in three steps
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#92929D] md:text-base">
                Move from raw Luau script to a monetized, obfuscated Roblox hub in
                minutes.
              </p>
            </ScrollReveal>

            <StaggerGroup className="mt-12 grid gap-6 md:grid-cols-3">
              <TiltCard className="rounded-xl border border-[#23232D] bg-[#15151B] p-6">
                <p className="font-mono text-xs font-medium text-[#8B5CF6]">Step 01</p>
                <h3 className="mt-3 text-base font-semibold text-white">
                  Upload &amp; obfuscate Luau
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#92929D]">
                  Create a project, paste your Roblox Luau script in Script Hosting, and
                  harden it with ZeroLua VM obfuscation.
                </p>
              </TiltCard>

              <TiltCard className="rounded-xl border border-[#23232D] bg-[#15151B] p-6">
                <p className="font-mono text-xs font-medium text-[#8B5CF6]">Step 02</p>
                <h3 className="mt-3 text-base font-semibold text-white">
                  Configure checkpoints &amp; UI
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#92929D]">
                  Connect LootLabs, Linkvertise, or Work.ink in Key System &amp; UI,
                  choose your key lifespan, and style your in-game Roblox prompt.
                </p>
              </TiltCard>

              <TiltCard className="rounded-xl border border-[#23232D] bg-[#15151B] p-6">
                <p className="font-mono text-xs font-medium text-[#8B5CF6]">Step 03</p>
                <h3 className="mt-3 text-base font-semibold text-white">
                  Share one-line loadstring
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#92929D]">
                  Publish your <code className="font-mono text-[#D4D4DC]">api.zeroauth.qd.je</code>{' '}
                  loader to Discord or ScriptBlox. Players earn keys at{' '}
                  <code className="font-mono text-[#D4D4DC]">key.zeroauth.qd.je/:slug</code> and run safely.
                </p>
              </TiltCard>
            </StaggerGroup>
          </div>
        </section>

        <PricingPreviewSection />

        {/* FAQ */}
        <section className="bg-[#101014] py-20">
          <div className="mx-auto max-w-3xl px-6">
            <ScrollReveal>
              <h2 className="text-balance text-center text-2xl font-bold tracking-tight text-white md:text-3xl">
                Frequently asked questions
              </h2>
              <p className="mt-3 text-center text-sm text-[#92929D]">
                Direct answers on Roblox checkpoint portals, ZeroLua VM obfuscation,
                single loadstrings, and HWID locks.
              </p>
              <div className="mt-10">
                <FaqAccordion />
              </div>
            </ScrollReveal>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
