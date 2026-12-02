export interface ZeroAuthClientOptions {
  baseUrl: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
}

export interface ZeroAuthChallengeResponse {
  nonce: string;
  expiresAt: string;
  algorithm: 'HMAC-SHA256' | 'SHA256-NONCE';
  challengeDigest: string;
}

export interface ZeroAuthVerifyResponse {
  valid: boolean;
  outcome: string;
  errorCode: string;
  message: string;
  latencyMs: number;
  runtimeVars?: Record<string, string>;
  serverSignature?: string;
  license: {
    keyId: string;
    type: string;
    status: string;
    expiresAt: string;
    maxDevices: number;
    boundDevices: number;
  } | null;
}

export interface ZeroAuthSessionStartResponse {
  ok: boolean;
  errorCode: string;
  message: string;
  sessionId: string;
  projectId: string;
  status: string;
  heartbeatIntervalSec: number;
  challengeToken: string;
  challengeExpiresAt: string;
  serverSignature: string;
}

export interface ZeroAuthHeartbeatResponse {
  ok: boolean;
  active: boolean;
  action?: 'admin_disconnect';
  errorCode: string;
  message: string;
  sessionId?: string;
  heartbeatCount?: number;
  nextChallengeToken?: string;
  challengeExpiresAt?: string;
  serverSignature?: string;
}

export interface ZeroAuthLoaderResponse extends ZeroAuthVerifyResponse {
  release?: {
    id: string;
    version: string;
    checksumSha256: string;
    scriptContent: string;
  } | null;
}

export interface ZeroAuthHostedScriptResponse extends ZeroAuthVerifyResponse {
  script?: {
    id: string;
    name: string;
    slug: string;
    language: string;
    version: string;
    checksumSha256: string;
    scriptContent: string;
    requireKey: boolean;
  } | null;
}

export class ZeroAuthError extends Error {
  readonly status: number;
  readonly errorCode: string;

  constructor(message: string, status: number, errorCode: string) {
    super(message);
    this.name = 'ZeroAuthError';
    this.status = status;
    this.errorCode = errorCode;
  }
}

export class ZeroAuthClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly fetcher: typeof fetch;

  constructor(options: ZeroAuthClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.apiKey = options.apiKey;
    this.fetcher = options.fetchImpl ?? fetch;
  }

  async requestChallenge(
    licenseKey: string,
    hwid: string
  ): Promise<ZeroAuthChallengeResponse> {
    const res = await this.fetcher(`${this.baseUrl}/api/v1/challenge`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-ZeroAuth-Client': 'zeroauth-ts/1.0',
      },
      body: JSON.stringify({
        apiKey: this.apiKey,
        licenseKey,
        hwid,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new ZeroAuthError(
        data.message || 'Challenge failed',
        res.status,
        data.errorCode || 'ZA_CHALLENGE_FAILED'
      );
    }
    return data as ZeroAuthChallengeResponse;
  }

  async verify(params: {
    licenseKey: string;
    hwid: string;
    nonce?: string;
    challengeProof?: string;
  }): Promise<ZeroAuthVerifyResponse> {
    const res = await this.fetcher(`${this.baseUrl}/api/v1/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-ZeroAuth-Client': 'zeroauth-ts/1.0',
        ...(params.nonce ? { 'X-ZA-Nonce': params.nonce } : {}),
        ...(params.challengeProof
          ? { 'X-ZA-Proof': params.challengeProof }
          : {}),
      },
      body: JSON.stringify({
        apiKey: this.apiKey,
        licenseKey: params.licenseKey,
        hwid: params.hwid,
        nonce: params.nonce,
        challengeProof: params.challengeProof,
      }),
    });

    const data = (await res.json()) as ZeroAuthVerifyResponse;
    if (!res.ok || !data.valid) {
      throw new ZeroAuthError(
        data.message || 'Verification failed',
        res.status,
        data.errorCode || 'ZA_VERIFY_FAILED'
      );
    }
    return data;
  }

  async fetchProtectedLoader(params: {
    licenseKey: string;
    hwid: string;
    nonce?: string;
    challengeProof?: string;
  }): Promise<ZeroAuthLoaderResponse> {
    const res = await this.fetcher(`${this.baseUrl}/api/v1/loader`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-ZeroAuth-Client': 'zeroauth-ts/1.0',
        ...(params.nonce ? { 'X-ZA-Nonce': params.nonce } : {}),
        ...(params.challengeProof
          ? { 'X-ZA-Proof': params.challengeProof }
          : {}),
      },
      body: JSON.stringify({
        apiKey: this.apiKey,
        licenseKey: params.licenseKey,
        hwid: params.hwid,
        nonce: params.nonce,
        challengeProof: params.challengeProof,
      }),
    });

    const data = (await res.json()) as ZeroAuthLoaderResponse;
    if (!res.ok || !data.valid) {
      throw new ZeroAuthError(
        data.message || 'Loader fetch rejected',
        res.status,
        data.errorCode || 'ZA_LOADER_REJECTED'
      );
    }
    return data;
  }

  async fetchHostedScript(params: {
    scriptId: string;
    licenseKey?: string;
    hwid?: string;
    nonce?: string;
    challengeProof?: string;
  }): Promise<ZeroAuthHostedScriptResponse> {
    const res = await this.fetcher(
      `${this.baseUrl}/api/v1/scripts/${encodeURIComponent(params.scriptId)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-ZeroAuth-Client': 'zeroauth-ts/1.0',
          ...(params.nonce ? { 'X-ZA-Nonce': params.nonce } : {}),
          ...(params.challengeProof
            ? { 'X-ZA-Proof': params.challengeProof }
            : {}),
        },
        body: JSON.stringify({
          apiKey: this.apiKey,
          licenseKey: params.licenseKey,
          hwid: params.hwid,
          nonce: params.nonce,
          challengeProof: params.challengeProof,
        }),
      }
    );

    const data = (await res.json()) as ZeroAuthHostedScriptResponse;
    if (!res.ok || !data.valid) {
      throw new ZeroAuthError(
        data.message || 'Hosted script fetch rejected',
        res.status,
        data.errorCode || 'ZA_SCRIPT_DENIED'
      );
    }
    return data;
  }

  async startSession(params: {
    username?: string;
    executor?: string;
    licenseKey?: string;
    hwid?: string;
  }): Promise<ZeroAuthSessionStartResponse> {
    const res = await this.fetcher(`${this.baseUrl}/api/v1/sessions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
        'X-ZeroAuth-Client': 'zeroauth-ts/2.0',
      },
      body: JSON.stringify({
        action: 'connect',
        username: params.username,
        executor: params.executor,
        licenseKey: params.licenseKey,
        hwid: params.hwid,
      }),
    });
    const data = (await res.json()) as ZeroAuthSessionStartResponse;
    if (!res.ok || !data.ok) {
      throw new ZeroAuthError(
        data.message || 'Failed to establish live session',
        res.status,
        data.errorCode || 'ZA_SESSION_FAILED'
      );
    }
    return data;
  }

  async heartbeatSession(params: {
    sessionId: string;
    challengeProof?: string;
    executor?: string;
  }): Promise<ZeroAuthHeartbeatResponse> {
    const res = await this.fetcher(`${this.baseUrl}/api/v1/sessions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
        'X-ZeroAuth-Client': 'zeroauth-ts/2.0',
      },
      body: JSON.stringify({
        action: 'heartbeat',
        sessionId: params.sessionId,
        challengeProof: params.challengeProof,
        executor: params.executor,
      }),
    });
    return (await res.json()) as ZeroAuthHeartbeatResponse;
  }

  async disconnectSession(sessionId: string): Promise<{ ok: boolean; message: string }> {
    const res = await this.fetcher(`${this.baseUrl}/api/v1/sessions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
        'X-ZeroAuth-Client': 'zeroauth-ts/2.0',
      },
      body: JSON.stringify({
        action: 'disconnect',
        sessionId,
      }),
    });
    return (await res.json()) as { ok: boolean; message: string };
  }
}

export async function deployScriptReleaseWithToken(params: {
  baseUrl: string;
  deployToken: string;
  projectId: string;
  version: string;
  scriptContent: string;
  changelog?: string;
}) {
  const res = await fetch(`${params.baseUrl.replace(/\/+$/, '')}/api/v1/deploy`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.deployToken}`,
    },
    body: JSON.stringify({
      projectId: params.projectId,
      version: params.version,
      scriptContent: params.scriptContent,
      changelog: params.changelog || '',
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new ZeroAuthError(
      data.message || 'Deploy failed',
      res.status,
      data.errorCode || 'ZA_DEPLOY_FAILED'
    );
  }
  return data;
}
