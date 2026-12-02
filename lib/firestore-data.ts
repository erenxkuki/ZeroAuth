import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { OperationType, handleFirestoreError } from '@/lib/firestore-errors';
import {
  generateDeployToken,
  generateDocId,
  generateLicenseKeyCode,
  generateProjectApiKey,
  maskKeyCode,
  sha256Hex,
  slugifyProjectName,
} from '@/lib/crypto';
import {
  FIELD_LIMITS,
  type DiscordBotProjectConfig,
  type HostedScriptRecord,
  type HwidBindingRecord,
  type IncidentSeverity,
  type IncidentStatus,
  type KeyStatus,
  type KeySystemConfig,
  type KeyType,
  type LicenseKeyRecord,
  type LogOutcome,
  type ProjectRecord,
  type RequestLogRecord,
  type RobloxGuiConfig,
  type ScriptLanguage,
  type ScriptReleaseRecord,
  type SecurityEventRecord,
  type SecurityEventType,
  type ServiceComponentId,
  type ServiceIncidentRecord,
} from '@/lib/plans';

export interface WorkspaceSnapshot {
  projects: ProjectRecord[];
  keys: LicenseKeyRecord[];
  hwids: HwidBindingRecord[];
  logs: RequestLogRecord[];
  releases: ScriptReleaseRecord[];
  scripts: HostedScriptRecord[];
  securityEvents: SecurityEventRecord[];
}

export async function fetchOwnerWorkspace(uid: string): Promise<WorkspaceSnapshot> {
  const projectsQuery = query(
    collection(db, 'projects'),
    where('ownerId', '==', uid)
  );

  let projectSnaps;
  try {
    projectSnaps = await getDocs(projectsQuery);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'projects');
  }

  const projects: ProjectRecord[] = projectSnaps.docs.map((d) => ({
    ...(d.data() as Omit<ProjectRecord, 'id'>),
    id: d.id,
  }));

  const keys: LicenseKeyRecord[] = [];
  const hwids: HwidBindingRecord[] = [];
  const logs: RequestLogRecord[] = [];
  const releases: ScriptReleaseRecord[] = [];
  const scripts: HostedScriptRecord[] = [];
  const securityEvents: SecurityEventRecord[] = [];

  await Promise.all(
    projects.map(async (proj) => {
      const keysPath = `projects/${proj.id}/keys`;
      const hwidsPath = `projects/${proj.id}/hwids`;
      const logsPath = `projects/${proj.id}/logs`;
      const releasesPath = `projects/${proj.id}/releases`;
      const scriptsPath = `projects/${proj.id}/scripts`;
      const eventsPath = `projects/${proj.id}/security_events`;

      try {
        const keySnaps = await getDocs(
          query(collection(db, keysPath), where('ownerId', '==', uid))
        );
        for (const d of keySnaps.docs) {
          keys.push({ ...(d.data() as Omit<LicenseKeyRecord, 'id'>), id: d.id });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, keysPath);
      }

      try {
        const hwidSnaps = await getDocs(
          query(collection(db, hwidsPath), where('ownerId', '==', uid))
        );
        for (const d of hwidSnaps.docs) {
          hwids.push({ ...(d.data() as Omit<HwidBindingRecord, 'id'>), id: d.id });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, hwidsPath);
      }

      try {
        const logSnaps = await getDocs(
          query(
            collection(db, logsPath),
            where('ownerId', '==', uid),
            orderBy('createdAt', 'desc')
          )
        );
        for (const d of logSnaps.docs) {
          logs.push({ ...(d.data() as Omit<RequestLogRecord, 'id'>), id: d.id });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, logsPath);
      }

      try {
        const releaseSnaps = await getDocs(
          query(
            collection(db, releasesPath),
            where('ownerId', '==', uid),
            orderBy('createdAt', 'desc')
          )
        );
        for (const d of releaseSnaps.docs) {
          releases.push({
            ...(d.data() as Omit<ScriptReleaseRecord, 'id'>),
            id: d.id,
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, releasesPath);
      }

      try {
        const scriptSnaps = await getDocs(
          query(
            collection(db, scriptsPath),
            where('ownerId', '==', uid),
            orderBy('createdAt', 'desc')
          )
        );
        for (const d of scriptSnaps.docs) {
          scripts.push({
            ...(d.data() as Omit<HostedScriptRecord, 'id'>),
            id: d.id,
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, scriptsPath);
      }

      try {
        const eventSnaps = await getDocs(
          query(
            collection(db, eventsPath),
            where('ownerId', '==', uid),
            orderBy('createdAt', 'desc')
          )
        );
        for (const d of eventSnaps.docs) {
          securityEvents.push({
            ...(d.data() as Omit<SecurityEventRecord, 'id'>),
            id: d.id,
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, eventsPath);
      }
    })
  );

  return { projects, keys, hwids, logs, releases, scripts, securityEvents };
}

export async function createProjectDoc(
  uid: string,
  input: {
    name: string;
    description: string;
    hwidLockEnabled: boolean;
    maxDevicesPerKey: number;
    hwidResetCooldownHours: number;
  }
): Promise<{ project: ProjectRecord; rawApiKey: string }> {
  const cleanName = input.name.trim().slice(0, FIELD_LIMITS.projectName.max);
  if (cleanName.length < FIELD_LIMITS.projectName.min) {
    throw new Error('Project name must be at least 2 characters.');
  }

  const projectId = generateDocId('proj');
  const slug = slugifyProjectName(cleanName);
  const { rawKey, prefix } = generateProjectApiKey();
  const apiKeyHash = await sha256Hex(rawKey);

  const projectDoc: Omit<ProjectRecord, 'id'> = {
    ownerId: uid,
    name: cleanName,
    slug,
    description: input.description.trim().slice(0, FIELD_LIMITS.projectDescription.max),
    hwidLockEnabled: Boolean(input.hwidLockEnabled),
    maxDevicesPerKey: Math.max(
      FIELD_LIMITS.maxDevices.min,
      Math.min(FIELD_LIMITS.maxDevices.max, Math.round(input.maxDevicesPerKey))
    ),
    hwidResetCooldownHours: Math.max(
      FIELD_LIMITS.resetCooldownHours.min,
      Math.min(
        FIELD_LIMITS.resetCooldownHours.max,
        Math.round(input.hwidResetCooldownHours)
      )
    ),
    apiKeyPrefix: prefix,
    apiKeyHash,
    isActive: true,
    totalKeys: 0,
    totalRequests: 0,
    antiFetchEnabled: true,
    blockBrowserFetchers: true,
    blockProxyRelays: true,
    requireChallengeHandshake: false,
    autoQuarantineThreshold: 5,
    deployTokenPrefix: '',
    deployTokenHash: '',
    allowedDeployIps: [],
    blockedIpHashes: [],
    runtimeVars: {},
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const path = `projects/${projectId}`;
  try {
    await setDoc(doc(db, 'projects', projectId), projectDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    project: { ...projectDoc, id: projectId },
    rawApiKey: rawKey,
  };
}

export async function updateProjectSettingsDoc(
  projectId: string,
  input: {
    name: string;
    slug: string;
    description: string;
    hwidLockEnabled: boolean;
    maxDevicesPerKey: number;
    hwidResetCooldownHours: number;
    isActive: boolean;
  }
): Promise<void> {
  const path = `projects/${projectId}`;
  const cleanName = input.name.trim().slice(0, FIELD_LIMITS.projectName.max);
  const cleanSlug = slugifyProjectName(input.slug || cleanName);
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      name: cleanName,
      slug: cleanSlug,
      description: input.description.trim().slice(0, FIELD_LIMITS.projectDescription.max),
      hwidLockEnabled: Boolean(input.hwidLockEnabled),
      maxDevicesPerKey: Math.max(1, Math.min(25, Math.round(input.maxDevicesPerKey))),
      hwidResetCooldownHours: Math.max(
        0,
        Math.min(720, Math.round(input.hwidResetCooldownHours))
      ),
      isActive: Boolean(input.isActive),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProjectAntiFetchDoc(
  projectId: string,
  input: {
    antiFetchEnabled: boolean;
    blockBrowserFetchers: boolean;
    blockProxyRelays: boolean;
    requireChallengeHandshake: boolean;
    autoQuarantineThreshold: number;
    blockedIpHashes: string[];
  }
): Promise<void> {
  const path = `projects/${projectId}`;
  const safeBlocked = Array.from(
    new Set(
      input.blockedIpHashes
        .map((h) => h.trim())
        .filter((h) => h.length > 0 && h.length <= 128)
    )
  ).slice(0, 50);

  try {
    await updateDoc(doc(db, 'projects', projectId), {
      antiFetchEnabled: Boolean(input.antiFetchEnabled),
      blockBrowserFetchers: Boolean(input.blockBrowserFetchers),
      blockProxyRelays: Boolean(input.blockProxyRelays),
      requireChallengeHandshake: Boolean(input.requireChallengeHandshake),
      autoQuarantineThreshold: Math.max(
        0,
        Math.min(100, Math.round(input.autoQuarantineThreshold))
      ),
      blockedIpHashes: safeBlocked,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function rotateProjectApiKeyDoc(
  projectId: string
): Promise<{ rawApiKey: string; prefix: string; apiKeyHash: string }> {
  const { rawKey, prefix } = generateProjectApiKey();
  const apiKeyHash = await sha256Hex(rawKey);
  const path = `projects/${projectId}`;
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      apiKeyPrefix: prefix,
      apiKeyHash,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  return { rawApiKey: rawKey, prefix, apiKeyHash };
}

export async function rotateDeployTokenDoc(
  projectId: string,
  allowedDeployIps: string[]
): Promise<{ rawDeployToken: string; prefix: string; deployTokenHash: string }> {
  const { rawToken, prefix } = generateDeployToken();
  const deployTokenHash = await sha256Hex(rawToken);
  const safeIps = Array.from(
    new Set(
      allowedDeployIps
        .map((ip) => ip.trim())
        .filter((ip) => ip.length > 0 && ip.length <= 64)
    )
  ).slice(0, 20);

  const path = `projects/${projectId}`;
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      deployTokenPrefix: prefix,
      deployTokenHash,
      allowedDeployIps: safeIps,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  return { rawDeployToken: rawToken, prefix, deployTokenHash };
}

export async function updateAllowedDeployIpsDoc(
  projectId: string,
  allowedDeployIps: string[]
): Promise<void> {
  const safeIps = Array.from(
    new Set(
      allowedDeployIps
        .map((ip) => ip.trim())
        .filter((ip) => ip.length > 0 && ip.length <= 64)
    )
  ).slice(0, 20);

  const path = `projects/${projectId}`;
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      allowedDeployIps: safeIps,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateRuntimeVarsDoc(
  projectId: string,
  runtimeVars: Record<string, string>
): Promise<void> {
  const sanitized: Record<string, string> = {};
  for (const [k, v] of Object.entries(runtimeVars).slice(0, 20)) {
    const cleanKey = k.trim().slice(0, 48);
    if (!cleanKey) continue;
    sanitized[cleanKey] = String(v).slice(0, 500);
  }

  const path = `projects/${projectId}`;
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      runtimeVars: sanitized,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProjectKeySystemDoc(
  projectId: string,
  input: {
    keySystemConfig: KeySystemConfig;
    robloxGuiConfig: RobloxGuiConfig;
  }
): Promise<void> {
  const path = `projects/${projectId}`;
  const allowedChainProviders = new Set([
    'lootlabs',
    'linkvertise',
    'workink',
    'turnstile',
    'custom',
  ]);
  const cleanChain = (input.keySystemConfig.providerChain || [])
    .filter((p) => allowedChainProviders.has(p))
    .slice(0, 4);

  const cleanKeySystem: KeySystemConfig = {
    mode: input.keySystemConfig.mode,
    checkpointCount: Math.max(
      1,
      Math.min(4, Math.round(input.keySystemConfig.checkpointCount || 2))
    ),
    provider: input.keySystemConfig.provider,
    providerChain:
      cleanChain.length > 0 ? cleanChain : ['lootlabs', 'linkvertise'],
    checkpointUrl: input.keySystemConfig.checkpointUrl.trim().slice(0, 240),
    linkvertiseUserId: (input.keySystemConfig.linkvertiseUserId || '')
      .replace(/[^0-9]/g, '')
      .slice(0, 24),
    linkvertiseAntiBypassToken: (
      input.keySystemConfig.linkvertiseAntiBypassToken || ''
    )
      .trim()
      .slice(0, 180),
    lootlabsApiToken: (input.keySystemConfig.lootlabsApiToken || '')
      .trim()
      .slice(0, 180),
    workinkApiKey: (input.keySystemConfig.workinkApiKey || '')
      .trim()
      .slice(0, 180),
    antiBypassWebhookUrl: (input.keySystemConfig.antiBypassWebhookUrl || '')
      .trim()
      .slice(0, 240),
    lootlabsTasks: Math.max(
      1,
      Math.min(5, Math.round(input.keySystemConfig.lootlabsTasks ?? 3))
    ),
    lootlabsTheme: Math.max(
      1,
      Math.min(5, Math.round(input.keySystemConfig.lootlabsTheme ?? 1))
    ),
    keyDurationHours: Math.max(
      1,
      Math.min(720, Math.round(input.keySystemConfig.keyDurationHours || 24))
    ),
    antiBypassSeconds: Math.max(
      3,
      Math.min(120, Math.round(input.keySystemConfig.antiBypassSeconds || 5))
    ),
    requireTurnstile: Boolean(input.keySystemConfig.requireTurnstile),
    strictReferrerCheck: Boolean(input.keySystemConfig.strictReferrerCheck),
    oneKeyPerClickId: input.keySystemConfig.oneKeyPerClickId !== false,
  };

  const cleanGui: RobloxGuiConfig = {
    mode: input.robloxGuiConfig.mode,
    hubTitle: input.robloxGuiConfig.hubTitle.trim().slice(0, 48) || 'ZeroAuth Hub',
    subtitle:
      input.robloxGuiConfig.subtitle.trim().slice(0, 80) ||
      'Complete verification to unlock script execution',
    accentColor: /^#[0-9a-fA-F]{6}$/.test(input.robloxGuiConfig.accentColor)
      ? input.robloxGuiConfig.accentColor
      : '#8B5CF6',
    discordInvite: input.robloxGuiConfig.discordInvite.trim().slice(0, 120),
    scriptId: input.robloxGuiConfig.scriptId.trim().slice(0, 64),
  };

  try {
    await updateDoc(doc(db, 'projects', projectId), {
      keySystemConfig: cleanKeySystem,
      robloxGuiConfig: cleanGui,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProjectDiscordBotDoc(
  projectId: string,
  config: DiscordBotProjectConfig
): Promise<void> {
  const path = `projects/${projectId}`;
  const cleanId = (v?: string) => (v || '').replace(/[^0-9]/g, '').slice(0, 24);
  const cleanConfig: DiscordBotProjectConfig = {
    guildId: cleanId(config.guildId),
    ownerDiscordUserId: cleanId(config.ownerDiscordUserId),
    buyerRoleId: cleanId(config.buyerRoleId),
    panelChannelId: cleanId(config.panelChannelId),
    allowMemberSelfService: config.allowMemberSelfService !== false,
  };

  try {
    await updateDoc(doc(db, 'projects', projectId), {
      discordBotConfig: cleanConfig,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createScriptReleaseDoc(
  uid: string,
  projectId: string,
  input: {
    version: string;
    changelog: string;
    scriptContent: string;
    isActive: boolean;
    deploySource: 'console' | 'ci_action';
  },
  deactivateReleaseIds: string[] = []
): Promise<ScriptReleaseRecord> {
  const cleanVersion = input.version.trim().slice(0, 32);
  if (!cleanVersion) {
    throw new Error('Release version is required.');
  }
  const cleanScript = input.scriptContent.slice(0, 750000);
  if (!cleanScript.trim()) {
    throw new Error('Script payload cannot be empty.');
  }

  const checksumSha256 = await sha256Hex(cleanScript);
  const releaseId = generateDocId('rel');
  const releasesPath = `projects/${projectId}/releases`;

  const payload: Omit<ScriptReleaseRecord, 'id'> = {
    projectId,
    ownerId: uid,
    version: cleanVersion,
    changelog: input.changelog.trim().slice(0, 240),
    scriptContent: cleanScript,
    checksumSha256,
    isActive: Boolean(input.isActive),
    deploySource: input.deploySource,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  if (input.isActive) {
    for (const prevId of deactivateReleaseIds) {
      batch.update(doc(db, releasesPath, prevId), {
        isActive: false,
        updatedAt: serverTimestamp(),
      });
    }
  }
  batch.set(doc(db, releasesPath, releaseId), payload);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${releasesPath}/${releaseId}`);
  }

  return { ...payload, id: releaseId };
}

export async function toggleScriptReleaseActiveDoc(
  projectId: string,
  releaseId: string,
  isActive: boolean,
  otherActiveReleaseIds: string[] = []
): Promise<void> {
  const releasesPath = `projects/${projectId}/releases`;
  const batch = writeBatch(db);
  if (isActive) {
    for (const otherId of otherActiveReleaseIds) {
      if (otherId === releaseId) continue;
      batch.update(doc(db, releasesPath, otherId), {
        isActive: false,
        updatedAt: serverTimestamp(),
      });
    }
  }
  batch.update(doc(db, releasesPath, releaseId), {
    isActive,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${releasesPath}/${releaseId}`);
  }
}

export async function deleteScriptReleaseDoc(
  projectId: string,
  releaseId: string
): Promise<void> {
  const path = `projects/${projectId}/releases/${releaseId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'releases', releaseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordSecurityEventDoc(
  uid: string,
  projectId: string,
  input: {
    eventType: SecurityEventType;
    severity: 'low' | 'medium' | 'high' | 'critical';
    reasonCode: string;
    ipHash: string;
    userAgentPreview: string;
    endpoint: string;
    blocked: boolean;
  }
): Promise<SecurityEventRecord> {
  const eventId = generateDocId('evt');
  const eventsPath = `projects/${projectId}/security_events`;
  const payload: Omit<SecurityEventRecord, 'id'> = {
    projectId,
    ownerId: uid,
    eventType: input.eventType,
    severity: input.severity,
    reasonCode: input.reasonCode.slice(0, 64) || 'ZA_EVENT',
    ipHash: input.ipHash.slice(0, 128),
    userAgentPreview: input.userAgentPreview.slice(0, 120),
    endpoint: input.endpoint.slice(0, 64) || '/api/v1/loader',
    blocked: Boolean(input.blocked),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, eventsPath, eventId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${eventsPath}/${eventId}`);
  }

  return { ...payload, id: eventId };
}

export async function createHostedScriptDoc(
  uid: string,
  projectId: string,
  input: {
    name: string;
    language: ScriptLanguage;
    version: string;
    scriptContent: string;
    requireKey: boolean;
    antiFetchEnabled: boolean;
    isActive: boolean;
  }
): Promise<HostedScriptRecord> {
  const cleanName = input.name.trim().slice(0, 64);
  if (cleanName.length < 2) {
    throw new Error('Script name must be at least 2 characters.');
  }
  const cleanScript = input.scriptContent.slice(0, 750000);
  if (!cleanScript.trim()) {
    throw new Error('Script source code cannot be empty.');
  }

  const slug = slugifyProjectName(cleanName);
  const checksumSha256 = await sha256Hex(cleanScript);
  const scriptId = generateDocId('scr');
  const scriptsPath = `projects/${projectId}/scripts`;

  const payload: Omit<HostedScriptRecord, 'id'> = {
    projectId,
    ownerId: uid,
    name: cleanName,
    slug,
    language: input.language,
    version: input.version.trim().slice(0, 32) || '1.0.0',
    scriptContent: cleanScript,
    checksumSha256,
    requireKey: Boolean(input.requireKey),
    antiFetchEnabled: Boolean(input.antiFetchEnabled),
    isActive: Boolean(input.isActive),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, scriptsPath, scriptId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${scriptsPath}/${scriptId}`);
  }

  return { ...payload, id: scriptId };
}

export async function updateHostedScriptDoc(
  projectId: string,
  scriptId: string,
  input: {
    name: string;
    language: ScriptLanguage;
    version: string;
    scriptContent: string;
    requireKey: boolean;
    antiFetchEnabled: boolean;
    isActive: boolean;
  }
): Promise<void> {
  const cleanName = input.name.trim().slice(0, 64);
  if (cleanName.length < 2) {
    throw new Error('Script name must be at least 2 characters.');
  }
  const cleanScript = input.scriptContent.slice(0, 750000);
  if (!cleanScript.trim()) {
    throw new Error('Script source code cannot be empty.');
  }

  const slug = slugifyProjectName(cleanName);
  const checksumSha256 = await sha256Hex(cleanScript);
  const path = `projects/${projectId}/scripts/${scriptId}`;

  try {
    await updateDoc(doc(db, 'projects', projectId, 'scripts', scriptId), {
      name: cleanName,
      slug,
      language: input.language,
      version: input.version.trim().slice(0, 32) || '1.0.0',
      scriptContent: cleanScript,
      checksumSha256,
      requireKey: Boolean(input.requireKey),
      antiFetchEnabled: Boolean(input.antiFetchEnabled),
      isActive: Boolean(input.isActive),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteHostedScriptDoc(
  projectId: string,
  scriptId: string
): Promise<void> {
  const path = `projects/${projectId}/scripts/${scriptId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'scripts', scriptId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteProjectCascadeDoc(projectId: string): Promise<void> {
  const subcollections = [
    'keys',
    'hwids',
    'logs',
    'releases',
    'scripts',
    'security_events',
  ] as const;
  for (const sub of subcollections) {
    const subPath = `projects/${projectId}/${sub}`;
    try {
      const snaps = await getDocs(collection(db, subPath));
      if (!snaps.empty) {
        const batch = writeBatch(db);
        snaps.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, subPath);
    }
  }

  const path = `projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createLicenseKeysBatch(
  uid: string,
  projectId: string,
  input: {
    count: number;
    prefix: string;
    label: string;
    type: KeyType;
    durationDays: number;
    maxDevices: number;
    note: string;
    startsImmediately?: boolean;
  }
): Promise<LicenseKeyRecord[]> {
  const safeCount = Math.max(1, Math.min(50, Math.round(input.count)));
  const cleanDuration =
    input.type === 'permanent'
      ? 0
      : Math.max(1, Math.min(3650, Math.round(input.durationDays || 30)));

  const expiresAt =
    input.type !== 'permanent' && input.startsImmediately
      ? new Date(Date.now() + cleanDuration * 86_400_000).toISOString()
      : '';

  const batch = writeBatch(db);
  const created: LicenseKeyRecord[] = [];
  const keysPath = `projects/${projectId}/keys`;

  for (let i = 0; i < safeCount; i++) {
    const keyId = generateDocId('key');
    const keyCode = generateLicenseKeyCode(input.prefix);
    const payload: Omit<LicenseKeyRecord, 'id'> = {
      projectId,
      ownerId: uid,
      keyCode,
      label: input.label.trim().slice(0, FIELD_LIMITS.keyLabel.max),
      type: input.type,
      status: 'active',
      durationDays: cleanDuration,
      expiresAt,
      redeemedAt: '',
      maxDevices: Math.max(1, Math.min(25, Math.round(input.maxDevices))),
      note: input.note.trim().slice(0, FIELD_LIMITS.keyNote.max),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, keysPath, keyId), payload);
    created.push({ ...payload, id: keyId });
  }

  batch.update(doc(db, 'projects', projectId), {
    totalKeys: increment(safeCount),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, keysPath);
  }

  return created;
}

export async function updateKeyStatusDoc(
  projectId: string,
  keyId: string,
  status: KeyStatus
): Promise<void> {
  const path = `projects/${projectId}/keys/${keyId}`;
  try {
    await updateDoc(doc(db, 'projects', projectId, 'keys', keyId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteKeyDoc(projectId: string, keyId: string): Promise<void> {
  const path = `projects/${projectId}/keys/${keyId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'keys', keyId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function resetHwidBindingDoc(
  projectId: string,
  hwidId: string,
  currentResetCount: number
): Promise<string> {
  const path = `projects/${projectId}/hwids/${hwidId}`;
  const nowIso = new Date().toISOString();
  try {
    await updateDoc(doc(db, 'projects', projectId, 'hwids', hwidId), {
      status: 'reset',
      resetCount: currentResetCount + 1,
      lastResetAt: nowIso,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  return nowIso;
}

export async function deleteHwidBindingDoc(
  projectId: string,
  hwidId: string
): Promise<void> {
  const path = `projects/${projectId}/hwids/${hwidId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'hwids', hwidId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function persistSandboxVerificationEffects(params: {
  uid: string;
  projectId: string;
  key?: LicenseKeyRecord;
  licenseKeyInput: string;
  deviceLabel: string;
  osInfo: string;
  endpoint: '/api/v1/verify' | '/api/v1/redeem' | '/api/v1/loader';
  result: {
    outcome: LogOutcome;
    errorCode: string;
    hwidHash: string;
    shouldBindHwid: boolean;
    shouldRedeemKey: boolean;
    computedExpiresAt: string;
    latencyMs: number;
  };
}): Promise<{
  newHwid?: HwidBindingRecord;
  newLog: RequestLogRecord;
}> {
  const batch = writeBatch(db);
  const nowIso = new Date().toISOString();
  let newHwid: HwidBindingRecord | undefined;

  if (params.key && params.result.shouldRedeemKey) {
    batch.update(doc(db, 'projects', params.projectId, 'keys', params.key.id), {
      redeemedAt: nowIso,
      expiresAt: params.result.computedExpiresAt,
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  }

  if (params.key && params.result.shouldBindHwid && params.result.hwidHash) {
    const hwidId = generateDocId('hwid');
    const hwidPayload: Omit<HwidBindingRecord, 'id'> = {
      projectId: params.projectId,
      ownerId: params.uid,
      keyId: params.key.id,
      keyCode: params.key.keyCode,
      hwidHash: params.result.hwidHash,
      deviceLabel:
        params.deviceLabel.trim().slice(0, FIELD_LIMITS.deviceLabel.max) ||
        'Sandbox Device',
      osInfo:
        params.osInfo.trim().slice(0, FIELD_LIMITS.osInfo.max) || 'Windows 11 x64',
      status: 'bound',
      resetCount: 0,
      lastResetAt: '',
      lastVerifiedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(
      doc(db, 'projects', params.projectId, 'hwids', hwidId),
      hwidPayload
    );
    newHwid = { ...hwidPayload, id: hwidId };
  }

  const logId = generateDocId('log');
  const logPayload: Omit<RequestLogRecord, 'id'> = {
    projectId: params.projectId,
    ownerId: params.uid,
    keyId: params.key?.id || '',
    keyCodePreview: maskKeyCode(params.licenseKeyInput.trim().toUpperCase()),
    endpoint: params.endpoint,
    outcome: params.result.outcome,
    errorCode: params.result.errorCode,
    hwidHash: params.result.hwidHash,
    latencyMs: Math.max(0, Math.round(params.result.latencyMs)),
    source: 'sandbox',
    createdAt: serverTimestamp(),
  };

  batch.set(doc(db, 'projects', params.projectId, 'logs', logId), logPayload);
  batch.update(doc(db, 'projects', params.projectId), {
    totalRequests: increment(1),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `projects/${params.projectId}/logs/${logId}`
    );
  }

  return {
    newHwid,
    newLog: { ...logPayload, id: logId },
  };
}

export async function fetchServiceIncidents(): Promise<ServiceIncidentRecord[]> {
  try {
    const snaps = await getDocs(
      query(collection(db, 'service_incidents'), orderBy('createdAt', 'desc'))
    );
    return snaps.docs.map((d) => ({
      ...(d.data() as Omit<ServiceIncidentRecord, 'id'>),
      id: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'service_incidents');
  }
}

export async function createServiceIncidentDoc(
  uid: string,
  input: {
    title: string;
    component: ServiceComponentId;
    severity: IncidentSeverity;
    status: IncidentStatus;
    summary: string;
    affectedSubdomain: string;
  }
): Promise<ServiceIncidentRecord> {
  const incidentId = generateDocId('inc');
  const nowIso = new Date().toISOString();
  const payload: Omit<ServiceIncidentRecord, 'id'> = {
    title: input.title.trim().slice(0, 120),
    component: input.component,
    severity: input.severity,
    status: input.status,
    summary: input.summary.trim().slice(0, 500),
    affectedSubdomain: input.affectedSubdomain.trim().slice(0, 80),
    createdBy: uid,
    startedAt: nowIso,
    resolvedAt: input.status === 'resolved' ? nowIso : '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const path = `service_incidents/${incidentId}`;
  try {
    await setDoc(doc(db, 'service_incidents', incidentId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return { ...payload, id: incidentId };
}

export async function updateServiceIncidentDoc(
  incidentId: string,
  updates: {
    title: string;
    component: ServiceComponentId;
    severity: IncidentSeverity;
    status: IncidentStatus;
    summary: string;
    affectedSubdomain: string;
  }
): Promise<void> {
  const path = `service_incidents/${incidentId}`;
  const resolvedAt =
    updates.status === 'resolved' ? new Date().toISOString() : '';
  try {
    await updateDoc(doc(db, 'service_incidents', incidentId), {
      title: updates.title.trim().slice(0, 120),
      component: updates.component,
      severity: updates.severity,
      status: updates.status,
      summary: updates.summary.trim().slice(0, 500),
      affectedSubdomain: updates.affectedSubdomain.trim().slice(0, 80),
      resolvedAt,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteServiceIncidentDoc(
  incidentId: string
): Promise<void> {
  const path = `service_incidents/${incidentId}`;
  try {
    await deleteDoc(doc(db, 'service_incidents', incidentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
