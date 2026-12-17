import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import {
  BLUEPRINT_LIMITS,
  type AdminSettingsDoc,
  type AnalyticsDoc,
  type MediaType,
  type NotificationDoc,
  type PostDoc,
  type PostStatus,
  type ScheduledJobDoc,
  type SocialAccountDoc,
  type SocialPlatformId,
  type SubscriptionDoc,
  type UsageDoc,
  type UserProfile,
  type WorkspaceDoc,
} from '../types/socialpilot';

export function makeSafeId(prefix: string): string {
  const rand = crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
  return `${prefix}_${rand}`.slice(0, BLUEPRINT_LIMITS.MAX_ID_LEN);
}

export function getCurrentCycleKey(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

export const DEFAULT_ADMIN_SETTINGS: Omit<AdminSettingsDoc, 'createdAt' | 'updatedAt'> = {
  id: 'global',
  ownerId: 'system',
  freeChannelLimit: 3,
  freeScheduledPerChannelLimit: 10,
  freeAiMonthlyLimit: 25,
  proChannelLimit: 25,
  proScheduledLimit: 2000,
  agencyChannelLimit: 100,
  maintenanceMode: false,
  updatedBy: 'teamsmtvisuals@gmail.com',
};

export async function logAuditEvent(params: {
  ownerId: string;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details: string;
}): Promise<void> {
  const id = makeSafeId('audit');
  const path = `auditLogs/${id}`;
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      id,
      ownerId: params.ownerId,
      actorEmail: params.actorEmail.slice(0, 256),
      action: params.action.slice(0, 100),
      resourceType: params.resourceType.slice(0, 80),
      resourceId: params.resourceId.slice(0, 128),
      details: params.details.slice(0, 1000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createNotification(params: {
  ownerId: string;
  title: string;
  message: string;
  type: NotificationDoc['type'];
}): Promise<void> {
  const id = makeSafeId('notif');
  const path = `notifications/${id}`;
  try {
    await setDoc(doc(db, 'notifications', id), {
      id,
      ownerId: params.ownerId,
      title: params.title.slice(0, 160),
      message: params.message.slice(0, 500),
      type: params.type,
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  const path = `notifications/${notifId}`;
  try {
    await updateDoc(doc(db, 'notifications', notifId), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function bootstrapUserRecords(params: {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  isSystemAdmin: boolean;
}): Promise<void> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const userRef = doc(db, 'users', params.uid);
  const workspaceId = `${params.uid}_default`.slice(0, BLUEPRINT_LIMITS.MAX_ID_LEN);

  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      const userDoc: UserProfile = {
        id: params.uid,
        ownerId: params.uid,
        email: params.email.slice(0, 256),
        displayName: (params.displayName || params.email.split('@')[0] || 'Creator').slice(0, 100),
        photoURL: (params.photoURL || '').slice(0, 500),
        role: 'user',
        plan: 'free',
        status: 'active',
        timezone: tz.slice(0, 80),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, userDoc);
    }

    const wsRef = doc(db, 'workspaces', workspaceId);
    const wsSnap = await getDoc(wsRef);
    if (!wsSnap.exists()) {
      const wsDoc: WorkspaceDoc = {
        id: workspaceId,
        ownerId: params.uid,
        name: 'Primary Workspace',
        timezone: tz.slice(0, 80),
        plan: 'free',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(wsRef, wsDoc);
    }

    const subRef = doc(db, 'subscriptions', params.uid);
    const subSnap = await getDoc(subRef);
    if (!subSnap.exists()) {
      const subDoc: SubscriptionDoc = {
        id: params.uid,
        ownerId: params.uid,
        planId: 'free',
        status: 'active',
        paymentProviderStatus: 'free_tier',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(subRef, subDoc);
    }

    const usageRef = doc(db, 'usage', params.uid);
    const usageSnap = await getDoc(usageRef);
    if (!usageSnap.exists()) {
      const usageDoc: UsageDoc = {
        id: params.uid,
        ownerId: params.uid,
        connectedChannelsCount: 0,
        scheduledPostsThisCycle: 0,
        aiGenerationsCount: 0,
        cycleKey: getCurrentCycleKey(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(usageRef, usageDoc);
    }

    if (params.isSystemAdmin) {
      const adminRef = doc(db, 'admins', params.uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          id: params.uid,
          ownerId: params.uid,
          email: params.email.slice(0, 256),
          role: 'admin',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const settingsRef = doc(db, 'adminSettings', 'global');
      const settingsSnap = await getDoc(settingsRef);
      if (!settingsSnap.exists()) {
        await setDoc(settingsRef, {
          ...DEFAULT_ADMIN_SETTINGS,
          ownerId: params.uid,
          updatedBy: params.email.slice(0, 256),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function updateUserProfileFields(
  uid: string,
  updates: { displayName: string; photoURL: string; timezone: string },
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: updates.displayName.trim().slice(0, 100) || 'Creator',
      photoURL: updates.photoURL.trim().slice(0, 500),
      timezone: updates.timezone.trim().slice(0, 80) || 'UTC',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateWorkspaceFields(
  workspaceId: string,
  updates: { name: string; timezone: string },
): Promise<void> {
  const path = `workspaces/${workspaceId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId), {
      name: updates.name.trim().slice(0, 100) || 'Primary Workspace',
      timezone: updates.timezone.trim().slice(0, 80) || 'UTC',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upsertSocialAccountMetadata(params: {
  ownerId: string;
  workspaceId: string;
  platform: SocialPlatformId;
  accountId: string;
  accountName: string;
  handle: string;
  avatarUrl: string;
  status: SocialAccountDoc['status'];
  tokenExpiresAt: string;
}): Promise<string> {
  const docId = `${params.ownerId}_${params.platform}_${params.accountId}`
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, BLUEPRINT_LIMITS.MAX_ID_LEN);
  const path = `socialAccounts/${docId}`;
  try {
    const existing = await getDoc(doc(db, 'socialAccounts', docId));
    if (existing.exists()) {
      await updateDoc(doc(db, 'socialAccounts', docId), {
        accountName: params.accountName.slice(0, 120),
        handle: params.handle.slice(0, 100),
        avatarUrl: params.avatarUrl.slice(0, 500),
        status: params.status,
        tokenExpiresAt: params.tokenExpiresAt.slice(0, 64),
        lastSyncedAt: new Date().toISOString().slice(0, 64),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'socialAccounts', docId), {
        id: docId,
        ownerId: params.ownerId,
        workspaceId: params.workspaceId,
        platform: params.platform,
        accountName: params.accountName.slice(0, 120),
        handle: params.handle.slice(0, 100),
        avatarUrl: params.avatarUrl.slice(0, 500),
        status: params.status,
        tokenExpiresAt: params.tokenExpiresAt.slice(0, 64),
        lastSyncedAt: new Date().toISOString().slice(0, 64),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSocialAccountMetadata(accountDocId: string): Promise<void> {
  const path = `socialAccounts/${accountDocId}`;
  try {
    await deleteDoc(doc(db, 'socialAccounts', accountDocId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function savePostDocument(params: {
  existingPostId?: string;
  ownerId: string;
  workspaceId: string;
  content: string;
  hashtagsText: string;
  mediaUrl: string;
  mediaType: MediaType;
  platforms: SocialPlatformId[];
  targetAccountIds: string[];
  status: PostStatus;
  scheduledFor: string;
  timezone: string;
}): Promise<string> {
  const postId = params.existingPostId || makeSafeId('post');
  const path = `posts/${postId}`;

  const cleanContent = params.content.trim().slice(0, BLUEPRINT_LIMITS.MAX_CONTENT_LEN);
  const cleanHashtags = params.hashtagsText.trim().slice(0, BLUEPRINT_LIMITS.MAX_HASHTAGS_LEN);
  const cleanMediaUrl = params.mediaUrl.trim().slice(0, BLUEPRINT_LIMITS.MAX_URL_LEN);
  const cleanPlatforms = params.platforms.slice(0, BLUEPRINT_LIMITS.MAX_PLATFORMS);
  const cleanAccounts = params.targetAccountIds.slice(0, BLUEPRINT_LIMITS.MAX_TARGET_ACCOUNTS);

  try {
    if (params.existingPostId) {
      await updateDoc(doc(db, 'posts', postId), {
        content: cleanContent,
        hashtagsText: cleanHashtags,
        mediaUrl: cleanMediaUrl,
        mediaType: params.mediaType,
        platforms: cleanPlatforms,
        targetAccountIds: cleanAccounts,
        status: params.status,
        scheduledFor: params.scheduledFor.slice(0, 64),
        timezone: params.timezone.slice(0, 80),
        updatedAt: serverTimestamp(),
      });
    } else {
      const payload: PostDoc = {
        id: postId,
        ownerId: params.ownerId,
        workspaceId: params.workspaceId,
        content: cleanContent,
        hashtagsText: cleanHashtags,
        mediaUrl: cleanMediaUrl,
        mediaType: params.mediaType,
        platforms: cleanPlatforms,
        targetAccountIds: cleanAccounts,
        status: params.status,
        scheduledFor: params.scheduledFor.slice(0, 64),
        timezone: params.timezone.slice(0, 80),
        publishedAt: '',
        errorMessage: '',
        retryCount: 0,
        apiResponseId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'posts', postId), payload);
    }
    return postId;
  } catch (error) {
    handleFirestoreError(error, params.existingPostId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function updatePostExecutionState(
  postId: string,
  updates: {
    status: PostStatus;
    publishedAt?: string;
    errorMessage?: string;
    retryCount?: number;
    apiResponseId?: string;
  },
): Promise<void> {
  const path = `posts/${postId}`;
  try {
    await updateDoc(doc(db, 'posts', postId), {
      status: updates.status,
      publishedAt: (updates.publishedAt || '').slice(0, 64),
      errorMessage: (updates.errorMessage || '').slice(0, 1000),
      retryCount: Math.min(20, Math.max(0, updates.retryCount ?? 0)),
      apiResponseId: (updates.apiResponseId || '').slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePostDocument(postId: string): Promise<void> {
  const path = `posts/${postId}`;
  try {
    await deleteDoc(doc(db, 'posts', postId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveScheduledJobDocument(job: Omit<ScheduledJobDoc, 'createdAt' | 'updatedAt'>): Promise<void> {
  const path = `scheduledJobs/${job.id}`;
  try {
    const existing = await getDoc(doc(db, 'scheduledJobs', job.id));
    if (existing.exists()) {
      await updateDoc(doc(db, 'scheduledJobs', job.id), {
        status: job.status,
        runAt: job.runAt.slice(0, 64),
        attempts: job.attempts,
        lastError: job.lastError.slice(0, 1000),
        apiResponseId: job.apiResponseId.slice(0, 200),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'scheduledJobs', job.id), {
        ...job,
        lastError: job.lastError.slice(0, 1000),
        apiResponseId: job.apiResponseId.slice(0, 200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncUsageCounters(
  uid: string,
  updates: Partial<Pick<UsageDoc, 'connectedChannelsCount' | 'scheduledPostsThisCycle' | 'aiGenerationsCount'>>,
): Promise<void> {
  const path = `usage/${uid}`;
  try {
    await updateDoc(doc(db, 'usage', uid), {
      ...updates,
      cycleKey: getCurrentCycleKey(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveAnalyticsRecord(record: Omit<AnalyticsDoc, 'createdAt' | 'updatedAt'>): Promise<void> {
  const path = `analytics/${record.id}`;
  try {
    await setDoc(doc(db, 'analytics', record.id), {
      ...record,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function uploadPostMediaToStorage(uid: string, file: File): Promise<string> {
  const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const storageRef = ref(storage, `uploads/${uid}/${Date.now()}_${cleanName}`);
  await uploadBytes(storageRef, file);
  return getDownloadURL(storageRef);
}

// Admin Operations
export async function updateAdminSettingsDoc(
  adminUid: string,
  adminEmail: string,
  settings: Omit<AdminSettingsDoc, 'id' | 'ownerId' | 'updatedBy' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const path = 'adminSettings/global';
  try {
    const refDoc = doc(db, 'adminSettings', 'global');
    const snap = await getDoc(refDoc);
    if (snap.exists()) {
      await updateDoc(refDoc, {
        ...settings,
        updatedBy: adminEmail.slice(0, 256),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(refDoc, {
        id: 'global',
        ownerId: adminUid,
        ...settings,
        updatedBy: adminEmail.slice(0, 256),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAllAdminCollections(): Promise<{
  users: UserProfile[];
  posts: PostDoc[];
  accounts: SocialAccountDoc[];
  subscriptions: SubscriptionDoc[];
  auditLogs: Array<Record<string, unknown>>;
}> {
  try {
    const [uSnap, pSnap, aSnap, sSnap, lSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(100))),
      getDocs(query(collection(db, 'posts'), limit(150))),
      getDocs(query(collection(db, 'socialAccounts'), limit(150))),
      getDocs(query(collection(db, 'subscriptions'), limit(100))),
      getDocs(query(collection(db, 'auditLogs'), limit(100))),
    ]);
    return {
      users: uSnap.docs.map((d) => d.data() as UserProfile),
      posts: pSnap.docs.map((d) => d.data() as PostDoc),
      accounts: aSnap.docs.map((d) => d.data() as SocialAccountDoc),
      subscriptions: sSnap.docs.map((d) => d.data() as SubscriptionDoc),
      auditLogs: lSnap.docs.map((d) => d.data()),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_overview');
  }
}

export async function adminUpdateUserPlanAndStatus(
  targetUid: string,
  updates: { plan: 'free' | 'pro' | 'agency'; status: 'active' | 'suspended'; role: 'user' | 'admin' },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      plan: updates.plan,
      status: updates.status,
      role: updates.role,
      updatedAt: serverTimestamp(),
    });
    const subRef = doc(db, 'subscriptions', targetUid);
    const subSnap = await getDoc(subRef);
    if (subSnap.exists()) {
      await updateDoc(subRef, {
        planId: updates.plan,
        status: updates.plan === 'free' ? 'active' : 'active',
        paymentProviderStatus: updates.plan === 'free' ? 'free_tier' : 'admin_assigned',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function fetchUserAnalyticsRecords(uid: string): Promise<AnalyticsDoc[]> {
  try {
    const q = query(collection(db, 'analytics'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AnalyticsDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'analytics');
  }
}
