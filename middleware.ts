import { NextRequest, NextResponse } from 'next/server';

const RESERVED_TOP_LEVEL_ROUTES = new Set([
  'api',
  'api-gateway',
  'assets',
  'apple-icon.png',
  'dashboard',
  'docs',
  'favicon.ico',
  'features',
  'get-key',
  'icon.png',
  'manifest.json',
  'pricing',
  'privacy',
  'robots.txt',
  'sitemap.xml',
  'status',
  'terms',
]);

const MAIN_DOMAIN_ONLY_PREFIXES = [
  '/features',
  '/pricing',
  '/dashboard',
  '/terms',
  '/privacy',
];

function buildRedirectUrl(
  req: NextRequest,
  targetHost: string,
  targetPath: string
): URL {
  const url = req.nextUrl.clone();
  url.protocol = 'https:';
  url.host = targetHost;
  url.port = '';
  url.pathname = targetPath;
  return url;
}

export function middleware(req: NextRequest) {
  const rawHost =
    req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  const hostname = rawHost.split(',')[0].trim().split(':')[0].toLowerCase();
  const { pathname } = req.nextUrl;

  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/favicon') ||
    pathname.startsWith('/assets') ||
    pathname.startsWith('/api/') ||
    pathname === '/api' ||
    pathname === '/apple-icon.png' ||
    pathname === '/icon.png' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    /\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff|woff2|ttf|otf)$/i.test(pathname)
  ) {
    return NextResponse.next();
  }

  const isZeroAuthProductionHost =
    hostname === 'zeroauth.qd.je' || hostname.endsWith('.zeroauth.qd.je');

  if (isZeroAuthProductionHost) {
    const onDocsHost = hostname === 'docs.zeroauth.qd.je';
    const onStatusHost = hostname === 'status.zeroauth.qd.je';
    const onKeyHost = hostname === 'key.zeroauth.qd.je';
    const onApiHost = hostname === 'api.zeroauth.qd.je';
    const onSubdomain = onDocsHost || onStatusHost || onKeyHost || onApiHost;

    if (!onStatusHost && (pathname === '/status' || pathname.startsWith('/status/'))) {
      const rest = pathname === '/status' ? '/' : pathname.slice('/status'.length) || '/';
      return NextResponse.redirect(
        buildRedirectUrl(req, 'status.zeroauth.qd.je', rest),
        307
      );
    }

    if (!onDocsHost && (pathname === '/docs' || pathname.startsWith('/docs/'))) {
      const rest = pathname === '/docs' ? '/' : pathname.slice('/docs'.length) || '/';
      return NextResponse.redirect(
        buildRedirectUrl(req, 'docs.zeroauth.qd.je', rest),
        307
      );
    }

    if (!onApiHost && pathname === '/api-gateway') {
      return NextResponse.redirect(
        buildRedirectUrl(req, 'api.zeroauth.qd.je', '/'),
        307
      );
    }

    if (pathname === '/get-key' || pathname.startsWith('/get-key/')) {
      const rest =
        pathname === '/get-key'
          ? '/demo'
          : `/${pathname.slice('/get-key/'.length) || 'demo'}`;
      return NextResponse.redirect(
        buildRedirectUrl(req, 'key.zeroauth.qd.je', rest),
        307
      );
    }

    if (
      onSubdomain &&
      MAIN_DOMAIN_ONLY_PREFIXES.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
      )
    ) {
      return NextResponse.redirect(
        buildRedirectUrl(req, 'zeroauth.qd.je', pathname),
        307
      );
    }
  }

  if (hostname === 'key.zeroauth.qd.je' || hostname.startsWith('key.')) {
    if (pathname === '/' || pathname === '') {
      const url = req.nextUrl.clone();
      url.pathname = '/get-key/demo';
      return NextResponse.rewrite(url);
    }

    const slugMatch = pathname.match(/^\/([a-z0-9-]+)\/?$/i);
    if (slugMatch && !RESERVED_TOP_LEVEL_ROUTES.has(slugMatch[1].toLowerCase())) {
      const url = req.nextUrl.clone();
      url.pathname = `/get-key/${slugMatch[1]}`;
      return NextResponse.rewrite(url);
    }
  }

  if (hostname === 'status.zeroauth.qd.je' || hostname.startsWith('status.')) {
    if (pathname === '/' || pathname === '') {
      const url = req.nextUrl.clone();
      url.pathname = '/status';
      return NextResponse.rewrite(url);
    }
  }

  if (hostname === 'docs.zeroauth.qd.je' || hostname.startsWith('docs.')) {
    if (pathname === '/' || pathname === '') {
      const url = req.nextUrl.clone();
      url.pathname = '/docs';
      return NextResponse.rewrite(url);
    }
    if (pathname === '/discord-bot' || pathname === '/sdk') {
      const url = req.nextUrl.clone();
      url.pathname = `/docs${pathname}`;
      return NextResponse.rewrite(url);
    }
  }

  if (hostname === 'api.zeroauth.qd.je' || hostname.startsWith('api.')) {
    if (pathname === '/' || pathname === '') {
      const acceptHeader = (req.headers.get('accept') || '').toLowerCase();
      const secFetchDest = (req.headers.get('sec-fetch-dest') || '').toLowerCase();
      const secFetchMode = (req.headers.get('sec-fetch-mode') || '').toLowerCase();
      const hasApiAuthHeader =
        req.headers.has('authorization') ||
        req.headers.has('x-zeroauth-api-key') ||
        req.headers.has('x-zeroauth-bot-secret');
      const isBrowserPage =
        !hasApiAuthHeader &&
        (secFetchDest === 'document' ||
          secFetchMode === 'navigate' ||
          (acceptHeader.includes('text/html') &&
            !acceptHeader.includes('application/json')));
      const url = req.nextUrl.clone();
      url.pathname = isBrowserPage ? '/api-gateway' : '/api/v1';
      return NextResponse.rewrite(url);
    }
    if (pathname === '/v1' || pathname.startsWith('/v1/')) {
      const url = req.nextUrl.clone();
      url.pathname = `/api${pathname}`;
      return NextResponse.rewrite(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff|woff2|ttf|otf)$).*)',
  ],
};
