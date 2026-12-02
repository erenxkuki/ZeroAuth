'use client';

import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '@/components/auth-context';
import { MagneticButton } from '@/components/motion/magnetic-button';
import { SubdomainLink } from '@/components/subdomain-link';
import { Breadcrumbs } from '@/components/ui/breadcrumbs';
import { cn } from '@/lib/utils';

const NAV_LINKS = [
  { href: '/features', label: 'Features' },
  { href: '/get-key/demo', label: 'Key Demo' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/docs', label: 'Docs' },
  { href: '/status', label: 'Status' },
];

export function SiteHeader() {
  const pathname = usePathname();
  const { user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[#23232D] bg-[#080808]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
        {/* Zone 1: Single brand wordmark */}
        <SubdomainLink
          href="/"
          className="flex items-center gap-2 text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          <span className="font-mono text-[#8B5CF6]" aria-hidden="true">
            &gt;_
          </span>
          <span>ZeroAuth</span>
        </SubdomainLink>

        {/* Zone 2: 4 single-line nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#92929D]"
        >
          {NAV_LINKS.map((link) => {
            const active =
              pathname === link.href ||
              (link.href !== '/' && pathname?.startsWith(link.href));
            return (
              <SubdomainLink
                key={link.href}
                href={link.href}
                className={cn(
                  'relative py-1 whitespace-nowrap shrink-0 transition-colors hover:text-white',
                  active && 'text-white'
                )}
              >
                {link.label}
                {active && (
                  <motion.span
                    layoutId="headerActiveNav"
                    transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                    className="absolute inset-x-0 -bottom-0.5 h-[2px] rounded-full bg-[#8B5CF6]"
                  />
                )}
              </SubdomainLink>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary CTA */}
        <div className="flex items-center gap-3 shrink-0">
          <MagneticButton className="hidden sm:inline-flex">
            <SubdomainLink
              href="/dashboard"
              className="inline-flex h-9 items-center justify-center rounded-lg bg-[#8B5CF6] px-4 text-xs font-medium text-white transition-colors hover:bg-[#7C3AED] whitespace-nowrap shrink-0"
            >
              {user ? 'Open Console' : 'Get Started'}
            </SubdomainLink>
          </MagneticButton>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#23232D] bg-[#101014] text-white md:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden border-t border-[#23232D] bg-[#101014] md:hidden"
          >
            <nav className="flex flex-col gap-3 px-6 py-4">
              {NAV_LINKS.map((link) => (
                <SubdomainLink
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className="py-2 text-sm font-medium text-[#D4D4DC] hover:text-white"
                >
                  {link.label}
                </SubdomainLink>
              ))}
              <SubdomainLink
                href="/dashboard"
                onClick={() => setMobileOpen(false)}
                className="mt-2 inline-flex h-10 items-center justify-center rounded-lg bg-[#8B5CF6] px-4 text-sm font-medium text-white"
              >
                {user ? 'Open Console' : 'Get Started'}
              </SubdomainLink>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
      <Breadcrumbs />
    </header>
  );
}
