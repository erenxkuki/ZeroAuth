import { NextRequest, NextResponse } from 'next/server';
import { enforceV1ApiShield, resolveV1RequestHost } from '@/lib/api-shield';
import { sealProtectedLuaPayload } from '@/lib/executor-shield';

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function resolveApiOrigin(req: NextRequest): string {
  const host = resolveV1RequestHost(req);
  if (host === 'zeroauth.qd.je' || host.endsWith('.zeroauth.qd.je')) {
    return 'https://api.zeroauth.qd.je';
  }
  const fwdProto =
    req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
  if (host && /^[a-z0-9.:-]+$/i.test(host)) {
    return `${fwdProto === 'http' ? 'http' : 'https'}://${host}`;
  }
  if (process.env.APP_URL && /^https?:\/\//i.test(process.env.APP_URL)) {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  return req.nextUrl.origin;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ scriptId: string }> }
) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'scripts-bootstrap',
    limitPerMinute: 120,
    blockAutomatedFetchers: true,
    allowSameOriginBrowser: false,
  });
  if (blocked) return blocked;

  const { scriptId } = await params;
  const cleanScriptId = scriptId.trim();
  if (!SAFE_ID_REGEX.test(cleanScriptId)) {
    return new NextResponse('error("[ZA_BAD_REQUEST] Invalid script identifier.")', {
      status: 400,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const rawProjectId = (req.nextUrl.searchParams.get('projectId') || '').trim();
  if (rawProjectId && !SAFE_ID_REGEX.test(rawProjectId)) {
    return new NextResponse('error("[ZA_BAD_REQUEST] Invalid project identifier.")', {
      status: 400,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const apiOrigin = resolveApiOrigin(req);
  const challengeUrl = `${apiOrigin}/api/v1/challenge`;
  const scriptUrl = `${apiOrigin}/api/v1/scripts/${cleanScriptId}`;

  const layerOneLoader = `local HttpService = game:GetService("HttpService")
local httpRequest = request or http_request or (syn and syn.request) or (fluxus and fluxus.request) or (http and http.request)
assert(httpRequest, "ZeroAuth: HTTP request function unavailable in Roblox executor.")
local _safeLs = loadstring or load
if type(clonefunction) == "function" then
  local _okCl, _cl = pcall(clonefunction, _safeLs)
  if _okCl and type(_cl) == "function" then _safeLs = _cl end
end

local env = (getgenv and getgenv()) or _G
local licenseKey = tostring(env.ZA_KEY or env.Key or rawget(_G, "ZA_KEY") or rawget(_G, "Key") or "")
local hwid = tostring(env.ZA_HWID or rawget(_G, "ZA_HWID") or "")
if hwid == "" then
  pcall(function()
    hwid = tostring(game:GetService("RbxAnalyticsService"):GetClientId())
  end)
end
if hwid == "" or hwid == "nil" then
  local lp = game:GetService("Players").LocalPlayer
  hwid = lp and tostring(lp.UserId) or "zeroauth-client"
end

local sha256Fn = nil
if crypt and type(crypt.hash) == "function" then
  sha256Fn = function(input) return crypt.hash(input, "sha256") end
elseif crypt and type(crypt.sha256) == "function" then
  sha256Fn = function(input) return crypt.sha256(input) end
elseif syn and syn.crypt and type(syn.crypt.hash) == "function" then
  sha256Fn = function(input) return syn.crypt.hash(input) end
end

local payload = {
  ${rawProjectId ? `projectId = ${JSON.stringify(rawProjectId)},` : ''}
  licenseKey = licenseKey ~= "" and licenseKey or nil,
  hwid = hwid,
  raw = true
}

local headers = {
  ["Content-Type"] = "application/json",
  ["X-ZeroAuth-Client"] = "zeroauth-roblox/1.0"
}

if sha256Fn and licenseKey ~= "" then
  local okCh, chRes = pcall(function()
    return httpRequest({
      Url = ${JSON.stringify(challengeUrl)},
      Method = "POST",
      Headers = {
        ["Content-Type"] = "application/json",
        ["X-ZeroAuth-Client"] = "zeroauth-roblox/1.0"
      },
      Body = HttpService:JSONEncode({
        ${rawProjectId ? `projectId = ${JSON.stringify(rawProjectId)},` : ''}
        licenseKey = licenseKey,
        hwid = hwid
      })
    })
  end)
  if okCh and chRes and chRes.Body then
    local decodedOk, ch = pcall(function() return HttpService:JSONDecode(chRes.Body) end)
    if decodedOk and ch and ch.nonce then
      local proof = string.lower(tostring(sha256Fn(tostring(ch.nonce) .. ":" .. string.upper(licenseKey) .. ":" .. hwid)))
      headers["X-ZA-Nonce"] = tostring(ch.nonce)
      headers["X-ZA-Proof"] = proof
      payload.nonce = tostring(ch.nonce)
      payload.challengeProof = proof
    end
  end
end

local res = httpRequest({
  Url = ${JSON.stringify(scriptUrl)},
  Method = "POST",
  Headers = headers,
  Body = HttpService:JSONEncode(payload)
})

assert(res and res.Body and #res.Body > 0, "ZeroAuth: Empty response from script delivery endpoint.")
local chunk, compileErr = _safeLs(res.Body)
assert(chunk, "ZeroAuth bootstrap error: " .. tostring(compileErr))
return chunk()
`;

  const sealedLoader = sealProtectedLuaPayload(layerOneLoader, {
    checkHttpGlobals: true,
  });

  return new NextResponse(sealedLoader, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-ZeroAuth-Loader-Layer': 'sealed-v2',
    },
  });
}
