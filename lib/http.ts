export interface SafeJsonResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  errorMessage: string | null;
}

/**
 * Parses JSON responses safely so unexpected HTML error pages (e.g. 502/404)
 * never trigger `SyntaxError: Unexpected token '<'` in client components.
 */
export async function parseJsonSafely<T>(res: Response): Promise<T | null> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const raw = await res.text().catch(() => '');
  if (!raw.trim()) return null;

  if (!contentType.includes('application/json') && raw.trimStart().startsWith('<')) {
    return null;
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function safeFetchJson<T extends { message?: string } = { message?: string }>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<SafeJsonResult<T>> {
  try {
    const res = await fetch(input, init);
    const data = await parseJsonSafely<T>(res);
    const errorMessage = res.ok
      ? null
      : (data && typeof data.message === 'string' && data.message) ||
        `Request failed with status ${res.status}.`;
    return {
      ok: res.ok,
      status: res.status,
      data,
      errorMessage,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      errorMessage: err instanceof Error ? err.message : 'Network request failed.',
    };
  }
}
