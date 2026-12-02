import { createHmac, timingSafeEqual } from 'node:crypto';
import type { PlanSlug } from '@/lib/plans';

const WHOP_API_BASE = 'https://api.whop.com/api/v1';
const DEFAULT_PRO_CHECKOUT_URL = 'https://whop.com/zeroauth/pro';
const DEFAULT_BUSINESS_CHECKOUT_URL = 'https://whop.com/zeroauth/business';
const WEBHOOK_TOLERANCE_SEC = 300;

export interface WhopPublicConfig {
  apiConfigured: boolean;
  webhookConfigured: boolean;
  proCheckoutUrl: string;
  businessCheckoutUrl: string;
}

export interface WhopConnectionTestResult {
  ok: boolean;
  httpStatus: number;
  apiConfigured: boolean;
  paymentsReachable: boolean;
  latestPaymentCount: number;
  productsCount: number;
  productSummaries: Array<{
    id: string;
    title: string;
    route?: string;
  }>;
  message: string;
}

export interface WhopMembershipMatch {
  ok: boolean;
  apiConfigured: boolean;
  matched: boolean;
  planSlug: PlanSlug;
  membershipId: string;
  status: string;
  productId: string;
  productTitle: string;
  renewalPeriodEnd: string;
  source: 'whop_api' | 'whop_webhook' | 'none';
  message: string;
}

interface CachedWebhookEntitlement {
  email: string;
  planSlug: PlanSlug;
  membershipId: string;
  status: string;
  productId: string;
  productTitle: string;
  renewalPeriodEnd: string;
  updatedAtMs: number;
}

const globalStore = globalThis as typeof globalThis & {
  __zeroauthWhopEntitlements?: Map<string, CachedWebhookEntitlement>;
};

function getEntitlementCache(): Map<string, CachedWebhookEntitlement> {
  if (!globalStore.__zeroauthWhopEntitlements) {
    globalStore.__zeroauthWhopEntitlements = new Map();
  }
  return globalStore.__zeroauthWhopEntitlements;
}

function sanitizeWhopCheckoutUrl(raw: string | undefined, fallback: string): string {
  const candidate = (raw || '').trim();
  if (!candidate) return fallback;
  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'whop.com' || parsed.hostname.endsWith('.whop.com'))
    ) {
      return parsed.toString();
    }
  } catch {
    // Fall back to canonical store URL
  }
  return fallback;
}

export function getPublicWhopConfig(): WhopPublicConfig {
  return {
    apiConfigured: Boolean((process.env.WHOP_API_KEY || '').trim()),
    webhookConfigured: Boolean((process.env.WHOP_WEBHOOK_SECRET || '').trim()),
    proCheckoutUrl: sanitizeWhopCheckoutUrl(
      process.env.WHOP_PRO_CHECKOUT_URL,
      DEFAULT_PRO_CHECKOUT_URL
    ),
    businessCheckoutUrl: sanitizeWhopCheckoutUrl(
      process.env.WHOP_BUSINESS_CHECKOUT_URL,
      DEFAULT_BUSINESS_CHECKOUT_URL
    ),
  };
}

export function getWhopCheckoutUrlForPlan(
  planSlug: 'pro' | 'business',
  email?: string
): string {
  const cfg = getPublicWhopConfig();
  const baseUrl =
    planSlug === 'business' ? cfg.businessCheckoutUrl : cfg.proCheckoutUrl;
  try {
    const u = new URL(baseUrl);
    if (email && email.includes('@')) {
      u.searchParams.set('email', email.trim());
    }
    return u.toString();
  } catch {
    return baseUrl;
  }
}

function inferPlanSlugFromProduct(
  productId: string,
  productTitle: string
): PlanSlug {
  const cleanId = productId.trim();
  const envBusinessId = (process.env.WHOP_BUSINESS_PRODUCT_ID || '').trim();
  const envProId = (process.env.WHOP_PRO_PRODUCT_ID || '').trim();

  if (envBusinessId && cleanId === envBusinessId) return 'business';
  if (envProId && cleanId === envProId) return 'pro';

  const lower = productTitle.toLowerCase();
  if (lower.includes('business')) return 'business';
  if (lower.includes('pro')) return 'pro';
  return 'free';
}

function isMembershipActiveStatus(status: string): boolean {
  const s = status.trim().toLowerCase();
  return s === 'active' || s === 'trialing' || s === 'completed' || s === 'valid';
}

async function whopFetchJson(
  path: string
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null }> {
  const apiKey = (process.env.WHOP_API_KEY || '').trim();
  if (!apiKey) {
    return { ok: false, status: 503, data: null };
  }

  const res = await fetch(`${WHOP_API_BASE}${path}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(8000),
    cache: 'no-store',
  });

  let data: Record<string, unknown> | null = null;
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }

  return { ok: res.ok, status: res.status, data };
}

export async function testWhopApiKey(): Promise<WhopConnectionTestResult> {
  const apiKey = (process.env.WHOP_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      httpStatus: 503,
      apiConfigured: false,
      paymentsReachable: false,
      latestPaymentCount: 0,
      productsCount: 0,
      productSummaries: [],
      message:
        'WHOP_API_KEY is not configured in server environment secrets yet.',
    };
  }

  try {
    const paymentsRes = await whopFetchJson('/payments?first=1');
    if (!paymentsRes.ok) {
      const apiErr =
        paymentsRes.data &&
        typeof (paymentsRes.data as { error?: { message?: string } }).error?.message ===
          'string'
          ? (paymentsRes.data as { error: { message: string } }).error.message
          : `Whop API responded with HTTP ${paymentsRes.status}.`;
      return {
        ok: false,
        httpStatus: paymentsRes.status,
        apiConfigured: true,
        paymentsReachable: false,
        latestPaymentCount: 0,
        productsCount: 0,
        productSummaries: [],
        message: apiErr,
      };
    }

    const paymentItems = Array.isArray(paymentsRes.data?.data)
      ? paymentsRes.data.data
      : [];

    const productsRes = await whopFetchJson('/products?first=10');
    const rawProducts =
      productsRes.ok && Array.isArray(productsRes.data?.data)
        ? (productsRes.data.data as Array<Record<string, unknown>>)
        : [];

    const productSummaries = rawProducts.slice(0, 10).map((item) => ({
      id: typeof item.id === 'string' ? item.id : 'unknown',
      title:
        typeof item.title === 'string'
          ? item.title
          : typeof item.name === 'string'
            ? item.name
            : 'Whop Product',
      route: typeof item.route === 'string' ? item.route : undefined,
    }));

    return {
      ok: true,
      httpStatus: 200,
      apiConfigured: true,
      paymentsReachable: true,
      latestPaymentCount: paymentItems.length,
      productsCount: productSummaries.length,
      productSummaries,
      message: `Whop API connected cleanly (/payments returned HTTP 200; ${productSummaries.length} product(s) visible).`,
    };
  } catch (err) {
    return {
      ok: false,
      httpStatus: 502,
      apiConfigured: true,
      paymentsReachable: false,
      latestPaymentCount: 0,
      productsCount: 0,
      productSummaries: [],
      message:
        err instanceof Error
          ? `Failed to reach Whop API: ${err.message}`
          : 'Failed to reach Whop API.',
    };
  }
}

export async function findWhopMembershipForEmail(
  email: string
): Promise<WhopMembershipMatch> {
  const cleanEmail = email.trim().toLowerCase();
  const apiKey = (process.env.WHOP_API_KEY || '').trim();

  if (!cleanEmail || !cleanEmail.includes('@')) {
    return {
      ok: false,
      apiConfigured: Boolean(apiKey),
      matched: false,
      planSlug: 'free',
      membershipId: '',
      status: 'none',
      productId: '',
      productTitle: '',
      renewalPeriodEnd: '',
      source: 'none',
      message: 'A valid verified email address is required to match Whop memberships.',
    };
  }

  // Check verified webhook cache first
  const cached = getEntitlementCache().get(cleanEmail);
  if (cached && isMembershipActiveStatus(cached.status) && cached.planSlug !== 'free') {
    return {
      ok: true,
      apiConfigured: Boolean(apiKey),
      matched: true,
      planSlug: cached.planSlug,
      membershipId: cached.membershipId,
      status: cached.status,
      productId: cached.productId,
      productTitle: cached.productTitle,
      renewalPeriodEnd: cached.renewalPeriodEnd,
      source: 'whop_webhook',
      message: `Matched active ${cached.planSlug.toUpperCase()} membership from Whop webhook.`,
    };
  }

  if (!apiKey) {
    return {
      ok: false,
      apiConfigured: false,
      matched: false,
      planSlug: 'free',
      membershipId: '',
      status: 'unconfigured',
      productId: '',
      productTitle: '',
      renewalPeriodEnd: '',
      source: 'none',
      message:
        'WHOP_API_KEY is not configured in server environment secrets yet.',
    };
  }

  try {
    const membershipsRes = await whopFetchJson('/memberships?first=50');
    if (!membershipsRes.ok) {
      return {
        ok: false,
        apiConfigured: true,
        matched: false,
        planSlug: 'free',
        membershipId: '',
        status: 'api_error',
        productId: '',
        productTitle: '',
        renewalPeriodEnd: '',
        source: 'whop_api',
        message: `Whop API memberships check returned HTTP ${membershipsRes.status}.`,
      };
    }

    const items = Array.isArray(membershipsRes.data?.data)
      ? (membershipsRes.data.data as Array<Record<string, unknown>>)
      : [];

    let bestMatch: WhopMembershipMatch | null = null;

    for (const item of items) {
      const userObj =
        item.user && typeof item.user === 'object'
          ? (item.user as Record<string, unknown>)
          : null;
      const memberEmail = (
        (typeof item.email === 'string' && item.email) ||
        (userObj && typeof userObj.email === 'string' && userObj.email) ||
        ''
      )
        .trim()
        .toLowerCase();

      if (!memberEmail || memberEmail !== cleanEmail) continue;

      const status =
        typeof item.status === 'string' ? item.status : 'unknown';
      if (!isMembershipActiveStatus(status)) continue;

      const productObj =
        item.product && typeof item.product === 'object'
          ? (item.product as Record<string, unknown>)
          : null;
      const productId =
        (typeof item.product_id === 'string' && item.product_id) ||
        (productObj && typeof productObj.id === 'string' && productObj.id) ||
        '';
      const productTitle =
        (productObj && typeof productObj.title === 'string' && productObj.title) ||
        (productObj && typeof productObj.name === 'string' && productObj.name) ||
        '';

      const inferredPlan = inferPlanSlugFromProduct(productId, productTitle);
      if (inferredPlan === 'free') continue;

      const membershipId =
        typeof item.id === 'string' ? item.id : '';
      const renewalPeriodEnd =
        typeof item.renewal_period_end === 'string'
          ? item.renewal_period_end
          : '';

      if (
        !bestMatch ||
        (bestMatch.planSlug === 'pro' && inferredPlan === 'business')
      ) {
        bestMatch = {
          ok: true,
          apiConfigured: true,
          matched: true,
          planSlug: inferredPlan,
          membershipId,
          status,
          productId,
          productTitle,
          renewalPeriodEnd,
          source: 'whop_api',
          message: `Verified active ${inferredPlan.toUpperCase()} membership in Whop.`,
        };
      }
    }

    if (bestMatch) {
      return bestMatch;
    }

    return {
      ok: true,
      apiConfigured: true,
      matched: false,
      planSlug: 'free',
      membershipId: '',
      status: 'none',
      productId: '',
      productTitle: '',
      renewalPeriodEnd: '',
      source: 'whop_api',
      message: `No active Pro or Business Whop membership found for ${cleanEmail}.`,
    };
  } catch (err) {
    return {
      ok: false,
      apiConfigured: true,
      matched: false,
      planSlug: 'free',
      membershipId: '',
      status: 'error',
      productId: '',
      productTitle: '',
      renewalPeriodEnd: '',
      source: 'whop_api',
      message:
        err instanceof Error
          ? `Whop lookup error: ${err.message}`
          : 'Whop lookup error.',
    };
  }
}

export function verifyWhopWebhookSignature(
  rawBody: string,
  headers: Headers
): boolean {
  const secret = (process.env.WHOP_WEBHOOK_SECRET || '').trim();
  if (!secret) return false;

  const webhookId = (headers.get('webhook-id') || '').trim();
  const timestamp = (headers.get('webhook-timestamp') || '').trim();
  const signatureHeader = (headers.get('webhook-signature') || '').trim();

  if (!webhookId || !timestamp || !signatureHeader) {
    return false;
  }

  const tsNum = Number(timestamp);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > WEBHOOK_TOLERANCE_SEC) {
    return false;
  }

  const keyBytes = secret.startsWith('whsec_')
    ? Buffer.from(secret.slice('whsec_'.length), 'base64')
    : Buffer.from(secret, 'utf8');

  const signedContent = `${webhookId}.${timestamp}.${rawBody}`;
  const expectedSig = createHmac('sha256', keyBytes)
    .update(signedContent)
    .digest('base64');

  const candidates = signatureHeader.split(/\s+/);
  for (const part of candidates) {
    const [version, sigValue] = part.split(',');
    if (version !== 'v1' || !sigValue) continue;
    const a = Buffer.from(expectedSig, 'utf8');
    const b = Buffer.from(sigValue.trim(), 'utf8');
    if (a.length === b.length && timingSafeEqual(a, b)) {
      return true;
    }
  }

  return false;
}

export function recordVerifiedWebhookEntitlement(payload: Record<string, unknown>) {
  const eventType =
    typeof payload.type === 'string'
      ? payload.type
      : typeof payload.action === 'string'
        ? payload.action
        : '';
  const data =
    payload.data && typeof payload.data === 'object'
      ? (payload.data as Record<string, unknown>)
      : null;

  if (!data) return { recorded: false, eventType };

  const userObj =
    data.user && typeof data.user === 'object'
      ? (data.user as Record<string, unknown>)
      : null;
  const email = (
    (typeof data.email === 'string' && data.email) ||
    (userObj && typeof userObj.email === 'string' && userObj.email) ||
    ''
  )
    .trim()
    .toLowerCase();

  if (!email) return { recorded: false, eventType };

  const productObj =
    data.product && typeof data.product === 'object'
      ? (data.product as Record<string, unknown>)
      : null;
  const productId =
    (typeof data.product_id === 'string' && data.product_id) ||
    (productObj && typeof productObj.id === 'string' && productObj.id) ||
    '';
  const productTitle =
    (productObj && typeof productObj.title === 'string' && productObj.title) ||
    (productObj && typeof productObj.name === 'string' && productObj.name) ||
    '';

  const planSlug = inferPlanSlugFromProduct(productId, productTitle);
  const membershipId = typeof data.id === 'string' ? data.id : '';
  const status =
    eventType.includes('invalid') || eventType.includes('canceled')
      ? 'canceled'
      : typeof data.status === 'string'
        ? data.status
        : 'active';
  const renewalPeriodEnd =
    typeof data.renewal_period_end === 'string' ? data.renewal_period_end : '';

  getEntitlementCache().set(email, {
    email,
    planSlug: isMembershipActiveStatus(status) ? planSlug : 'free',
    membershipId,
    status,
    productId,
    productTitle,
    renewalPeriodEnd,
    updatedAtMs: Date.now(),
  });

  return { recorded: true, eventType, planSlug, status };
}
