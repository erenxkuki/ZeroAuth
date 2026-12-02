'use client';

import dynamic from 'next/dynamic';
import { useAuth } from '@/components/auth-context';
import { ProfileSessionSection } from '@/components/dashboard/settings/profile-session-section';
import { DiscordFailoverCard } from '@/components/dashboard/settings/discord-failover-card';
import { PlanStatusCard } from '@/components/dashboard/settings/plan-status-card';

const AdminIntegrationsPanel = dynamic(
  () =>
    import('@/components/dashboard/settings/admin-integrations-panel').then(
      (mod) => mod.AdminIntegrationsPanel
    ),
  {
    loading: () => (
      <div className="h-32 animate-pulse rounded-xl border border-[#23232D] bg-[#15151B]" />
    ),
  }
);

export function SettingsTab() {
  const { isAdmin } = useAuth();

  return (
    <div className="space-y-8 min-w-0">
      <div>
        <h2 className="text-lg font-semibold text-white">Account Settings</h2>
        <p className="text-xs text-[#92929D]">
          Manage your developer profile, Discord link, and Free Forever workspace status
        </p>
      </div>

      <ProfileSessionSection />
      <DiscordFailoverCard />
      <PlanStatusCard />
      {isAdmin && <AdminIntegrationsPanel />}
    </div>
  );
}
