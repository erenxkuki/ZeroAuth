'use client';

import React, { useSyncExternalStore } from 'react';
import Link from 'next/link';

export function resolveZeroAuthHref(
  path: string,
  hostname: string
): { href: string; crossOrigin: boolean } {
  const cleanHost = (hostname || '').trim().toLowerCase();
  const isZeroAuthHost =
    cleanHost === 'zeroauth.qd.je' || cleanHost.endsWith('.zeroauth.qd.je');

  if (!isZeroAuthHost) {
    return { href: path, crossOrigin: false };
  }

  let targetOrigin = 'https://zeroauth.qd.je';
  let targetPath = path;

  if (path === '/status' || path.startsWith('/status/') || path.startsWith('/status?')) {
    targetOrigin = 'https://status.zeroauth.qd.je';
    targetPath = path === '/status' ? '/' : path.slice('/status'.length) || '/';
  } else if (
    path === '/docs' ||
    path.startsWith('/docs/') ||
    path.startsWith('/docs#') ||
    path.startsWith('/docs?')
  ) {
    targetOrigin = 'https://docs.zeroauth.qd.je';
    targetPath = path === '/docs' ? '/' : path.slice('/docs'.length) || '/';
  } else if (path === '/api-gateway' || path.startsWith('/api-gateway?')) {
    targetOrigin = 'https://api.zeroauth.qd.je';
    targetPath =
      path === '/api-gateway' ? '/' : path.slice('/api-gateway'.length) || '/';
  } else if (path === '/get-key' || path.startsWith('/get-key/')) {
    targetOrigin = 'https://key.zeroauth.qd.je';
    const suffix = path === '/get-key' ? 'demo' : path.slice('/get-key/'.length);
    targetPath = `/${suffix || 'demo'}`;
  }

  const currentOrigin = `https://${cleanHost}`;
  if (targetOrigin === currentOrigin) {
    return { href: targetPath, crossOrigin: false };
  }

  return { href: `${targetOrigin}${targetPath}`, crossOrigin: true };
}

interface SubdomainLinkProps {
  href: string;
  className?: string;
  target?: string;
  rel?: string;
  onClick?: () => void;
  children: React.ReactNode;
}

const subscribeNoop = () => () => {};
const getClientHostname = () =>
  typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
const getServerHostname = () => '';

export function SubdomainLink({
  href,
  className,
  target,
  rel,
  onClick,
  children,
}: SubdomainLinkProps) {
  const hostname = useSyncExternalStore(
    subscribeNoop,
    getClientHostname,
    getServerHostname
  );

  const resolved = resolveZeroAuthHref(href, hostname);

  if (resolved.crossOrigin) {
    return (
      <a
        href={resolved.href}
        className={className}
        target={target}
        rel={rel || (target === '_blank' ? 'noopener noreferrer' : undefined)}
        onClick={onClick}
        suppressHydrationWarning
      >
        {children}
      </a>
    );
  }

  return (
    <Link
      href={resolved.href}
      className={className}
      target={target}
      rel={rel}
      onClick={onClick}
      suppressHydrationWarning
    >
      {children}
    </Link>
  );
}
