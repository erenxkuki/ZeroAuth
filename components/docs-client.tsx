'use client';

import React, { useState } from 'react';
import { Check, Copy, ArrowRight } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { SplitText } from '@/components/motion/split-text';
import { ScrollReveal } from '@/components/motion/scroll-reveal';
import { SubdomainLink } from '@/components/subdomain-link';
import { cn } from '@/lib/utils';

type DocSectionId =
  | 'getting-started'
  | 'projects'
  | 'script-hosting'
  | 'authentication'
  | 'api-reference'
  | 'keys'
  | 'hwid'
  | 'anti-fetch'
  | 'ci-deploy'
  | 'error-codes'
  | 'sdk'
  | 'discord-bot';

const SECTIONS: { id: DocSectionId; label: string }[] = [
  { id: 'getting-started', label: 'Getting Started' },
  { id: 'projects', label: 'Creating Projects' },
  { id: 'script-hosting', label: 'Script Hosting' },
  { id: 'authentication', label: 'Authentication Flow' },
  { id: 'api-reference', label: 'API Reference' },
  { id: 'keys', label: 'Key Generation' },
  { id: 'hwid', label: 'HWID Management' },
  { id: 'anti-fetch', label: 'Anti-Fetch & Proxy Shield' },
  { id: 'ci-deploy', label: 'CI/CD Deployments' },
  { id: 'error-codes', label: 'Error Codes' },
  { id: 'sdk', label: 'SDK & Loader Integration' },
  { id: 'discord-bot', label: 'Discord Bot API' },
];

const ERROR_CODES = [
  {
    code: 'ZA_OK',
    http: '200',
    meaning: 'License key is active, unexpired, and matches HWID constraints.',
  },
  {
    code: 'ZA_INVALID_PROJECT_KEY',
    http: '401',
    meaning: 'The supplied za_live_ project API key does not match any active project.',
  },
  {
    code: 'ZA_KEY_REQUIRED',
    http: '401',
    meaning: 'Hosted script enforces key gating, but no licenseKey was supplied.',
  },
  {
    code: 'ZA_SCRIPT_NOT_FOUND',
    http: '404',
    meaning: 'Requested hosted script ID does not exist or is not synced to edge memory.',
  },
  {
    code: 'ZA_SCRIPT_DISABLED',
    http: '403',
    meaning: 'Hosted script endpoint has been paused by the developer.',
  },
  {
    code: 'ZA_PROJECT_DISABLED',
    http: '403',
    meaning: 'Authentication is temporarily paused by the project owner.',
  },
  {
    code: 'ZA_INVALID_KEY',
    http: '404',
    meaning: 'License key code was not found inside the target project.',
  },
  {
    code: 'ZA_KEY_REVOKED',
    http: '403',
    meaning: 'License key was manually revoked and cannot authenticate.',
  },
  {
    code: 'ZA_KEY_EXPIRED',
    http: '403',
    meaning: 'Timed or subscription license key has passed its expiration timestamp.',
  },
  {
    code: 'ZA_HWID_REQUIRED',
    http: '400',
    meaning: 'Project enforces HWID locking, but no hwid field was provided.',
  },
  {
    code: 'ZA_HWID_MISMATCH',
    http: '403',
    meaning: 'Hardware fingerprint differs from the device currently bound to this key.',
  },
  {
    code: 'ZA_DEVICE_LIMIT',
    http: '403',
    meaning: 'Maximum bound device quota for this key has been reached.',
  },
  {
    code: 'ZA_FETCHER_BLOCKED',
    http: '403 / 405',
    meaning: 'Automated CLI/scraper agent, GET script/loader dump, or browser navigation attempt rejected.',
  },
  {
    code: 'ZA_PROXY_RELAY_DETECTED',
    http: '403',
    meaning: 'Multi-hop X-Forwarded-For chain (>2 hops) or Via/Forwarded proxy relay header blocked.',
  },
  {
    code: 'ZA_CHALLENGE_REQUIRED',
    http: '403',
    meaning: 'Project mandates cryptographic verification proof before script delivery.',
  },
  {
    code: 'ZA_CHALLENGE_EXPIRED',
    http: '403',
    meaning: 'Issued single-use verification token exceeded its validity window.',
  },
  {
    code: 'ZA_REPLAY_DETECTED',
    http: '403',
    meaning: 'Single-use verification token was already consumed; replay attempt rejected.',
  },
  {
    code: 'ZA_IP_QUARANTINED',
    http: '429',
    meaning: 'IP address temporarily quarantined for 15 minutes after exceeding strike threshold.',
  },
  {
    code: 'ZA_INVALID_DEPLOY_TOKEN',
    http: '401',
    meaning: 'CI/CD push missing or carrying an invalid Bearer za_deploy_... credential.',
  },
  {
    code: 'ZA_DEPLOY_IP_NOT_ALLOWED',
    http: '403',
    meaning: 'CI runner IP is not present in the project allowedDeployIps allowlist.',
  },
  {
    code: 'ZA_RATE_LIMITED',
    http: '429',
    meaning: 'Sliding-window limit (60 requests/min per IP + project) exceeded.',
  },
  {
    code: 'ZA_SESSION_KICKED',
    http: '403',
    meaning: 'Live client session terminated remotely by project administrator (admin_disconnect).',
  },
  {
    code: 'ZA_SESSION_RATE_LIMITED',
    http: '429',
    meaning: 'Session heartbeat flood detected; repeated violations trigger a temporary 60s ban.',
  },
  {
    code: 'ZA_INVALID_SIGNATURE',
    http: '403',
    meaning: 'HMAC-SHA256 signature or rotating session challenge proof verification failed.',
  },
];

const SDK_SNIPPETS = {
  httpget: `(getgenv and getgenv() or _G).Key = "YOUR-KEY-HERE"
loadstring(game:HttpGet("https://api.zeroauth.qd.je/api/v1/scripts/scr_YOUR_ID/bootstrap?projectId=proj_YOUR_ID"))()`,
  single: `loadstring((request or http_request or (syn and syn.request) or (fluxus and fluxus.request))({Url="https://api.zeroauth.qd.je/api/v1/scripts/scr_YOUR_ID",Method="POST",Headers={["Content-Type"]="application/json",["X-ZeroAuth-Client"]="zeroauth-roblox/1.0"},Body=game:GetService("HttpService"):JSONEncode({projectId="proj_YOUR_ID",licenseKey=ZA_KEY or (getgenv and getgenv().ZA_KEY),hwid=ZA_HWID or (getgenv and getgenv().ZA_HWID),raw=true})}).Body)()`,
};

function CodeBlock({ code, label }: { code: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="rounded-xl border border-[#23232D] bg-[#080808] overflow-hidden max-w-full">
      <div className="flex items-center justify-between border-b border-[#23232D] bg-[#15151B] px-4 py-2.5">
        <span className="font-mono text-xs text-[#92929D] truncate pr-2">
          {label || 'Snippet'}
        </span>
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex items-center gap-1.5 text-xs text-[#92929D] hover:text-white transition-colors cursor-pointer shrink-0"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[#34D399]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto max-w-full whitespace-pre-wrap break-all p-4 text-xs leading-relaxed text-[#E4E4EB]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function DocsClient() {
  const [sdkLang, setSdkLang] = useState<keyof typeof SDK_SNIPPETS>('httpget');

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-14 overflow-x-hidden">
      <div className="grid gap-10 lg:grid-cols-12 max-w-full">
        {/* Sidebar index */}
        <aside className="hidden lg:block lg:col-span-3">
          <div className="sticky top-24 rounded-xl border border-[#23232D] bg-[#15151B] p-4">
            <p className="px-2 text-xs font-semibold text-white">Documentation</p>
            <nav aria-label="Documentation sections" className="mt-3 flex flex-col gap-1">
              {SECTIONS.map((sec) => (
                <a
                  key={sec.id}
                  href={`#${sec.id}`}
                  className="rounded-md px-2.5 py-2 text-xs font-medium text-[#92929D] transition-colors hover:bg-[#1E1E26] hover:text-white truncate"
                >
                  {sec.label}
                </a>
              ))}
            </nav>
          </div>
        </aside>

        {/* Main Documentation Prose */}
        <div className="space-y-14 lg:col-span-9 min-w-0">
          <section id="getting-started" className="scroll-mt-24 space-y-4">
            <p className="text-xs font-medium text-[#A855F7]">01. Overview</p>
            <SplitText
              as="h1"
              text="ZeroAuth Developer Documentation"
              className="text-2xl sm:text-3xl font-bold tracking-tight text-white md:text-4xl"
            />
            <p className="max-w-3xl text-sm leading-relaxed text-[#92929D] md:text-base">
              ZeroAuth hosts protected Lua &amp; Luau scripts for Roblox and multi-runtime
              platforms, verifies software licenses, enforces hardware ID bindings, and
              provides live API status transparency across dedicated subdomains.
            </p>

            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-4">
                <p className="text-[11px] font-medium text-[#92929D]">
                  Platform &amp; Console
                </p>
                <p className="mt-1 font-mono text-xs font-medium text-white truncate">
                  https://zeroauth.qd.je/
                </p>
              </div>
              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-4">
                <p className="text-[11px] font-medium text-[#92929D]">
                  API &amp; Script Gateway
                </p>
                <p className="mt-1 font-mono text-xs font-medium text-[#A855F7] truncate">
                  https://api.zeroauth.qd.je/
                </p>
              </div>
              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-4">
                <p className="text-[11px] font-medium text-[#92929D]">
                  Key System Portal
                </p>
                <p className="mt-1 font-mono text-xs font-medium text-[#34D399] truncate">
                  https://key.zeroauth.qd.je/
                </p>
              </div>
              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-4">
                <p className="text-[11px] font-medium text-[#92929D]">
                  Real-Time Status &amp; Incidents
                </p>
                <p className="mt-1 font-mono text-xs font-medium text-white truncate">
                  https://status.zeroauth.qd.je/
                </p>
              </div>
              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-4">
                <p className="text-[11px] font-medium text-[#92929D]">
                  Documentation Portal
                </p>
                <p className="mt-1 font-mono text-xs font-medium text-white truncate">
                  https://docs.zeroauth.qd.je/
                </p>
              </div>
            </div>
          </section>

          <ScrollReveal>
            <section id="projects" className="scroll-mt-24 space-y-4 border-t border-[#23232D] pt-10">
              <h2 className="text-xl font-semibold text-white">02. Creating Projects</h2>
              <p className="text-sm leading-relaxed text-[#92929D]">
                Each script suite or product maps to a Project in your ZeroAuth console.
                When creating a project you configure:
              </p>
              <ul className="space-y-2 text-sm text-[#D4D4DC]">
                <li>
                  <span className="font-medium text-white">HWID Lock Policy:</span> Enable or
                  disable hardware fingerprint binding globally for the project.
                </li>
                <li>
                  <span className="font-medium text-white">Max Devices per Key:</span>{' '}
                  Number of distinct hardware fingerprints allowed per license (1 to 25).
                </li>
                <li>
                  <span className="font-medium text-white">Reset Cooldown Hours:</span>{' '}
                  Minimum waiting window between device resets (0 to 720 hours).
                </li>
              </ul>
              <p className="text-sm leading-relaxed text-[#92929D]">
                Upon creation, ZeroAuth displays a one-time{' '}
                <code className="rounded bg-[#15151B] px-1.5 py-0.5 text-xs text-[#A855F7]">
                  za_live_...
                </code>{' '}
                credential. Only its SHA-256 hash is retained in the database.
              </p>
            </section>
          </ScrollReveal>

          <ScrollReveal>
            <section id="script-hosting" className="scroll-mt-24 space-y-4 border-t border-[#23232D] pt-10">
              <h2 className="text-xl font-semibold text-white">03. Script Hosting</h2>
              <p className="text-sm leading-relaxed text-[#92929D]">
                Upload or write scripts directly in the <span className="text-white">Script Hosting</span>{' '}
                tab. ZeroAuth supports Lua, Luau, TypeScript, JavaScript, and Python payloads
                up to 200 KB per script, computing an immutable SHA-256 checksum on every save.
              </p>
              <ul className="space-y-2 text-sm text-[#D4D4DC]">
                <li>
                  <span className="font-medium text-white">POST-Only Delivery:</span> Client
                  loaders request <code className="font-mono text-[#A855F7]">POST /api/v1/scripts/[scriptId]</code>.
                  Direct browser or scraper <code className="font-mono text-[#F87171]">GET</code> requests
                  are always rejected with HTTP 405 (<code className="font-mono">ZA_FETCHER_BLOCKED</code>).
                </li>
                <li>
                  <span className="font-medium text-white">Key Gating &amp; Keyless Modes:</span> Toggle{' '}
                  <code className="font-mono">requireKey</code> per script to mandate valid license
                  verification + HWID checks or allow keyless anti-fetch shielded delivery.
                </li>
              </ul>
            </section>
          </ScrollReveal>

          <ScrollReveal>
            <section id="authentication" className="scroll-mt-24 space-y-4 border-t border-[#23232D] pt-10">
              <h2 className="text-xl font-semibold text-white">04. Authentication Flow</h2>
              <p className="text-sm leading-relaxed text-[#92929D]">
                When your client runs, it submits the user&apos;s license key and a stable
                hardware fingerprint string (`hwid`) alongside your project API key.
              </p>
              <ol className="list-decimal space-y-2 pl-5 text-sm text-[#D4D4DC]">
                <li>Verify sliding-window rate limit (60 requests/min per IP + project).</li>
                <li>Run Anti-Fetch &amp; Executor Anti-Hook inspection (sealed delivery, proxy relay hops, IP quarantine).</li>
                <li>Locate the license key, verify expiration, and check/bind the SHA-256 HWID hash.</li>
              </ol>
            </section>
          </ScrollReveal>

          <ScrollReveal>
            <section id="api-reference" className="scroll-mt-24 space-y-6 border-t border-[#23232D] pt-10">
              <h2 className="text-xl font-semibold text-white">05. API Reference</h2>

              <div className="space-y-3">
                <h3 className="font-mono text-sm font-semibold text-white">
                  POST /api/v1/scripts/[scriptId]
                </h3>
                <p className="text-sm text-[#92929D]">
                  Validates anti-fetch headers, license key + HWID bindings (when `requireKey` is enabled),
                  and streams the hosted script source along with project runtime variables.
                </p>
                <CodeBlock
                  label="POST /api/v1/scripts/scr_aim_01 Response (200 OK)"
                  code={`{
  "valid": true,
  "errorCode": "ZA_OK",
  "runtimeVars": { "CHANNEL": "stable" },
  "script": {
    "id": "scr_aim_01",
    "name": "Aimbot Core",
    "slug": "aimbot-core",
    "language": "luau",
    "version": "1.0.0",
    "checksumSha256": "8d969eef6ecad3c29a3a6292...",
    "scriptContent": "-- ZeroAuth Protected Script...",
    "requireKey": true
  }
}`}
                />
              </div>

              <div className="space-y-3 pt-4">
                <h3 className="font-mono text-sm font-semibold text-white">
                  POST /api/v1/verify
                </h3>
                <p className="text-sm text-[#92929D]">
                  Authenticates an active license key and validates hardware binding.
                </p>
                <CodeBlock
                  label="Request Body (application/json)"
                  code={`{
  "apiKey": "za_live_...",
  "licenseKey": "ZA-XXXX-XXXX-XXXX-XXXX",
  "hwid": "client-hardware-fingerprint"
}`}
                />
              </div>

              <div className="space-y-3 pt-4">
                <h3 className="font-mono text-sm font-semibold text-white">
                  POST /api/v1/loader
                </h3>
                <p className="text-sm text-[#92929D]">
                  Verifies active licenses and streams the sealed release payload for
                  protected execution. Direct{' '}
                  <code className="font-mono text-[#F87171]">GET /api/v1/loader</code>{' '}
                  requests return HTTP 405 (<code className="font-mono">ZA_FETCHER_BLOCKED</code>).
                </p>
              </div>

              <div className="space-y-3 pt-4">
                <h3 className="font-mono text-sm font-semibold text-white">
                  POST /api/v1/deploy
                </h3>
                <p className="text-sm text-[#92929D]">
                  Pushes a new release from CI/CD using a scoped{' '}
                  <code className="font-mono text-[#A855F7]">Bearer za_deploy_...</code>{' '}
                  token and optional runner IP allowlist enforcement.
                </p>
              </div>

              <div className="space-y-3 pt-4">
                <h3 className="font-mono text-sm font-semibold text-white">
                  POST /api/v1/sessions &amp; HMAC Signatures
                </h3>
                <p className="text-sm text-[#92929D]">
                  Maintains live Roblox executor sessions with 20s heartbeats, rotating 60s
                  challenge tokens, flood ban thresholds, HMAC-SHA256{' '}
                  <code className="font-mono text-[#A855F7]">X-ZeroAuth-Signature</code> response
                  verification, and instant remote{' '}
                  <code className="font-mono text-[#F87171]">admin_disconnect</code> termination
                  from the Monitoring console.
                </p>
              </div>
            </section>
          </ScrollReveal>

          <ScrollReveal>
            <section id="keys" className="scroll-mt-24 space-y-4 border-t border-[#23232D] pt-10">
              <h2 className="text-xl font-semibold text-white">06. Key Generation</h2>
              <p className="text-sm leading-relaxed text-[#92929D]">
                Keys can be generated singly or in batches up to 50 from the Key Management
                tab: Permanent, Timed (starts on redemption), and Subscription.
              </p>
            </section>
          </ScrollReveal>

          <ScrollReveal>
            <section id="hwid" className="scroll-mt-24 space-y-4 border-t border-[#23232D] pt-10">
              <h2 className="text-xl font-semibold text-white">07. HWID Management</h2>
              <p className="text-sm leading-relaxed text-[#92929D]">
                Hardware identifiers are hashed with SHA-256 before persistence so raw machine
                serials are never stored in logs. Reset operations enforce `hwidResetCooldownHours`
                with explicit owner override.
              </p>
            </section>
          </ScrollReveal>

          <ScrollReveal>
            <section id="anti-fetch" className="scroll-mt-24 space-y-4 border-t border-[#23232D] pt-10">
              <h2 className="text-xl font-semibold text-white">08. Anti-Fetch &amp; Proxy Shield</h2>
              <p className="text-sm leading-relaxed text-[#92929D]">
                Configure multi-layered anti-abuse rules per project inside Anti-Fetch Shield:
                block automated CLI/headless fetchers, deny browser navigation dumps, reject
                multi-hop HTTP proxy relays, and auto-quarantine offending IP hashes.
              </p>
            </section>
          </ScrollReveal>

          <ScrollReveal>
            <section id="ci-deploy" className="scroll-mt-24 space-y-4 border-t border-[#23232D] pt-10">
              <h2 className="text-xl font-semibold text-white">09. CI/CD Deployments</h2>
              <p className="text-sm leading-relaxed text-[#92929D]">
                Generate scoped <code className="font-mono text-[#A855F7]">za_deploy_...</code>{' '}
                tokens with optional runner IP allowlists in the Deploy &amp; SDK tab.
              </p>
            </section>
          </ScrollReveal>

          <ScrollReveal>
            <section id="error-codes" className="scroll-mt-24 space-y-4 border-t border-[#23232D] pt-10">
              <h2 className="text-xl font-semibold text-white">10. Error Codes</h2>
              <div className="overflow-x-auto rounded-xl border border-[#23232D] bg-[#15151B] max-w-full">
                <table className="w-full border-collapse text-left text-xs table-auto">
                  <thead>
                    <tr className="border-b border-[#23232D] text-[#92929D]">
                      <th className="px-4 py-3 font-medium">Error Code</th>
                      <th className="px-4 py-3 font-medium">HTTP</th>
                      <th className="px-4 py-3 font-medium">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#23232D] text-[#D4D4DC]">
                    {ERROR_CODES.map((row) => (
                      <tr key={row.code}>
                        <td className="px-4 py-3 font-mono font-medium text-[#A855F7] whitespace-nowrap">
                          {row.code}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-white">
                          {row.http}
                        </td>
                        <td className="px-4 py-3 text-[#92929D]">{row.meaning}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </ScrollReveal>

          <ScrollReveal>
            <section id="sdk" className="scroll-mt-24 space-y-4 border-t border-[#23232D] pt-10">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold text-white">
                    11. Roblox Luau SDK &amp; Loader Integration
                  </h2>
                  <p className="mt-1 text-sm text-[#92929D]">
                    Use the clean 1-line{' '}
                    <code className="font-mono text-[#A855F7]">game:HttpGet</code> loader
                    or single-line Roblox POST{' '}
                    <code className="font-mono text-[#A855F7]">loadstring</code>{' '}
                    (with <code className="font-mono text-[#A855F7]">raw=true</code>).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <SubdomainLink
                    href="/docs/sdk"
                    className="inline-flex items-center gap-2 rounded-lg bg-[#8B5CF6] px-4 py-2 text-xs font-medium text-white hover:bg-[#7C3AED] transition-colors"
                  >
                    <span>Open Dedicated SDK Guide</span>
                    <ArrowRight className="h-4 w-4" />
                  </SubdomainLink>
                  <div className="flex items-center gap-1 rounded-lg border border-[#23232D] bg-[#101014] p-1">
                    <button
                      type="button"
                      onClick={() => setSdkLang('httpget')}
                      className={cn(
                        'rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                        sdkLang === 'httpget'
                          ? 'bg-[#8B5CF6] text-white'
                          : 'text-[#92929D] hover:text-white'
                      )}
                    >
                      HttpGet Loader
                    </button>
                    <button
                      type="button"
                      onClick={() => setSdkLang('single')}
                      className={cn(
                        'rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                        sdkLang === 'single'
                          ? 'bg-[#8B5CF6] text-white'
                          : 'text-[#92929D] hover:text-white'
                      )}
                    >
                      Direct POST
                    </button>
                  </div>
                </div>
              </div>

              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={sdkLang}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.16 }}
                >
                  <CodeBlock
                    label={
                      sdkLang === 'httpget'
                        ? 'ZeroAuth Protected HttpGet Loader'
                        : 'Roblox Direct POST Loadstring (raw=true)'
                    }
                    code={SDK_SNIPPETS[sdkLang]}
                  />
                </motion.div>
              </AnimatePresence>
            </section>
          </ScrollReveal>

          <ScrollReveal>
            <section id="discord-bot" className="scroll-mt-24 space-y-4 border-t border-[#23232D] pt-10">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold text-white">
                    12. Discord Bot Integration &amp; Permissions
                  </h2>
                  <p className="mt-1 text-sm text-[#92929D]">
                    Add the ZeroAuth Discord bot to your server, configure your{' '}
                    <code className="font-mono text-[#A855F7]">Guild ID</code>,{' '}
                    <code className="font-mono text-[#A855F7]">Owner Discord ID</code>, and{' '}
                    <code className="font-mono text-[#A855F7]">za_live_...</code> key in your
                    dashboard, and route commands through{' '}
                    <code className="font-mono text-[#A855F7]">POST /api/v1/bot</code>.
                  </p>
                </div>
                <SubdomainLink
                  href="/docs/discord-bot"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#8B5CF6] px-4 py-2 text-xs font-medium text-white hover:bg-[#7C3AED] transition-colors shrink-0"
                >
                  <span>Open Discord Bot Setup Guide</span>
                  <ArrowRight className="h-4 w-4" />
                </SubdomainLink>
              </div>
              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-4 text-xs text-[#92929D] leading-relaxed">
                Covers adding the ZeroAuth Discord bot to your server using the official OAuth2 invite URL,
                configuring your server settings, member self-service
                commands (<code className="font-mono text-[#A855F7]">/redeem</code>,{' '}
                <code className="font-mono text-[#A855F7]">/getscript</code>,{' '}
                <code className="font-mono text-[#A855F7]">/resethwid</code>), and strictly{' '}
                <span className="font-medium text-white">Server Owner Only</span> sensitive
                commands (<code className="font-mono text-[#F87171]">/panel</code>,{' '}
                <code className="font-mono text-[#F87171]">/genkey</code>,{' '}
                <code className="font-mono text-[#F87171]">/revoke</code>,{' '}
                <code className="font-mono text-[#F87171]">/lookup</code>).
              </div>
            </section>
          </ScrollReveal>
        </div>
      </div>
    </div>
  );
}
