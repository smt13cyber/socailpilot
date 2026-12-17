export type SocialPlatformId =
  | 'instagram'
  | 'facebook'
  | 'linkedin'
  | 'youtube'
  | 'pinterest'
  | 'tiktok'
  | 'x';

export type PostStatus =
  | 'Draft'
  | 'Scheduled'
  | 'Processing'
  | 'Published'
  | 'Failed'
  | 'Cancelled';

export type MediaType = 'none' | 'image' | 'video';

export interface UserProfile {
  id: string;
  ownerId: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: 'user' | 'admin';
  plan: 'free' | 'pro' | 'agency';
  status: 'active' | 'suspended';
  timezone: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkspaceDoc {
  id: string;
  ownerId: string;
  name: string;
  timezone: string;
  plan: 'free' | 'pro' | 'agency';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SocialAccountDoc {
  id: string;
  ownerId: string;
  workspaceId: string;
  platform: SocialPlatformId;
  accountName: string;
  handle: string;
  avatarUrl: string;
  status: 'connected' | 'expired' | 'setup_required' | 'disconnected';
  tokenExpiresAt: string;
  lastSyncedAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PostDoc {
  id: string;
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
  publishedAt: string;
  errorMessage: string;
  retryCount: number;
  apiResponseId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ScheduledJobDoc {
  id: string;
  ownerId: string;
  postId: string;
  platform: SocialPlatformId;
  accountId: string;
  status: 'Pending' | 'Processing' | 'Published' | 'Failed' | 'Cancelled';
  runAt: string;
  attempts: number;
  maxAttempts: number;
  lastError: string;
  apiResponseId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SubscriptionDoc {
  id: string;
  ownerId: string;
  planId: 'free' | 'pro' | 'agency';
  status: 'active' | 'pending_payment' | 'cancelled';
  paymentProviderStatus: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UsageDoc {
  id: string;
  ownerId: string;
  connectedChannelsCount: number;
  scheduledPostsThisCycle: number;
  aiGenerationsCount: number;
  cycleKey: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AnalyticsDoc {
  id: string;
  ownerId: string;
  accountId: string;
  platform: SocialPlatformId;
  postId: string;
  likes: number;
  comments: number;
  shares: number;
  reach: number;
  impressions: number;
  fetchedAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationDoc {
  id: string;
  ownerId: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminSettingsDoc {
  id: string;
  ownerId: string;
  freeChannelLimit: number;
  freeScheduledPerChannelLimit: number;
  freeAiMonthlyLimit: number;
  proChannelLimit: number;
  proScheduledLimit: number;
  agencyChannelLimit: number;
  maintenanceMode: boolean;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLogDoc {
  id: string;
  ownerId: string;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ConnectedChannelSummary {
  accountId: string;
  accountName: string;
  handle: string;
  avatarUrl: string;
  expiresAt: string;
  dailyPublishedCount?: number;
  dailyLimit?: number;
}

export interface PlatformIntegrationInfo {
  id: SocialPlatformId;
  name: string;
  configured: boolean;
  status: 'connected' | 'expired' | 'setup_required' | 'disconnected';
  callbackUrl: string;
  clientIdEnv: string;
  clientSecretEnv: string;
  developerPortalUrl: string;
  publishingNotes: string;
  maxCharacters: number;
  mediaRequired: boolean;
  supportedMedia: MediaType[];
  connectedAccounts?: ConnectedChannelSummary[];
  connectedAccount: ConnectedChannelSummary | null;
}

export const BLUEPRINT_LIMITS = {
  MAX_ID_LEN: 128,
  MAX_DISPLAY_NAME: 100,
  MAX_CONTENT_LEN: 5000,
  MAX_HASHTAGS_LEN: 1000,
  MAX_URL_LEN: 1000,
  MAX_PLATFORMS: 7,
  MAX_TARGET_ACCOUNTS: 20,
} as const;

export const PLATFORM_META: Record<
  SocialPlatformId,
  {
    label: string;
    maxChars: number;
    mediaRequired: boolean;
    supportedMedia: MediaType[];
    accentClass: string;
    notes: string;
  }
> = {
  instagram: {
    label: 'Instagram',
    maxChars: 2200,
    mediaRequired: true,
    supportedMedia: ['image', 'video'],
    accentClass: 'text-pink-600 dark:text-pink-400',
    notes: 'Requires image or video media and Business/Creator account.',
  },
  facebook: {
    label: 'Facebook Pages',
    maxChars: 63206,
    mediaRequired: false,
    supportedMedia: ['none', 'image', 'video'],
    accentClass: 'text-blue-600 dark:text-blue-400',
    notes: 'Supports text, image, and video on managed Pages.',
  },
  linkedin: {
    label: 'LinkedIn',
    maxChars: 3000,
    mediaRequired: false,
    supportedMedia: ['none', 'image', 'video'],
    accentClass: 'text-sky-700 dark:text-sky-400',
    notes: 'Supports text, images, and native video updates.',
  },
  youtube: {
    label: 'YouTube',
    maxChars: 5000,
    mediaRequired: true,
    supportedMedia: ['video'],
    accentClass: 'text-red-600 dark:text-red-400',
    notes: 'Requires video media for channel publishing.',
  },
  pinterest: {
    label: 'Pinterest',
    maxChars: 500,
    mediaRequired: true,
    supportedMedia: ['image', 'video'],
    accentClass: 'text-rose-600 dark:text-rose-400',
    notes: 'Pins require an image or video attachment.',
  },
  tiktok: {
    label: 'TikTok',
    maxChars: 2200,
    mediaRequired: true,
    supportedMedia: ['video'],
    accentClass: 'text-slate-900 dark:text-slate-100',
    notes: 'Content Posting API supports video media only.',
  },
  x: {
    label: 'X',
    maxChars: 280,
    mediaRequired: false,
    supportedMedia: ['none', 'image', 'video'],
    accentClass: 'text-slate-900 dark:text-slate-100',
    notes: 'Standard posts are capped at 280 characters.',
  },
};
