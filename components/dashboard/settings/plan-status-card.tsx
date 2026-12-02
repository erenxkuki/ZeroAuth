'use client';

import { CheckCircle2, Sparkles } from 'lucide-react';
import { useAuth } from '@/components/auth-context';
import { DEFAULT_PLANS } from '@/lib/plans';

export function PlanStatusCard() {
  const { subscription } = useAuth();
  const freeDefaults = DEFAULT_PLANS[0];

  const maxProjects = subscription?.maxProjects ?? freeDefaults.maxProjects;
  const maxKeys = subscription?.maxKeysPerProject ?? freeDefaults.maxKeysPerProject;
  const monthlyRequests =
    subscription?.monthlyRequestLimit ?? freeDefaults.monthlyRequestLimit;

  return (
    <div className="min-w-0 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#8B5CF6]/15 text-[#A855F7]">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-white">
                ZeroAuth Plan Status
              </h3>
              <span className="rounded bg-[#34D399]/15 px-2 py-0.5 text-[11px] font-semibold text-[#34D399]">
                Free Forever ($0/mo)
              </span>
            </div>
            <p className="mt-1 text-xs text-[#92929D]">
              All developers enjoy 100% Free Forever access with full Pro &amp;
              Enterprise capabilities unlocked at zero cost.
            </p>
            <p className="mt-2 font-mono text-xs text-[#D4D4DC]">
              {maxProjects.toLocaleString('en-US')} projects ·{' '}
              {maxKeys.toLocaleString('en-US')} keys/project ·{' '}
              {monthlyRequests.toLocaleString('en-US')} requests/month · Instant HWID resets
            </p>
          </div>
        </div>

        <span className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#34D399]/30 bg-[#34D399]/10 px-3 text-xs font-medium text-[#34D399]">
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>All Features Unlocked</span>
        </span>
      </div>
    </div>
  );
}
