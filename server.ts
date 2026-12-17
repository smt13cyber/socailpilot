import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import {
  PLATFORM_SPECS,
  isPlatformConfigured,
  type SocialPlatformId,
} from './server/oauthConfig.ts';
import {
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  createPkcePair,
  deleteServerToken,
  getAppUrl,
  getPlatformRedirectUri,
  getServerToken,
  listUserServerTokens,
  renderOAuthCallbackHtml,
  saveServerToken,
} from './server/oauthHelpers.ts';
import {
  rateLimitMiddleware,
  requireAdminUser,
  requireFirebaseAuth,
  type AuthenticatedRequest,
} from './server/firebaseAuthMiddleware.ts';
import { generateSocialContent, type AiAssistantMode } from './server/geminiService.ts';
import {
  FREE_PLAN_DAILY_POSTS_PER_ACCOUNT,
  cancelJob,
  getAccountDailyCount,
  listAllJobsForAdmin,
  listUserJobs,
  processJob,
  registerJob,
  startBackgroundSchedulerWorker,
} from './server/publisherEngine.ts';
import { fetchOfficialPlatformAnalytics } from './server/analyticsService.ts';

const VALID_PLATFORMS = new Set<SocialPlatformId>([
  'instagram',
  'facebook',
  'linkedin',
  'youtube',
  'pinterest',
  'tiktok',
  'x',
]);

function isValidPlatform(val: string): val is SocialPlatformId {
  return VALID_PLATFORMS.has(val as SocialPlatformId);
}

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use('/api', rateLimitMiddleware(90));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.get('/api/integrations/platforms', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.firebaseUser!.uid;
  const userTokens = listUserServerTokens(uid);
  const platforms = (Object.keys(PLATFORM_SPECS) as SocialPlatformId[]).map((platformId) => {
    const spec = PLATFORM_SPECS[platformId];
    const configured = isPlatformConfigured(platformId);
    const matchingTokens = userTokens.filter((t) => t.platform === platformId);
    const primaryToken = matchingTokens[0] || null;
    const isExpired = primaryToken
      ? primaryToken.status === 'expired' || Boolean(primaryToken.expiresAt && primaryToken.expiresAt <= Date.now())
      : false;

    return {
      id: spec.id,
      name: spec.name,
      configured,
      status: primaryToken
        ? isExpired
          ? 'expired'
          : 'connected'
        : configured
          ? 'disconnected'
          : 'setup_required',
      callbackUrl: getPlatformRedirectUri(platformId),
      clientIdEnv: spec.clientIdEnv,
      clientSecretEnv: spec.clientSecretEnv,
      developerPortalUrl: spec.developerPortalUrl,
      publishingNotes: spec.publishingNotes,
      maxCharacters: spec.maxCharacters,
      mediaRequired: spec.mediaRequired,
      supportedMedia: spec.supportedMedia,
      connectedAccounts: matchingTokens.map((t) => ({
        accountId: t.accountId,
        accountName: t.accountName,
        handle: t.handle,
        avatarUrl: t.avatarUrl,
        expiresAt: t.expiresAt ? new Date(t.expiresAt).toISOString() : '',
        dailyPublishedCount: getAccountDailyCount(uid, t.accountId),
        dailyLimit: FREE_PLAN_DAILY_POSTS_PER_ACCOUNT,
      })),
      connectedAccount: primaryToken
        ? {
            accountId: primaryToken.accountId,
            accountName: primaryToken.accountName,
            handle: primaryToken.handle,
            avatarUrl: primaryToken.avatarUrl,
            expiresAt: primaryToken.expiresAt ? new Date(primaryToken.expiresAt).toISOString() : '',
            dailyPublishedCount: getAccountDailyCount(uid, primaryToken.accountId),
            dailyLimit: FREE_PLAN_DAILY_POSTS_PER_ACCOUNT,
          }
        : null,
    };
  });
  res.json({ appUrl: getAppUrl(), dailyLimitPerAccount: FREE_PLAN_DAILY_POSTS_PER_ACCOUNT, platforms });
});

app.get('/api/oauth/:platform/url', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const platformParam = String(req.params['platform'] || '');
  if (!isValidPlatform(platformParam)) {
    res.status(400).json({ error: 'Unsupported social platform' });
    return;
  }

  const spec = PLATFORM_SPECS[platformParam];
  const clientId = process.env[spec.clientIdEnv];
  const clientSecret = process.env[spec.clientSecretEnv];
  const workspaceId =
    typeof req.query['workspaceId'] === 'string'
      ? req.query['workspaceId']
      : `${req.firebaseUser!.uid}_default`;

  if (!clientId || !clientSecret) {
    res.status(400).json({
      setupRequired: true,
      platform: spec.id,
      name: spec.name,
      error: `Integration Setup Required: Configure ${spec.clientIdEnv} and ${spec.clientSecretEnv} in Settings > Secrets.`,
      callbackUrl: getPlatformRedirectUri(spec.id),
      clientIdEnv: spec.clientIdEnv,
      clientSecretEnv: spec.clientSecretEnv,
      developerPortalUrl: spec.developerPortalUrl,
    });
    return;
  }

  let codeVerifier: string | undefined;
  let codeChallenge: string | undefined;
  if (spec.usesPkce) {
    const pkce = createPkcePair();
    codeVerifier = pkce.codeVerifier;
    codeChallenge = pkce.codeChallenge;
  }

  const { state, nonce } = createOAuthState(spec.id, req.firebaseUser!.uid, workspaceId, codeVerifier);

  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    response_type: 'code',
    redirect_uri: getPlatformRedirectUri(spec.id),
    scope: spec.scopes.join(spec.id === 'x' || spec.id === 'youtube' || spec.id === 'linkedin' ? ' ' : ','),
    state,
  });

  if (spec.id === 'tiktok') {
    params.set('client_key', clientId);
  } else {
    params.set('client_id', clientId);
  }

  if (spec.id === 'youtube') {
    params.set('access_type', 'offline');
    params.set('prompt', 'consent');
  }

  if (codeChallenge) {
    params.set('code_challenge', codeChallenge);
    params.set('code_challenge_method', 'S256');
  }

  res.json({ url: `${spec.authorizeUrl}?${params.toString()}` });
});

interface DiscoveredMetaChannel {
  platform: 'facebook' | 'instagram';
  accountId: string;
  accountName: string;
  handle: string;
  avatarUrl: string;
  accessToken: string;
}

async function exchangeMetaLongLivedToken(
  shortLivedToken: string,
  clientId: string,
  clientSecret: string,
): Promise<{ accessToken: string; expiresIn: number }> {
  const url = new URL('https://graph.facebook.com/v21.0/oauth/access_token');
  url.searchParams.set('grant_type', 'fb_exchange_token');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('client_secret', clientSecret);
  url.searchParams.set('fb_exchange_token', shortLivedToken);

  const resp = await fetch(url.toString());
  const data = (await resp.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (resp.ok && data.access_token) {
    return { accessToken: data.access_token, expiresIn: data.expires_in || 60 * 24 * 60 * 60 };
  }
  return { accessToken: shortLivedToken, expiresIn: 3600 };
}

async function discoverMetaPagesAndInstagram(userAccessToken: string): Promise<DiscoveredMetaChannel[]> {
  const discovered: DiscoveredMetaChannel[] = [];
  const pagesResp = await fetch(
    `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token,picture{url},instagram_business_account{id,username,name,profile_picture_url}&access_token=${encodeURIComponent(userAccessToken)}`,
  );
  const pagesData = (await pagesResp.json().catch(() => ({}))) as {
    data?: Array<{
      id: string;
      name: string;
      access_token: string;
      picture?: { data?: { url?: string } };
      instagram_business_account?: {
        id: string;
        username?: string;
        name?: string;
        profile_picture_url?: string;
      };
    }>;
  };

  for (const page of pagesData.data || []) {
    if (page.id && page.access_token) {
      discovered.push({
        platform: 'facebook',
        accountId: page.id,
        accountName: page.name || `Facebook Page ${page.id}`,
        handle: `Page ID: ${page.id}`,
        avatarUrl: page.picture?.data?.url || '',
        accessToken: page.access_token,
      });

      if (page.instagram_business_account?.id) {
        const ig = page.instagram_business_account;
        discovered.push({
          platform: 'instagram',
          accountId: ig.id,
          accountName: ig.name || ig.username || `Instagram ${ig.id}`,
          handle: ig.username ? `@${ig.username}` : `IG ID: ${ig.id}`,
          avatarUrl: ig.profile_picture_url || '',
          accessToken: page.access_token,
        });
      }
    }
  }
  return discovered;
}

async function fetchPlatformProfile(
  platform: SocialPlatformId,
  accessToken: string,
): Promise<{ accountId: string; accountName: string; handle: string; avatarUrl: string }> {
  try {
    if (platform === 'x') {
      const resp = await fetch('https://api.twitter.com/2/users/me?user.fields=profile_image_url,username', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = (await resp.json()) as {
        data?: { id?: string; name?: string; username?: string; profile_image_url?: string };
      };
      if (data.data?.id) {
        return {
          accountId: data.data.id,
          accountName: data.data.name || data.data.username || 'X Account',
          handle: data.data.username ? `@${data.data.username}` : '',
          avatarUrl: data.data.profile_image_url || '',
        };
      }
    } else if (platform === 'linkedin') {
      const resp = await fetch('https://api.linkedin.com/v2/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = (await resp.json()) as { sub?: string; name?: string; picture?: string };
      if (data.sub) {
        return {
          accountId: data.sub,
          accountName: data.name || 'LinkedIn Profile',
          handle: data.name || 'LinkedIn Member',
          avatarUrl: data.picture || '',
        };
      }
    } else if (platform === 'youtube') {
      const resp = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = (await resp.json()) as {
        items?: Array<{
          id?: string;
          snippet?: { title?: string; customUrl?: string; thumbnails?: { default?: { url?: string } } };
        }>;
      };
      const ch = data.items?.[0];
      if (ch?.id) {
        return {
          accountId: ch.id,
          accountName: ch.snippet?.title || 'YouTube Channel',
          handle: ch.snippet?.customUrl || '',
          avatarUrl: ch.snippet?.thumbnails?.default?.url || '',
        };
      }
    } else if (platform === 'pinterest') {
      const resp = await fetch('https://api.pinterest.com/v5/user_account', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = (await resp.json()) as { username?: string; profile_image?: string };
      if (data.username) {
        return {
          accountId: data.username,
          accountName: data.username,
          handle: `@${data.username}`,
          avatarUrl: data.profile_image || '',
        };
      }
    }
  } catch (err) {
    console.warn(`Profile fetch failed for ${platform}:`, err);
  }
  return {
    accountId: `${platform}_connected`,
    accountName: `${PLATFORM_SPECS[platform].name} Account`,
    handle: `@${platform}`,
    avatarUrl: '',
  };
}

app.get(['/auth/callback/:platform', '/auth/callback/:platform/'], async (req, res) => {
  const platformParam = String(req.params['platform'] || '');
  if (!isValidPlatform(platformParam)) {
    res.status(400).send('Unsupported platform');
    return;
  }

  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  const pendingState = consumeOAuthState(state, stateNonce, platformParam);
  if (error || !code || !pendingState) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, platformParam, undefined, error || 'Invalid or expired OAuth state'));
    return;
  }

  const spec = PLATFORM_SPECS[platformParam];
  const clientId = process.env[spec.clientIdEnv] || '';
  const clientSecret = process.env[spec.clientSecretEnv] || '';

  try {
    const bodyParams = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: getPlatformRedirectUri(platformParam),
    });

    if (platformParam === 'tiktok') {
      bodyParams.set('client_key', clientId);
      bodyParams.set('client_secret', clientSecret);
    } else if (!spec.useBasicAuthOnToken) {
      bodyParams.set('client_id', clientId);
      bodyParams.set('client_secret', clientSecret);
    }

    if (pendingState.codeVerifier) {
      bodyParams.set('code_verifier', pendingState.codeVerifier);
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    if (spec.useBasicAuthOnToken) {
      const encoded = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
      headers['Authorization'] = `Basic ${encoded}`;
    }

    const tokenResp = await fetch(spec.tokenUrl, {
      method: 'POST',
      headers,
      body: bodyParams,
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    if (platformParam === 'facebook' || platformParam === 'instagram') {
      const longLived = await exchangeMetaLongLivedToken(tokenData.access_token, clientId, clientSecret);
      const expiresAt = Date.now() + longLived.expiresIn * 1000;
      const discovered = await discoverMetaPagesAndInstagram(longLived.accessToken);

      if (discovered.length === 0) {
        throw new Error(
          'No managed Facebook Pages or Instagram Business/Creator accounts were returned by Meta. Ensure you granted Pages permissions and linked an Instagram Professional account to a Facebook Page.',
        );
      }

      const savedAccounts = [];
      for (const ch of discovered) {
        saveServerToken({
          ownerUid: pendingState.ownerUid,
          platform: ch.platform,
          accountId: ch.accountId,
          accountName: ch.accountName,
          handle: ch.handle,
          avatarUrl: ch.avatarUrl,
          accessToken: ch.accessToken,
          expiresAt,
          scope: spec.scopes.join(','),
          updatedAt: Date.now(),
        });
        savedAccounts.push({
          platform: ch.platform,
          workspaceId: pendingState.workspaceId,
          accountId: ch.accountId,
          accountName: ch.accountName,
          handle: ch.handle,
          avatarUrl: ch.avatarUrl,
          tokenExpiresAt: new Date(expiresAt).toISOString(),
        });
      }

      const primary =
        savedAccounts.find((a) => a.platform === platformParam) || savedAccounts[0];

      res.type('html').send(
        renderOAuthCallbackHtml(true, platformParam, {
          account: primary,
          accounts: savedAccounts,
        }),
      );
      return;
    }

    const profile = await fetchPlatformProfile(platformParam, tokenData.access_token);
    const expiresAt = tokenData.expires_in ? Date.now() + tokenData.expires_in * 1000 : undefined;

    saveServerToken({
      ownerUid: pendingState.ownerUid,
      platform: platformParam,
      accountId: profile.accountId,
      accountName: profile.accountName,
      handle: profile.handle,
      avatarUrl: profile.avatarUrl,
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      expiresAt,
      scope: tokenData.scope,
      updatedAt: Date.now(),
    });

    res.type('html').send(
      renderOAuthCallbackHtml(true, platformParam, {
        account: {
          platform: platformParam,
          workspaceId: pendingState.workspaceId,
          accountId: profile.accountId,
          accountName: profile.accountName,
          handle: profile.handle,
          avatarUrl: profile.avatarUrl,
          tokenExpiresAt: expiresAt ? new Date(expiresAt).toISOString() : '',
        },
      }),
    );
  } catch (err) {
    console.error(`OAuth callback error (${platformParam}):`, err);
    res
      .status(500)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          platformParam,
          undefined,
          err instanceof Error ? err.message : 'OAuth token exchange failed',
        ),
      );
  }
});

app.post('/api/oauth/:platform/refresh', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  const platformParam = String(req.params['platform'] || '');
  if (!isValidPlatform(platformParam)) {
    res.status(400).json({ error: 'Unsupported platform' });
    return;
  }
  const spec = PLATFORM_SPECS[platformParam];
  const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId : '';
  const existingToken = getServerToken(req.firebaseUser!.uid, platformParam, accountId);

  if (!existingToken) {
    res.status(404).json({ error: `No connected ${spec.name} token found. Connect your account first.` });
    return;
  }

  if (platformParam === 'facebook' || platformParam === 'instagram') {
    const clientId = process.env[spec.clientIdEnv] || '';
    const clientSecret = process.env[spec.clientSecretEnv] || '';
    const refreshed = await exchangeMetaLongLivedToken(existingToken.accessToken, clientId, clientSecret);
    const nextExpiresAt = Date.now() + refreshed.expiresIn * 1000;
    saveServerToken({
      ...existingToken,
      accessToken: refreshed.accessToken,
      expiresAt: nextExpiresAt,
      updatedAt: Date.now(),
    });
    res.json({ ok: true, tokenExpiresAt: new Date(nextExpiresAt).toISOString() });
    return;
  }

  if (!existingToken.refreshToken || !spec.refreshUrl) {
    res.status(400).json({
      error: `Token refresh unavailable for ${spec.name}. Reconnect your account via OAuth.`,
    });
    return;
  }

  try {
    const clientId = process.env[spec.clientIdEnv] || '';
    const clientSecret = process.env[spec.clientSecretEnv] || '';
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    const params = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: existingToken.refreshToken,
    });
    if (spec.useBasicAuthOnToken) {
      headers['Authorization'] = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;
    } else {
      params.set(platformParam === 'tiktok' ? 'client_key' : 'client_id', clientId);
      params.set('client_secret', clientSecret);
    }

    const resp = await fetch(spec.refreshUrl, { method: 'POST', headers, body: params });
    const data = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
    };
    if (!resp.ok || !data.access_token) {
      res.status(400).json({ error: data.error || 'Refresh token rejected by provider' });
      return;
    }

    const nextExpiresAt = data.expires_in ? Date.now() + data.expires_in * 1000 : existingToken.expiresAt;
    saveServerToken({
      ...existingToken,
      accessToken: data.access_token,
      refreshToken: data.refresh_token || existingToken.refreshToken,
      expiresAt: nextExpiresAt,
      updatedAt: Date.now(),
    });

    res.json({
      ok: true,
      tokenExpiresAt: nextExpiresAt ? new Date(nextExpiresAt).toISOString() : '',
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Refresh failed' });
  }
});

app.post('/api/oauth/:platform/disconnect', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const platformParam = String(req.params['platform'] || '');
  if (!isValidPlatform(platformParam)) {
    res.status(400).json({ error: 'Unsupported platform' });
    return;
  }
  const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId : undefined;
  deleteServerToken(req.firebaseUser!.uid, platformParam, accountId);
  res.json({ ok: true });
});

app.post('/api/ai/generate', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  const { mode, topic, platform, language, tone, targetAudience, existingDraft } = req.body as {
    mode?: AiAssistantMode;
    topic?: string;
    platform?: string;
    language?: string;
    tone?: string;
    targetAudience?: string;
    existingDraft?: string;
  };

  if (!mode || !topic || typeof topic !== 'string' || topic.trim().length === 0) {
    res.status(400).json({ error: 'A valid mode and topic are required.' });
    return;
  }

  try {
    const result = await generateSocialContent({
      mode,
      topic: topic.slice(0, 500),
      platform: typeof platform === 'string' ? platform.slice(0, 60) : 'LinkedIn',
      language: typeof language === 'string' ? language.slice(0, 40) : 'English',
      tone: typeof tone === 'string' ? tone.slice(0, 40) : 'Professional',
      targetAudience: typeof targetAudience === 'string' ? targetAudience.slice(0, 120) : 'Creators & Marketing Teams',
      existingDraft: typeof existingDraft === 'string' ? existingDraft.slice(0, 5000) : undefined,
    });
    res.json({ ok: true, result });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI generation failed';
    res.status(500).json({ error: message });
  }
});

app.post('/api/scheduler/register', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.firebaseUser!.uid;
  const jobs = Array.isArray(req.body?.jobs) ? req.body.jobs : [];
  if (jobs.length === 0) {
    res.status(400).json({ error: 'At least one scheduled job is required' });
    return;
  }

  const registered = [];
  for (const item of jobs.slice(0, 10)) {
    if (!item?.id || !item?.postId || !isValidPlatform(String(item.platform || ''))) continue;
    const saved = registerJob({
      id: String(item.id),
      ownerUid: uid,
      postId: String(item.postId),
      platform: item.platform as SocialPlatformId,
      accountId: String(item.accountId || ''),
      content: String(item.content || '').slice(0, 5000),
      hashtagsText: String(item.hashtagsText || '').slice(0, 1000),
      mediaUrl: String(item.mediaUrl || '').slice(0, 1000),
      mediaType: item.mediaType === 'image' || item.mediaType === 'video' ? item.mediaType : 'none',
      runAt: String(item.runAt || new Date().toISOString()),
      status: 'Pending',
    });
    registered.push(saved);
  }
  res.json({ ok: true, jobs: registered });
});

app.post('/api/scheduler/publish-now', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  const uid = req.firebaseUser!.uid;
  const jobs = Array.isArray(req.body?.jobs) ? req.body.jobs : [];
  if (jobs.length === 0) {
    res.status(400).json({ error: 'Select at least one connected social channel to publish.' });
    return;
  }

  const results = [];
  for (const item of jobs.slice(0, 10)) {
    if (!item?.id || !item?.postId || !isValidPlatform(String(item.platform || ''))) continue;
    registerJob({
      id: String(item.id),
      ownerUid: uid,
      postId: String(item.postId),
      platform: item.platform as SocialPlatformId,
      accountId: String(item.accountId || ''),
      content: String(item.content || '').slice(0, 5000),
      hashtagsText: String(item.hashtagsText || '').slice(0, 1000),
      mediaUrl: String(item.mediaUrl || '').slice(0, 1000),
      mediaType: item.mediaType === 'image' || item.mediaType === 'video' ? item.mediaType : 'none',
      runAt: new Date().toISOString(),
      status: 'Pending',
    });
    const processed = await processJob(String(item.id));
    if (processed) results.push(processed);
  }

  res.json({ ok: true, results });
});

app.post('/api/scheduler/retry/:jobId', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  const uid = req.firebaseUser!.uid;
  const jobId = String(req.params['jobId'] || '');
  const existing = listUserJobs(uid).find((j) => j.id === jobId);
  if (!existing) {
    res.status(404).json({ error: 'Scheduled job not found in active server queue' });
    return;
  }
  const updated = await processJob(jobId);
  res.json({ ok: true, job: updated });
});

app.post('/api/scheduler/cancel/:jobId', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.firebaseUser!.uid;
  const jobId = String(req.params['jobId'] || '');
  const cancelled = cancelJob(uid, jobId);
  res.json({ ok: true, job: cancelled });
});

app.get('/api/scheduler/jobs', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const jobs = listUserJobs(req.firebaseUser!.uid);
  res.json({ jobs });
});

app.post('/api/analytics/sync', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  const uid = req.firebaseUser!.uid;
  const accounts = Array.isArray(req.body?.accounts) ? req.body.accounts : [];
  const results = [];
  for (const acc of accounts.slice(0, 15)) {
    if (!acc?.platform || !isValidPlatform(String(acc.platform))) continue;
    const item = await fetchOfficialPlatformAnalytics(uid, acc.platform, String(acc.accountId || ''));
    results.push({ ...item, accountId: String(acc.accountId || '') });
  }
  res.json({ results });
});

app.get('/api/admin/system-status', requireFirebaseAuth, requireAdminUser, (_req, res) => {
  const platformStatus = (Object.keys(PLATFORM_SPECS) as SocialPlatformId[]).map((id) => ({
    id,
    name: PLATFORM_SPECS[id].name,
    configured: isPlatformConfigured(id),
    clientIdEnv: PLATFORM_SPECS[id].clientIdEnv,
    callbackUrl: getPlatformRedirectUri(id),
  }));
  const allJobs = listAllJobsForAdmin();
  res.json({
    platformStatus,
    schedulerQueue: {
      total: allJobs.length,
      pending: allJobs.filter((j) => j.status === 'Pending').length,
      processing: allJobs.filter((j) => j.status === 'Processing').length,
      published: allJobs.filter((j) => j.status === 'Published').length,
      failed: allJobs.filter((j) => j.status === 'Failed').length,
    },
    geminiConfigured: Boolean(process.env['GEMINI_API_KEY']),
  });
});

async function startServer() {
  startBackgroundSchedulerWorker();
  const port = Number(process.env['PORT'] || 3000);

  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`SocialPilot server running on http://0.0.0.0:${port}`);
  });
}

startServer();
