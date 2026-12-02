import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';

export default function TermsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#080808] text-white">
      <SiteHeader />
      <main className="flex-1 py-16">
        <div className="mx-auto max-w-3xl space-y-8 px-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-white">
              Terms of Service
            </h1>
            <p className="mt-2 text-xs text-[#92929D]">
              Effective Date: November 25, 2026 · ZeroAuth Infrastructure &amp; Licensing
            </p>
          </div>

          <p className="text-sm leading-relaxed text-[#D4D4DC]">
            Welcome to ZeroAuth. By accessing the ZeroAuth developer console, deploying
            protected scripts, or integrating our API endpoints, you agree to comply with and
            be bound by these Terms of Service. Please read them carefully before creating an account
            or distributing Roblox Luau scripts through our platform.
          </p>

          <div className="space-y-6 border-t border-[#23232D] pt-8 text-sm leading-relaxed text-[#92929D]">
            <section className="space-y-2">
              <h2 className="text-base font-semibold text-white">
                1. Account Registration &amp; Developer Responsibilities
              </h2>
              <p>
                To utilize the ZeroAuth console, you must authenticate securely via Google Sign-In
                and agree to our Privacy Policy and Terms of Service. You are solely responsible for
                maintaining the confidentiality of your API credentials (<code className="text-white">za_live_...</code>),
                deploy tokens, and administrative session states. Any activity originating from your account
                or project API keys is your responsibility.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-white">
                2. Acceptable Use &amp; Prohibited Conduct
              </h2>
              <p>
                ZeroAuth is engineered exclusively for authorized Roblox Luau script licensing, HWID locking,
                and ad-monetized checkpoint delivery. You agree not to use the service for:
              </p>
              <ul className="list-disc space-y-1 pl-5 text-[#D4D4DC]">
                <li>Distributing malicious exploits, malware, data stealers, or unauthorized game destroyers.</li>
                <li>Executing denial-of-service attacks, automated credential stuffing, or bypassing rate limits.</li>
                <li>Hosting or distributing unlawful content, copyright infringement, or deceptive phishing links.</li>
                <li>Intentionally disrupting ZeroAuth edge infrastructure or abusing shared database and API quotas.</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-white">
                3. Monetized Checkpoints &amp; Anti-Bypass Compliance
              </h2>
              <p>
                Projects utilizing ZeroAuth key checkpoints (LootLabs, Linkvertise, Work.ink) must comply
                with respective ad-network terms. ZeroAuth provides HMAC-SHA256 signature verification, referrer
                checks, and dwell-timer enforcement to protect creator revenue. Tampering with or bypassing
                anti-bypass challenge mechanisms may result in immediate project suspension.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-white">
                4. Service Availability &amp; Modifications
              </h2>
              <p>
                ZeroAuth strives to maintain 99.9% edge uptime, but services may be updated, suspended,
                or modified periodically for maintenance, security hardening, or feature enhancements. We reserve
                the right to suspend projects or accounts that violate these terms without prior notice.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-white">
                5. Limitation of Liability
              </h2>
              <p>
                ZeroAuth is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis without
                warranties of any kind. In no event shall ZeroAuth, its creators, or contributors be liable
                for any indirect, incidental, or consequential damages arising from script execution failures,
                downtime, or key system interruptions.
              </p>
            </section>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
