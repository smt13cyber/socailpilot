import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  DEFAULT_ADMIN_SETTINGS,
  bootstrapUserRecords,
  logAuditEvent,
  syncUsageCounters,
} from '../services/firestoreService';
import type {
  AdminSettingsDoc,
  NotificationDoc,
  PostDoc,
  ScheduledJobDoc,
  SocialAccountDoc,
  SubscriptionDoc,
  UsageDoc,
  UserProfile,
  WorkspaceDoc,
} from '../types/socialpilot';

const SYSTEM_ADMIN_EMAIL = 'teamsmtvisuals@gmail.com';

interface AuthContextValue {
  authReady: boolean;
  dataLoading: boolean;
  user: User | null;
  profile: UserProfile | null;
  workspace: WorkspaceDoc | null;
  subscription: SubscriptionDoc | null;
  usage: UsageDoc | null;
  adminSettings: AdminSettingsDoc;
  socialAccounts: SocialAccountDoc[];
  posts: PostDoc[];
  scheduledJobs: ScheduledJobDoc[];
  notifications: NotificationDoc[];
  isAdmin: boolean;
  signInWithGoogle: () => Promise<void>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  sendResetPassword: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshUserStatus: () => Promise<boolean>;
  logout: () => Promise<void>;
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceDoc | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionDoc | null>(null);
  const [usage, setUsage] = useState<UsageDoc | null>(null);
  const [adminSettings, setAdminSettings] = useState<AdminSettingsDoc>({
    ...DEFAULT_ADMIN_SETTINGS,
  });
  const [socialAccounts, setSocialAccounts] = useState<SocialAccountDoc[]>([]);
  const [posts, setPosts] = useState<PostDoc[]>([]);
  const [scheduledJobs, setScheduledJobs] = useState<ScheduledJobDoc[]>([]);
  const [notifications, setNotifications] = useState<NotificationDoc[]>([]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setWorkspace(null);
        setSubscription(null);
        setUsage(null);
        setSocialAccounts([]);
        setPosts([]);
        setScheduledJobs([]);
        setNotifications([]);
      }
    });
    return unsub;
  }, []);

  const isSystemAdminEmail = Boolean(
    user?.emailVerified && user.email?.toLowerCase() === SYSTEM_ADMIN_EMAIL,
  );
  const isAdmin = Boolean(
    user?.emailVerified && (isSystemAdminEmail || profile?.role === 'admin'),
  );

  // Bootstrap and attach live listeners ONLY when authReady && user && user.emailVerified
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    const uid = user.uid;
    let active = true;
    setDataLoading(true);

    void bootstrapUserRecords({
      uid,
      email: user.email || '',
      displayName: user.displayName || user.email?.split('@')[0] || 'Creator',
      photoURL: user.photoURL || '',
      isSystemAdmin: isSystemAdminEmail,
    }).finally(() => {
      if (active) setDataLoading(false);
    });

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) setProfile(snap.data() as UserProfile);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`),
    );

    const workspaceId = `${uid}_default`;
    const unsubWorkspace = onSnapshot(
      doc(db, 'workspaces', workspaceId),
      (snap) => {
        if (snap.exists()) setWorkspace(snap.data() as WorkspaceDoc);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `workspaces/${workspaceId}`),
    );

    const unsubSub = onSnapshot(
      doc(db, 'subscriptions', uid),
      (snap) => {
        if (snap.exists()) setSubscription(snap.data() as SubscriptionDoc);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `subscriptions/${uid}`),
    );

    const unsubUsage = onSnapshot(
      doc(db, 'usage', uid),
      (snap) => {
        if (snap.exists()) setUsage(snap.data() as UsageDoc);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `usage/${uid}`),
    );

    const unsubSettings = onSnapshot(
      doc(db, 'adminSettings', 'global'),
      (snap) => {
        if (snap.exists()) {
          setAdminSettings(snap.data() as AdminSettingsDoc);
        }
      },
      () => {
        // Fallback to defaults if adminSettings/global hasn't been seeded yet
      },
    );

    const unsubAccounts = onSnapshot(
      query(collection(db, 'socialAccounts'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as SocialAccountDoc);
        setSocialAccounts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'socialAccounts'),
    );

    const unsubPosts = onSnapshot(
      query(collection(db, 'posts'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as PostDoc);
        setPosts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'posts'),
    );

    const unsubJobs = onSnapshot(
      query(collection(db, 'scheduledJobs'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ScheduledJobDoc);
        setScheduledJobs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'scheduledJobs'),
    );

    const unsubNotifs = onSnapshot(
      query(collection(db, 'notifications'), where('ownerId', '==', uid), limit(30)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as NotificationDoc);
        setNotifications(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications'),
    );

    return () => {
      active = false;
      unsubProfile();
      unsubWorkspace();
      unsubSub();
      unsubUsage();
      unsubSettings();
      unsubAccounts();
      unsubPosts();
      unsubJobs();
      unsubNotifs();
    };
  }, [authReady, user?.uid, user?.emailVerified, isSystemAdminEmail]);

  // Keep usage connectedChannelsCount & scheduledPostsThisCycle synced accurately
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !usage) return;
    const connectedCount = socialAccounts.filter((a) => a.status === 'connected').length;
    const scheduledCount = posts.filter((p) => p.status === 'Scheduled' || p.status === 'Processing').length;
    if (
      usage.connectedChannelsCount !== connectedCount ||
      usage.scheduledPostsThisCycle !== scheduledCount
    ) {
      void syncUsageCounters(user.uid, {
        connectedChannelsCount: connectedCount,
        scheduledPostsThisCycle: scheduledCount,
      });
    }
  }, [authReady, user?.uid, user?.emailVerified, socialAccounts, posts, usage?.connectedChannelsCount, usage?.scheduledPostsThisCycle]);

  const signInWithGoogle = useCallback(async () => {
    const provider = new GoogleAuthProvider();
    const cred = await signInWithPopup(auth, provider);
    if (cred.user.emailVerified && cred.user.email) {
      void logAuditEvent({
        ownerId: cred.user.uid,
        actorEmail: cred.user.email,
        action: 'AUTH_GOOGLE_SIGN_IN',
        resourceType: 'user',
        resourceId: cred.user.uid,
        details: 'Signed in via Google OAuth',
      });
    }
  }, []);

  const signUpWithEmail = useCallback(async (name: string, email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (name.trim()) {
      await updateProfile(cred.user, { displayName: name.trim().slice(0, 100) });
    }
    await sendEmailVerification(cred.user);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const sendResetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) throw new Error('No signed-in user');
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshUserStatus = useCallback(async () => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    setUser({ ...auth.currentUser } as User);
    return auth.currentUser.emailVerified;
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const apiFetch = useCallback(async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
    const current = auth.currentUser;
    if (!current) throw new Error('Authentication required');
    const token = await current.getIdToken();
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const resp = await fetch(path, {
      ...init,
      headers,
      credentials: 'include',
    });
    const data = (await resp.json().catch(() => ({}))) as T & { error?: string };
    if (!resp.ok) {
      throw new Error(data.error || `Request failed with status ${resp.status}`);
    }
    return data;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        authReady,
        dataLoading,
        user,
        profile,
        workspace,
        subscription,
        usage,
        adminSettings,
        socialAccounts,
        posts,
        scheduledJobs,
        notifications,
        isAdmin,
        signInWithGoogle,
        signUpWithEmail,
        signInWithEmail,
        sendResetPassword,
        resendVerificationEmail,
        refreshUserStatus,
        logout,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
