export type SocialPlatformId =
  | 'instagram'
  | 'facebook'
  | 'linkedin'
  | 'youtube'
  | 'pinterest'
  | 'tiktok'
  | 'x';

export interface PlatformOAuthSpec {
  id: SocialPlatformId;
  name: string;
  authorizeUrl: string;
  tokenUrl: string;
  refreshUrl?: string;
  scopes: string[];
  clientIdEnv: string;
  clientSecretEnv: string;
  usesPkce: boolean;
  useBasicAuthOnToken?: boolean;
  maxCharacters: number;
  supportsTextOnly: boolean;
  mediaRequired: boolean;
  supportedMedia: Array<'none' | 'image' | 'video'>;
  developerPortalUrl: string;
  publishingNotes: string;
}

export const META_REQUIRED_SCOPES = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_posts',
  'instagram_basic',
  'instagram_content_publish',
  'instagram_manage_insights',
  'business_management',
];

export const PLATFORM_SPECS: Record<SocialPlatformId, PlatformOAuthSpec> = {
  instagram: {
    id: 'instagram',
    name: 'Instagram',
    authorizeUrl: 'https://www.facebook.com/v21.0/dialog/oauth',
    tokenUrl: 'https://graph.facebook.com/v21.0/oauth/access_token',
    scopes: META_REQUIRED_SCOPES,
    clientIdEnv: 'META_CLIENT_ID',
    clientSecretEnv: 'META_CLIENT_SECRET',
    usesPkce: false,
    maxCharacters: 2200,
    supportsTextOnly: false,
    mediaRequired: true,
    supportedMedia: ['image', 'video'],
    developerPortalUrl: 'https://developers.facebook.com/apps',
    publishingNotes:
      'Connects Business & Creator accounts linked to a Facebook Page via Meta OAuth. Supports Image and Reels Video publishing.',
  },
  facebook: {
    id: 'facebook',
    name: 'Facebook Pages',
    authorizeUrl: 'https://www.facebook.com/v21.0/dialog/oauth',
    tokenUrl: 'https://graph.facebook.com/v21.0/oauth/access_token',
    scopes: META_REQUIRED_SCOPES,
    clientIdEnv: 'META_CLIENT_ID',
    clientSecretEnv: 'META_CLIENT_SECRET',
    usesPkce: false,
    maxCharacters: 63206,
    supportsTextOnly: true,
    mediaRequired: false,
    supportedMedia: ['none', 'image', 'video'],
    developerPortalUrl: 'https://developers.facebook.com/apps',
    publishingNotes:
      'Connects managed Facebook Pages via Meta OAuth with 60-day long-lived tokens. Supports text, image, and video posts.',
  },
  linkedin: {
    id: 'linkedin',
    name: 'LinkedIn',
    authorizeUrl: 'https://www.linkedin.com/oauth/v2/authorization',
    tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
    scopes: ['openid', 'profile', 'email', 'w_member_social'],
    clientIdEnv: 'LINKEDIN_CLIENT_ID',
    clientSecretEnv: 'LINKEDIN_CLIENT_SECRET',
    usesPkce: false,
    maxCharacters: 3000,
    supportsTextOnly: true,
    mediaRequired: false,
    supportedMedia: ['none', 'image', 'video'],
    developerPortalUrl: 'https://www.linkedin.com/developers/apps',
    publishingNotes:
      'OAuth 2.0 + UGC/Posts API architecture. Requires "Share on LinkedIn" and "Sign In with LinkedIn using OpenID Connect" products.',
  },
  youtube: {
    id: 'youtube',
    name: 'YouTube',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    refreshUrl: 'https://oauth2.googleapis.com/token',
    scopes: [
      'https://www.googleapis.com/auth/youtube.upload',
      'https://www.googleapis.com/auth/youtube.readonly',
      'https://www.googleapis.com/auth/yt-analytics.readonly',
    ],
    clientIdEnv: 'YOUTUBE_CLIENT_ID',
    clientSecretEnv: 'YOUTUBE_CLIENT_SECRET',
    usesPkce: false,
    maxCharacters: 5000,
    supportsTextOnly: false,
    mediaRequired: true,
    supportedMedia: ['video'],
    developerPortalUrl: 'https://console.cloud.google.com/apis/credentials',
    publishingNotes: 'YouTube Data API v3 requires a valid video file URL for publishing.',
  },
  pinterest: {
    id: 'pinterest',
    name: 'Pinterest',
    authorizeUrl: 'https://www.pinterest.com/oauth/',
    tokenUrl: 'https://api.pinterest.com/v5/oauth/token',
    refreshUrl: 'https://api.pinterest.com/v5/oauth/token',
    scopes: ['boards:read', 'pins:read', 'pins:write', 'user_accounts:read'],
    clientIdEnv: 'PINTEREST_CLIENT_ID',
    clientSecretEnv: 'PINTEREST_CLIENT_SECRET',
    usesPkce: false,
    useBasicAuthOnToken: true,
    maxCharacters: 500,
    supportsTextOnly: false,
    mediaRequired: true,
    supportedMedia: ['image', 'video'],
    developerPortalUrl: 'https://developers.pinterest.com/apps/',
    publishingNotes: 'Pinterest Pins require an image or video attachment and a target board.',
  },
  tiktok: {
    id: 'tiktok',
    name: 'TikTok',
    authorizeUrl: 'https://www.tiktok.com/v2/auth/authorize/',
    tokenUrl: 'https://open.tiktokapis.com/v2/oauth/token/',
    refreshUrl: 'https://open.tiktokapis.com/v2/oauth/token/',
    scopes: ['user.info.basic', 'video.publish', 'video.list'],
    clientIdEnv: 'TIKTOK_CLIENT_KEY',
    clientSecretEnv: 'TIKTOK_CLIENT_SECRET',
    usesPkce: true,
    maxCharacters: 2200,
    supportsTextOnly: false,
    mediaRequired: true,
    supportedMedia: ['video'],
    developerPortalUrl: 'https://developers.tiktok.com/apps/',
    publishingNotes: 'TikTok Content Posting API v2 supports video uploads only.',
  },
  x: {
    id: 'x',
    name: 'X',
    authorizeUrl: 'https://twitter.com/i/oauth2/authorize',
    tokenUrl: 'https://api.twitter.com/2/oauth2/token',
    refreshUrl: 'https://api.twitter.com/2/oauth2/token',
    scopes: ['tweet.read', 'tweet.write', 'users.read', 'offline.access'],
    clientIdEnv: 'X_CLIENT_ID',
    clientSecretEnv: 'X_CLIENT_SECRET',
    usesPkce: true,
    useBasicAuthOnToken: true,
    maxCharacters: 280,
    supportsTextOnly: true,
    mediaRequired: false,
    supportedMedia: ['none', 'image', 'video'],
    developerPortalUrl: 'https://developer.x.com/en/portal/dashboard',
    publishingNotes:
      'OAuth 2.0 PKCE + X API v2 (/2/tweets) architecture. Requires tweet.write scope and offline.access for token refresh.',
  },
};

export function isPlatformConfigured(platform: SocialPlatformId): boolean {
  const spec = PLATFORM_SPECS[platform];
  return Boolean(process.env[spec.clientIdEnv] && process.env[spec.clientSecretEnv]);
}
