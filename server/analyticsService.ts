import { getServerToken } from './oauthHelpers.ts';
import { PLATFORM_SPECS, isPlatformConfigured, type SocialPlatformId } from './oauthConfig.ts';

export interface PlatformAnalyticsResponse {
  platform: SocialPlatformId;
  integrationRequired: boolean;
  statusMessage: string;
  metrics: {
    likes: number;
    comments: number;
    shares: number;
    reach: number;
    impressions: number;
    fetchedAt: string;
  } | null;
}

export async function fetchOfficialPlatformAnalytics(
  ownerUid: string,
  platform: SocialPlatformId,
  accountId: string,
): Promise<PlatformAnalyticsResponse> {
  const spec = PLATFORM_SPECS[platform];
  if (!isPlatformConfigured(platform)) {
    return {
      platform,
      integrationRequired: true,
      statusMessage: 'Analytics integration required',
      metrics: null,
    };
  }

  const token = getServerToken(ownerUid, platform, accountId);
  if (!token || (token.expiresAt && token.expiresAt <= Date.now())) {
    return {
      platform,
      integrationRequired: true,
      statusMessage: 'Analytics integration required',
      metrics: null,
    };
  }

  try {
    if (platform === 'facebook') {
      const resp = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(token.accountId)}/insights?metric=page_impressions,page_post_engagements&period=days_28&access_token=${encodeURIComponent(token.accessToken)}`,
      );
      if (!resp.ok) {
        return { platform, integrationRequired: true, statusMessage: 'Analytics integration required', metrics: null };
      }
      const data = (await resp.json()) as { data?: Array<{ name: string; values?: Array<{ value?: number }> }> };
      const impressions = data.data?.find((d) => d.name === 'page_impressions')?.values?.[0]?.value ?? 0;
      const engagements = data.data?.find((d) => d.name === 'page_post_engagements')?.values?.[0]?.value ?? 0;
      return {
        platform,
        integrationRequired: false,
        statusMessage: 'Synced from Facebook Graph API',
        metrics: {
          likes: engagements,
          comments: 0,
          shares: 0,
          reach: impressions,
          impressions,
          fetchedAt: new Date().toISOString(),
        },
      };
    }

    if (platform === 'youtube') {
      const resp = await fetch(
        `https://www.googleapis.com/youtube/v3/channels?part=statistics&mine=true`,
        { headers: { Authorization: `Bearer ${token.accessToken}` } },
      );
      if (!resp.ok) {
        return { platform, integrationRequired: true, statusMessage: 'Analytics integration required', metrics: null };
      }
      const data = (await resp.json()) as { items?: Array<{ statistics?: { viewCount?: string; commentCount?: string } }> };
      const stats = data.items?.[0]?.statistics;
      return {
        platform,
        integrationRequired: false,
        statusMessage: 'Synced from YouTube Data API',
        metrics: {
          likes: 0,
          comments: Number(stats?.commentCount ?? 0),
          shares: 0,
          reach: Number(stats?.viewCount ?? 0),
          impressions: Number(stats?.viewCount ?? 0),
          fetchedAt: new Date().toISOString(),
        },
      };
    }

    return {
      platform,
      integrationRequired: true,
      statusMessage: `Analytics integration required (${spec.name} insights scope pending)`,
      metrics: null,
    };
  } catch {
    return {
      platform,
      integrationRequired: true,
      statusMessage: 'Analytics integration required',
      metrics: null,
    };
  }
}
