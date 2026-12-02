import { NextRequest, NextResponse } from 'next/server';
import { verifyFirebaseBearerToken } from '@/lib/firebase-token';
import { checkSlidingRateLimit, serverSha256 } from '@/lib/verification-engine';

const AUTOMATED_FETCHER_UA = [
  /\bcurl\b/i,
  /\bwget\b/i,
  /\bpython-requests\b/i,
  /\bpython-urllib\b/i,
  /\baiohttp\b/i,
  /\bhttpie\b/i,
  /\bpostmanruntime\b/i,
  /\binsomnia\b/i,
  /\bheadlesschrome\b/i,
  /\bpuppeteer\b/i,
  /\bplaywright\b/i,
  /\bscrapy\b/i,
  /\bselenium\b/i,
  /\bburp/i,
  /\bluarmor-fetch\b/i,
];

export interface V1ApiShieldOptions {
  bucket: string;
  limitPerMinute?: number;
  blockAutomatedFetchers?: boolean;
  allowSameOriginBrowser?: boolean;
  allowSandboxBearerBypass?: boolean;
  requireExecutorOrKey?: boolean;
}

export function extractV1ClientIp(req: NextRequest): string {
  const cfIp = req.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const xff = req.headers.get('x-forwarded-for') || '';
  const firstHop = xff.split(',')[0]?.trim();
  if (firstHop) return firstHop;
  return req.headers.get('x-real-ip')?.trim() || '127.0.0.1';
}

export function resolveV1RequestHost(req: NextRequest): string {
  const rawHost =
    req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  return rawHost.split(',')[0]?.trim().split(':')[0]?.toLowerCase() || '';
}

export function blockedDirectGetResponse(endpointPath: string): NextResponse {
  return NextResponse.json(
    {
      valid: false,
      ok: false,
      outcome: 'fetcher_blocked',
      errorCode: 'ZA_FETCHER_BLOCKED',
      message: `Direct GET requests to ${endpointPath} are blocked by ZeroAuth Anti-Fetch Shield. Use POST.`,
    },
    {
      status: 405,
      headers: {
        Allow: 'POST',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    }
  );
}

export async function enforceV1ApiShield(
  req: NextRequest,
  options: V1ApiShieldOptions
): Promise<NextResponse | null> {
  const clientIp = extractV1ClientIp(req);
  const ipHash = serverSha256(clientIp);
  const limit = options.limitPerMinute ?? 120;

  // 1. Sliding-window rate limiting per IP & endpoint bucket
  const rate = checkSlidingRateLimit(`v1:${options.bucket}:${ipHash}`, limit);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        valid: false,
        ok: false,
        outcome: 'rate_limited',
        errorCode: 'ZA_RATE_LIMITED',
        message: `Rate limit exceeded on /api/v1/${options.bucket}. Retry in ${rate.resetInSec}s.`,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(rate.resetInSec),
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      }
    );
  }

  // 2. Always block direct browser URL bar / iframe document navigation
  const secFetchMode = (req.headers.get('sec-fetch-mode') || '').toLowerCase();
  const secFetchDest = (req.headers.get('sec-fetch-dest') || '').toLowerCase();
  const acceptHeader = (req.headers.get('accept') || '').toLowerCase();
  const isBrowserDocumentRequest =
    secFetchMode === 'navigate' ||
    secFetchDest === 'document' ||
    (acceptHeader.includes('text/html') && !acceptHeader.includes('application/json'));

  if (isBrowserDocumentRequest) {
    return NextResponse.json(
      {
        valid: false,
        ok: false,
        outcome: 'fetcher_blocked',
        errorCode: 'ZA_FETCHER_BLOCKED',
        message:
          'Direct browser navigation to ZeroAuth API endpoints is blocked by Anti-Fetch Shield.',
      },
      {
        status: 405,
        headers: {
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      }
    );
  }

  // Allow authenticated Console sandbox requests to pass through so the
  // Anti-Fetch Simulator and Script Tester inside Dashboard keep working.
  if (options.allowSandboxBearerBypass) {
    const authHeader = req.headers.get('authorization');
    if (authHeader?.startsWith('Bearer ')) {
      const caller = await verifyFirebaseBearerToken(authHeader);
      if (caller) {
        return null;
      }
    }
  }

  // 3. Block automated HTTP scrapers / browser dumpers on protected v1 routes
  if (options.blockAutomatedFetchers) {
    const ua = req.headers.get('user-agent') || '';
    const isKnownScraper = AUTOMATED_FETCHER_UA.some((re) => re.test(ua));
    if (isKnownScraper) {
      return NextResponse.json(
        {
          valid: false,
          ok: false,
          outcome: 'fetcher_blocked',
          errorCode: 'ZA_FETCHER_BLOCKED',
          message:
            'Automated HTTP dumpers and scraper clients are blocked by ZeroAuth Anti-Fetch Shield.',
        },
        {
          status: 403,
          headers: {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        }
      );
    }

    if (!options.allowSameOriginBrowser) {
      const xZeroAuthClient = req.headers.get('x-zeroauth-client') || '';
      const isRawBrowserFetch =
        /mozilla\/5\.0/i.test(ua) &&
        !xZeroAuthClient &&
        Boolean(secFetchMode);

      if (isRawBrowserFetch) {
        return NextResponse.json(
          {
            valid: false,
            ok: false,
            outcome: 'fetcher_blocked',
            errorCode: 'ZA_FETCHER_BLOCKED',
            message:
              'Unauthenticated browser fetch requests are blocked by ZeroAuth Anti-Fetch Shield.',
          },
          {
            status: 403,
            headers: {
              'Cache-Control': 'no-store',
              'X-Content-Type-Options': 'nosniff',
            },
          }
        );
      }
    }
  }

  return null;
}
