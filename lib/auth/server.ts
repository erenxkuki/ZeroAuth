import { createNeonAuth, type NeonAuth } from '@neon/auth/next/server';

declare global {
  var __zeroauthNeonAuth: NeonAuth | undefined;
}

export interface NeonAuthProbeStatus {
  ok: boolean;
  configured: boolean;
  jwksReachable: boolean;
  hasActiveSession: boolean;
  baseUrl: string;
  message: string;
}

function getAuthEnv() {
  const baseUrl = (process.env.NEON_AUTH_BASE_URL || '').trim().replace(/\/+$/, '');
  const jwksUrl = (process.env.NEON_AUTH_JWKS_URL || '').trim();
  const cookieSecret = (process.env.NEON_AUTH_COOKIE_SECRET || '').trim();
  return { baseUrl, jwksUrl, cookieSecret };
}

export function isNeonAuthConfigured(): boolean {
  const { baseUrl, cookieSecret } = getAuthEnv();
  return Boolean(baseUrl && cookieSecret.length >= 32);
}

export function getNeonAuth(): NeonAuth | null {
  if (!isNeonAuthConfigured()) return null;

  if (!globalThis.__zeroauthNeonAuth) {
    const { baseUrl, cookieSecret } = getAuthEnv();
    globalThis.__zeroauthNeonAuth = createNeonAuth({
      baseUrl,
      cookies: {
        secret: cookieSecret,
        sessionDataTtl: 300,
      },
      logLevel: 'warn',
    });
  }

  return globalThis.__zeroauthNeonAuth;
}

export async function probeNeonAuthStatus(): Promise<NeonAuthProbeStatus> {
  const { baseUrl, jwksUrl, cookieSecret } = getAuthEnv();
  if (!baseUrl || cookieSecret.length < 32) {
    return {
      ok: false,
      configured: false,
      jwksReachable: false,
      hasActiveSession: false,
      baseUrl,
      message:
        'NEON_AUTH_BASE_URL and a 32+ char NEON_AUTH_COOKIE_SECRET are not configured in runtime env yet.',
    };
  }

  const targetJwks = jwksUrl || `${baseUrl}/.well-known/jwks.json`;
  let jwksReachable = false;
  try {
    const res = await fetch(targetJwks, {
      method: 'GET',
      signal: AbortSignal.timeout(4000),
      cache: 'no-store',
    });
    jwksReachable = res.ok;
  } catch {
    jwksReachable = false;
  }

  let hasActiveSession = false;
  try {
    const auth = getNeonAuth();
    if (auth) {
      const sessionRes = await auth.getSession();
      hasActiveSession = Boolean(sessionRes?.data?.user?.id);
    }
  } catch {
    hasActiveSession = false;
  }

  return {
    ok: jwksReachable,
    configured: true,
    jwksReachable,
    hasActiveSession,
    baseUrl,
    message: jwksReachable
      ? `Neon Managed Better Auth JWKS reachable (${hasActiveSession ? 'active session' : 'ready'}).`
      : 'Neon Auth configured, but JWKS endpoint check failed.',
  };
}
