import { ScrollReveal } from '@/components/motion/scroll-reveal';
import { SubdomainLink } from '@/components/subdomain-link';

export function SiteFooter() {
  return (
    <footer className="border-t border-[#23232D] bg-[#080808]">
      <ScrollReveal y={14}>
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-6 py-12 md:flex-row md:items-center md:justify-between">
          <div className="space-y-2">
            <SubdomainLink
              href="/"
              className="inline-flex items-center gap-2 text-base font-bold tracking-tight text-white"
            >
              <span className="font-mono text-[#8B5CF6]" aria-hidden="true">
                &gt;_
              </span>
              <span>ZeroAuth</span>
            </SubdomainLink>
            <p className="text-xs text-[#92929D]">
              Roblox script hosting, monetized key systems, ZeroLua obfuscation, and HWID protection.
            </p>
          </div>

          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center gap-6 text-xs font-medium text-[#92929D]"
          >
            <SubdomainLink href="/features" className="hover:text-white transition-colors whitespace-nowrap">
              Features
            </SubdomainLink>
            <SubdomainLink href="/get-key/demo" className="hover:text-white transition-colors whitespace-nowrap">
              Key Demo
            </SubdomainLink>
            <SubdomainLink href="/pricing" className="hover:text-white transition-colors whitespace-nowrap">
              Pricing
            </SubdomainLink>
            <SubdomainLink href="/docs" className="hover:text-white transition-colors whitespace-nowrap">
              Documentation
            </SubdomainLink>
            <SubdomainLink href="/status" className="hover:text-white transition-colors whitespace-nowrap">
              Status
            </SubdomainLink>
            <SubdomainLink href="/dashboard" className="hover:text-white transition-colors whitespace-nowrap">
              Console
            </SubdomainLink>
            <SubdomainLink href="/terms" className="hover:text-white transition-colors whitespace-nowrap">
              Terms
            </SubdomainLink>
            <SubdomainLink href="/privacy" className="hover:text-white transition-colors whitespace-nowrap">
              Privacy
            </SubdomainLink>
          </nav>

          <p className="text-xs text-[#636370] tabular-nums">
            &copy; {new Date().getUTCFullYear()} ZeroAuth
          </p>
        </div>
      </ScrollReveal>
    </footer>
  );
}
