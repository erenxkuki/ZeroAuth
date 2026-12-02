'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight, Home } from 'lucide-react';

const PATH_MAP: Record<string, string> = {
  features: 'Features',
  pricing: 'Pricing',
  docs: 'Documentation',
  status: 'Status Monitor',
  dashboard: 'Developer Console',
  'get-key': 'Key Portal',
  privacy: 'Privacy Policy',
  terms: 'Terms of Service',
  'api-gateway': 'API Gateway',
  sdk: 'SDK Integration',
  'discord-bot': 'Discord Bot API',
};

export function Breadcrumbs() {
  const pathname = usePathname();
  if (!pathname || pathname === '/') return null;

  const segments = pathname.split('/').filter(Boolean);

  const crumbs = segments.map((seg, idx) => {
    const accumulatedPath = '/' + segments.slice(0, idx + 1).join('/');
    const isLast = idx === segments.length - 1;
    const label =
      PATH_MAP[seg] ||
      seg.charAt(0).toUpperCase() + seg.slice(1).replace(/-/g, ' ');

    return {
      href: accumulatedPath,
      label,
      isLast,
    };
  });

  return (
    <nav
      aria-label="Breadcrumb"
      className="border-b border-[#23232D] bg-[#0A0A0E] py-2.5 px-6"
    >
      <ol className="mx-auto flex max-w-6xl items-center gap-2 text-xs text-[#92929D]">
        <li>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
          >
            <Home className="h-3.5 w-3.5" />
            <span>Home</span>
          </Link>
        </li>
        {crumbs.map((crumb) => (
          <li key={crumb.href} className="flex items-center gap-2">
            <ChevronRight className="h-3 w-3 text-[#3F3F46]" aria-hidden="true" />
            {crumb.isLast ? (
              <span className="font-medium text-white">{crumb.label}</span>
            ) : (
              <Link
                href={crumb.href}
                className="hover:text-white transition-colors"
              >
                {crumb.label}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
