import crypto from 'node:crypto';

const SITEVERIFY_URL =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';

interface CloudflareSiteverifyResponse {
  success: boolean;
  challenge_ts?: string;
  hostname?: string;
  action?: string;
  cdata?: string;
  'error-codes'?: string[];
}

export interface TurnstileVerificationResult {
  ok: boolean;
  status: 200 | 403 | 500 | 502;
  errorCode: string;
  errorCodes: string[];
  message: string;
  hostname?: string;
  action?: string;
  challengeTs?: string;
}

function mapErrorCodesToMessage(codes: string[]): string {
  if (codes.includes('timeout-or-duplicate')) {
    return 'Verification token expired or already used. Please complete the check again.';
  }
  if (codes.includes('invalid-input-response')) {
    return 'Turnstile verification token is invalid. Please retry the check.';
  }
  if (codes.includes('missing-input-response')) {
    return 'Please complete the Turnstile security verification first.';
  }
  if (codes.includes('bad-request')) {
    return 'Malformed Turnstile verification payload.';
  }
  return 'Turnstile security verification failed. Please retry.';
}

export async function verifyTurnstileToken(params: {
  token: string;
  remoteIp?: string;
  expectedAction?: string;
  requestHost?: string;
}): Promise<TurnstileVerificationResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    return {
      ok: false,
      status: 500,
      errorCode: 'ZA_TURNSTILE_NOT_CONFIGURED',
      errorCodes: ['missing-input-secret'],
      message:
        'Turnstile server verification key is not configured in environment secrets.',
    };
  }

  const trimmedToken = typeof params.token === 'string' ? params.token.trim() : '';
  if (!trimmedToken) {
    return {
      ok: false,
      status: 403,
      errorCode: 'ZA_TURNSTILE_MISSING',
      errorCodes: ['missing-input-response'],
      message: 'Please complete the Turnstile security verification first.',
    };
  }

  const body = new URLSearchParams();
  body.set('secret', secret);
  body.set('response', trimmedToken);
  if (params.remoteIp) {
    body.set('remoteip', params.remoteIp);
  }

  let rawResponse: Response;
  try {
    rawResponse = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return {
      ok: false,
      status: 502,
      errorCode: 'ZA_TURNSTILE_UNAVAILABLE',
      errorCodes: ['network-error'],
      message: 'Unable to reach Cloudflare Turnstile verification service.',
    };
  }

  if (!rawResponse.ok) {
    return {
      ok: false,
      status: 502,
      errorCode: 'ZA_TURNSTILE_UPSTREAM_ERROR',
      errorCodes: [`http-${rawResponse.status}`],
      message: 'Cloudflare Turnstile verification returned an unexpected status.',
    };
  }

  let data: CloudflareSiteverifyResponse;
  try {
    data = (await rawResponse.json()) as CloudflareSiteverifyResponse;
  } catch {
    return {
      ok: false,
      status: 502,
      errorCode: 'ZA_TURNSTILE_INVALID_RESPONSE',
      errorCodes: ['invalid-json'],
      message: 'Invalid response received from Turnstile verification service.',
    };
  }

  const errorCodes = Array.isArray(data['error-codes'])
    ? data['error-codes']
    : [];

  if (!data.success) {
    return {
      ok: false,
      status: 403,
      errorCode: 'ZA_TURNSTILE_FAILED',
      errorCodes,
      message: mapErrorCodesToMessage(errorCodes),
    };
  }

  if (
    params.expectedAction &&
    data.action &&
    data.action !== params.expectedAction
  ) {
    // Non-blocking action verification note
    console.log(
      `Turnstile action mismatch note: expected ${params.expectedAction}, got ${data.action}`
    );
  }

  const envHostnames = (process.env.TURNSTILE_HOSTNAMES || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

  if (envHostnames.length > 0) {
    const allowedSet = new Set<string>([
      ...envHostnames,
      'localhost',
      '127.0.0.1',
      'zeroauth.qd.je',
      'key.zeroauth.qd.je',
      'api.zeroauth.qd.je',
      'docs.zeroauth.qd.je',
      'status.zeroauth.qd.je',
    ]);
    if (process.env.APP_URL) {
      try {
        allowedSet.add(new URL(process.env.APP_URL).hostname.toLowerCase());
      } catch {
        // Ignore invalid APP_URL
      }
    }

    const cleanReqHost = (params.requestHost || '').trim().toLowerCase().split(':')[0];
    if (
      cleanReqHost &&
      (cleanReqHost === 'localhost' ||
        cleanReqHost === '127.0.0.1' ||
        cleanReqHost.endsWith('.run.app') ||
        cleanReqHost === 'zeroauth.qd.je' ||
        cleanReqHost.endsWith('.zeroauth.qd.je'))
    ) {
      allowedSet.add(cleanReqHost);
    }

    const challengeHost = (data.hostname || '').trim().toLowerCase();
    const isPermitted =
      Boolean(challengeHost) &&
      (allowedSet.has(challengeHost) ||
        challengeHost.endsWith('.zeroauth.qd.je'));

    if (!isPermitted) {
      return {
        ok: false,
        status: 403,
        errorCode: 'ZA_TURNSTILE_HOST_MISMATCH',
        errorCodes: ['hostname-mismatch'],
        message: 'Turnstile challenge hostname is not permitted.',
      };
    }
  }

  return {
    ok: true,
    status: 200,
    errorCode: 'ZA_OK',
    errorCodes: [],
    message: 'Human verification passed.',
    hostname: data.hostname || '',
    action: data.action || params.expectedAction || '',
    challengeTs: data.challenge_ts || '',
  };
}

export function createTurnstileGateCookieValue(action: string): string | null {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return null;
  const exp = Math.floor(Date.now() / 1000) + 300;
  const payload = `${action}:${exp}`;
  const sig = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');
  return `${payload}:${sig}`;
}

export function verifyTurnstileGateCookieValue(
  cookieValue: string | undefined,
  expectedAction: string
): boolean {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret || !cookieValue) return false;
  const parts = cookieValue.split(':');
  if (parts.length !== 3) return false;
  const [action, expStr, providedSig] = parts;
  if (action !== expectedAction) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${action}:${expStr}`)
    .digest('hex');
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
