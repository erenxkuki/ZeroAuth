'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  FileCode2,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  createHostedScriptDoc,
  deleteHostedScriptDoc,
  updateHostedScriptDoc,
} from '@/lib/firestore-data';
import type {
  HostedScriptRecord,
  ProjectRecord,
  ScriptLanguage,
} from '@/lib/plans';
import type {
  ZeroLuaAstSummary,
  ZeroLuaCustomTransforms,
  ZeroLuaDiagnostic,
  ZeroLuaExecutionDiffResult,
  ZeroLuaPreset,
  ZeroLuaTarget,
  ZeroLuaTransformMetrics,
} from '@/lib/zerolua-client';
import { cn } from '@/lib/utils';

export interface ScriptUnsavedGuard {
  isDirty: boolean;
  save: () => Promise<boolean>;
  discard: () => void;
}

interface ScriptsTabProps {
  uid: string;
  projects: ProjectRecord[];
  scripts: HostedScriptRecord[];
  getIdToken: () => Promise<string | null>;
  onRefresh: () => Promise<void>;
  onUnsavedGuardChange?: (guard: ScriptUnsavedGuard | null) => void;
}

function isZeroLuaProtectedSource(source: string): boolean {
  const trimmed = source.trimStart();
  return (
    trimmed.startsWith('--Protected Using ZeroLua') ||
    trimmed.startsWith('--Protected By ZeroLua')
  );
}

const LANGUAGES: { value: ScriptLanguage; label: string }[] = [
  { value: 'luau', label: 'Roblox Luau' },
];

const DEFAULT_SNIPPETS: Record<ScriptLanguage, string> = {
  luau: `--!strict
-- ZeroAuth Roblox Luau Protected Script Loader
local HttpService = game:GetService("HttpService")
local RuntimeVars = ...
print("ZeroAuth Roblox loader verified. Channel:", RuntimeVars and RuntimeVars.CHANNEL or "stable")`,
  lua: `--!strict
local HttpService = game:GetService("HttpService")
local RuntimeVars = ...
print("ZeroAuth Roblox loader verified.")`,
  typescript: `export function bootstrap(runtimeVars: Record<string, string>) {
  console.log("ZeroAuth Roblox TS module verified:", runtimeVars.CHANNEL ?? "stable");
}`,
  javascript: `export function main(runtimeVars) {
  console.log("ZeroAuth Roblox JS script verified:", runtimeVars?.CHANNEL ?? "stable");
}`,
  python: `def main(runtime_vars: dict):
    print("ZeroAuth Roblox Python payload verified:", runtime_vars.get("CHANNEL", "stable"))`,
};

function HostedScriptEditorPanel({
  script,
  project,
  getIdToken,
  onRefresh,
  onDeleted,
  onGuardChange,
}: {
  script: HostedScriptRecord;
  project: ProjectRecord;
  getIdToken: () => Promise<string | null>;
  onRefresh: () => Promise<void>;
  onDeleted: () => void;
  onGuardChange?: (guard: ScriptUnsavedGuard | null) => void;
}) {
  const initiallyProtected = isZeroLuaProtectedSource(script.scriptContent);

  const [savedBaseline, setSavedBaseline] = useState({
    name: script.name,
    language: script.language,
    version: script.version,
    scriptContent: script.scriptContent,
    requireKey: script.requireKey,
    antiFetchEnabled: script.antiFetchEnabled,
    isActive: script.isActive,
  });

  const [name, setName] = useState(script.name);
  const [language, setLanguage] = useState<ScriptLanguage>(script.language);
  const [version, setVersion] = useState(script.version);
  const [scriptContent, setScriptContent] = useState(script.scriptContent);
  const [requireKey, setRequireKey] = useState(script.requireKey);
  const [antiFetchEnabled, setAntiFetchEnabled] = useState(script.antiFetchEnabled);
  const [isActive, setIsActive] = useState(script.isActive);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [loaderTab, setLoaderTab] = useState<'httpget' | 'single' | 'challenge'>(
    'httpget'
  );
  const [copiedLoader, setCopiedLoader] = useState(false);

  const [obfTarget, setObfTarget] = useState<ZeroLuaTarget>('luau');
  const [obfPreset, setObfPreset] = useState<ZeroLuaPreset>('ZL');
  const [customTransforms, setCustomTransforms] =
    useState<ZeroLuaCustomTransforms>({
      vmVirtualize: true,
      controlFlowFlattening: true,
      constantArray: true,
      splitStrings: true,
      envProxy: true,
      deadCode: false,
      numberObfuscation: true,
      proxifyLocals: true,
      wrapInFunction: true,
      identifierRenaming: true,
      stringEscaping: true,
      minify: true,
    });
  const [obfBusy, setObfBusy] = useState<
    'validate' | 'transform' | 'verify' | null
  >(null);
  const [zeroLuaOnline, setZeroLuaOnline] = useState<{
    ready: boolean;
    label: string;
  }>({ ready: false, label: 'Checking ZeroLua...' });
  const [preObfSource, setPreObfSource] = useState<string>(
    initiallyProtected ? '' : script.scriptContent
  );
  const [lastObfInput, setLastObfInput] = useState<string>(
    initiallyProtected ? '' : script.scriptContent
  );
  const [uploadedDraftDirty, setUploadedDraftDirty] = useState(false);
  const [editorTab, setEditorTab] = useState<'source' | 'obfuscated'>(
    initiallyProtected ? 'obfuscated' : 'source'
  );
  const [obfDiagnostics, setObfDiagnostics] = useState<ZeroLuaDiagnostic[]>([]);
  const [astSummary, setAstSummary] = useState<ZeroLuaAstSummary | null>(null);
  const [obfMetrics, setObfMetrics] = useState<ZeroLuaTransformMetrics | null>(
    null
  );
  const [verifyDiff, setVerifyDiff] =
    useState<ZeroLuaExecutionDiffResult | null>(null);

  const uploadRef = useRef<HTMLInputElement | null>(null);

  const rawHasPendingObf =
    preObfSource.trim().length > 0 &&
    (preObfSource !== lastObfInput || !isZeroLuaProtectedSource(scriptContent));

  const isDirty =
    uploadedDraftDirty ||
    name !== savedBaseline.name ||
    language !== savedBaseline.language ||
    version !== savedBaseline.version ||
    scriptContent !== savedBaseline.scriptContent ||
    requireKey !== savedBaseline.requireKey ||
    antiFetchEnabled !== savedBaseline.antiFetchEnabled ||
    isActive !== savedBaseline.isActive ||
    (isZeroLuaProtectedSource(savedBaseline.scriptContent)
      ? preObfSource.trim().length > 0 && preObfSource !== lastObfInput
      : preObfSource !== savedBaseline.scriptContent);

  useEffect(() => {
    let active = true;
    const probeZeroLua = async () => {
      try {
        const token = await getIdToken();
        if (!token || !active) return;
        const res = await fetch('/api/v1/obfuscate', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          status?: { version?: string; wasmVm?: { ready?: boolean } };
        };
        if (!active) return;
        if (res.ok && data.ok && data.status) {
          setZeroLuaOnline({
            ready: true,
            label: `ZeroLua v${data.status.version ?? '0.2.0'}${
              data.status.wasmVm?.ready ? ' · WASM VM' : ''
            }`,
          });
        } else {
          setZeroLuaOnline({
            ready: false,
            label: 'ZeroLua Offline',
          });
        }
      } catch {
        if (active) {
          setZeroLuaOnline({ ready: false, label: 'ZeroLua Offline' });
        }
      }
    };
    void probeZeroLua();
    return () => {
      active = false;
    };
  }, [getIdToken, script.id]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const uploaded = reader.result.slice(0, 750000);
        setPreObfSource(uploaded);
        setEditorTab('source');
        setUploadedDraftDirty(true);
        if (!isZeroLuaProtectedSource(scriptContent)) {
          setScriptContent(uploaded);
        }
        setObfDiagnostics([]);
        setAstSummary(null);
        setObfMetrics(null);
        setVerifyDiff(null);
        toast.success(
          `Loaded "${file.name}" into Before Obfuscation editor. Click Obfuscate Script, then Save.`
        );
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const getActiveRawCandidate = () => {
    if (editorTab === 'source') {
      return preObfSource;
    }
    return preObfSource.trim() ? preObfSource : scriptContent;
  };

  const handleValidateSyntax = async () => {
    const sourceToValidate = getActiveRawCandidate();
    if (!sourceToValidate.trim()) {
      toast.error('Paste or upload script source to validate syntax.');
      return;
    }
    setObfBusy('validate');
    setObfDiagnostics([]);
    setAstSummary(null);
    try {
      const token = await getIdToken();
      if (!token) {
        toast.error('Please sign in again to validate script syntax.');
        return;
      }
      const res = await fetch('/api/v1/obfuscate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'validate',
          source: sourceToValidate,
          target: obfTarget,
          strict: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        diagnostics?: ZeroLuaDiagnostic[];
        astSummary?: ZeroLuaAstSummary;
      };
      if (!res.ok || !data.ok) {
        setObfDiagnostics(
          data.diagnostics?.length
            ? data.diagnostics
            : [{ message: data.message || `Validation failed (HTTP ${res.status}).` }]
        );
        toast.error(data.message || 'Syntax or AST validation failed.');
        return;
      }
      setAstSummary(data.astSummary ?? null);
      toast.success(`Valid ${obfTarget.toUpperCase()} syntax.`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'ZeroLua validation request failed.'
      );
    } finally {
      setObfBusy(null);
    }
  };

  const handleObfuscateScript = async () => {
    const sourceToObf = getActiveRawCandidate();
    if (!sourceToObf.trim()) {
      toast.error('Paste or upload script code in Before Obfuscation first.');
      return;
    }
    setObfBusy('transform');
    setObfDiagnostics([]);
    setVerifyDiff(null);
    try {
      const token = await getIdToken();
      if (!token) {
        toast.error('Please sign in again to obfuscate scripts.');
        return;
      }
      const res = await fetch('/api/v1/obfuscate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'transform',
          source: sourceToObf,
          target: obfTarget,
          preset: obfPreset,
          ...(obfPreset === 'custom' ? { transforms: customTransforms } : {}),
          renaming: { style: 'mangled' },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        output?: string;
        message?: string;
        diagnostics?: ZeroLuaDiagnostic[];
        metrics?: ZeroLuaTransformMetrics;
      };
      if (!res.ok || !data.ok || !data.output) {
        setObfDiagnostics(
          data.diagnostics?.length
            ? data.diagnostics
            : [{ message: data.message || `Obfuscation failed (HTTP ${res.status}).` }]
        );
        toast.error(data.message || 'ZeroLua obfuscation failed.');
        return;
      }
      setPreObfSource(sourceToObf);
      setLastObfInput(sourceToObf);
      setScriptContent(data.output);
      setUploadedDraftDirty(false);
      setEditorTab('obfuscated');
      setObfMetrics(data.metrics ?? null);
      toast.success(
        `Obfuscated with ZeroLua (${obfPreset} / ${obfTarget}). Click Save Script to publish obfuscated output.`
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'ZeroLua obfuscation request failed.'
      );
    } finally {
      setObfBusy(null);
    }
  };

  const handleVerifyLua51 = async () => {
    if (!preObfSource.trim()) {
      toast.error('Obfuscate a Lua 5.1 script first to run execution diff verification.');
      return;
    }
    setObfBusy('verify');
    setObfDiagnostics([]);
    try {
      const token = await getIdToken();
      if (!token) {
        toast.error('Please sign in again to run Lua 5.1 execution check.');
        return;
      }
      const res = await fetch('/api/v1/obfuscate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'verify_lua51',
          source: preObfSource,
          obfuscatedSource: scriptContent,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as
        | ({ ok: true } & ZeroLuaExecutionDiffResult)
        | { ok?: false; message?: string; diagnostics?: ZeroLuaDiagnostic[] };
      if (!res.ok || !('matched' in data)) {
        const errData = data as {
          message?: string;
          diagnostics?: ZeroLuaDiagnostic[];
        };
        setObfDiagnostics(
          errData.diagnostics?.length
            ? errData.diagnostics
            : [{ message: errData.message || `Verification failed (HTTP ${res.status}).` }]
        );
        toast.error(errData.message || 'Lua 5.1 verification failed.');
        return;
      }
      setVerifyDiff({
        matched: data.matched,
        original: data.original,
        obfuscated: data.obfuscated,
      });
      if (data.matched) {
        toast.success('Obfuscated Lua 5.1 output matches original script!');
      } else {
        toast.error('Obfuscated Lua 5.1 output differed from original script.');
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Lua 5.1 verification check failed.'
      );
    } finally {
      setObfBusy(null);
    }
  };

  const handleSave = async (): Promise<boolean> => {
    // Persist obfuscated scriptContent when protected; only use raw preObfSource if never protected yet
    const payloadToPersist = isZeroLuaProtectedSource(scriptContent)
      ? scriptContent
      : preObfSource.trim()
        ? preObfSource
        : scriptContent;

    if (!payloadToPersist.trim()) {
      toast.error('Script content cannot be empty.');
      return false;
    }

    if (
      isZeroLuaProtectedSource(scriptContent) &&
      preObfSource.trim().length > 0 &&
      preObfSource !== lastObfInput
    ) {
      toast.info(
        'Saved protected obfuscated payload. Click Obfuscate Script to compile your latest Before Obfuscation edits.'
      );
    }

    setSaving(true);
    try {
      await updateHostedScriptDoc(project.id, script.id, {
        name,
        language,
        version,
        scriptContent: payloadToPersist,
        requireKey,
        antiFetchEnabled,
        isActive,
      });
      setScriptContent(payloadToPersist);
      setSavedBaseline({
        name,
        language,
        version,
        scriptContent: payloadToPersist,
        requireKey,
        antiFetchEnabled,
        isActive,
      });
      setUploadedDraftDirty(false);
      if (!isZeroLuaProtectedSource(payloadToPersist)) {
        setPreObfSource(payloadToPersist);
        setLastObfInput(payloadToPersist);
      }
      toast.success(`Saved "${name}" (v${version}). Loader now serves this payload.`);
      await onRefresh();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update script.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleDiscardChanges = () => {
    const baseProtected = isZeroLuaProtectedSource(savedBaseline.scriptContent);
    setName(savedBaseline.name);
    setLanguage(savedBaseline.language);
    setVersion(savedBaseline.version);
    setScriptContent(savedBaseline.scriptContent);
    setRequireKey(savedBaseline.requireKey);
    setAntiFetchEnabled(savedBaseline.antiFetchEnabled);
    setIsActive(savedBaseline.isActive);
    setPreObfSource(baseProtected ? '' : savedBaseline.scriptContent);
    setLastObfInput(baseProtected ? '' : savedBaseline.scriptContent);
    setUploadedDraftDirty(false);
    setEditorTab(baseProtected ? 'obfuscated' : 'source');
    setObfDiagnostics([]);
    setAstSummary(null);
    setObfMetrics(null);
    setVerifyDiff(null);
  };

  const saveRef = useRef(handleSave);
  const discardRef = useRef(handleDiscardChanges);
  useEffect(() => {
    saveRef.current = handleSave;
    discardRef.current = handleDiscardChanges;
  });

  useEffect(() => {
    onGuardChange?.({
      isDirty,
      save: () => saveRef.current(),
      discard: () => discardRef.current(),
    });
  }, [isDirty, onGuardChange]);

  useEffect(() => {
    if (!onGuardChange) return;
    return () => onGuardChange(null);
  }, [onGuardChange]);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteHostedScriptDoc(project.id, script.id);
      toast.success(`Deleted hosted script "${script.name}".`);
      onDeleted();
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete script.');
    } finally {
      setDeleting(false);
    }
  };

  const origin = React.useSyncExternalStore(
    () => () => {},
    () =>
      window.location.hostname.endsWith('zeroauth.qd.je')
        ? 'https://api.zeroauth.qd.je'
        : window.location.origin,
    () => 'https://api.zeroauth.qd.je'
  );

  const httpGetLoaderSnippet = requireKey
    ? `(getgenv and getgenv() or _G).Key = "YOUR-KEY-HERE"\nloadstring(game:HttpGet("${origin}/api/v1/scripts/${script.id}/bootstrap?projectId=${project.id}"))()`
    : `loadstring(game:HttpGet("${origin}/api/v1/scripts/${script.id}/bootstrap?projectId=${project.id}"))()`;

  const singleLoadstringSnippet = requireKey
    ? `loadstring((request or http_request or (syn and syn.request) or (fluxus and fluxus.request))({Url="${origin}/api/v1/scripts/${script.id}",Method="POST",Headers={["Content-Type"]="application/json",["X-ZeroAuth-Client"]="zeroauth-roblox/1.0"},Body=game:GetService("HttpService"):JSONEncode({projectId="${project.id}",licenseKey=ZA_KEY or (getgenv and getgenv().ZA_KEY),hwid=ZA_HWID or (getgenv and getgenv().ZA_HWID),raw=true})}).Body)()`
    : `loadstring((request or http_request or (syn and syn.request) or (fluxus and fluxus.request))({Url="${origin}/api/v1/scripts/${script.id}",Method="POST",Headers={["Content-Type"]="application/json",["X-ZeroAuth-Client"]="zeroauth-roblox/1.0"},Body=game:GetService("HttpService"):JSONEncode({projectId="${project.id}",raw=true})}).Body)()`;

  const challengeSnippet = `-- ZeroAuth Challenge Handshake Loader (${script.name})
local HttpService = game:GetService("HttpService")
local httpRequest = request or http_request or (syn and syn.request) or (fluxus and fluxus.request)
assert(httpRequest, "ZeroAuth: HTTP request function unavailable in Roblox executor.")

local function loadRobloxScript(apiKey, scriptId, licenseKey, hwid, sha256Fn)
  local ch = HttpService:JSONDecode(httpRequest({
    Url = "${origin}/api/v1/challenge",
    Method = "POST",
    Headers = {
      ["Content-Type"] = "application/json",
      ["X-ZeroAuth-Client"] = "zeroauth-roblox/1.0"
    },
    Body = HttpService:JSONEncode({ apiKey = apiKey, licenseKey = licenseKey, hwid = hwid })
  }).Body)

  local proof = sha256Fn(ch.nonce .. ":" .. string.upper(licenseKey) .. ":" .. hwid)
  local res = httpRequest({
    Url = "${origin}/api/v1/scripts/" .. scriptId,
    Method = "POST",
    Headers = {
      ["Content-Type"] = "application/json",
      ["X-ZeroAuth-Client"] = "zeroauth-roblox/1.0",
      ["X-ZA-Nonce"] = ch.nonce,
      ["X-ZA-Proof"] = proof
    },
    Body = HttpService:JSONEncode({
      apiKey = apiKey,
      licenseKey = licenseKey,
      hwid = hwid,
      nonce = ch.nonce,
      challengeProof = proof
    })
  })

  local data = HttpService:JSONDecode(res.Body)
  assert(data.valid, "ZeroAuth rejected [" .. tostring(data.errorCode) .. "]: " .. tostring(data.message))
  return loadstring(data.script.scriptContent)(data.runtimeVars)
end`;

  const activeSnippet =
    loaderTab === 'httpget'
      ? httpGetLoaderSnippet
      : loaderTab === 'single'
        ? singleLoadstringSnippet
        : challengeSnippet;

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText(activeSnippet);
      setCopiedLoader(true);
      setTimeout(() => setCopiedLoader(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="min-w-0 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#23232D] pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#92929D]">
              <span className="font-mono text-[#A855F7]">{script.id}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                SHA-256: {script.checksumSha256.slice(0, 14)}...
              </span>
              <span aria-hidden="true">·</span>
              <span className={isActive ? 'text-[#34D399]' : 'text-[#F87171]'}>
                {isActive ? 'Delivery Active' : 'Paused'}
              </span>
            </div>
            <h2 className="mt-1.5 flex flex-wrap items-center gap-2 text-lg font-semibold text-white">
              <span>{name}</span>
              {isDirty && (
                <span className="rounded bg-[#F59E0B]/15 px-2 py-0.5 font-mono text-[10px] font-medium text-[#F59E0B]">
                  Unsaved Changes
                </span>
              )}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={uploadRef}
              type="file"
              accept=".lua,.luau,.txt"
              className="hidden"
              onChange={handleFileUpload}
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => uploadRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
              Upload File
            </Button>
            {isDirty && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDiscardChanges}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Discard
              </Button>
            )}
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={deleting}
              onClick={() => void handleDelete()}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Script'}
            </Button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#92929D]">
              Script Name
            </label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={64}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#92929D]">
              Runtime Language
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as ScriptLanguage)}
              className="flex h-10 w-full rounded-lg border border-[#23232D] bg-[#101014] px-3 py-2 text-sm text-white focus-visible:outline-none focus-visible:border-[#8B5CF6]"
            >
              {LANGUAGES.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#92929D]">
              Version Tag
            </label>
            <Input
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              maxLength={32}
              placeholder="1.0.0"
            />
          </div>
        </div>

        <div className="grid gap-3 rounded-lg border border-[#23232D] bg-[#101014] p-4 sm:grid-cols-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-white">Require License Key</p>
              <p className="text-[11px] text-[#92929D]">Gate with project key + HWID</p>
            </div>
            <Switch checked={requireKey} onCheckedChange={setRequireKey} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-white">Anti-Fetch &amp; Executor Shield</p>
              <p className="text-[11px] text-[#92929D]">Sealed payload + anti-hook &amp; GET block</p>
            </div>
            <Switch checked={antiFetchEnabled} onCheckedChange={setAntiFetchEnabled} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-white">Endpoint Active</p>
              <p className="text-[11px] text-[#92929D]">Serve script via POST</p>
            </div>
            <Switch checked={isActive} onCheckedChange={setIsActive} />
          </div>
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="grid w-full grid-cols-2 gap-1.5 rounded-lg border border-[#23232D] bg-[#080808] p-1 sm:inline-flex sm:w-auto sm:items-center">
              <button
                type="button"
                onClick={() => setEditorTab('source')}
                className={cn(
                  'rounded-md px-2.5 py-1.5 text-center text-[11px] sm:px-3 sm:text-xs font-medium transition-colors cursor-pointer',
                  editorTab === 'source'
                    ? 'bg-[#8B5CF6] text-white'
                    : 'text-[#92929D] hover:text-white'
                )}
              >
                <span className="sm:hidden">Before Obf</span>
                <span className="hidden sm:inline">Before Obfuscation (Raw Source)</span>
              </button>
              <button
                type="button"
                onClick={() => setEditorTab('obfuscated')}
                className={cn(
                  'rounded-md px-2.5 py-1.5 text-center text-[11px] sm:px-3 sm:text-xs font-medium transition-colors cursor-pointer',
                  editorTab === 'obfuscated'
                    ? 'bg-[#8B5CF6] text-white'
                    : 'text-[#92929D] hover:text-white'
                )}
              >
                <span className="sm:hidden">After Obf</span>
                <span className="hidden sm:inline">After Obfuscation (Protected Output)</span>
              </button>
            </div>

            {isZeroLuaProtectedSource(scriptContent) && (
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#34D399]">
                <Lock className="h-3 w-3 shrink-0" />
                ZeroLua Protected (Served by Loader)
              </span>
            )}
          </div>

          {rawHasPendingObf && (
            <p className="mb-2 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-3 py-2 text-xs text-[#FDE68A]">
              Raw script modified in Before Obfuscation. Click{' '}
              <strong className="text-white">Obfuscate Script</strong> to generate protected output, then click{' '}
              <strong className="text-white">Save Script</strong> so the loader serves the obfuscated build.
            </p>
          )}

          <Textarea
            value={editorTab === 'source' ? preObfSource : scriptContent}
            onChange={(e) => {
              if (editorTab === 'source') {
                setPreObfSource(e.target.value);
                if (!isZeroLuaProtectedSource(scriptContent)) {
                  setScriptContent(e.target.value);
                }
              } else {
                setScriptContent(e.target.value);
              }
            }}
            placeholder={
              editorTab === 'source'
                ? '-- Paste raw Roblox Luau source or click Upload File to edit before obfuscating'
                : '-- Obfuscated ZeroLua output served through loader endpoints'
            }
            rows={11}
            className="font-mono text-xs leading-relaxed"
          />
        </div>

        {/* ZeroLua Obfuscation & AST Validation Studio */}
        <div className="rounded-xl border border-[#23232D] bg-[#101014] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#A855F7]" />
                <h3 className="text-sm font-semibold text-white">
                  ZeroLua Transformation &amp; Obfuscation Engine
                </h3>
              </div>
              <p className="mt-0.5 text-xs text-[#92929D]">
                Validate syntax, apply ZeroLua VM + CBC string pooling + control-flow flattening, or verify Lua 5.1 parity.
              </p>
            </div>
            <span
              className={cn(
                'font-mono text-[11px]',
                zeroLuaOnline.ready ? 'text-[#34D399]' : 'text-[#92929D]'
              )}
            >
              {zeroLuaOnline.label}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#92929D]">
                Compiler Target
              </label>
              <select
                aria-label="Obfuscation target"
                value={obfTarget}
                onChange={(e) => setObfTarget(e.target.value as ZeroLuaTarget)}
                className="flex h-9 w-full rounded-lg border border-[#23232D] bg-[#080808] px-3 text-xs text-white focus-visible:outline-none focus-visible:border-[#8B5CF6]"
              >
                <option value="luau">Roblox Luau (luau)</option>
                <option value="lua51">Lua 5.1 (lua51)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#92929D]">
                Protection Preset
              </label>
              <select
                aria-label="Obfuscation preset"
                value={obfPreset}
                onChange={(e) => setObfPreset(e.target.value as ZeroLuaPreset)}
                className="flex h-9 w-full rounded-lg border border-[#23232D] bg-[#080808] px-3 text-xs text-white focus-visible:outline-none focus-visible:border-[#8B5CF6]"
              >
                <option value="ZL">ZeroLua Unified Preset (ZL)</option>
                <option value="zartha">ZeroLua VM (String Pool + CFF)</option>
                <option value="fusion">Fusion (Max Hybrid + VM)</option>
                <option value="strong">Strong (Multi-Layer AST)</option>
                <option value="balanced">Balanced (Rename + Fold)</option>
                <option value="basic">Basic (Cleanup + Minify)</option>
                <option value="custom">Custom Switches</option>
              </select>
            </div>

            <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={obfBusy !== null}
                onClick={() => void handleValidateSyntax()}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {obfBusy === 'validate' ? 'Validating...' : 'Validate AST'}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={obfBusy !== null}
                onClick={() => void handleObfuscateScript()}
              >
                <Lock className="h-3.5 w-3.5" />
                {obfBusy === 'transform' ? 'Obfuscating...' : 'Obfuscate Script'}
              </Button>
              {preObfSource.trim() && isZeroLuaProtectedSource(scriptContent) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={obfBusy !== null}
                  onClick={() => {
                    setEditorTab('source');
                    toast.success('Switched to Before Obfuscation source.');
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Edit Raw Source
                </Button>
              )}
              {obfTarget === 'lua51' && preObfSource && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={obfBusy !== null}
                  onClick={() => void handleVerifyLua51()}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {obfBusy === 'verify' ? 'Verifying...' : 'Verify Lua 5.1 Diff'}
                </Button>
              )}
            </div>
          </div>

          {obfPreset === 'custom' && (
            <div className="grid gap-2 rounded-lg border border-[#23232D] bg-[#080808] p-3 sm:grid-cols-3 lg:grid-cols-4">
              {(
                [
                  ['vmVirtualize', 'VM Virtualize'],
                  ['controlFlowFlattening', 'Control Flow'],
                  ['constantArray', 'Constant Array'],
                  ['splitStrings', 'Split Strings'],
                  ['envProxy', 'Env Proxy'],
                  ['deadCode', 'Dead Code'],
                  ['numberObfuscation', 'Number Obfuscation'],
                  ['proxifyLocals', 'Proxify Locals'],
                  ['wrapInFunction', 'Wrap Function'],
                  ['identifierRenaming', 'Mangle Names'],
                  ['stringEscaping', 'String Escaping'],
                  ['minify', 'Minify'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-2 rounded px-2 py-1 text-[11px] text-[#D4D4DC] hover:bg-[#15151B] cursor-pointer"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(customTransforms[key])}
                    onChange={(e) =>
                      setCustomTransforms((prev) => ({
                        ...prev,
                        [key]: e.target.checked,
                      }))
                    }
                    className="accent-[#8B5CF6]"
                  />
                </label>
              ))}
            </div>
          )}

          {astSummary && (
            <div className="flex flex-wrap items-center gap-4 rounded-lg border border-[#34D399]/30 bg-[#34D399]/5 px-3 py-2 text-xs text-[#D4D4DC]">
              <span className="font-medium text-[#34D399]">AST Valid</span>
              <span className="font-mono tabular-nums">
                Statements: {astSummary.statementCount}
              </span>
              <span className="font-mono tabular-nums">
                Locals: {astSummary.localDeclarations}
              </span>
              <span className="font-mono tabular-nums">
                Functions: {astSummary.functionDeclarations}
              </span>
              <span className="font-mono tabular-nums">
                Types: {astSummary.typeDeclarations}
              </span>
            </div>
          )}

          {obfMetrics && (
            <div className="grid gap-3 rounded-lg border border-[#8B5CF6]/30 bg-[#8B5CF6]/5 p-3 text-xs sm:grid-cols-4">
              <div>
                <p className="text-[11px] text-[#92929D]">Payload Size</p>
                <p className="mt-0.5 font-mono font-medium text-white tabular-nums">
                  {obfMetrics.inputBytes.toLocaleString('en-US')}B &rarr;{' '}
                  {obfMetrics.outputBytes.toLocaleString('en-US')}B
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#92929D]">Build Time</p>
                <p className="mt-0.5 font-mono font-medium text-white tabular-nums">
                  {obfMetrics.durationMs} ms
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#92929D]">VM / Control Flow</p>
                <p className="mt-0.5 font-mono font-medium text-white tabular-nums">
                  {obfMetrics.vmVirtualizedChunks ?? 0} chunks ·{' '}
                  {obfMetrics.flattenedBlocks ?? 0} blocks
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#92929D]">Pooled Constants</p>
                <p className="mt-0.5 font-mono font-medium text-white tabular-nums">
                  {obfMetrics.pooledConstants ?? 0} ({obfMetrics.passesApplied.length}{' '}
                  passes)
                </p>
              </div>
            </div>
          )}

          {verifyDiff && (
            <div
              className={cn(
                'rounded-lg border p-3 text-xs space-y-1',
                verifyDiff.matched
                  ? 'border-[#34D399]/30 bg-[#34D399]/5 text-[#D4D4DC]'
                  : 'border-[#F87171]/30 bg-[#F87171]/5 text-[#F87171]'
              )}
            >
              <p className="font-medium">
                {verifyDiff.matched
                  ? 'Differential Lua 5.1 Execution Matched'
                  : 'Differential Lua 5.1 Execution Mismatch'}
              </p>
              <p className="font-mono text-[11px]">
                Original Logs: {JSON.stringify(verifyDiff.original.logs)} ·
                Obfuscated Logs: {JSON.stringify(verifyDiff.obfuscated.logs)}
              </p>
            </div>
          )}

          {obfDiagnostics.length > 0 && (
            <div className="rounded-lg border border-[#F87171]/30 bg-[#F87171]/5 p-3 space-y-1">
              <p className="text-xs font-semibold text-[#F87171]">
                ZeroLua Diagnostics ({obfDiagnostics.length})
              </p>
              {obfDiagnostics.map((d, idx) => (
                <p key={idx} className="font-mono text-[11px] text-[#F87171]">
                  {d.line ? `L${d.line}:${d.column ?? 1} ` : ''}
                  {d.code ? `[${d.code}] ` : ''}
                  {d.message}
                </p>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Hosted Roblox Script Loader */}
      <div className="min-w-0 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#23232D] bg-[#080808] p-1">
            <button
              type="button"
              onClick={() => setLoaderTab('httpget')}
              className={cn(
                'rounded-md px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap cursor-pointer',
                loaderTab === 'httpget'
                  ? 'bg-[#8B5CF6] text-white'
                  : 'text-[#92929D] hover:text-white'
              )}
            >
              2-Layer HttpGet
            </button>
            <button
              type="button"
              onClick={() => setLoaderTab('single')}
              className={cn(
                'rounded-md px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap cursor-pointer',
                loaderTab === 'single'
                  ? 'bg-[#8B5CF6] text-white'
                  : 'text-[#92929D] hover:text-white'
              )}
            >
              Direct POST
            </button>
            <button
              type="button"
              onClick={() => setLoaderTab('challenge')}
              className={cn(
                'rounded-md px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap cursor-pointer',
                loaderTab === 'challenge'
                  ? 'bg-[#8B5CF6] text-white'
                  : 'text-[#92929D] hover:text-white'
              )}
            >
              Challenge Handshake
            </button>
          </div>

          <button
            type="button"
            onClick={copySnippet}
            className="inline-flex items-center gap-1.5 text-xs text-[#92929D] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedLoader ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#34D399]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Loader</span>
              </>
            )}
          </button>
        </div>

        <pre className="w-full max-w-full overflow-x-auto rounded-lg border border-[#23232D] bg-[#080808] p-3.5 sm:p-4 text-xs leading-relaxed text-[#E4E4EB]">
          <code>{activeSnippet}</code>
        </pre>
        {loaderTab === 'httpget' && (
          <p className="mt-2.5 text-[11px] leading-relaxed text-[#92929D]">
            Layer 1 (<code className="text-[#D4D4DC]">game:HttpGet</code>) runs sealed
            with an executor anti-hook guard against <code className="text-[#D4D4DC]">print</code>/
            <code className="text-[#D4D4DC]">loadstring</code> dumpers, then executes your
            persisted obfuscated Layer 2 script.
          </p>
        )}
      </div>
    </div>
  );
}

export function ScriptsTab({
  uid,
  projects,
  scripts,
  getIdToken,
  onRefresh,
  onUnsavedGuardChange,
}: ScriptsTabProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [selectedScriptId, setSelectedScriptId] = useState<string>('');
  const [createOpen, setCreateOpen] = useState(false);

  const editorGuardRef = useRef<ScriptUnsavedGuard | null>(null);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [resolvingPrompt, setResolvingPrompt] = useState(false);

  // Create form state
  const [newName, setNewName] = useState('');
  const [newLanguage, setNewLanguage] = useState<ScriptLanguage>('luau');
  const [newVersion, setNewVersion] = useState('1.0.0');
  const [newContent, setNewContent] = useState(DEFAULT_SNIPPETS.luau);
  const [newRequireKey, setNewRequireKey] = useState(true);
  const [newAntiFetch, setNewAntiFetch] = useState(true);
  const [creating, setCreating] = useState(false);

  const createFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleEditorGuardChange = React.useCallback(
    (guard: ScriptUnsavedGuard | null) => {
      editorGuardRef.current = guard;
      onUnsavedGuardChange?.(guard);
    },
    [onUnsavedGuardChange]
  );

  const runWithScriptGuard = (next: () => void) => {
    if (editorGuardRef.current?.isDirty) {
      setPendingAction(() => next);
      return;
    }
    next();
  };

  if (projects.length === 0) {
    return (
      <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-10 text-center">
        <FileCode2 className="mx-auto h-8 w-8 text-[#8B5CF6]" />
        <h2 className="mt-4 text-lg font-semibold text-white">
          Create a project first
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-[#92929D]">
          Hosted scripts belong to a project and inherit its license keys, HWID lock
          policies, and anti-fetch shield configuration.
        </p>
      </div>
    );
  }

  const activeProject =
    projects.find((p) => p.id === selectedProjectId) || projects[0];
  const projectScripts = scripts.filter((s) => s.projectId === activeProject.id);
  const activeScript =
    projectScripts.find((s) => s.id === selectedScriptId) || projectScripts[0] || null;

  const handleLanguageChange = (lang: ScriptLanguage) => {
    setNewLanguage(lang);
    setNewContent(DEFAULT_SNIPPETS[lang]);
  };

  const handleCreateUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setNewContent(reader.result.slice(0, 750000));
        if (!newName.trim()) {
          setNewName(file.name.replace(/\.[^.]+$/, '').slice(0, 64));
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await createHostedScriptDoc(uid, activeProject.id, {
        name: newName,
        language: newLanguage,
        version: newVersion,
        scriptContent: newContent,
        requireKey: newRequireKey,
        antiFetchEnabled: newAntiFetch,
        isActive: true,
      });
      setCreateOpen(false);
      setNewName('');
      setNewVersion('1.0.0');
      setNewContent(DEFAULT_SNIPPETS[newLanguage]);
      setSelectedScriptId(created.id);
      toast.success(
        `Hosted script "${created.name}" opened in editor. Obfuscate & save when ready.`
      );
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to host script.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-white">Script Hosting Studio</h1>
          <p className="mt-1 text-xs text-[#92929D]">
            Upload scripts, edit Before/After obfuscation, persist protected output,
            and deliver via 2-Layer HttpGet or POST loaders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Select project"
            value={activeProject.id}
            onChange={(e) => {
              const nextProj = e.target.value;
              runWithScriptGuard(() => {
                setSelectedProjectId(nextProj);
                setSelectedScriptId('');
              });
            }}
            className="h-10 flex-1 sm:flex-none rounded-lg border border-[#23232D] bg-[#101014] px-3 text-sm text-white focus-visible:outline-none focus-visible:border-[#8B5CF6]"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <Button
            type="button"
            onClick={() => runWithScriptGuard(() => setCreateOpen(true))}
          >
            <Plus className="h-4 w-4" />
            Host New Script
          </Button>
        </div>
      </div>

      {projectScripts.length === 0 ? (
        <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-8 text-center sm:p-12">
          <FileCode2 className="mx-auto h-8 w-8 text-[#8B5CF6]" />
          <h2 className="mt-4 text-lg font-semibold text-white">
            No scripts hosted in {activeProject.name}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#92929D]">
            Upload or write a script payload to open the Before/After Obfuscation
            editor and generate a protected loader endpoint.
          </p>
          <Button className="mt-6" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Upload First Script
          </Button>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Hosted Script List */}
          <div className="min-w-0 grid gap-2 sm:grid-cols-2 lg:col-span-3 lg:grid-cols-1 lg:content-start">
            {projectScripts.map((scr) => {
              const selected = activeScript?.id === scr.id;
              return (
                <button
                  key={scr.id}
                  type="button"
                  onClick={() => {
                    if (scr.id === activeScript?.id) return;
                    runWithScriptGuard(() => setSelectedScriptId(scr.id));
                  }}
                  className={cn(
                    'w-full min-w-0 rounded-xl border p-3.5 sm:p-4 text-left transition-colors cursor-pointer',
                    selected
                      ? 'border-[#8B5CF6] bg-[#15151B]'
                      : 'border-[#23232D] bg-[#101014] hover:bg-[#15151B]'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-white">
                      {scr.name}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-[#A855F7]">
                      {scr.language}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#92929D]">
                    v{scr.version} · {scr.requireKey ? 'Key Gated' : 'Keyless'}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Active Editor */}
          <div className="min-w-0 lg:col-span-9">
            {activeScript && (
              <HostedScriptEditorPanel
                key={activeScript.id}
                script={activeScript}
                project={activeProject}
                getIdToken={getIdToken}
                onRefresh={onRefresh}
                onDeleted={() => setSelectedScriptId('')}
                onGuardChange={handleEditorGuardChange}
              />
            )}
          </div>
        </div>
      )}

      {/* Unsaved Changes Prompt when switching scripts/projects */}
      <Dialog
        open={Boolean(pendingAction)}
        onOpenChange={(open) => {
          if (!open && !resolvingPrompt) setPendingAction(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Unsaved Script Changes</DialogTitle>
            <DialogDescription>
              You have unsaved edits or obfuscated output in the script editor. Do you
              want to save your changes or discard them before leaving?
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:flex-wrap sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={resolvingPrompt}
              onClick={() => setPendingAction(null)}
            >
              Stay in Editor
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={resolvingPrompt}
              onClick={() => {
                editorGuardRef.current?.discard();
                const next = pendingAction;
                setPendingAction(null);
                next?.();
              }}
            >
              Discard Changes
            </Button>
            <Button
              type="button"
              disabled={resolvingPrompt}
              onClick={async () => {
                setResolvingPrompt(true);
                const ok = await editorGuardRef.current?.save();
                setResolvingPrompt(false);
                if (ok) {
                  const next = pendingAction;
                  setPendingAction(null);
                  next?.();
                }
              }}
            >
              {resolvingPrompt ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Create Hosted Script Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Host New Script</DialogTitle>
            <DialogDescription>
              Upload a local file or paste source code for {activeProject.name}.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-[#92929D]">
                  Script Name
                </label>
                <Input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Aimbot Core"
                  maxLength={64}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#92929D]">
                  Language
                </label>
                <select
                  value={newLanguage}
                  onChange={(e) =>
                    handleLanguageChange(e.target.value as ScriptLanguage)
                  }
                  className="flex h-10 w-full rounded-lg border border-[#23232D] bg-[#101014] px-3 text-sm text-white"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#92929D]">
                  Version
                </label>
                <Input
                  required
                  value={newVersion}
                  onChange={(e) => setNewVersion(e.target.value)}
                  placeholder="1.0.0"
                  maxLength={32}
                />
              </div>
            </div>

            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[#92929D]">
                Script Source
              </label>
              <div>
                <input
                  ref={createFileInputRef}
                  type="file"
                  accept=".lua,.luau,.txt"
                  className="hidden"
                  onChange={handleCreateUpload}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => createFileInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" />
                  Import File
                </Button>
              </div>
            </div>

            <Textarea
              required
              rows={8}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              className="font-mono text-xs"
            />

            <div className="grid gap-3 rounded-lg border border-[#23232D] bg-[#101014] p-3 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-white">Require License Key</span>
                <Switch checked={newRequireKey} onCheckedChange={setNewRequireKey} className="shrink-0" />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-white">Enable Anti-Fetch Shield</span>
                <Switch checked={newAntiFetch} onCheckedChange={setNewAntiFetch} className="shrink-0" />
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? 'Hosting...' : 'Host Script'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
