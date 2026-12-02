import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';

export default function PrivacyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#080808] text-white">
      <SiteHeader />
      <main className="flex-1 py-16">
        <div className="mx-auto max-w-3xl space-y-8 px-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-white">
              Privacy Policy
            </h1>
            <p className="mt-2 text-xs text-[#92929D]">
              Effective Date: November 25, 2026 · ZeroAuth Security &amp; Data Governance
            </p>
          </div>

          <p className="text-sm leading-relaxed text-[#D4D4DC]">
            ZeroAuth respects your privacy and is committed to protecting developer and end-user data.
            This Privacy Policy outlines what information we collect, how it is secured, and how it is used
            in connection with our licensing, key verification, and anti-fetch infrastructure.
          </p>

          <div className="space-y-6 border-t border-[#23232D] pt-8 text-sm leading-relaxed text-[#92929D]">
            <section className="space-y-2">
              <h2 className="text-base font-semibold text-white">
                1. Information We Collect
              </h2>
              <ul className="list-disc space-y-1 pl-5 text-[#D4D4DC]">
                <li>
                  <strong className="text-white">Account Data:</strong> When you sign in with Google, we store your email address, display name, and unique Firebase UID in your private user profile.
                </li>
                <li>
                  <strong className="text-white">Project &amp; Script Data:</strong> Project names, slugs, runtime variables, and hosted Luau source code managed within your developer dashboard.
                </li>
                <li>
                  <strong className="text-white">Verification Telemetry:</strong> Hashed hardware fingerprints (<code className="text-white">hwidHash</code>), IP hashes, and masked license key previews generated during Roblox script authentication requests.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-white">
                2. How We Use Data
              </h2>
              <p>
                Collected data is used solely to authenticate developer sessions, enforce license key validity and
                HWID device limits, prevent unauthorized script scraping via our Anti-Fetch shield, and provide
                operational request telemetry in your dashboard.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-white">
                3. Data Security &amp; Cryptographic Hashing
              </h2>
              <p>
                All sensitive identifiers—including project API keys, deployment tokens, hardware fingerprints,
                and callback nonces—are encrypted or hashed using SHA-256 / HMAC-SHA256. We do not store plaintext
                hardware identifiers or user passwords.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-white">
                4. Data Sharing &amp; Third Parties
              </h2>
              <p>
                We do not sell, trade, or rent your personal data to third parties. Data is processed securely
                within our Google Cloud / Firebase Firestore infrastructure. When utilizing monetized checkpoints
                (LootLabs, Linkvertise, Work.ink), interaction data is governed by those respective third-party networks.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-white">
                5. Data Retention &amp; Account Deletion
              </h2>
              <p>
                Developer accounts and associated projects remain active as long as your account is maintained.
                You may request complete cascading deletion of your projects, keys, and profile data at any time
                directly from your dashboard settings.
              </p>
            </section>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
