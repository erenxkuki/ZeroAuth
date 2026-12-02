import firebaseConfig from '@/firebase-applet-config.json';
import { getNeonAuth } from '@/lib/auth/server';
import { verifyFirebaseBearerToken } from '@/lib/firebase-token';

const BOOTSTRAP_ADMIN_EMAIL = (
  process.env.ZEROAUTH_ADMIN_EMAIL ||
  process.env.ADMIN_EMAIL ||
  ''
)
  .trim()
  .toLowerCase();

export interface UnifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  provider: 'firebase' | 'neon';
  rawFirebaseToken: string | null;
}

export async function verifyFirebaseOrNeonCaller(
  req: Pick<Request, 'headers'>
): Promise<UnifiedCaller | null> {
  const authHeader = req.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const rawToken = authHeader.slice('Bearer '.length).trim();
    const firebaseCaller = await verifyFirebaseBearerToken(authHeader);
    if (firebaseCaller) {
      return {
        uid: firebaseCaller.uid,
        email: firebaseCaller.email,
        emailVerified: firebaseCaller.emailVerified,
        provider: 'firebase',
        rawFirebaseToken: rawToken || null,
      };
    }
  }

  try {
    const neonAuth = getNeonAuth();
    if (!neonAuth) return null;
    const session = await neonAuth.getSession();
    const user = session?.data?.user;
    if (user?.id) {
      return {
        uid: `neon:${user.id}`,
        email: typeof user.email === 'string' ? user.email : '',
        emailVerified: Boolean(user.emailVerified),
        provider: 'neon',
        rawFirebaseToken: null,
      };
    }
  } catch {
    // Ignore session lookup errors when caller is unauthenticated
  }

  return null;
}

export async function isCallerAdmin(caller: UnifiedCaller): Promise<boolean> {
  if (
    BOOTSTRAP_ADMIN_EMAIL &&
    caller.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL &&
    caller.emailVerified
  ) {
    return true;
  }
  if (!caller.emailVerified || !caller.rawFirebaseToken) {
    return false;
  }

  try {
    const dbId = encodeURIComponent(firebaseConfig.firestoreDatabaseId || '(default)');
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${dbId}/documents/admins/${encodeURIComponent(caller.uid)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${caller.rawFirebaseToken}` },
      signal: AbortSignal.timeout(3500),
    });
    return res.ok;
  } catch {
    return false;
  }
}
