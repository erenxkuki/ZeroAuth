import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { SubdomainLink } from '@/components/subdomain-link';

export const metadata = {
  title: 'ZeroAuth — Secure Roblox Key System Portal',
  description: 'Isolated anti-bypass verification and key generation environment.',
};

export default function GetKeyPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#080808] text-white flex flex-col justify-between selection:bg-[#8B5CF6]/30 selection:text-white">
      {/* Minimalist Isolated Header */}
      <header className="border-b border-[#23232D] bg-[#15151B]/80 backdrop-blur-md px-6 py-3.5 flex items-center justify-between">
        <SubdomainLink href="/get-key" className="flex items-center gap-2.5 group">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#8B5CF6]/15 text-[#A855F7] group-hover:bg-[#8B5CF6]/25 transition-colors">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div>
            <span className="font-bold text-sm tracking-tight text-white">ZeroAuth</span>
            <span className="ml-1.5 rounded bg-[#23232D] px-1.5 py-0.5 font-mono text-[10px] text-[#A855F7]">
              Secure Portal
            </span>
          </div>
        </SubdomainLink>
        <div className="flex items-center gap-3 text-xs text-[#92929D]">
          <span className="hidden sm:inline">Protected by ZeroAuth Anti-Fetch &amp; HMAC Shield</span>
          <SubdomainLink
            href="/get-key/demo"
            className="rounded-lg border border-[#23232D] bg-[#080808] px-3 py-1.5 font-medium text-[#D4D4DC] hover:border-[#8B5CF6] hover:text-white transition-colors"
          >
            Try Demo
          </SubdomainLink>
        </div>
      </header>

      {/* Main Verification View */}
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-12">
        <div className="w-full max-w-xl">{children}</div>
      </main>

      {/* Minimalist Footer */}
      <footer className="border-t border-[#23232D] bg-[#080808] px-6 py-4 text-center text-[11px] text-[#92929D]">
        <p>
          ZeroAuth License Key System &amp; Anti-Bypass Gateway &middot; Secured with SHA-256 HWID Binding
        </p>
      </footer>
    </div>
  );
}
