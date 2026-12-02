import type { Metadata } from 'next';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { StatusPageClient } from '@/components/status-page-client';

export const metadata: Metadata = {
  title: 'System Status — ZeroAuth',
  description:
    'Real-time API uptime, Roblox & Luau loader latency metrics, and service incident history for ZeroAuth.',
};

export default function StatusPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#080808] text-white">
      <SiteHeader />
      <main className="flex-1">
        <StatusPageClient />
      </main>
      <SiteFooter />
    </div>
  );
}
