'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  testFirestoreConnection,
} from '@/lib/firebase';
import { OperationType, handleFirestoreError } from '@/lib/firestore-errors';
import {
  DEFAULT_DISCORD_SERVER_CONFIG,
  DEFAULT_PLANS,
  FIELD_LIMITS,
  type DiscordServerConfigRecord,
  type PlanConfig,
  type PlanSlug,
  type SubscriptionRecord,
  type UserProfileRecord,
} from '@/lib/plans';

interface AuthContextValue {
  user: User | null;
  profile: UserProfileRecord | null;
  subscription: SubscriptionRecord | null;
  plans: PlanConfig[];
  discordServerConfig: DiscordServerConfigRecord;
  isAdmin: boolean;
  loading: boolean;
  authBusy: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  updateProfileFields: (displayName: string, company: string) => Promise<void>;
  updatePlanConfig: (plan: PlanConfig) => Promise<void>;
  completeDiscordOnboarding: (payload: {
    discordUserId: string;
    discordUsername: string;
    discordJoinedServer: 'main' | 'backup';
    discordLinkedAt: string;
  }) => Promise<void>;
  updateDiscordServerConfig: (cfg: DiscordServerConfigRecord) => Promise<void>;
  toggleSubscriptionAutoRenew: (cancelAtPeriodEnd: boolean) => Promise<void>;
  applyAdminPlanUpgrade: (
    targetUid: string,
    planSlug: PlanSlug,
    providerCustomerId?: string
  ) => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const BOOTSTRAP_ADMIN_EMAIL = (
  process.env.NEXT_PUBLIC_ADMIN_EMAIL || ''
)
  .trim()
  .toLowerCase();

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(null);
  const [plans, setPlans] = useState<PlanConfig[]>(DEFAULT_PLANS);
  const [discordServerConfig, setDiscordServerConfig] =
    useState<DiscordServerConfigRecord>(DEFAULT_DISCORD_SERVER_CONFIG);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);

  const ensureUserProfile = useCallback(async (firebaseUser: User) => {
    const userPath = `users/${firebaseUser.uid}`;
    const userRef = doc(db, 'users', firebaseUser.uid);

    let existingSnap;
    try {
      existingSnap = await getDoc(userRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, userPath);
    }

    const emailIsAdmin =
      Boolean(BOOTSTRAP_ADMIN_EMAIL) &&
      firebaseUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL &&
      firebaseUser.emailVerified;

    let adminDocExists = false;
    try {
      const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
      adminDocExists = adminSnap.exists();
    } catch {
      adminDocExists = false;
    }

    const resolvedAdmin = emailIsAdmin || adminDocExists;
    setIsAdmin(resolvedAdmin);

    if (existingSnap && existingSnap.exists()) {
      const data = existingSnap.data() as UserProfileRecord;
      setProfile(data);
    } else {
      const cleanName = (
        firebaseUser.displayName ||
        firebaseUser.email?.split('@')[0] ||
        'Developer'
      )
        .trim()
        .slice(0, FIELD_LIMITS.displayName.max);

      const newProfile: UserProfileRecord = {
        uid: firebaseUser.uid,
        email: (firebaseUser.email || 'developer@zeroauth.dev').slice(0, 180),
        displayName: cleanName || 'Developer',
        company: '',
        role: 'developer',
        planSlug: 'free',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      try {
        await setDoc(userRef, newProfile);
        setProfile({
          ...newProfile,
          role: resolvedAdmin ? 'admin' : 'developer',
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, userPath);
      }
    }

    // Load or seed plans in Firestore (always enforce Free Forever $0 pricing)
    const plansPath = 'plans';
    try {
      const planSnaps = await getDocs(collection(db, plansPath));
      if (!planSnaps.empty) {
        const loaded = planSnaps.docs
          .map((d) => {
            const raw = d.data() as PlanConfig;
            const fallback =
              DEFAULT_PLANS.find((p) => p.slug === raw.slug) || DEFAULT_PLANS[0];
            return {
              ...fallback,
              ...raw,
              monthlyPriceCents: 0,
              maxProjects: Math.max(raw.maxProjects || 0, fallback.maxProjects),
              maxKeysPerProject: Math.max(
                raw.maxKeysPerProject || 0,
                fallback.maxKeysPerProject
              ),
              monthlyRequestLimit: Math.max(
                raw.monthlyRequestLimit || 0,
                fallback.monthlyRequestLimit
              ),
              hwidResetCooldownHours: 0,
            };
          })
          .sort((a, b) => a.sortOrder - b.sortOrder);
        setPlans(loaded);
      } else if (resolvedAdmin) {
        for (const plan of DEFAULT_PLANS) {
          await setDoc(doc(db, plansPath, plan.slug), {
            ...plan,
            updatedAt: serverTimestamp(),
          });
        }
        setPlans(DEFAULT_PLANS);
      }
    } catch {
      setPlans(DEFAULT_PLANS);
    }

    // Load or initialize user Subscription document (/subscriptions/{uid})
    const subPath = `subscriptions/${firebaseUser.uid}`;
    const subRef = doc(db, 'subscriptions', firebaseUser.uid);
    try {
      const subSnap = await getDoc(subRef);
      if (subSnap.exists()) {
        const rawSub = subSnap.data() as Omit<SubscriptionRecord, 'id'>;
        const freePlan = DEFAULT_PLANS[0];
        setSubscription({
          ...rawSub,
          id: subSnap.id,
          monthlyPriceCents: 0,
          maxProjects: Math.max(rawSub.maxProjects || 0, freePlan.maxProjects),
          maxKeysPerProject: Math.max(
            rawSub.maxKeysPerProject || 0,
            freePlan.maxKeysPerProject
          ),
          monthlyRequestLimit: Math.max(
            rawSub.monthlyRequestLimit || 0,
            freePlan.monthlyRequestLimit
          ),
          hwidResetCooldownHours: 0,
        });
      } else {
        const freePlan = DEFAULT_PLANS[0];
        const now = new Date();
        const periodEnd = new Date(now.getTime() + 30 * 86_400_000);
        const newSubPayload: Omit<SubscriptionRecord, 'id'> = {
          userId: firebaseUser.uid,
          planSlug: 'free',
          status: 'active',
          billingCycle: 'monthly',
          monthlyPriceCents: freePlan.monthlyPriceCents,
          maxProjects: freePlan.maxProjects,
          maxKeysPerProject: freePlan.maxKeysPerProject,
          monthlyRequestLimit: freePlan.monthlyRequestLimit,
          hwidResetCooldownHours: freePlan.hwidResetCooldownHours,
          requestsUsedThisPeriod: 0,
          cancelAtPeriodEnd: false,
          currentPeriodStart: now.toISOString(),
          currentPeriodEnd: periodEnd.toISOString(),
          providerCustomerId: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(subRef, newSubPayload);
        setSubscription({ ...newSubPayload, id: firebaseUser.uid });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, subPath);
    }

    // Load Discord Main/Backup server failover config
    const discordConfigPath = 'discord_config/global';
    try {
      const discordSnap = await getDoc(doc(db, 'discord_config', 'global'));
      if (discordSnap.exists()) {
        setDiscordServerConfig({
          ...DEFAULT_DISCORD_SERVER_CONFIG,
          ...(discordSnap.data() as Partial<DiscordServerConfigRecord>),
        });
      } else {
        setDiscordServerConfig(DEFAULT_DISCORD_SERVER_CONFIG);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, discordConfigPath);
    }
  }, []);

  useEffect(() => {
    void testFirestoreConnection();

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          await ensureUserProfile(nextUser);
        } catch (err) {
          console.error('Failed to sync profile:', err);
        }
      } else {
        setProfile(null);
        setSubscription(null);
        setIsAdmin(false);
        setPlans(DEFAULT_PLANS);
        setDiscordServerConfig(DEFAULT_DISCORD_SERVER_CONFIG);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [ensureUserProfile]);

  const signInWithGoogle = useCallback(async () => {
    setAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthBusy(true);
    try {
      await signOut(auth);
      setProfile(null);
      setSubscription(null);
      setIsAdmin(false);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const updateProfileFields = useCallback(
    async (displayName: string, company: string) => {
      if (!user) return;
      const cleanDisplay = displayName
        .trim()
        .slice(0, FIELD_LIMITS.displayName.max);
      const cleanCompany = company.trim().slice(0, FIELD_LIMITS.company.max);
      if (!cleanDisplay) {
        throw new Error('Display name cannot be empty.');
      }

      const path = `users/${user.uid}`;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          displayName: cleanDisplay,
          company: cleanCompany,
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) =>
          prev
            ? { ...prev, displayName: cleanDisplay, company: cleanCompany }
            : prev
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const updatePlanConfig = useCallback(
    async (plan: PlanConfig) => {
      if (!user || !isAdmin) {
        throw new Error('Admin privileges required.');
      }
      const path = `plans/${plan.slug}`;
      const payload: PlanConfig & { updatedAt: unknown } = {
        slug: plan.slug as PlanSlug,
        name: plan.name.trim().slice(0, 40),
        tagline: plan.tagline.trim().slice(0, 140),
        monthlyPriceCents: Math.max(0, Math.round(plan.monthlyPriceCents)),
        maxProjects: Math.max(1, Math.round(plan.maxProjects)),
        maxKeysPerProject: Math.max(1, Math.round(plan.maxKeysPerProject)),
        monthlyRequestLimit: Math.max(100, Math.round(plan.monthlyRequestLimit)),
        hwidResetCooldownHours: Math.max(
          0,
          Math.min(720, Math.round(plan.hwidResetCooldownHours))
        ),
        features: plan.features.slice(0, 12),
        highlighted: Boolean(plan.highlighted),
        sortOrder: plan.sortOrder,
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(doc(db, 'plans', plan.slug), payload);
        setPlans((prev) =>
          prev
            .map((p) => (p.slug === plan.slug ? { ...plan } : p))
            .sort((a, b) => a.sortOrder - b.sortOrder)
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [user, isAdmin]
  );

  const getIdToken = useCallback(async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  const completeDiscordOnboarding = useCallback(
    async (payload: {
      discordUserId: string;
      discordUsername: string;
      discordJoinedServer: 'main' | 'backup';
      discordLinkedAt: string;
    }) => {
      if (!user) throw new Error('Sign in required.');
      const cleanId = payload.discordUserId.trim();
      if (!FIELD_LIMITS.discordUserIdRegex.test(cleanId)) {
        throw new Error('Invalid Discord User ID.');
      }
      const cleanUsername = payload.discordUsername
        .trim()
        .slice(0, FIELD_LIMITS.discordUsername.max);
      const path = `users/${user.uid}`;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          discordUserId: cleanId,
          discordUsername: cleanUsername,
          discordVerified: true,
          discordJoinedServer: payload.discordJoinedServer,
          discordLinkedAt: payload.discordLinkedAt.slice(0, 40),
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                discordUserId: cleanId,
                discordUsername: cleanUsername,
                discordVerified: true,
                discordJoinedServer: payload.discordJoinedServer,
                discordLinkedAt: payload.discordLinkedAt,
              }
            : prev
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const updateDiscordServerConfig = useCallback(
    async (cfg: DiscordServerConfigRecord) => {
      if (!user || !isAdmin) {
        throw new Error('Admin privileges required.');
      }
      const normalized: DiscordServerConfigRecord & {
        updatedBy: string;
        updatedAt: unknown;
      } = {
        mainGuildId: cfg.mainGuildId.trim(),
        mainGuildName:
          cfg.mainGuildName.trim().slice(0, 80) || 'ZeroAuth Main Community',
        mainInviteUrl: cfg.mainInviteUrl.trim().slice(0, 200),
        mainGuildStatus: cfg.mainGuildStatus,
        backupGuildId: cfg.backupGuildId.trim(),
        backupGuildName:
          cfg.backupGuildName.trim().slice(0, 80) || 'ZeroAuth Backup Vault Server',
        backupInviteUrl: cfg.backupInviteUrl.trim().slice(0, 200),
        autoFailoverEnabled: Boolean(cfg.autoFailoverEnabled),
        botUsername: cfg.botUsername.trim().slice(0, 64) || 'ZeroAuth Bot',
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      };

      const path = 'discord_config/global';
      try {
        await setDoc(doc(db, 'discord_config', 'global'), normalized);
        setDiscordServerConfig({
          ...normalized,
          updatedAt: undefined,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }

      const token = await getIdToken();
      if (token) {
        await fetch('/api/v1/discord/onboarding', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: 'sync_server_config',
            config: {
              mainGuildId: normalized.mainGuildId,
              mainGuildName: normalized.mainGuildName,
              mainInviteUrl: normalized.mainInviteUrl,
              mainGuildStatus: normalized.mainGuildStatus,
              backupGuildId: normalized.backupGuildId,
              backupGuildName: normalized.backupGuildName,
              backupInviteUrl: normalized.backupInviteUrl,
              autoFailoverEnabled: normalized.autoFailoverEnabled,
              botUsername: normalized.botUsername,
            },
          }),
        });
      }
    },
    [user, isAdmin, getIdToken]
  );

  const toggleSubscriptionAutoRenew = useCallback(
    async (cancelAtPeriodEnd: boolean) => {
      if (!user) throw new Error('Sign in required.');
      const path = `subscriptions/${user.uid}`;
      try {
        await updateDoc(doc(db, 'subscriptions', user.uid), {
          cancelAtPeriodEnd: Boolean(cancelAtPeriodEnd),
          updatedAt: serverTimestamp(),
        });
        setSubscription((prev) =>
          prev ? { ...prev, cancelAtPeriodEnd: Boolean(cancelAtPeriodEnd) } : prev
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const applyAdminPlanUpgrade = useCallback(
    async (targetUid: string, planSlug: PlanSlug, providerCustomerId = '') => {
      if (!user || !isAdmin) {
        throw new Error('Admin privileges required to apply plan quotas.');
      }
      const matchedPlan = plans.find((p) => p.slug === planSlug) || DEFAULT_PLANS[0];
      const cleanUid = targetUid.trim();
      const now = new Date();
      const periodEnd = new Date(now.getTime() + 30 * 86_400_000);

      const userPath = `users/${cleanUid}`;
      try {
        await updateDoc(doc(db, 'users', cleanUid), {
          planSlug: matchedPlan.slug,
          updatedAt: serverTimestamp(),
        });
        if (cleanUid === user.uid) {
          setProfile((prev) =>
            prev ? { ...prev, planSlug: matchedPlan.slug } : prev
          );
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, userPath);
      }

      const subPath = `subscriptions/${cleanUid}`;
      try {
        await updateDoc(doc(db, 'subscriptions', cleanUid), {
          planSlug: matchedPlan.slug,
          status: 'active',
          billingCycle: 'monthly',
          monthlyPriceCents: matchedPlan.monthlyPriceCents,
          maxProjects: matchedPlan.maxProjects,
          maxKeysPerProject: matchedPlan.maxKeysPerProject,
          monthlyRequestLimit: matchedPlan.monthlyRequestLimit,
          hwidResetCooldownHours: matchedPlan.hwidResetCooldownHours,
          cancelAtPeriodEnd: false,
          currentPeriodStart: now.toISOString(),
          currentPeriodEnd: periodEnd.toISOString(),
          providerCustomerId: providerCustomerId.slice(0, 80),
          updatedAt: serverTimestamp(),
        });
        if (cleanUid === user.uid) {
          setSubscription((prev) =>
            prev
              ? {
                  ...prev,
                  planSlug: matchedPlan.slug,
                  status: 'active',
                  billingCycle: 'monthly',
                  monthlyPriceCents: matchedPlan.monthlyPriceCents,
                  maxProjects: matchedPlan.maxProjects,
                  maxKeysPerProject: matchedPlan.maxKeysPerProject,
                  monthlyRequestLimit: matchedPlan.monthlyRequestLimit,
                  hwidResetCooldownHours: matchedPlan.hwidResetCooldownHours,
                  cancelAtPeriodEnd: false,
                  currentPeriodStart: now.toISOString(),
                  currentPeriodEnd: periodEnd.toISOString(),
                  providerCustomerId: providerCustomerId.slice(0, 80),
                }
              : prev
          );
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, subPath);
      }
    },
    [user, isAdmin, plans]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        subscription,
        plans,
        discordServerConfig,
        isAdmin,
        loading,
        authBusy,
        signInWithGoogle,
        signOutUser,
        updateProfileFields,
        updatePlanConfig,
        completeDiscordOnboarding,
        updateDiscordServerConfig,
        toggleSubscriptionAutoRenew,
        applyAdminPlanUpgrade,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside FirebaseProvider.');
  }
  return ctx;
}
