export type ZeroLuaTarget = 'lua51' | 'luau';

export type ZeroLuaPreset =
  | 'none'
  | 'basic'
  | 'balanced'
  | 'strong'
  | 'zartha'
  | 'fusion'
  | 'custom'
  | 'ZL';

export interface ZeroLuaCustomTransforms {
  vmVirtualize?: boolean;
  controlFlowFlattening?: boolean;
  constantArray?: boolean;
  splitStrings?: boolean;
  envProxy?: boolean;
  deadCode?: boolean;
  numberObfuscation?: boolean;
  proxifyLocals?: boolean;
  wrapInFunction?: boolean;
  identifierRenaming?: boolean;
  stringEscaping?: boolean;
  minify?: boolean;
  formatting?: boolean;
  constantFolding?: boolean;
}

export interface ZeroLuaRenamingOptions {
  style: 'mangled' | 'compact';
}

export interface ZeroLuaDiagnostic {
  line?: number;
  column?: number;
  code?: string;
  severity?: string;
  message: string;
}

export interface ZeroLuaAstSummary {
  statementCount: number;
  localDeclarations: number;
  functionDeclarations: number;
  typeDeclarations: number;
}

export interface ZeroLuaStatusResponse {
  service: string;
  version: string;
  status: string;
  targets: ZeroLuaTarget[];
  wasmVm?: {
    ready: boolean;
    runtime: string;
    luaVersion: string;
  };
  presets: ZeroLuaPreset[];
  authRequired: boolean;
}

export interface ZeroLuaPresetsResponse {
  ok: boolean;
  presets: Record<string, unknown>;
}

export interface ZeroLuaValidateResponse {
  ok: boolean;
  target: ZeroLuaTarget;
  diagnostics: ZeroLuaDiagnostic[];
  astSummary?: ZeroLuaAstSummary;
  wasmSyntaxChecked?: boolean;
}

export interface ZeroLuaTransformMetrics {
  inputBytes: number;
  outputBytes: number;
  durationMs: number;
  passesApplied: string[];
  pooledConstants?: number;
  flattenedBlocks?: number;
  vmVirtualizedChunks?: number;
  vmInstructionsEmitted?: number;
}

export interface ZeroLuaTransformResponse {
  ok: boolean;
  target: ZeroLuaTarget;
  preset: ZeroLuaPreset;
  output: string;
  diagnostics: ZeroLuaDiagnostic[];
  metrics?: ZeroLuaTransformMetrics;
}

export interface ZeroLuaExecuteResponse {
  ok: boolean;
  logs: string[];
  returnValue: unknown;
  durationMs: number;
  diagnostics?: ZeroLuaDiagnostic[];
}

export interface ZeroLuaExecutionDiffResult {
  matched: boolean;
  original: ZeroLuaExecuteResponse;
  obfuscated: ZeroLuaExecuteResponse;
}

export interface ObfuscateScriptOptions {
  target: ZeroLuaTarget;
  preset: ZeroLuaPreset;
  transforms?: ZeroLuaCustomTransforms;
  renaming?: ZeroLuaRenamingOptions;
}

export type ZeroLuaErrorCode =
  | 'ZEROLUA_UNAUTHORIZED'
  | 'ZEROLUA_PAYLOAD_TOO_LARGE'
  | 'ZEROLUA_VALIDATION_FAILED'
  | 'ZEROLUA_TIMEOUT'
  | 'ZEROLUA_BAD_REQUEST'
  | 'ZEROLUA_UNAVAILABLE';

export class ZeroLuaApiError extends Error {
  readonly status: number;
  readonly code: ZeroLuaErrorCode;
  readonly diagnostics: ZeroLuaDiagnostic[];

  constructor(
    status: number,
    code: ZeroLuaErrorCode,
    message: string,
    diagnostics: ZeroLuaDiagnostic[] = []
  ) {
    super(message);
    this.name = 'ZeroLuaApiError';
    this.status = status;
    this.code = code;
    this.diagnostics = diagnostics;
  }
}

const DEFAULT_ZEROLUA_URL = 'https://zerolua.ai.studio';
const MAX_TRANSFORM_VALIDATE_CHARS = 250_000;
const MAX_EXECUTE_CHARS = 500_000;
const DEFAULT_TIMEOUT_MS = 15_000;

function normalizeBaseUrl(rawUrl?: string): string {
  const candidate = (rawUrl || DEFAULT_ZEROLUA_URL).trim().replace(/\/+$/, '');
  const parsed = new URL(candidate);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ZeroLuaApiError(
      400,
      'ZEROLUA_BAD_REQUEST',
      'ZEROLUA_API_URL must use http:// or https://.'
    );
  }
  return candidate;
}

function normalizeDiagnostics(raw: unknown): ZeroLuaDiagnostic[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item): ZeroLuaDiagnostic | null => {
      if (typeof item === 'string') {
        return { message: item };
      }
      if (typeof item === 'object' && item !== null) {
        const obj = item as Record<string, unknown>;
        return {
          line: typeof obj.line === 'number' ? obj.line : undefined,
          column: typeof obj.column === 'number' ? obj.column : undefined,
          code: typeof obj.code === 'string' ? obj.code : undefined,
          severity: typeof obj.severity === 'string' ? obj.severity : undefined,
          message:
            typeof obj.message === 'string'
              ? obj.message
              : JSON.stringify(obj),
        };
      }
      return null;
    })
    .filter((d): d is ZeroLuaDiagnostic => d !== null);
}

export class ZeroLuaClient {
  private readonly baseUrlOverride?: string;
  private readonly apiKeyOverride?: string;
  private readonly timeoutMs: number;

  constructor(opts?: {
    baseUrl?: string;
    apiKey?: string;
    timeoutMs?: number;
  }) {
    this.baseUrlOverride = opts?.baseUrl;
    this.apiKeyOverride = opts?.apiKey;
    this.timeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  private getBaseUrl(): string {
    return normalizeBaseUrl(this.baseUrlOverride ?? process.env.ZEROLUA_API_URL);
  }

  private getApiKey(): string {
    return (this.apiKeyOverride ?? process.env.ZEROLUA_API_KEY ?? '').trim();
  }

  private async request<T>(
    path: string,
    init: { method: 'GET' | 'POST'; body?: unknown }
  ): Promise<T> {
    const url = `${this.getBaseUrl()}${path}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    const headers: Record<string, string> = {};
    if (init.method === 'POST') {
      headers['Content-Type'] = 'application/json';
    }
    const apiKey = this.getApiKey();
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
      headers['X-API-Key'] = apiKey;
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: init.method,
        headers,
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        cache: 'no-store',
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ZeroLuaApiError(
          504,
          'ZEROLUA_TIMEOUT',
          `ZeroLua request timed out after ${this.timeoutMs}ms.`
        );
      }
      throw new ZeroLuaApiError(
        503,
        'ZEROLUA_UNAVAILABLE',
        err instanceof Error
          ? `Unable to reach ZeroLua engine: ${err.message}`
          : 'Unable to reach ZeroLua engine.'
      );
    } finally {
      clearTimeout(timer);
    }

    const rawText = await response.text();
    let json: Record<string, unknown> = {};
    let isJson = false;
    try {
      const parsed = JSON.parse(rawText) as unknown;
      if (typeof parsed === 'object' && parsed !== null) {
        json = parsed as Record<string, unknown>;
        isJson = true;
      }
    } catch {
      isJson = false;
    }

    if (!isJson) {
      throw new ZeroLuaApiError(
        response.status >= 400 ? response.status : 502,
        'ZEROLUA_UNAVAILABLE',
        `ZeroLua endpoint (${this.getBaseUrl()}) returned non-JSON content (HTTP ${response.status}). Verify ZEROLUA_API_URL points to a live, reachable ZeroLua service.`
      );
    }

    if (!response.ok) {
      const diagnostics = normalizeDiagnostics(json.diagnostics);
      const serverMsg =
        typeof json.error === 'string'
          ? json.error
          : typeof json.message === 'string'
            ? json.message
            : '';

      if (response.status === 401) {
        throw new ZeroLuaApiError(
          401,
          'ZEROLUA_UNAUTHORIZED',
          serverMsg || 'Missing or invalid ZEROLUA_API_KEY.',
          diagnostics
        );
      }
      if (response.status === 413) {
        throw new ZeroLuaApiError(
          413,
          'ZEROLUA_PAYLOAD_TOO_LARGE',
          serverMsg ||
            'Script input exceeds ZeroLua maximum allowed character limit.',
          diagnostics
        );
      }
      if (response.status === 422) {
        const firstMsg = diagnostics[0]
          ? `Line ${diagnostics[0].line ?? '?'}:${diagnostics[0].column ?? '?'} — ${diagnostics[0].message}`
          : '';
        throw new ZeroLuaApiError(
          422,
          'ZEROLUA_VALIDATION_FAILED',
          serverMsg || firstMsg || 'Script failed syntax or AST validation.',
          diagnostics
        );
      }
      if (response.status === 400) {
        throw new ZeroLuaApiError(
          400,
          'ZEROLUA_BAD_REQUEST',
          serverMsg || 'Invalid request submitted to ZeroLua engine.',
          diagnostics
        );
      }
      throw new ZeroLuaApiError(
        response.status,
        'ZEROLUA_UNAVAILABLE',
        serverMsg || `ZeroLua engine returned HTTP ${response.status}.`,
        diagnostics
      );
    }

    return json as unknown as T;
  }

  async getStatus(): Promise<ZeroLuaStatusResponse> {
    return this.request<ZeroLuaStatusResponse>('/api/v1/status', {
      method: 'GET',
    });
  }

  async getPresets(): Promise<ZeroLuaPresetsResponse> {
    return this.request<ZeroLuaPresetsResponse>('/api/v1/presets', {
      method: 'GET',
    });
  }

  async validateScript(
    source: string,
    target: ZeroLuaTarget = 'luau',
    strict = true
  ): Promise<ZeroLuaValidateResponse> {
    if (source.length > MAX_TRANSFORM_VALIDATE_CHARS) {
      throw new ZeroLuaApiError(
        413,
        'ZEROLUA_PAYLOAD_TOO_LARGE',
        `Source exceeds ${MAX_TRANSFORM_VALIDATE_CHARS.toLocaleString()} characters.`
      );
    }
    return this.request<ZeroLuaValidateResponse>('/api/v1/validate', {
      method: 'POST',
      body: { source, target, strict },
    });
  }

  async obfuscateScript(
    source: string,
    options: ObfuscateScriptOptions
  ): Promise<ZeroLuaTransformResponse> {
    if (source.length > MAX_TRANSFORM_VALIDATE_CHARS) {
      throw new ZeroLuaApiError(
        413,
        'ZEROLUA_PAYLOAD_TOO_LARGE',
        `Source exceeds ${MAX_TRANSFORM_VALIDATE_CHARS.toLocaleString()} characters.`
      );
    }

    const body: Record<string, unknown> = {
      source,
      target: options.target,
      preset: options.preset,
    };
    if (options.preset === 'custom' && options.transforms) {
      body.transforms = options.transforms;
    }
    if (options.renaming) {
      body.renaming = options.renaming;
    }

    return this.request<ZeroLuaTransformResponse>('/api/v1/transform', {
      method: 'POST',
      body,
    });
  }

  async executeLua51(source: string): Promise<ZeroLuaExecuteResponse> {
    if (source.length > MAX_EXECUTE_CHARS) {
      throw new ZeroLuaApiError(
        413,
        'ZEROLUA_PAYLOAD_TOO_LARGE',
        `Lua 5.1 execution input exceeds ${MAX_EXECUTE_CHARS.toLocaleString()} characters.`
      );
    }
    return this.request<ZeroLuaExecuteResponse>('/api/v1/execute', {
      method: 'POST',
      body: { source, target: 'lua51' },
    });
  }

  async verifyLua51Execution(
    originalSource: string,
    obfuscatedSource: string
  ): Promise<ZeroLuaExecutionDiffResult> {
    const [original, obfuscated] = await Promise.all([
      this.executeLua51(originalSource),
      this.executeLua51(obfuscatedSource),
    ]);

    const matched =
      Boolean(original.ok) &&
      Boolean(obfuscated.ok) &&
      JSON.stringify(original.logs ?? []) ===
        JSON.stringify(obfuscated.logs ?? []) &&
      JSON.stringify(original.returnValue ?? null) ===
        JSON.stringify(obfuscated.returnValue ?? null);

    return {
      matched,
      original,
      obfuscated,
    };
  }
}

export const zeroluaClient = new ZeroLuaClient();
