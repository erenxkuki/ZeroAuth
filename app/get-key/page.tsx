import React from 'react';
import { KeyRound, ShieldCheck, ArrowRight, Cpu } from 'lucide-react';
import { SubdomainLink } from '@/components/subdomain-link';

export const metadata = {
  title: 'ZeroAuth Key System — Secure Roblox Script Verification',
  description: 'Learn how ZeroAuth secure key systems, anti-bypass checkpoints, and HWID locking protect Roblox scripts.',
};

export default function GetKeyIndexPage() {
  return (
    <div className="space-y-8">
      <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-7 sm:p-9">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#8B5CF6]/15 text-[#A855F7] mb-5">
          <KeyRound className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          ZeroAuth Key System Portal
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#92929D]">
          You have reached the root verification portal without a specific project slug.
          ZeroAuth provides enterprise-grade anti-bypass key systems, Turnstile challenges, and HWID-locked license keys for Roblox script developers.
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <SubdomainLink
            href="/get-key/demo"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#8B5CF6] px-5 text-sm font-medium text-white hover:bg-[#7C3AED] transition-colors"
          >
            <span>Test Demo Key System</span>
            <ArrowRight className="h-4 w-4" />
          </SubdomainLink>
          <SubdomainLink
            href="/dashboard"
            className="inline-flex h-10 items-center rounded-lg border border-[#23232D] bg-[#101014] px-5 text-sm font-medium text-[#D4D4DC] hover:border-[#8B5CF6] hover:text-white transition-colors"
          >
            Create Your Own Key System &rarr;
          </SubdomainLink>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#34D399]">
            <ShieldCheck className="h-4 w-4" />
            <span>Anti-Bypass Protection</span>
          </div>
          <h2 className="mt-2 text-sm font-semibold text-white">
            Secure HMAC Checkpoints
          </h2>
          <p className="mt-1 text-xs text-[#92929D] leading-relaxed">
            Integrate LootLabs, Linkvertise, Work.ink, or Turnstile checkpoints with cryptographic session verification that blocks extension bypasses.
          </p>
        </div>

        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#A855F7]">
            <Cpu className="h-4 w-4" />
            <span>HWID Locking &amp; ZeroLua VM</span>
          </div>
          <h2 className="mt-2 text-sm font-semibold text-white">
            Roblox Executor Security
          </h2>
          <p className="mt-1 text-xs text-[#92929D] leading-relaxed">
            Every issued key binds securely to the player&apos;s device hardware ID on first execution, paired with ZeroLua bytecode obfuscation.
          </p>
        </div>
      </div>
    </div>
  );
}
