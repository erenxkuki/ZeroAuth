'use client';

import React from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { useAuth } from '@/components/auth-context';
import { MeshGradientBackdrop } from '@/components/motion/mesh-backdrop';
import { SplitText } from '@/components/motion/split-text';
import { ScrollReveal, StaggerGroup } from '@/components/motion/scroll-reveal';
import { TiltCard } from '@/components/motion/tilt-card';
import { AnimatedCounter } from '@/components/motion/animated-counter';
import { formatPriceDollars } from '@/lib/plans';

export default function PricingPage() {
  const { plans, profile } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-[#080808] text-white">
      <SiteHeader />

      <main className="flex-1">
        <section className="relative overflow-hidden border-b border-[#23232D] bg-[#080808] py-20">
          <MeshGradientBackdrop showParticles={false} />
          <div className="relative z-10 mx-auto max-w-6xl px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#A855F7]">
                ZeroAuth · 100% Free Forever
              </p>
              <SplitText
                as="h1"
                text="ZeroAuth is 100% Free Forever for all developers"
                className="mt-4 text-balance text-3xl font-bold tracking-tight text-white md:text-5xl"
              />
              <p className="mt-4 text-base leading-relaxed text-[#92929D]">
                Zero subscriptions. Zero paywalls. Every creator gets full access to
                checkpoint key systems, ZeroLua VM obfuscation, HWID locks, and
                Discord bot integration completely free.
              </p>
            </div>

            <StaggerGroup className="mt-14 grid gap-6 md:grid-cols-3">
              {plans.map((plan) => {
                const isCurrent = profile?.planSlug === plan.slug;
                const priceDollars = Math.round(plan.monthlyPriceCents / 100);
                return (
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
                          <h2 className="text-xl font-semibold text-white">
                            {plan.name}
                          </h2>
                          {isCurrent ? (
                            <span className="text-xs font-medium text-[#34D399]">
                              Active Tier
                            </span>
                          ) : plan.highlighted ? (
                            <span className="text-xs font-medium text-[#A855F7]">
                              Included Free
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-[#92929D]">
                          {plan.tagline}
                        </p>

                        <div className="mt-6 flex items-baseline gap-1">
                          <span className="text-4xl font-bold text-white tabular-nums">
                            {plan.monthlyPriceCents % 100 === 0 ? (
                              <AnimatedCounter
                                value={priceDollars}
                                prefix="$"
                                duration={0.75}
                              />
                            ) : (
                              formatPriceDollars(plan.monthlyPriceCents)
                            )}
                          </span>
                          <span className="text-xs text-[#92929D]">/ month</span>
                        </div>

                        <ul className="mt-7 space-y-3 border-t border-[#23232D] pt-6 text-sm text-[#D4D4DC]">
                          {plan.features.map((feat) => (
                            <li key={feat} className="flex items-start gap-2.5">
                              <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#8B5CF6]" />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <Link
                        href="/dashboard"
                        className={`mt-8 inline-flex h-10 w-full items-center justify-center rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                          plan.highlighted
                            ? 'bg-[#8B5CF6] text-white hover:bg-[#7C3AED]'
                            : 'border border-[#23232D] bg-[#101014] text-white hover:bg-[#1C1C24]'
                        }`}
                      >
                        {isCurrent ? 'Manage in Console' : 'Get Started Free'}
                      </Link>
                    </div>
                  </TiltCard>
                );
              })}
            </StaggerGroup>
          </div>
        </section>

        {/* Concrete Comparison Matrix */}
        <section className="bg-[#101014] py-20">
          <div className="mx-auto max-w-6xl px-6">
            <ScrollReveal>
              <h2 className="text-xl font-bold text-white md:text-2xl">
                Quota &amp; capability comparison
              </h2>
              <div className="mt-8 overflow-x-auto rounded-xl border border-[#23232D] bg-[#15151B]">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#23232D] text-xs text-[#92929D]">
                      <th className="px-6 py-4 font-medium">Resource Limit</th>
                      {plans.map((p) => (
                        <th key={p.slug} className="px-6 py-4 font-medium text-white">
                          {p.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#23232D] text-[#D4D4DC]">
                    <tr>
                      <td className="px-6 py-4 text-[#92929D]">Active Projects</td>
                      {plans.map((p) => (
                        <td key={p.slug} className="px-6 py-4 font-mono tabular-nums">
                          {p.maxProjects}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-6 py-4 text-[#92929D]">Keys per Project</td>
                      {plans.map((p) => (
                        <td key={p.slug} className="px-6 py-4 font-mono tabular-nums">
                          {p.maxKeysPerProject.toLocaleString('en-US')}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-6 py-4 text-[#92929D]">Monthly API Requests</td>
                      {plans.map((p) => (
                        <td key={p.slug} className="px-6 py-4 font-mono tabular-nums">
                          {p.monthlyRequestLimit.toLocaleString('en-US')}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-6 py-4 text-[#92929D]">HWID Reset Cooldown</td>
                      {plans.map((p) => (
                        <td key={p.slug} className="px-6 py-4 font-mono tabular-nums">
                          {p.hwidResetCooldownHours === 0
                            ? 'Instant (0h)'
                            : `${p.hwidResetCooldownHours} hours`}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-6 py-4 text-[#92929D]">Script Hosting Studio</td>
                      {plans.map((p) => (
                        <td key={p.slug} className="px-6 py-4">
                          Included
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </ScrollReveal>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
