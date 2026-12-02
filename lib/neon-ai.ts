import { createNeon, type NeonProvider } from '@neon/ai-sdk-provider';
import { generateText } from 'ai';

export interface NeonAiGatewayProbeResult {
  ok: boolean;
  configured: boolean;
  baseUrl: string;
  totalModels: number;
  enabledModels: number;
  message: string;
}

export interface NeonAiAnalysisResult {
  ok: boolean;
  model: string;
  summary: string;
  message?: string;
}

function resolveAiGatewayEnv() {
  const baseUrl = (process.env.NEON_AI_GATEWAY_BASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const apiKey = (process.env.NEON_AI_GATEWAY_TOKEN || '').trim();
  return { baseUrl, apiKey };
}

export function isNeonAiConfigured(): boolean {
  const { baseUrl, apiKey } = resolveAiGatewayEnv();
  return Boolean(baseUrl && apiKey);
}

export function getNeonAiProvider(): NeonProvider | null {
  const { baseUrl, apiKey } = resolveAiGatewayEnv();
  if (!baseUrl || !apiKey) return null;
  return createNeon({
    baseURL: baseUrl,
    apiKey,
  });
}

export async function probeNeonAiGateway(): Promise<NeonAiGatewayProbeResult> {
  const { baseUrl, apiKey } = resolveAiGatewayEnv();
  if (!baseUrl || !apiKey) {
    return {
      ok: false,
      configured: false,
      baseUrl,
      totalModels: 0,
      enabledModels: 0,
      message:
        'NEON_AI_GATEWAY_BASE_URL and NEON_AI_GATEWAY_TOKEN are not configured in runtime env yet.',
    };
  }

  try {
    const res = await fetch(`${baseUrl}/v1/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(4500),
      cache: 'no-store',
    });

    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        baseUrl,
        totalModels: 0,
        enabledModels: 0,
        message: `Neon AI Gateway returned HTTP ${res.status}.`,
      };
    }

    const payload = (await res.json()) as {
      data?: Array<{ id?: string; enabled?: boolean; active?: boolean }>;
    };
    const models = Array.isArray(payload.data) ? payload.data : [];
    const totalModels = models.length;
    const enabledModels = models.filter(
      (m) => m.enabled !== false && m.active !== false
    ).length;

    return {
      ok: true,
      configured: true,
      baseUrl,
      totalModels,
      enabledModels,
      message: `Neon AI Gateway reachable (${enabledModels}/${totalModels} models active).`,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      baseUrl,
      totalModels: 0,
      enabledModels: 0,
      message:
        err instanceof Error
          ? err.message
          : 'Failed to reach Neon AI Gateway /v1/models.',
    };
  }
}

export async function analyzeTelemetryWithNeonAi(input: {
  projectName: string;
  logsSummary: string;
}): Promise<NeonAiAnalysisResult> {
  const provider = getNeonAiProvider();
  const modelId = 'gemini-3-5-flash';
  if (!provider) {
    return {
      ok: false,
      model: modelId,
      summary: '',
      message:
        'Neon AI Gateway is not configured (set NEON_AI_GATEWAY_BASE_URL and NEON_AI_GATEWAY_TOKEN).',
    };
  }

  try {
    const result = await generateText({
      model: provider(modelId),
      system:
        'You are a concise security telemetry analyst for a Roblox Luau script licensing gateway. Summarize anomalies, error patterns, and recommended shield adjustments in 3 short bullet points.',
      prompt: `Project: ${input.projectName}\nRecent verification telemetry:\n${input.logsSummary}`,
      maxOutputTokens: 280,
    });

    return {
      ok: true,
      model: modelId,
      summary: result.text.trim(),
    };
  } catch (err) {
    return {
      ok: false,
      model: modelId,
      summary: '',
      message:
        err instanceof Error
          ? err.message
          : 'Neon AI Gateway telemetry analysis failed.',
    };
  }
}
