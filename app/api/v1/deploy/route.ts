import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  blockedDirectGetResponse,
  enforceV1ApiShield,
  extractV1ClientIp,
} from '@/lib/api-shield';
import { evaluateCiDeployPush } from '@/lib/verification-engine';

const deploySchema = z.object({
  projectId: z.string().min(1).max(128),
  version: z.string().min(1).max(32),
  scriptContent: z.string().min(1).max(750000),
  changelog: z.string().max(240).optional(),
  deployToken: z.string().min(8).max(128).optional(),
});

export async function GET() {
  return blockedDirectGetResponse('/api/v1/deploy');
}

export async function POST(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'deploy',
    limitPerMinute: 30,
  });
  if (blocked) return blocked;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, errorCode: 'ZA_BAD_REQUEST', message: 'Invalid JSON body.' },
      { status: 400 }
    );
  }

  const parsed = deploySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_BAD_REQUEST',
        message: 'Invalid CI/CD deploy request parameters.',
      },
      { status: 400 }
    );
  }

  const authHeader = req.headers.get('authorization') || '';
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const deployToken = (bearerMatch?.[1] || parsed.data.deployToken || '').trim();

  if (!deployToken) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_INVALID_DEPLOY_TOKEN',
        message: 'Missing Bearer za_deploy_... credential.',
      },
      { status: 401 }
    );
  }

  const clientIp = extractV1ClientIp(req);

  const result = evaluateCiDeployPush({
    deployToken,
    projectId: parsed.data.projectId,
    version: parsed.data.version,
    scriptContent: parsed.data.scriptContent,
    changelog: parsed.data.changelog || '',
    clientIp,
  });

  return NextResponse.json(
    {
      ok: result.ok,
      errorCode: result.errorCode,
      message: result.message,
      release: result.release
        ? {
            id: result.release.id,
            version: result.release.version,
            checksumSha256: result.release.checksumSha256,
            deploySource: result.release.deploySource,
          }
        : null,
    },
    { status: result.httpStatus }
  );
}
