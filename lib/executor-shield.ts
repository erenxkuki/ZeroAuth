import { randomBytes, randomInt } from 'crypto';

const BASE64_STANDARD =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function shuffleAlphabet(): string {
  const chars = BASE64_STANDARD.split('');
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

function encodeCustomBase64(buf: Buffer, alphabet: string): string {
  const out: string[] = [];
  for (let i = 0; i < buf.length; i += 3) {
    const b1 = buf[i];
    const hasB2 = i + 1 < buf.length;
    const hasB3 = i + 2 < buf.length;
    const b2 = hasB2 ? buf[i + 1] : 0;
    const b3 = hasB3 ? buf[i + 2] : 0;
    const triple = (b1 << 16) | (b2 << 8) | b3;

    out.push(alphabet[(triple >> 18) & 63]);
    out.push(alphabet[(triple >> 12) & 63]);
    out.push(hasB2 ? alphabet[(triple >> 6) & 63] : '=');
    out.push(hasB3 ? alphabet[triple & 63] : '=');
  }
  return out.join('');
}

function createIdGenerator(): () => string {
  const used = new Set<string>();
  const prefixes = 'abcdefghkmnpqrstuvwxyz';
  return () => {
    while (true) {
      const p = prefixes[randomInt(prefixes.length)];
      const id = `_${p}${randomBytes(3).toString('hex')}`;
      if (!used.has(id)) {
        used.add(id);
        return id;
      }
    }
  };
}

export interface SealLuaOptions {
  /** Also inspect executor HTTP request globals (request, http_request, syn.request, fluxus.request, game.HttpGet) */
  checkHttpGlobals?: boolean;
}

/**
 * Seals a Lua 5.1 / Luau payload inside an ephemeral rolling-XOR encrypted envelope
 * with a randomized pre-execution executor anti-hook & anti-dump guard.
 *
 * Defends against:
 * - HTTP spy / print(res.Body) / print(game:HttpGet(...)) plaintext leaks
 * - hookfunction(loadstring, ...) / getgenv().loadstring = function(s) print(s) ... end
 * - writefile / appendfile / setclipboard / rconsoleprint / table.insert dump wrappers
 * - debug.sethook tracers and stdlib primitive tampering
 */
export function sealProtectedLuaPayload(
  plainLua: string,
  options: SealLuaOptions = {}
): string {
  const plainBuf = Buffer.from(plainLua, 'utf8');
  const keyBuf = randomBytes(24);
  const cipherBuf = Buffer.allocUnsafe(plainBuf.length);

  let prev = keyBuf[0];
  let checksum = 5381;
  for (let i = 0; i < plainBuf.length; i++) {
    const pb = plainBuf[i];
    checksum = (checksum * 131 + pb) % 2147483647;
    const pad = (keyBuf[i % keyBuf.length] + ((i * 37 + prev) & 0xff)) & 0xff;
    const cb = pb ^ pad;
    cipherBuf[i] = cb;
    prev = cb;
  }

  const alphabet = shuffleAlphabet();
  const encodedB64 = encodeCustomBase64(cipherBuf, alphabet);
  const keyArrayLiteral = Array.from(keyBuf).join(',');

  const nextId = createIdGenerator();
  const vType = nextId();
  const vPcall = nextId();
  const vError = nextId();
  const vTostr = nextId();
  const vRawEq = nextId();
  const vLs = nextId();
  const vPairs = nextId();
  const vSChar = nextId();
  const vSSub = nextId();
  const vSLower = nextId();
  const vTConcat = nextId();
  const vMFloor = nextId();
  const vIsC = nextId();
  const vIsL = nextId();
  const vIsHook = nextId();
  const vClone = nextId();
  const vDbg = nextId();
  const vAbort = nextId();
  const vBadConsts = nextId();
  const vBadRefs = nextId();
  const vScanFn = nextId();
  const vBxor = nextId();
  const vAlpha = nextId();
  const vData = nextId();
  const vKey = nextId();
  const vKLen = nextId();
  const vMap = nextId();
  const vOut = nextId();
  const vN = nextId();
  const vPrev = nextId();
  const vIdx = nextId();
  const vChk = nextId();
  const vPush = nextId();
  const vLen = nextId();
  const vPos = nextId();
  const vPlain = nextId();
  const vFn = nextId();
  const vCErr = nextId();

  const httpCheckBlock = options.checkHttpGlobals
    ? `
  local _hc = {
    request,
    http_request,
    syn and syn.request,
    fluxus and fluxus.request,
    http and http.request
  }
  for _i = 1, 5 do
    local _hf = _hc[_i]
    if ${vType}(_hf) == "function" then
      if ${vIsHook} and ${vIsHook}(_hf) then return ${vAbort}("ZA_TAMPER_HTTP") end
      if not ${vScanFn}(_hf, 0) then return ${vAbort}("ZA_TAMPER_HTTP") end
    end
  end
  if ${vType}(game) == "userdata" or ${vType}(game) == "table" then
    local _okG, _hg = ${vPcall}(function() return game.HttpGet end)
    if _okG and ${vType}(_hg) == "function" then
      if ${vIsHook} and ${vIsHook}(_hg) then return ${vAbort}("ZA_TAMPER_HTTPGET") end
      if not ${vScanFn}(_hg, 0) then return ${vAbort}("ZA_TAMPER_HTTPGET") end
    end
  end`
    : '';

  return `return (function(...)
  local ${vType} = type
  local ${vPcall} = pcall
  local ${vError} = error
  local ${vTostr} = tostring
  local ${vRawEq} = rawequal
  local ${vPairs} = pairs
  local ${vLs} = loadstring or load
  local function ${vAbort}(_c)
    return ${vError}("ZeroAuth [" .. ${vTostr}(_c) .. "]: Runtime integrity violation.", 0)
  end
  if ${vType}(${vLs}) ~= "function" then
    return ${vAbort}("ZA_NO_LOADER")
  end
  local ${vSChar} = string and string.char
  local ${vSSub} = string and string.sub
  local ${vSLower} = string and string.lower
  local ${vTConcat} = table and table.concat
  local ${vMFloor} = math and math.floor
  local ${vIsC} = ${vType}(iscclosure) == "function" and iscclosure or nil
  local ${vIsL} = ${vType}(islclosure) == "function" and islclosure or nil
  local ${vIsHook} = ${vType}(isfunctionhooked) == "function" and isfunctionhooked or nil
  local ${vClone} = ${vType}(clonefunction) == "function" and clonefunction or nil
  local ${vDbg} = ${vType}(debug) == "table" and debug or nil
  if ${vIsHook} then
    if ${vIsHook}(${vLs}) or ${vIsHook}(${vPcall}) or ${vIsHook}(${vError})
      or (${vType}(print) == "function" and ${vIsHook}(print))
      or (${vType}(warn) == "function" and ${vIsHook}(warn))
      or (${vType}(writefile) == "function" and ${vIsHook}(writefile))
      or (${vType}(setclipboard) == "function" and ${vIsHook}(setclipboard)) then
      return ${vAbort}("ZA_TAMPER_HOOK")
    end
  end
  if ${vIsC} then
    local _core = { ${vPcall}, ${vError}, ${vTostr}, ${vType}, ${vRawEq}, ${vPairs}, ${vSChar}, ${vSSub}, ${vSLower}, ${vTConcat}, ${vMFloor} }
    for _i = 1, #_core do
      if ${vType}(_core[_i]) ~= "function" or not ${vIsC}(_core[_i]) then
        return ${vAbort}("ZA_TAMPER_PRIMITIVE")
      end
    end
    if ${vType}(print) == "function" and not ${vIsC}(print) then return ${vAbort}("ZA_TAMPER_PRINT") end
    if ${vType}(warn) == "function" and not ${vIsC}(warn) then return ${vAbort}("ZA_TAMPER_WARN") end
  end
  if ${vDbg} and ${vType}(${vDbg}.gethook) == "function" then
    local _okH, _hk = ${vPcall}(${vDbg}.gethook)
    if _okH and _hk ~= nil then
      return ${vAbort}("ZA_TAMPER_TRACE")
    end
  end
  local ${vBadConsts} = {
    ["print"] = true, ["warn"] = true, ["writefile"] = true, ["appendfile"] = true,
    ["setclipboard"] = true, ["toclipboard"] = true, ["setrbxclipboard"] = true,
    ["rconsoleprint"] = true, ["rconsoleinfo"] = true, ["rconsolewarn"] = true,
    ["rconsoleerr"] = true, ["printconsole"] = true, ["messagebox"] = true,
    ["hookfunction"] = true, ["replaceclosure"] = true, ["httpspy"] = true,
    ["simplespy"] = true, ["hydroxide"] = true, ["insert"] = true
  }
  local ${vBadRefs} = {
    [1] = print, [2] = warn, [3] = writefile, [4] = appendfile,
    [5] = setclipboard, [6] = toclipboard, [7] = setrbxclipboard,
    [8] = rconsoleprint, [9] = rconsoleinfo, [10] = rconsolewarn,
    [11] = rconsoleerr, [12] = printconsole, [13] = messagebox,
    [14] = hookfunction, [15] = replaceclosure, [16] = table and table.insert
  }
  local function ${vScanFn}(_f, _d)
    if ${vType}(_f) ~= "function" or _d > 2 then return true end
    local _isLuaFn = (${vIsL} and ${vIsL}(_f)) or (${vIsC} and not ${vIsC}(_f)) or (not ${vIsC} and not ${vIsL})
    if _isLuaFn and ${vDbg} and ${vType}(${vDbg}.getconstants) == "function" then
      local _okC, _cs = ${vPcall}(${vDbg}.getconstants, _f)
      if _okC and ${vType}(_cs) == "table" then
        for _, _cv in ${vPairs}(_cs) do
          if ${vType}(_cv) == "string" then
            local _lc = ${vSLower}(_cv)
            if ${vBadConsts}[_lc] then return false end
          end
        end
      end
    end
    if ${vDbg} and ${vType}(${vDbg}.getupvalues) == "function" then
      local _okU, _uvs = ${vPcall}(${vDbg}.getupvalues, _f)
      if _okU and ${vType}(_uvs) == "table" then
        for _, _uv in ${vPairs}(_uvs) do
          local _ut = ${vType}(_uv)
          if _ut == "function" then
            for _ri = 1, 16 do
              local _rf = ${vBadRefs}[_ri]
              if ${vType}(_rf) == "function" and ${vRawEq}(_uv, _rf) then
                return false
              end
            end
            if not ${vScanFn}(_uv, _d + 1) then return false end
          end
        end
      end
    end
    return true
  end
  if not ${vScanFn}(${vLs}, 0) then
    return ${vAbort}("ZA_TAMPER_DUMP")
  end${httpCheckBlock}
  if ${vClone} then
    local _okCl, _cLs = ${vPcall}(${vClone}, ${vLs})
    if _okCl and ${vType}(_cLs) == "function" then ${vLs} = _cLs end
  end
  if ${vType}(bit32) == "table" and ${vType}(bit32.bxor) == "function" then
    if (${vIsHook} and ${vIsHook}(bit32.bxor)) or (${vIsC} and not ${vIsC}(bit32.bxor)) then
      return ${vAbort}("ZA_TAMPER_PRIMITIVE")
    end
  end
  local ${vBxor} = (${vType}(bit32) == "table" and ${vType}(bit32.bxor) == "function" and bit32.bxor)
    or (${vType}(bit) == "table" and ${vType}(bit.bxor) == "function" and bit.bxor)
    or function(_a, _b)
      local _r, _p = 0, 1
      for _ = 1, 8 do
        local _x, _y = _a % 2, _b % 2
        if _x ~= _y then _r = _r + _p end
        _a, _b, _p = (_a - _x) / 2, (_b - _y) / 2, _p * 2
      end
      return _r
    end
  local ${vAlpha} = [[${alphabet}]]
  local ${vData} = [[${encodedB64}]]
  local ${vKey} = {${keyArrayLiteral}}
  local ${vKLen} = #${vKey}
  local ${vMap} = {}
  for _i = 1, #${vAlpha} do
    ${vMap}[${vSSub}(${vAlpha}, _i, _i)] = _i - 1
  end
  local ${vOut} = {}
  local ${vN} = 1
  local ${vPrev} = ${vKey}[1]
  local ${vIdx} = 0
  local ${vChk} = 5381
  local function ${vPush}(_cb)
    local _pad = (${vKey}[(${vIdx} % ${vKLen}) + 1] + (${vIdx} * 37 + ${vPrev}) % 256) % 256
    local _pb = ${vBxor}(_cb, _pad)
    ${vPrev} = _cb
    ${vIdx} = ${vIdx} + 1
    ${vChk} = (${vChk} * 131 + _pb) % 2147483647
    ${vOut}[${vN}] = ${vSChar}(_pb)
    ${vN} = ${vN} + 1
  end
  local ${vLen} = #${vData}
  local ${vPos} = 1
  while ${vPos} <= ${vLen} do
    local _s1 = ${vSSub}(${vData}, ${vPos}, ${vPos})
    local _s2 = ${vSSub}(${vData}, ${vPos} + 1, ${vPos} + 1)
    local _s3 = ${vSSub}(${vData}, ${vPos} + 2, ${vPos} + 2)
    local _s4 = ${vSSub}(${vData}, ${vPos} + 3, ${vPos} + 3)
    local _num = (${vMap}[_s1] or 0) * 262144 + (${vMap}[_s2] or 0) * 4096 + (${vMap}[_s3] or 0) * 64 + (${vMap}[_s4] or 0)
    ${vPush}(${vMFloor}(_num / 65536) % 256)
    if _s3 ~= "=" then ${vPush}(${vMFloor}(_num / 256) % 256) end
    if _s4 ~= "=" then ${vPush}(_num % 256) end
    ${vPos} = ${vPos} + 4
  end
  if ${vChk} ~= ${checksum} then
    return ${vAbort}("ZA_INTEGRITY_MISMATCH")
  end
  local ${vPlain} = ${vTConcat}(${vOut})
  ${vOut} = nil
  local ${vFn}, ${vCErr} = ${vLs}(${vPlain})
  ${vPlain} = nil
  if not ${vFn} then
    return ${vError}("ZeroAuth [ZA_COMPILE_ERR]: " .. ${vTostr}(${vCErr}), 0)
  end
  return ${vFn}(...)
end)(...)`;
}
