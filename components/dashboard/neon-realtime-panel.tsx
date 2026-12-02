'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  Activity,
  AlertCircle,
  Database,
  Radio,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { createRealtimeClient, type RealtimeClient, type SealedLiveQuery } from '@neon/realtime/client';
import { RealtimeProvider, useLiveQuery } from '@neon/realtime-react';
import { Button } from '@/components/ui/button';
import type { ZeroAuthVerificationLogRow } from '@/lib/db/schema';
import { parseJsonSafely } from '@/lib/http';
import type { ProjectRecord } from '@/lib/plans';
import { cn } from '@/lib/utils';

interface NeonRealtimePanelProps {
  projects: ProjectRecord[];
  isAdmin: boolean;
  getIdToken: () => Promise<string | null>;
}

const emptySubscribe = () => () => {};

function LocalTimestamp({ value }: { value: Date | string }) {
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  if (!hydrated) {
    return <span className="font-mono text-[11px] text-[#636370]">—</span>;
  }

  const parsed = value instanceof Date ? value : new Date(value);
  return (
    <time
      dateTime={Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString()}
      className="font-mono text-[11px] text-[#92929D] tabular-nums"
    >
      {Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleTimeString('en-US')}
    </time>
  );
}

function LiveVerificationLogFeed({
  sealedQuery,
  initialRows,
  refreshQuery,
}: {
  sealedQuery: SealedLiveQuery<ZeroAuthVerificationLogRow>;
  initialRows: ZeroAuthVerificationLogRow[];
  refreshQuery: () => Promise<SealedLiveQuery<ZeroAuthVerificationLogRow>>;
}) {
  const { data, status, error } = useLiveQuery(sealedQuery, {
    refreshQuery,
    initialData: initialRows,
  });

  const rows = data ?? initialRows;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              'h-2 w-2 rounded-full',
              status === 'live'
                ? 'bg-[#34D399]'
                : status === 'error'
                  ? 'bg-[#F87171]'
                  : 'bg-[#FBBF24]'
            )}
          />
          <span className="font-mono uppercase text-[#D4D4DC]">
            Stream: {status}
          </span>
        </div>
        <span className="font-mono text-[11px] text-[#92929D] tabular-nums">
          {rows.length} recent verification event{rows.length === 1 ? '' : 's'}
        </span>
      </div>

      {status === 'error' && error && (
        <div className="flex items-center gap-2 rounded-lg border border-[#F87171]/30 bg-[#F87171]/10 px-3 py-2 text-xs text-[#F87171]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{error.message}</span>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="rounded-lg border border-[#23232D] bg-[#080808] px-4 py-6 text-center text-xs text-[#92929D]">
          Subscribed to Neon Realtime. New license verification events for this project
          will stream here automatically.
        </div>
      ) : (
        <div className="w-full overflow-x-auto rounded-lg border border-[#23232D] bg-[#080808]">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#23232D] text-[#92929D] whitespace-nowrap">
                <th className="px-4 py-2.5 font-medium">Outcome</th>
                <th className="px-4 py-2.5 font-medium">Code</th>
                <th className="px-4 py-2.5 font-medium">Latency</th>
                <th className="px-4 py-2.5 font-medium text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#23232D]">
              {rows.slice(0, 12).map((row) => (
                <tr key={row.id} className="whitespace-nowrap hover:bg-[#15151B]">
                  <td className="px-4 py-2">
                    <span
                      className={cn(
                        'font-mono text-[11px] font-semibold uppercase',
                        row.outcome === 'success'
                          ? 'text-[#34D399]'
                          : 'text-[#F87171]'
                      )}
                    >
                      {row.outcome}
                    </span>
                  </td>
                  <td className="px-4 py-2 font-mono text-[11px] text-[#E4E4EB]">
                    {row.errorCode}
                  </td>
                  <td className="px-4 py-2 font-mono text-[11px] text-[#92929D] tabular-nums">
                    {row.latencyMs} ms
                  </td>
                  <td className="px-4 py-2 text-right">
                    <LocalTimestamp value={row.createdAt} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function NeonRealtimePanel({
  projects,
  isAdmin,
  getIdToken,
}: NeonRealtimePanelProps) {
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || projects[0] || null,
    [projects, selectedProjectId]
  );

  const [sealState, setSealState] = useState<{
    projectId: string;
    realtimeUrl: string;
    sealedQuery: SealedLiveQuery<ZeroAuthVerificationLogRow>;
    initialRows: ZeroAuthVerificationLogRow[];
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>(
    'Select a project to connect Neon Realtime live verification logs.'
  );
  const [loadingStream, setLoadingStream] = useState(false);

  const [aiBusy, setAiBusy] = useState(false);
  const [aiReport, setAiReport] = useState<{ model: string; summary: string } | null>(
    null
  );

  const fetchSealedForProject = useCallback(
    async (projectId: string) => {
      const token = await getIdToken();
      if (!token) {
        throw new Error('Sign in required to seal Neon Realtime queries.');
      }

      const res = await fetch('/api/v1/integrations/neon/realtime', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ projectId }),
      });

      const data = await parseJsonSafely<{
        ok?: boolean;
        realtimeUrl?: string;
        sealedQuery?: SealedLiveQuery<ZeroAuthVerificationLogRow>;
        initialRows?: ZeroAuthVerificationLogRow[];
        message?: string;
      }>(res);

      if (!res.ok || !data?.ok || !data.sealedQuery || !data.realtimeUrl) {
        throw new Error(
          data?.message || 'Neon Realtime is not active for this project yet.'
        );
      }

      return {
        realtimeUrl: data.realtimeUrl,
        sealedQuery: data.sealedQuery,
        initialRows: data.initialRows || [],
      };
    },
    [getIdToken]
  );

  const connectProjectStream = useCallback(async () => {
    if (!activeProject) return;
    setLoadingStream(true);
    try {
      const result = await fetchSealedForProject(activeProject.id);
      setSealState({
        projectId: activeProject.id,
        ...result,
      });
      setStatusMessage('');
    } catch (err) {
      setSealState(null);
      setStatusMessage(
        err instanceof Error ? err.message : 'Unable to initialize Neon Realtime.'
      );
    } finally {
      setLoadingStream(false);
    }
  }, [activeProject, fetchSealedForProject]);

  useEffect(() => {
    if (!activeProject) return;
    let cancelled = false;

    fetchSealedForProject(activeProject.id)
      .then((result) => {
        if (!cancelled) {
          setSealState({
            projectId: activeProject.id,
            ...result,
          });
          setStatusMessage('');
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setSealState(null);
          setStatusMessage(
            err instanceof Error ? err.message : 'Neon Realtime waiting for project sync.'
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeProject, fetchSealedForProject]);

  const realtimeUrl = sealState?.realtimeUrl ?? null;

  const realtimeClient: RealtimeClient | null = useMemo(() => {
    if (typeof window === 'undefined' || !realtimeUrl) return null;
    return createRealtimeClient({
      url: realtimeUrl,
      logLevel: 'warn',
    });
  }, [realtimeUrl]);

  useEffect(() => {
    return () => {
      realtimeClient?.close();
    };
  }, [realtimeClient]);

  const refreshSealedQuery = useCallback(async () => {
    if (!activeProject) {
      throw new Error('No active project selected.');
    }
    const result = await fetchSealedForProject(activeProject.id);
    return result.sealedQuery;
  }, [activeProject, fetchSealedForProject]);

  const handleAnalyzeWithAi = async () => {
    if (!activeProject) return;
    const token = await getIdToken();
    if (!token) {
      toast.error('Sign in required.');
      return;
    }

    setAiBusy(true);
    try {
      const res = await fetch('/api/v1/integrations/neon', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'ai_analyze',
          projectId: activeProject.id,
          projectName: activeProject.name,
        }),
      });
      const data = await parseJsonSafely<{
        ok?: boolean;
        model?: string;
        summary?: string;
        message?: string;
      }>(res);
      if (!res.ok || !data?.ok || !data.summary) {
        toast.error(data?.message || 'Neon AI Gateway analysis unavailable.');
        return;
      }
      setAiReport({
        model: data.model || 'gemini-3-5-flash',
        summary: data.summary,
      });
      toast.success('Neon AI Gateway telemetry summary generated.');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to run Neon AI analysis.'
      );
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-[#23232D] bg-[#15151B]">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#23232D] px-4 py-4 sm:px-6">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#10B981]/15 text-[#34D399] shrink-0">
            <Database className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-white">
              Neon Realtime &amp; Postgres Verification Stream
            </h2>
            <p className="mt-0.5 text-xs text-[#92929D]">
              Live WebSocket stream of{' '}
              <code className="font-mono text-[#A855F7]">
                zeroauth_verification_logs
              </code>{' '}
              via sealed Drizzle queries.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {projects.length > 0 && (
            <select
              aria-label="Select project for Neon Realtime stream"
              value={activeProject?.id || ''}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="h-9 flex-1 sm:flex-none rounded-lg border border-[#23232D] bg-[#101014] px-3 text-xs text-white focus-visible:outline-none focus-visible:border-[#8B5CF6]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!activeProject || loadingStream}
            onClick={() => void connectProjectStream()}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loadingStream && 'animate-spin')} />
            <span>{loadingStream ? 'Sealing...' : 'Reconnect Stream'}</span>
          </Button>

          {isAdmin && (
            <Button
              type="button"
              size="sm"
              disabled={!activeProject || aiBusy}
              onClick={() => void handleAnalyzeWithAi()}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{aiBusy ? 'Analyzing...' : 'AI Telemetry Summary'}</span>
            </Button>
          )}
        </div>
      </div>

      <div className="p-4 sm:p-6 space-y-4">
        {!activeProject ? (
          <div className="py-6 text-center text-xs text-[#92929D]">
            Create a project to inspect live Neon Postgres verification events.
          </div>
        ) : sealState &&
          sealState.projectId === activeProject.id &&
          realtimeClient ? (
          <RealtimeProvider client={realtimeClient}>
            <LiveVerificationLogFeed
              key={activeProject.id}
              sealedQuery={sealState.sealedQuery}
              initialRows={sealState.initialRows}
              refreshQuery={refreshSealedQuery}
            />
          </RealtimeProvider>
        ) : (
          <div className="flex items-center gap-3 rounded-lg border border-[#23232D] bg-[#101014] px-4 py-4 text-xs text-[#92929D]">
            <Radio className="h-4 w-4 shrink-0 text-[#8B5CF6]" />
            <span>{statusMessage || 'Connecting to Neon Realtime...'}</span>
          </div>
        )}

        {aiReport && (
          <div className="rounded-lg border border-[#8B5CF6]/30 bg-[#8B5CF6]/10 p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                <Activity className="h-3.5 w-3.5 text-[#A855F7]" />
                Neon AI Gateway Security Assessment
              </span>
              <span className="font-mono text-[11px] text-[#A855F7]">
                {aiReport.model}
              </span>
            </div>
            <p className="mt-2 whitespace-pre-wrap leading-relaxed text-[#E4E4EB]">
              {aiReport.summary}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
