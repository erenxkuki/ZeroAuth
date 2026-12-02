import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  blockedDirectGetResponse,
  enforceV1ApiShield,
} from '@/lib/api-shield';
import { verifyFirebaseBearerToken } from '@/lib/firebase-token';
import { persistSnapshotToNeon } from '@/lib/neon-store';
import { persistSnapshotToSupabase } from '@/lib/supabase-rest';
import { syncOwnerSnapshot } from '@/lib/verification-engine';

const syncSchema = z.object({
  projects: z.array(
    z.object({
      id: z.string().min(1).max(128),
      ownerId: z.string().min(1).max(128),
      name: z.string().min(1).max(64),
      slug: z.string().min(1).max(64),
      apiKeyPrefix: z.string().min(4).max(24),
      apiKeyHash: z.string().length(64),
      hwidLockEnabled: z.boolean(),
      maxDevicesPerKey: z.number().int().min(1).max(25),
      hwidResetCooldownHours: z.number().int().min(0).max(720),
      isActive: z.boolean(),
      antiFetchEnabled: z.boolean().optional(),
      blockBrowserFetchers: z.boolean().optional(),
      blockProxyRelays: z.boolean().optional(),
      requireChallengeHandshake: z.boolean().optional(),
      autoQuarantineThreshold: z.number().int().min(0).max(100).optional(),
      deployTokenPrefix: z.string().max(24).optional(),
      deployTokenHash: z.string().max(64).optional(),
      allowedDeployIps: z.array(z.string().max(64)).max(20).optional(),
      blockedIpHashes: z.array(z.string().max(128)).max(50).optional(),
      runtimeVars: z.record(z.string(), z.string().max(500)).optional(),
      keySystemConfig: z
        .object({
          mode: z.enum(['checkpoints', 'paid_only', 'keyless']),
          checkpointCount: z.number().int().min(1).max(4),
          provider: z.enum([
            'turnstile',
            'lootlabs',
            'linkvertise',
            'workink',
            'chained',
            'custom',
          ]),
          providerChain: z
            .array(
              z.enum([
                'turnstile',
                'lootlabs',
                'linkvertise',
                'workink',
                'chained',
                'custom',
              ])
            )
            .max(4)
            .optional(),
          checkpointUrl: z.string().max(240),
          linkvertiseUserId: z.string().max(32).optional(),
          linkvertiseAntiBypassToken: z.string().max(180).optional(),
          lootlabsApiToken: z.string().max(180).optional(),
          workinkApiKey: z.string().max(180).optional(),
          antiBypassWebhookUrl: z.string().max(240).optional(),
          lootlabsTasks: z.number().int().min(1).max(5).optional(),
          lootlabsTheme: z.number().int().min(1).max(5).optional(),
          keyDurationHours: z.number().int().min(1).max(720),
          antiBypassSeconds: z.number().int().min(3).max(120),
          requireTurnstile: z.boolean(),
          strictReferrerCheck: z.boolean().optional(),
          oneKeyPerClickId: z.boolean().optional(),
        })
        .optional(),
      robloxGuiConfig: z
        .object({
          mode: z.enum(['builtin_ui', 'keyless_silent']),
          hubTitle: z.string().max(48),
          subtitle: z.string().max(80),
          accentColor: z.string().max(16),
          discordInvite: z.string().max(120),
          scriptId: z.string().max(64),
        })
        .optional(),
      discordBotConfig: z
        .object({
          guildId: z.string().max(24),
          ownerDiscordUserId: z.string().max(24),
          buyerRoleId: z.string().max(24).optional(),
          panelChannelId: z.string().max(24).optional(),
          allowMemberSelfService: z.boolean(),
        })
        .optional(),
    })
  ),
  keys: z.array(
    z.object({
      id: z.string().min(1).max(128),
      projectId: z.string().min(1).max(128),
      ownerId: z.string().min(1).max(128),
      keyCode: z.string().min(4).max(64),
      type: z.enum(['permanent', 'timed', 'subscription']),
      status: z.enum(['active', 'revoked', 'expired']),
      durationDays: z.number().int().min(0).max(3650),
      expiresAt: z.string().max(40),
      redeemedAt: z.string().max(40),
      maxDevices: z.number().int().min(1).max(25),
    })
  ),
  hwids: z.array(
    z.object({
      id: z.string().min(1).max(128),
      projectId: z.string().min(1).max(128),
      keyId: z.string().min(1).max(128),
      hwidHash: z.string().min(16).max(128),
      deviceLabel: z.string().min(1).max(80),
      osInfo: z.string().max(80),
      status: z.enum(['bound', 'reset']),
    })
  ),
  releases: z
    .array(
      z.object({
        id: z.string().min(1).max(128),
        projectId: z.string().min(1).max(128),
        ownerId: z.string().min(1).max(128),
        version: z.string().min(1).max(32),
        changelog: z.string().max(240),
        scriptContent: z.string().min(1).max(750000),
        checksumSha256: z.string().length(64),
        isActive: z.boolean(),
        deploySource: z.enum(['console', 'ci_action']),
      })
    )
    .optional(),
  scripts: z
    .array(
      z.object({
        id: z.string().min(1).max(128),
        projectId: z.string().min(1).max(128),
        ownerId: z.string().min(1).max(128),
        name: z.string().min(1).max(64),
        slug: z.string().min(1).max(64),
        language: z.enum(['lua', 'luau', 'typescript', 'javascript', 'python']),
        version: z.string().min(1).max(32),
        scriptContent: z.string().min(1).max(750000),
        checksumSha256: z.string().length(64),
        requireKey: z.boolean(),
        antiFetchEnabled: z.boolean(),
        isActive: z.boolean(),
      })
    )
    .optional(),
});

export async function GET() {
  return blockedDirectGetResponse('/api/v1/sync');
}

export async function POST(req: NextRequest) {
  const blocked = await enforceV1ApiShield(req, {
    bucket: 'sync',
    limitPerMinute: 60,
    allowSameOriginBrowser: true,
    allowSandboxBearerBypass: true,
  });
  if (blocked) return blocked;

  const caller = await verifyFirebaseBearerToken(req.headers.get('authorization'));
  if (!caller) {
    return NextResponse.json(
      { error: 'Unauthorized: Valid Firebase Bearer token required.' },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = syncSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid sync payload schema.' },
      { status: 400 }
    );
  }

  const ownedProjectIds = new Set(
    parsed.data.projects.filter((p) => p.ownerId === caller.uid).map((p) => p.id)
  );

  const safeProjects = parsed.data.projects.filter((p) => p.ownerId === caller.uid);
  const safeKeys = parsed.data.keys.filter(
    (k) => k.ownerId === caller.uid && ownedProjectIds.has(k.projectId)
  );
  const safeHwids = parsed.data.hwids.filter((h) => ownedProjectIds.has(h.projectId));
  const safeReleases = (parsed.data.releases || []).filter(
    (r) => r.ownerId === caller.uid && ownedProjectIds.has(r.projectId)
  );
  const safeScripts = (parsed.data.scripts || []).filter(
    (s) => s.ownerId === caller.uid && ownedProjectIds.has(s.projectId)
  );

  const summary = syncOwnerSnapshot(
    caller.uid,
    safeProjects,
    safeKeys,
    safeHwids,
    safeReleases,
    safeScripts
  );

  const [neonResult, supabaseResult] = await Promise.all([
    persistSnapshotToNeon(
      safeProjects,
      safeKeys,
      safeHwids,
      safeReleases,
      safeScripts
    ),
    persistSnapshotToSupabase(
      safeProjects,
      safeKeys,
      safeHwids,
      safeReleases,
      safeScripts
    ),
  ]);

  return NextResponse.json({
    ok: true,
    ...summary,
    neonPersisted: neonResult.persisted,
    neonTxid: neonResult.txid ?? null,
    supabasePersisted: supabaseResult.persisted,
  });
}
