'use client';

import React, { useState, useEffect } from 'react';
import {
  Terminal,
  KeyRound,
  ArrowRight,
  Activity,
  Zap,
  Gauge,
  Clock,
  CheckCircle2,
  RefreshCw,
  Globe,
  Bot,
  Radio,
} from 'lucide-react';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { SubdomainLink } from '@/components/subdomain-link';
import { MeshGradientBackdrop } from '@/components/motion/mesh-backdrop';
import { SplitText } from '@/components/motion/split-text';
import { MagneticButton } from '@/components/motion/magnetic-button';

export default function ApiGatewayPage() {
  const [requestCount, setRequestCount] = useState(14829340);
  const [quotaPercentage, setQuotaPercentage] = useState(38.4);
  const [latency, setLatency] = useState(11.4);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Simulate live telemetry tick
  useEffect(() => {
    const interval = setInterval(() => {
      setRequestCount((prev) => prev + Math.floor(Math.random() * 5) + 1);
      setLatency((prev) => Number((prev + (Math.random() * 0.4 - 0.2)).toFixed(1)));
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => {
      setQuotaPercentage(Number((35 + Math.random() * 8).toFixed(1)));
      setIsRefreshing(false);
    }, 600);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#080808] text-white">
      <SiteHeader />
      <main className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden border-b border-[#23232D] bg-[#080808] py-20">
          <MeshGradientBackdrop showParticles={false} />
          <div className="relative z-10 mx-auto max-w-6xl px-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-mono text-xs text-[#A855F7]">
                  api.zeroauth.qd.je · Developer REST &amp; Roblox Luau Gateway
                </p>
                <SplitText
                  as="h1"
                  text="ZeroAuth API Gateway"
                  className="mt-3 text-3xl font-bold tracking-tight text-white md:text-5xl"
                />
                <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#92929D]">
                  High-performance edge verification endpoints for Roblox executors, key validation,
                  hardware fingerprint binding, and anti-fetch security inspection.
                </p>
              </div>

              {/* Global Status Pill */}
              <div className="flex items-center gap-3 rounded-xl border border-[#23232D] bg-[#15151B] p-4 text-xs shadow-xl">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#34D399]/15 text-[#34D399]">
                  <Globe className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 font-medium text-white">
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#34D399] opacity-75"></span>
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-[#34D399]"></span>
                    </span>
                    Global Edge Cluster Active
                  </div>
                  <p className="mt-0.5 text-[#92929D]">
                    US-East, EU-Central, AP-East (~{latency}ms avg)
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap gap-4">
              <MagneticButton>
                <SubdomainLink
                  href="/docs#api-reference"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#8B5CF6] px-5 text-sm font-medium text-white transition-colors hover:bg-[#7C3AED]"
                >
                  <span>Explore Endpoints</span>
                  <ArrowRight className="h-4 w-4" />
                </SubdomainLink>
              </MagneticButton>
              <MagneticButton strength={0.16}>
                <SubdomainLink
                  href="/dashboard"
                  className="inline-flex h-10 items-center rounded-lg border border-[#23232D] bg-[#101014] px-5 text-sm font-medium text-white transition-colors hover:bg-[#15151B]"
                >
                  Get Project API Key
                </SubdomainLink>
              </MagneticButton>
            </div>
          </div>
        </section>

        {/* Global Rate Limits & Quota Usage Dashboard Widget */}
        <section className="border-b border-[#23232D] bg-[#101014] py-14">
          <div className="mx-auto max-w-6xl px-6">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
              <div>
                <div className="flex items-center gap-2">
                  <Gauge className="h-5 w-5 text-[#8B5CF6]" />
                  <h2 className="text-xl font-bold text-white">Global Rate Limits &amp; Quota Usage</h2>
                </div>
                <p className="mt-1 text-xs text-[#92929D]">
                  Real-time telemetry and throughput caps across ZeroAuth verified edge nodes.
                </p>
              </div>

              <button
                type="button"
                onClick={handleRefresh}
                className="inline-flex items-center gap-2 rounded-lg border border-[#23232D] bg-[#15151B] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#23232D] transition-colors"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-[#8B5CF6] ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>Refresh Metrics</span>
              </button>
            </div>

            <div className="grid gap-6 md:grid-cols-4 mb-8">
              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5 space-y-2">
                <div className="flex items-center justify-between text-[#92929D]">
                  <span className="text-xs font-medium uppercase tracking-wider">Global Pool Capacity</span>
                  <Activity className="h-4 w-4 text-[#8B5CF6]" />
                </div>
                <div className="text-2xl font-bold text-white tabular-nums">
                  {quotaPercentage}%
                </div>
                <div className="w-full bg-[#23232D] h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-[#8B5CF6] h-full rounded-full transition-all duration-500"
                    style={{ width: `${quotaPercentage}%` }}
                  ></div>
                </div>
                <p className="text-[11px] text-[#92929D]">
                  Normal traffic load across all tenants
                </p>
              </div>

              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5 space-y-2">
                <div className="flex items-center justify-between text-[#92929D]">
                  <span className="text-xs font-medium uppercase tracking-wider">Requests Handled Today</span>
                  <Zap className="h-4 w-4 text-[#34D399]" />
                </div>
                <div className="text-2xl font-bold text-white tabular-nums font-mono">
                  {requestCount.toLocaleString('en-US')}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-[#34D399]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>99.998% Success Rate</span>
                </div>
                <p className="text-[11px] text-[#92929D]">Zero dropouts or queue delays</p>
              </div>

              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5 space-y-2">
                <div className="flex items-center justify-between text-[#92929D]">
                  <span className="text-xs font-medium uppercase tracking-wider">Standard API Limit</span>
                  <KeyRound className="h-4 w-4 text-[#A855F7]" />
                </div>
                <div className="text-2xl font-bold text-white tabular-nums">
                  5,000 <span className="text-xs font-normal text-[#92929D]">req / min</span>
                </div>
                <div className="text-xs text-[#D4D4DC]">
                  Per authenticated project key
                </div>
                <p className="text-[11px] text-[#92929D]">Pro/Enterprise tiers scale automatically</p>
              </div>

              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5 space-y-2">
                <div className="flex items-center justify-between text-[#92929D]">
                  <span className="text-xs font-medium uppercase tracking-wider">Edge Latency (P99)</span>
                  <Clock className="h-4 w-4 text-[#60A5FA]" />
                </div>
                <div className="text-2xl font-bold text-white tabular-nums font-mono">
                  {latency}ms
                </div>
                <div className="text-xs text-[#34D399]">
                  Global Anycast DNS
                </div>
                <p className="text-[11px] text-[#92929D]">Optimized for Roblox Luau HTTP requests</p>
              </div>
            </div>

            {/* Detailed Endpoint Rate Limits Table */}
            <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-6">
              <h3 className="text-base font-semibold text-white mb-4">
                Endpoint Rate Limits &amp; Quota Weights
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#23232D] text-xs text-[#92929D]">
                      <th className="pb-3 font-medium">Endpoint Route</th>
                      <th className="pb-3 font-medium">Method</th>
                      <th className="pb-3 font-medium">Rate Limit (Free)</th>
                      <th className="pb-3 font-medium">Burst Allowance</th>
                      <th className="pb-3 font-medium">Quota Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#23232D] text-[#D4D4DC] font-mono text-xs">
                    <tr>
                      <td className="py-3.5 text-white">/api/v1/scripts/:scriptId</td>
                      <td className="py-3.5 text-[#A855F7]">POST</td>
                      <td className="py-3.5">120 req / min</td>
                      <td className="py-3.5">200 req</td>
                      <td className="py-3.5 text-[#34D399]">1.0 unit</td>
                    </tr>
                    <tr>
                      <td className="py-3.5 text-white">/api/v1/verify</td>
                      <td className="py-3.5 text-[#A855F7]">POST</td>
                      <td className="py-3.5">300 req / min</td>
                      <td className="py-3.5">500 req</td>
                      <td className="py-3.5 text-[#34D399]">0.5 unit</td>
                    </tr>
                    <tr>
                      <td className="py-3.5 text-white">/api/v1/deploy</td>
                      <td className="py-3.5 text-[#A855F7]">POST</td>
                      <td className="py-3.5">30 req / min</td>
                      <td className="py-3.5">50 req</td>
                      <td className="py-3.5 text-[#34D399]">5.0 units</td>
                    </tr>
                    <tr>
                      <td className="py-3.5 text-white">/api/v1/bot</td>
                      <td className="py-3.5 text-[#A855F7]">GET / POST</td>
                      <td className="py-3.5">120 req / min</td>
                      <td className="py-3.5">200 req</td>
                      <td className="py-3.5 text-[#34D399]">1.0 unit</td>
                    </tr>
                    <tr>
                      <td className="py-3.5 text-white">/api/v1/sessions</td>
                      <td className="py-3.5 text-[#A855F7]">GET / POST</td>
                      <td className="py-3.5">180 req / min</td>
                      <td className="py-3.5">300 req</td>
                      <td className="py-3.5 text-[#34D399]">0.3 unit</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

        {/* Core API Endpoints Reference Section */}
        <section className="bg-[#080808] py-20">
          <div className="mx-auto max-w-6xl px-6 space-y-10">
            <h2 className="text-xl font-bold text-white">Core API Endpoints</h2>
            <div className="grid gap-6 md:grid-cols-2">
              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="rounded bg-[#8B5CF6]/15 px-2.5 py-1 font-mono text-xs font-semibold text-[#A855F7]">
                    POST /api/v1/scripts/:scriptId
                  </span>
                  <Terminal className="h-4 w-4 text-[#8B5CF6]" />
                </div>
                <h3 className="text-base font-semibold text-white">Hosted Script Delivery</h3>
                <p className="text-xs leading-relaxed text-[#92929D]">
                  Validates license key + HWID binding against Anti-Fetch rules and streams the protected Roblox Luau script payload.
                </p>
              </div>

              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="rounded bg-[#8B5CF6]/15 px-2.5 py-1 font-mono text-xs font-semibold text-[#A855F7]">
                    POST /api/v1/verify
                  </span>
                  <KeyRound className="h-4 w-4 text-[#8B5CF6]" />
                </div>
                <h3 className="text-base font-semibold text-white">License Key Verification</h3>
                <p className="text-xs leading-relaxed text-[#92929D]">
                  Quickly check active status, expiration dates, and hardware bindings for any license key without streaming script contents.
                </p>
              </div>

              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="rounded bg-[#8B5CF6]/15 px-2.5 py-1 font-mono text-xs font-semibold text-[#A855F7]">
                    POST /api/v1/deploy
                  </span>
                  <Terminal className="h-4 w-4 text-[#8B5CF6]" />
                </div>
                <h3 className="text-base font-semibold text-white">CI/CD Release Push</h3>
                <p className="text-xs leading-relaxed text-[#92929D]">
                  Pushes new versioned script releases automatically from GitHub Actions using bearer tokens and IP allowlists.
                </p>
              </div>

              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="rounded bg-[#8B5CF6]/15 px-2.5 py-1 font-mono text-xs font-semibold text-[#A855F7]">
                    GET / POST /api/v1/sessions
                  </span>
                  <Radio className="h-4 w-4 text-[#8B5CF6]" />
                </div>
                <h3 className="text-base font-semibold text-white">Live Session Heartbeats &amp; HMAC</h3>
                <p className="text-xs leading-relaxed text-[#92929D]">
                  Tracks active Roblox executor sessions with rotating 60s challenge tokens, flood ban thresholds, HMAC-SHA256 signatures (<code className="font-mono text-[#A855F7]">X-ZeroAuth-Signature</code>), and remote admin disconnect signals.
                </p>
              </div>

              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="rounded bg-[#8B5CF6]/15 px-2.5 py-1 font-mono text-xs font-semibold text-[#A855F7]">
                    GET / POST /api/v1/bot
                  </span>
                  <Bot className="h-4 w-4 text-[#8B5CF6]" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-base font-semibold text-white">Discord Bot Integration</h3>
                  <p className="text-xs leading-relaxed text-[#92929D]">
                    Add the official ZeroAuth Discord bot to your server, bind your project Guild ID
                    and Server Owner ID, and restrict sensitive commands strictly to the Server Owner.
                  </p>
                  <SubdomainLink
                    href="/docs/discord-bot"
                    className="inline-flex items-center gap-2 rounded-lg border border-[#23232D] bg-[#101014] px-3 py-1.5 text-xs font-medium text-white hover:border-[#8B5CF6] transition-colors"
                  >
                    <span>Discord Bot Setup Guide</span>
                    <ArrowRight className="h-3.5 w-3.5 text-[#8B5CF6]" />
                  </SubdomainLink>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
