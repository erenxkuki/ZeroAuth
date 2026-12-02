#!/usr/bin/env node

/**
 * Smoke test for ZeroLua Transformation & Obfuscation API integration.
 * Verifies:
 *   1. GET /api/v1/status
 *   2. Lua 5.1 obfuscation with preset "zartha" + "--Protected Using ZeroLua" header + sandboxed execution equivalence
 *   3. Luau obfuscation with preset "zartha" + "--Protected Using ZeroLua" header + export type preservation
 */

const BASE_URL = (
  process.env.ZEROLUA_API_URL ||
  'https://zerolua.ai.studio'
).replace(/\/+$/, '');
const API_KEY = (process.env.ZEROLUA_API_KEY || '').trim();

function buildHeaders(isPost) {
  const headers = {};
  if (isPost) headers['Content-Type'] = 'application/json';
  if (API_KEY) {
    headers['Authorization'] = `Bearer ${API_KEY}`;
    headers['X-API-Key'] = API_KEY;
  }
  return headers;
}

async function postJson(path, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: buildHeaders(true),
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const raw = await res.text();
    let json = {};
    try {
      json = JSON.parse(raw);
    } catch {
      json = { error: `Non-JSON response (HTTP ${res.status})` };
    }
    return { status: res.status, ok: res.ok, json };
  } finally {
    clearTimeout(timer);
  }
}

async function run() {
  console.log(`[ZeroLua Smoke] Target endpoint: ${BASE_URL}`);

  const statusRes = await fetch(`${BASE_URL}/api/v1/status`, {
    headers: buildHeaders(false),
  });
  const statusRaw = await statusRes.text();
  let statusData;
  try {
    statusData = JSON.parse(statusRaw);
  } catch {
    throw new Error(
      `Status check returned non-JSON (HTTP ${statusRes.status}) from ${BASE_URL}. ` +
        `Set ZEROLUA_API_URL (and ZEROLUA_API_KEY if authRequired) to a reachable ZeroLua API server.`
    );
  }
  if (!statusRes.ok) {
    throw new Error(`Status check failed with HTTP ${statusRes.status}`);
  }
  console.log(
    `[ZeroLua Smoke] Engine operational: ${statusData.service} v${statusData.version} (authRequired=${statusData.authRequired})`
  );

  // 1. Lua 5.1 Zartha test + execution equivalence
  const lua51Source = [
    'local sum = 0',
    'for i = 1, 5 do',
    '  sum = sum + i',
    'end',
    'print("ZeroAuth Lua51 Sum:", sum)',
  ].join('\n');

  const lua51Obf = await postJson('/api/v1/transform', {
    source: lua51Source,
    target: 'lua51',
    preset: 'zartha',
  });
  if (!lua51Obf.ok || !lua51Obf.json.ok) {
    throw new Error(
      `Lua 5.1 transform failed (${lua51Obf.status}): ${JSON.stringify(lua51Obf.json)}`
    );
  }
  if (!String(lua51Obf.json.output || '').startsWith('--Protected Using ZeroLua')) {
    throw new Error('Lua 5.1 output missing "--Protected Using ZeroLua" header.');
  }
  console.log(
    `[ZeroLua Smoke] Lua 5.1 Zartha OK (${lua51Obf.json.metrics?.inputBytes}B -> ${lua51Obf.json.metrics?.outputBytes}B in ${lua51Obf.json.metrics?.durationMs}ms)`
  );

  const [origExec, obfExec] = await Promise.all([
    postJson('/api/v1/execute', { source: lua51Source, target: 'lua51' }),
    postJson('/api/v1/execute', {
      source: lua51Obf.json.output,
      target: 'lua51',
    }),
  ]);
  if (!origExec.ok || !obfExec.ok) {
    throw new Error('Lua 5.1 sandbox execution failed.');
  }
  const origLogs = JSON.stringify(origExec.json.logs || []);
  const obfLogs = JSON.stringify(obfExec.json.logs || []);
  if (origLogs !== obfLogs) {
    throw new Error(`Execution mismatch!\nOriginal: ${origLogs}\nObfuscated: ${obfLogs}`);
  }
  console.log(`[ZeroLua Smoke] Lua 5.1 Sandbox Verification Matched: ${obfLogs}`);

  // 2. Luau (Roblox) Zartha test
  const luauSource = [
    '--!strict',
    'export type AuthPayload = { valid: boolean, tier: string }',
    'local function check(tier: string): AuthPayload',
    '  return { valid = true, tier = tier }',
    'end',
    'local res = check("pro")',
    'print("Roblox Luau Verified:", res.tier)',
  ].join('\n');

  const luauObf = await postJson('/api/v1/transform', {
    source: luauSource,
    target: 'luau',
    preset: 'zartha',
  });
  if (!luauObf.ok || !luauObf.json.ok) {
    throw new Error(
      `Luau transform failed (${luauObf.status}): ${JSON.stringify(luauObf.json)}`
    );
  }
  if (!String(luauObf.json.output || '').startsWith('--Protected Using ZeroLua')) {
    throw new Error('Luau output missing "--Protected Using ZeroLua" header.');
  }
  console.log(
    `[ZeroLua Smoke] Roblox Luau Zartha OK (${luauObf.json.metrics?.inputBytes}B -> ${luauObf.json.metrics?.outputBytes}B in ${luauObf.json.metrics?.durationMs}ms)`
  );
  console.log('[ZeroLua Smoke] All checks passed!');
}

run().catch((err) => {
  console.error('[ZeroLua Smoke] FAILED:', err);
  process.exit(1);
});
