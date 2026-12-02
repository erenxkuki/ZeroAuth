'use client';

import Link from 'next/link';
import { ScrollReveal, StaggerGroup } from '@/components/motion/scroll-reveal';
import { TiltCard } from '@/components/motion/tilt-card';
import { DEFAULT_PLANS, formatPriceDollars } from '@/lib/plans';

export function PricingPreviewSection() {
  return (
    <section className="border-b border-[#23232D] bg-[#080808] py-20">
      <div className="mx-auto max-w-6xl px-6">
        <ScrollReveal className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-xl">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#A855F7]">
              ZeroAuth is 100% Free Forever
            </span>
            <h2 className="mt-2 text-balance text-2xl font-bold tracking-tight text-white md:text-3xl">
              All features unlocked for every creator at zero cost
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#92929D] md:text-base">
              No paywalls, no monthly subscription fees. Unlimited checkpoints, ZeroLua VM
              obfuscation, HWID locking, and Discord verification are 100% free forever.
            </p>
          </div>
          <Link
            href="/pricing"
            className="text-sm font-medium text-[#A855F7] hover:text-white transition-colors whitespace-nowrap"
          >
            Explore Free Forever details &rarr;
          </Link>
        </ScrollReveal>

        <StaggerGroup className="mt-12 grid gap-6 md:grid-cols-3">
          {DEFAULT_PLANS.map((plan) => (
            <TiltCard
              key={plan.slug}
              className={`flex flex-col justify-between rounded-xl border p-7 ${
                plan.highlighted
                  ? 'border-[#8B5CF6] bg-[#15151B]'
                  : 'border-[#23232D] bg-[#15151B]'
              }`}
            >
              <div className="flex h-full flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-semibold text-white">{plan.name}</h3>
                    {plan.highlighted && (
                      <span className="text-xs font-medium text-[#A855F7]">
                        Included Free
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#92929D]">
                    {plan.tagline}
                  </p>

                  <div className="mt-6 flex items-baseline gap-1">
                    <span className="text-3xl font-bold text-white tabular-nums">
                      {formatPriceDollars(plan.monthlyPriceCents)}
                    </span>
                    <span className="text-xs text-[#92929D]">/ month</span>
                  </div>

                  <div className="mt-6 space-y-2.5 border-t border-[#23232D] pt-5 text-xs text-[#D4D4DC]">
                    <div className="flex justify-between">
                      <span className="text-[#92929D]">Projects</span>
                      <span className="font-mono tabular-nums text-white">
                        {plan.maxProjects}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#92929D]">Keys / project</span>
                      <span className="font-mono tabular-nums text-white">
                        {plan.maxKeysPerProject.toLocaleString('en-US')}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#92929D]">Monthly executions</span>
                      <span className="font-mono tabular-nums text-white">
                        {plan.monthlyRequestLimit.toLocaleString('en-US')}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#92929D]">HWID reset cooldown</span>
                      <span className="font-mono tabular-nums text-white">
                        {plan.hwidResetCooldownHours === 0
                          ? 'Instant'
                          : `${plan.hwidResetCooldownHours}h`}
                      </span>
                    </div>
                  </div>
                </div>

                <Link
                  href="/dashboard"
                  className={`mt-7 inline-flex h-10 w-full items-center justify-center rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    plan.highlighted
                      ? 'bg-[#8B5CF6] text-white hover:bg-[#7C3AED]'
                      : 'border border-[#23232D] bg-[#101014] text-white hover:bg-[#1C1C24]'
                  }`}
                >
                  Start Free
                </Link>
              </div>
            </TiltCard>
          ))}
        </StaggerGroup>
      </div>
    </section>
  );
}
