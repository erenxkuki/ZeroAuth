import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceV1ApiShield } from '@/lib/api-shield';
import { verifyFirebaseBearerToken } from '@/lib/firebase-token';
import { ZeroLuaApiError, zeroluaClient } from '@/lib/zerolua-client';

const customTransformsSchema = z
  .object({
    vmVirtualize: z.boolean().optional(),
    controlFlowFlattening: z.boolean().optional(),
    constantArray: z.boolean().optional(),
    splitStrings: z.boolean().optional(),
    envProxy: z.boolean().optional(),
    deadCode: z.boolean().optional(),
    numberObfuscation: z.boolean().optional(),
    proxifyLocals: z.boolean().optional(),
    wrapInFunction: z.boolean().optional(),
    identifierRenaming: z.boolean().optional(),
    stringEscaping: z.boolean().optional(),
    minify: z.boolean().optional(),
    formatting: z.boolean().optional(),
    constantFolding: z.boolean().optional(),
  })
  .optional();

const obfuscateRequestSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('validate'),
    source: z.string().min(1).max(250_000),
    target: z.enum(['lua51', 'luau']).default('luau'),
    strict: z.boolean().default(true),
  }),
  z.object({
    action: z.literal('transform'),
    source: z.string().min(1).max(250_000),
    target: z.enum(['lua51', 'luau']).default('luau'),
    preset: z
      .enum([
        'none',
        'basic',
        'balanced',
        'strong',
        'zartha',
        'fusion',
        'custom',
        'ZL',
      ])
      .default('ZL'),
    transforms: customTransformsSchema,
    renaming: z
      .object({
        style: z.enum(['mangled', 'compact']),
      })
      .optional(),
  }),
  z.object({
    action: z.literal('verify_lua51'),
    source: z.string().min(1).max(500_000),
    obfuscatedSource: z.string().min(1).max(500_000),
  }),
]);

export async function GET(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'obfuscate-get',
    limitPerMinute: 60,
    allowSameOriginBrowser: true,
    allowSandboxBearerBypass: true,
  });
  if (blocked) return blocked;

  const caller = await verifyFirebaseBearerToken(req.headers.get('authorization'));
  if (!caller) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_UNAUTHORIZED',
        message: 'Sign in required to inspect ZeroLua obfuscation capabilities.',
      },
      { status: 401 }
    );
  }

  try {
    const [status, presets] = await Promise.all([
      zeroluaClient.getStatus(),
      zeroluaClient.getPresets().catch(() => ({ ok: false, presets: {} })),
    ]);

    return NextResponse.json(
      {
        ok: true,
        status,
        presets: presets.presets ?? {},
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    if (err instanceof ZeroLuaApiError) {
      return NextResponse.json(
        {
          ok: false,
          errorCode: err.code,
          message: err.message,
          diagnostics: err.diagnostics,
        },
        { status: err.status }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZEROLUA_UNAVAILABLE',
        message: 'Unable to reach ZeroLua engine.',
      },
      { status: 503 }
    );
  }
}

export async function POST(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'obfuscate-post',
    limitPerMinute: 60,
    allowSameOriginBrowser: true,
    allowSandboxBearerBypass: true,
  });
  if (blocked) return blocked;

  const caller = await verifyFirebaseBearerToken(req.headers.get('authorization'));
  if (!caller) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZA_UNAUTHORIZED',
        message: 'Sign in required to invoke ZeroLua obfuscation.',
      },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, errorCode: 'ZA_BAD_REQUEST', message: 'Invalid JSON body.' },
      { status: 400 }
    );
  }

  const parsed = obfuscateRequestSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const isTooLarge =
      issue?.code === 'too_big' && issue.path.includes('source');
    return NextResponse.json(
      {
        ok: false,
        errorCode: isTooLarge ? 'ZEROLUA_PAYLOAD_TOO_LARGE' : 'ZA_BAD_REQUEST',
        message: issue?.message || 'Invalid obfuscation request payload.',
      },
      { status: isTooLarge ? 413 : 400 }
    );
  }

  try {
    const data = parsed.data;
    if (data.action === 'validate') {
      const result = await zeroluaClient.validateScript(
        data.source,
        data.target,
        data.strict
      );
      return NextResponse.json(result, { status: 200 });
    }

    if (data.action === 'verify_lua51') {
      const result = await zeroluaClient.verifyLua51Execution(
        data.source,
        data.obfuscatedSource
      );
      return NextResponse.json({ ok: true, ...result }, { status: 200 });
    }

    const result = await zeroluaClient.obfuscateScript(data.source, {
      target: data.target,
      preset: data.preset,
      transforms: data.transforms,
      renaming: data.renaming,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof ZeroLuaApiError) {
      return NextResponse.json(
        {
          ok: false,
          errorCode: err.code,
          message: err.message,
          diagnostics: err.diagnostics,
        },
        { status: err.status }
      );
    }

    return NextResponse.json(
      {
        ok: false,
        errorCode: 'ZEROLUA_UNAVAILABLE',
        message:
          err instanceof Error
            ? err.message
            : 'Unexpected error communicating with ZeroLua.',
      },
      { status: 500 }
    );
  }
}
