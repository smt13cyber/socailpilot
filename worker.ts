// Cloudflare Workers Entrypoint for SocialPilot
// Compatible with Cloudflare Workers Free Tier + D1 + Cron Triggers

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  run(): Promise<{ success: boolean; meta: { changes: number } }>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Fetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface ScheduledEvent {
  cron: string;
  scheduledTime: number;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_URL: string;
  FIREBASE_PROJECT_ID: string;
  ADMIN_EMAIL: string;
  TOKEN_ENCRYPTION_KEY: string;
  GEMINI_API_KEY: string;
  META_CLIENT_ID?: string;
  META_CLIENT_SECRET?: string;
  LINKEDIN_CLIENT_ID?: string;
  LINKEDIN_CLIENT_SECRET?: string;
  YOUTUBE_CLIENT_ID?: string;
  YOUTUBE_CLIENT_SECRET?: string;
  PINTEREST_CLIENT_ID?: string;
  PINTEREST_CLIENT_SECRET?: string;
  TIKTOK_CLIENT_KEY?: string;
  TIKTOK_CLIENT_SECRET?: string;
  X_CLIENT_ID?: string;
  X_CLIENT_SECRET?: string;
}

type PlatformId = 'instagram' | 'facebook' | 'linkedin' | 'youtube' | 'pinterest' | 'tiktok' | 'x';

const FREE_CHANNEL_LIMIT = 3;
const FREE_DAILY_POSTS_PER_ACCOUNT = 5;

const META_SCOPES = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_posts',
  'instagram_basic',
  'instagram_content_publish',
  'instagram_manage_insights',
  'business_management',
];

interface PlatformMetaSpec {
  id: PlatformId;
  name: string;
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string[];
  clientIdKey: keyof Env;
  clientSecretKey: keyof Env;
  usesPkce: boolean;
  useBasicAuth?: boolean;
  maxCharacters: number;
  mediaRequired: boolean;
  supportedMedia: Array<'none' | 'image' | 'video'>;
  developerPortalUrl: string;
  publishingNotes: string;
}

const SPECS: Record<PlatformId, PlatformMetaSpec> = {
  instagram: {
    id: 'instagram',
    name: 'Instagram',
    authorizeUrl: 'https://www.facebook.com/v21.0/dialog/oauth',
    tokenUrl: 'https://graph.facebook.com/v21.0/oauth/access_token',
    scopes: META_SCOPES,
    clientIdKey: 'META_CLIENT_ID',
    clientSecretKey: 'META_CLIENT_SECRET',
    usesPkce: false,
    maxCharacters: 2200,
    mediaRequired: true,
    supportedMedia: ['image', 'video'],
    developerPortalUrl: 'https://developers.facebook.com/apps',
    publishingNotes: 'Connects Business & Creator accounts linked to a Facebook Page via Meta OAuth.',
  },
  facebook: {
    id: 'facebook',
    name: 'Facebook Pages',
    authorizeUrl: 'https://www.facebook.com/v21.0/dialog/oauth',
    tokenUrl: 'https://graph.facebook.com/v21.0/oauth/access_token',
    scopes: META_SCOPES,
    clientIdKey: 'META_CLIENT_ID',
    clientSecretKey: 'META_CLIENT_SECRET',
    usesPkce: false,
    maxCharacters: 63206,
    mediaRequired: false,
    supportedMedia: ['none', 'image', 'video'],
    developerPortalUrl: 'https://developers.facebook.com/apps',
    publishingNotes: 'Connects managed Facebook Pages via Meta OAuth with 60-day tokens.',
  },
  linkedin: {
    id: 'linkedin',
    name: 'LinkedIn',
    authorizeUrl: 'https://www.linkedin.com/oauth/v2/authorization',
    tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
    scopes: ['openid', 'profile', 'email', 'w_member_social'],
    clientIdKey: 'LINKEDIN_CLIENT_ID',
    clientSecretKey: 'LINKEDIN_CLIENT_SECRET',
    usesPkce: false,
    maxCharacters: 3000,
    mediaRequired: false,
    supportedMedia: ['none', 'image', 'video'],
    developerPortalUrl: 'https://www.linkedin.com/developers/apps',
    publishingNotes: 'OAuth 2.0 + UGC Posts API integration architecture.',
  },
  youtube: {
    id: 'youtube',
    name: 'YouTube',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scopes: ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly'],
    clientIdKey: 'YOUTUBE_CLIENT_ID',
    clientSecretKey: 'YOUTUBE_CLIENT_SECRET',
    usesPkce: false,
    maxCharacters: 5000,
    mediaRequired: true,
    supportedMedia: ['video'],
    developerPortalUrl: 'https://console.cloud.google.com/apis/credentials',
    publishingNotes: 'YouTube Data API v3 video publishing.',
  },
  pinterest: {
    id: 'pinterest',
    name: 'Pinterest',
    authorizeUrl: 'https://www.pinterest.com/oauth/',
    tokenUrl: 'https://api.pinterest.com/v5/oauth/token',
    scopes: ['boards:read', 'pins:read', 'pins:write', 'user_accounts:read'],
    clientIdKey: 'PINTEREST_CLIENT_ID',
    clientSecretKey: 'PINTEREST_CLIENT_SECRET',
    usesPkce: false,
    useBasicAuth: true,
    maxCharacters: 500,
    mediaRequired: true,
    supportedMedia: ['image', 'video'],
    developerPortalUrl: 'https://developers.pinterest.com/apps/',
    publishingNotes: 'Pinterest Pins API v5.',
  },
  tiktok: {
    id: 'tiktok',
    name: 'TikTok',
    authorizeUrl: 'https://www.tiktok.com/v2/auth/authorize/',
    tokenUrl: 'https://open.tiktokapis.com/v2/oauth/token/',
    scopes: ['user.info.basic', 'video.publish', 'video.list'],
    clientIdKey: 'TIKTOK_CLIENT_KEY',
    clientSecretKey: 'TIKTOK_CLIENT_SECRET',
    usesPkce: true,
    maxCharacters: 2200,
    mediaRequired: true,
    supportedMedia: ['video'],
    developerPortalUrl: 'https://developers.tiktok.com/apps/',
    publishingNotes: 'TikTok Content Posting API v2.',
  },
  x: {
    id: 'x',
    name: 'X',
    authorizeUrl: 'https://twitter.com/i/oauth2/authorize',
    tokenUrl: 'https://api.twitter.com/2/oauth2/token',
    scopes: ['tweet.read', 'tweet.write', 'users.read', 'offline.access'],
    clientIdKey: 'X_CLIENT_ID',
    clientSecretKey: 'X_CLIENT_SECRET',
    usesPkce: true,
    useBasicAuth: true,
    maxCharacters: 280,
    mediaRequired: false,
    supportedMedia: ['none', 'image', 'video'],
    developerPortalUrl: 'https://developer.x.com/en/portal/dashboard',
    publishingNotes: 'OAuth 2.0 PKCE + X API v2 (/2/tweets) architecture.',
  },
};

function jsonResp(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...(extraHeaders || {}) },
  });
}

function getAppUrl(env: Env, request: Request): string {
  const configured = env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  return new URL(request.url).origin;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64: string): Uint8Array {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function getAesKey(secret: string): Promise<CryptoKey> {
  if (!secret || secret.length < 16) {
    throw new Error('TOKEN_ENCRYPTION_KEY secret is not configured in Cloudflare Workers.');
  }
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return crypto.subtle.importKey('raw', hash, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function encryptString(plain: string, secret: string): Promise<string> {
  const key = await getAesKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(new TextEncoder().encode(plain)),
  );
  return `${toBase64Url(iv)}.${toBase64Url(new Uint8Array(encrypted))}`;
}

async function decryptString(payload: string, secret: string): Promise<string> {
  const [ivStr, dataStr] = payload.split('.');
  if (!ivStr || !dataStr) throw new Error('Invalid encrypted payload');
  const key = await getAesKey(secret);
  const iv = fromBase64Url(ivStr);
  const cipherBytes = fromBase64Url(dataStr);
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(cipherBytes),
  );
  return new TextDecoder().decode(plainBuf);
}

// Verify Firebase ID Token via Google JWKS + Web Crypto RS256 (zero Node.js dependencies)
let cachedJwks: { keys: Array<JsonWebKey & { kid?: string }>; expiresAt: number } | null = null;

async function verifyFirebaseToken(
  request: Request,
  env: Env,
): Promise<{ uid: string; email: string; emailVerified: boolean } | null> {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;
  const jwt = authHeader.slice(7).trim();
  const parts = jwt.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[0]))) as { kid?: string; alg?: string };
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[1]))) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      email?: string;
      email_verified?: boolean;
    };

    const projectId = env.FIREBASE_PROJECT_ID;
    if (header.alg !== 'RS256' || !header.kid) return null;
    if (payload.aud !== projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (!payload.sub || !payload.exp || payload.exp * 1000 <= Date.now()) return null;
    if (!payload.email_verified) return null;

    if (!cachedJwks || cachedJwks.expiresAt <= Date.now()) {
      const resp = await fetch(
        'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
      );
      const jwks = (await resp.json()) as { keys: Array<JsonWebKey & { kid?: string }> };
      cachedJwks = { keys: jwks.keys || [], expiresAt: Date.now() + 60 * 60 * 1000 };
    }

    const jwk = cachedJwks.keys.find((k) => k.kid === header.kid);
    if (!jwk) return null;

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );

    const signedData = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const sigBytes = fromBase64Url(parts[2]);
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      toArrayBuffer(sigBytes),
      toArrayBuffer(signedData),
    );
    if (!valid) return null;

    return { uid: payload.sub, email: payload.email || '', emailVerified: true };
  } catch {
    return null;
  }
}

function getCookie(request: Request, name: string): string | undefined {
  const cookieHeader = request.headers.get('Cookie');
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

function renderCallbackHtml(success: boolean, platform: string, data?: Record<string, unknown>, errorMsg?: string): Response {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', platform, ...(data || {}) }
    : { type: 'OAUTH_AUTH_ERROR', platform, error: errorMsg || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  return new Response(
    `<!doctype html><html><body style="font-family:system-ui,sans-serif;padding:24px;">
      <script>
        var msg = ${safeJson};
        if (window.opener) { window.opener.postMessage(msg, window.location.origin); window.close(); }
        else { window.location.href = '/'; }
      </script>
      <p>${success ? `${platform} connected.` : `Authentication failed: ${errorMsg || ''}`}</p>
    </body></html>`,
    { status: success ? 200 : 400, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  );
}

async function publishJobRecord(
  env: Env,
  job: {
    id: string;
    owner_id: string;
    post_id: string;
    platform: PlatformId;
    account_id: string;
    content: string;
    hashtags_text: string;
    media_url: string;
    media_type: 'none' | 'image' | 'video';
    attempts: number;
    max_attempts: number;
  },
): Promise<{ status: 'Published' | 'Failed' | 'Pending'; apiResponseId: string; error: string }> {
  const dayKey = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  const prefix = `${job.owner_id}_${job.platform}_`;
  const normalizedAccountId = job.account_id.startsWith(prefix)
    ? job.account_id.slice(prefix.length)
    : job.account_id;

  const tokenRow = await env.DB.prepare(
    'SELECT * FROM oauth_tokens WHERE owner_id = ? AND platform = ? AND (account_id = ? OR account_id = ? OR ? = "") LIMIT 1',
  )
    .bind(job.owner_id, job.platform, normalizedAccountId, job.account_id, job.account_id)
    .first<{
      id: string;
      account_id: string;
      account_name: string;
      encrypted_access_token: string;
      expires_at: number | null;
      status: string;
    }>();

  if (!tokenRow) {
    return {
      status: 'Failed',
      apiResponseId: '',
      error: `Integration Setup Required: No connected ${SPECS[job.platform].name} token found.`,
    };
  }

  if (tokenRow.status === 'expired' || (tokenRow.expires_at && tokenRow.expires_at <= Date.now())) {
    await env.DB.prepare('UPDATE oauth_tokens SET status = "expired" WHERE id = ?').bind(tokenRow.id).run();
    return { status: 'Failed', apiResponseId: '', error: `Token Expired: Reconnect ${tokenRow.account_name}.` };
  }

  const counterRow = await env.DB.prepare(
    'SELECT published_count FROM daily_publish_counters WHERE owner_id = ? AND account_id = ? AND day_key = ?',
  )
    .bind(job.owner_id, tokenRow.account_id, dayKey)
    .first<{ published_count: number }>();

  const usedToday = counterRow?.published_count ?? 0;
  if (usedToday >= FREE_DAILY_POSTS_PER_ACCOUNT) {
    return {
      status: 'Failed',
      apiResponseId: '',
      error: `Daily Limit Reached: ${tokenRow.account_name} reached ${FREE_DAILY_POSTS_PER_ACCOUNT} published posts today (UTC).`,
    };
  }

  const accessToken = await decryptString(tokenRow.encrypted_access_token, env.TOKEN_ENCRYPTION_KEY);
  const fullText = [job.content, job.hashtags_text]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, SPECS[job.platform].maxCharacters);

  let ok = false;
  let retryable = false;
  let apiResponseId = '';
  let errorMsg = '';

  try {
    if (job.platform === 'facebook') {
      let endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(tokenRow.account_id)}/feed`;
      let bodyPayload: Record<string, string> = { message: fullText, access_token: accessToken };
      if (job.media_type === 'image' && job.media_url) {
        endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(tokenRow.account_id)}/photos`;
        bodyPayload = { url: job.media_url, caption: fullText, access_token: accessToken };
      } else if (job.media_type === 'video' && job.media_url) {
        endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(tokenRow.account_id)}/videos`;
        bodyPayload = { file_url: job.media_url, description: fullText, access_token: accessToken };
      }
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        id?: string;
        post_id?: string;
        error?: { message?: string; code?: number };
      };
      if (data.error?.code === 190) {
        await env.DB.prepare('UPDATE oauth_tokens SET status = "expired" WHERE id = ?').bind(tokenRow.id).run();
      }
      apiResponseId = data.post_id || data.id || '';
      ok = resp.ok && Boolean(apiResponseId);
      retryable = !ok && (resp.status === 429 || resp.status >= 500);
      errorMsg = data.error?.message || (ok ? '' : `Facebook API HTTP ${resp.status}`);
    } else if (job.platform === 'instagram') {
      if (!job.media_url) {
        errorMsg = 'Instagram requires an HTTPS image or video URL.';
      } else {
        const containerResp = await fetch(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(tokenRow.account_id)}/media`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(
              job.media_type === 'video'
                ? { media_type: 'REELS', video_url: job.media_url, caption: fullText, access_token: accessToken }
                : { image_url: job.media_url, caption: fullText, access_token: accessToken },
            ),
          },
        );
        const container = (await containerResp.json().catch(() => ({}))) as {
          id?: string;
          error?: { message?: string; code?: number };
        };
        if (container.error?.code === 190) {
          await env.DB.prepare('UPDATE oauth_tokens SET status = "expired" WHERE id = ?').bind(tokenRow.id).run();
        }
        if (!containerResp.ok || !container.id) {
          retryable = containerResp.status === 429 || containerResp.status >= 500;
          errorMsg = container.error?.message || `Instagram Container HTTP ${containerResp.status}`;
        } else {
          const pubResp = await fetch(
            `https://graph.facebook.com/v21.0/${encodeURIComponent(tokenRow.account_id)}/media_publish`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ creation_id: container.id, access_token: accessToken }),
            },
          );
          const pub = (await pubResp.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
          apiResponseId = pub.id || '';
          ok = pubResp.ok && Boolean(apiResponseId);
          retryable = !ok && (pubResp.status === 429 || pubResp.status >= 500);
          errorMsg = pub.error?.message || (ok ? '' : `Instagram Publish HTTP ${pubResp.status}`);
        }
      }
    } else if (job.platform === 'x') {
      const resp = await fetch('https://api.twitter.com/2/tweets', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: fullText }),
      });
      const data = (await resp.json().catch(() => ({}))) as { data?: { id?: string }; detail?: string };
      apiResponseId = data.data?.id || '';
      ok = resp.ok && Boolean(apiResponseId);
      retryable = !ok && (resp.status === 429 || resp.status >= 500);
      errorMsg = data.detail || (ok ? '' : `X API HTTP ${resp.status}`);
    } else if (job.platform === 'linkedin') {
      const resp = await fetch('https://api.linkedin.com/v2/ugcPosts', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'X-Restli-Protocol-Version': '2.0.0',
        },
        body: JSON.stringify({
          author: `urn:li:person:${tokenRow.account_id}`,
          lifecycleState: 'PUBLISHED',
          specificContent: {
            'com.linkedin.ugc.ShareContent': { shareCommentary: { text: fullText }, shareMediaCategory: 'NONE' },
          },
          visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC' },
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { id?: string; message?: string };
      apiResponseId = data.id || '';
      ok = resp.ok && Boolean(apiResponseId);
      retryable = !ok && (resp.status === 429 || resp.status >= 500);
      errorMsg = data.message || (ok ? '' : `LinkedIn API HTTP ${resp.status}`);
    } else {
      errorMsg = `Publishing adapter for ${job.platform} requires configured app credentials.`;
    }
  } catch (err) {
    retryable = true;
    errorMsg = err instanceof Error ? err.message : 'Network error';
  }

  const nextAttempts = job.attempts + 1;

  if (ok && apiResponseId) {
    await env.DB.prepare(
      `INSERT INTO daily_publish_counters (owner_id, account_id, day_key, published_count, updated_at)
       VALUES (?, ?, ?, 1, ?)
       ON CONFLICT(owner_id, account_id, day_key) DO UPDATE SET published_count = published_count + 1, updated_at = ?`,
    )
      .bind(job.owner_id, tokenRow.account_id, dayKey, nowIso, nowIso)
      .run();

    await env.DB.prepare(
      'UPDATE scheduled_jobs SET status = "Published", attempts = ?, api_response_id = ?, last_error = "", updated_at = ? WHERE id = ?',
    )
      .bind(nextAttempts, apiResponseId, nowIso, job.id)
      .run();

    await env.DB.prepare(
      'UPDATE posts SET status = "Published", published_at = ?, api_response_id = ?, error_message = "", updated_at = ? WHERE id = ?',
    )
      .bind(nowIso, apiResponseId, nowIso, job.post_id)
      .run();

    await env.DB.prepare(
      'INSERT INTO notifications (id, owner_id, title, message, type, read, created_at, updated_at) VALUES (?, ?, ?, ?, "success", 0, ?, ?)',
    )
      .bind(
        `notif_${crypto.randomUUID()}`,
        job.owner_id,
        `Published to ${SPECS[job.platform].name}`,
        `Confirmed published (API ID: ${apiResponseId}).`,
        nowIso,
        nowIso,
      )
      .run();

    return { status: 'Published', apiResponseId, error: '' };
  }

  if (retryable && nextAttempts < job.max_attempts) {
    const nextRetry = Date.now() + Math.pow(2, nextAttempts) * 60_000;
    await env.DB.prepare(
      'UPDATE scheduled_jobs SET status = "Pending", attempts = ?, next_retry_at = ?, last_error = ?, updated_at = ? WHERE id = ?',
    )
      .bind(nextAttempts, nextRetry, errorMsg, nowIso, job.id)
      .run();
    return { status: 'Pending', apiResponseId: '', error: errorMsg };
  }

  await env.DB.prepare(
    'UPDATE scheduled_jobs SET status = "Failed", attempts = ?, last_error = ?, updated_at = ? WHERE id = ?',
  )
    .bind(nextAttempts, errorMsg, nowIso, job.id)
    .run();

  await env.DB.prepare(
    'UPDATE posts SET status = "Failed", error_message = ?, retry_count = ?, updated_at = ? WHERE id = ?',
  )
    .bind(errorMsg, nextAttempts, nowIso, job.post_id)
    .run();

  await env.DB.prepare(
    'INSERT INTO notifications (id, owner_id, title, message, type, read, created_at, updated_at) VALUES (?, ?, ?, ?, "error", 0, ?, ?)',
  )
    .bind(
      `notif_${crypto.randomUUID()}`,
      job.owner_id,
      `Failed to publish to ${SPECS[job.platform].name}`,
      errorMsg,
      nowIso,
      nowIso,
    )
    .run();

  return { status: 'Failed', apiResponseId: '', error: errorMsg };
}

async function runDueCronJobs(env: Env): Promise<void> {
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  const due = await env.DB.prepare(
    `SELECT * FROM scheduled_jobs
     WHERE status = 'Pending' AND run_at <= ? AND (next_retry_at IS NULL OR next_retry_at <= ?)
     ORDER BY run_at ASC LIMIT 25`,
  )
    .bind(nowIso, nowMs)
    .all<{
      id: string;
      owner_id: string;
      post_id: string;
      platform: PlatformId;
      account_id: string;
      content: string;
      hashtags_text: string;
      media_url: string;
      media_type: 'none' | 'image' | 'video';
      attempts: number;
      max_attempts: number;
    }>();

  for (const job of due.results) {
    // Atomic conditional lock prevents duplicate publishing across isolates
    const claimed = await env.DB.prepare(
      'UPDATE scheduled_jobs SET status = "Processing", updated_at = ? WHERE id = ? AND status = "Pending"',
    )
      .bind(nowIso, job.id)
      .run();

    if (claimed.meta.changes > 0) {
      await publishJobRecord(env, job);
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (pathname === '/api/health') {
      return jsonResp({ ok: true, runtime: 'cloudflare-workers', timestamp: new Date().toISOString() });
    }

    // OAuth Callbacks
    if (pathname.startsWith('/auth/callback/')) {
      const platform = pathname.replace('/auth/callback/', '').replace(/\/+$/, '') as PlatformId;
      const spec = SPECS[platform];
      if (!spec) return new Response('Unsupported platform', { status: 400 });

      const error = url.searchParams.get('error');
      const code = url.searchParams.get('code');
      const state = url.searchParams.get('state');
      const cookieNonce = getCookie(request, 'oauth_state_nonce');

      const clearCookieHeader = 'oauth_state_nonce=; HttpOnly; Secure; SameSite=None; Path=/auth/callback; Max-Age=0';

      if (error || !code || !state || !cookieNonce) {
        const resp = renderCallbackHtml(false, platform, undefined, error || 'Missing OAuth state');
        resp.headers.set('Set-Cookie', clearCookieHeader);
        return resp;
      }

      const stateRow = await env.DB.prepare('SELECT * FROM oauth_states WHERE state = ? AND platform = ?')
        .bind(state, platform)
        .first<{
          nonce_hash: string;
          owner_id: string;
          workspace_id: string;
          code_verifier: string | null;
          expires_at: number;
        }>();

      await env.DB.prepare('DELETE FROM oauth_states WHERE state = ?').bind(state).run();

      const actualHash = await sha256Hex(cookieNonce);
      if (!stateRow || stateRow.expires_at <= Date.now() || actualHash !== stateRow.nonce_hash) {
        const resp = renderCallbackHtml(false, platform, undefined, 'Invalid or expired OAuth state');
        resp.headers.set('Set-Cookie', clearCookieHeader);
        return resp;
      }

      const clientId = String(env[spec.clientIdKey] || '');
      const clientSecret = String(env[spec.clientSecretKey] || '');
      const redirectUri = `${getAppUrl(env, request)}/auth/callback/${platform}`;

      const bodyParams = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
      });
      if (!spec.useBasicAuth) {
        bodyParams.set(platform === 'tiktok' ? 'client_key' : 'client_id', clientId);
        bodyParams.set('client_secret', clientSecret);
      }
      if (stateRow.code_verifier) bodyParams.set('code_verifier', stateRow.code_verifier);

      const headers: Record<string, string> = {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      };
      if (spec.useBasicAuth) {
        headers['Authorization'] = `Basic ${btoa(`${clientId}:${clientSecret}`)}`;
      }

      const tokenResp = await fetch(spec.tokenUrl, { method: 'POST', headers, body: bodyParams });
      const tokenData = (await tokenResp.json().catch(() => ({}))) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        error?: string;
      };
      if (!tokenResp.ok || !tokenData.access_token) {
        const resp = renderCallbackHtml(false, platform, undefined, tokenData.error || 'Token exchange failed');
        resp.headers.set('Set-Cookie', clearCookieHeader);
        return resp;
      }

      if (platform === 'facebook' || platform === 'instagram') {
        const exchUrl = new URL('https://graph.facebook.com/v21.0/oauth/access_token');
        exchUrl.searchParams.set('grant_type', 'fb_exchange_token');
        exchUrl.searchParams.set('client_id', clientId);
        exchUrl.searchParams.set('client_secret', clientSecret);
        exchUrl.searchParams.set('fb_exchange_token', tokenData.access_token);
        const exchResp = await fetch(exchUrl.toString());
        const exchData = (await exchResp.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
        const longToken = exchData.access_token || tokenData.access_token;
        const expiresAt = Date.now() + (exchData.expires_in || 60 * 24 * 60 * 60) * 1000;

        const pagesResp = await fetch(
          `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token,picture{url},instagram_business_account{id,username,name,profile_picture_url}&access_token=${encodeURIComponent(longToken)}`,
        );
        const pages = (await pagesResp.json().catch(() => ({}))) as {
          data?: Array<{
            id: string;
            name: string;
            access_token: string;
            picture?: { data?: { url?: string } };
            instagram_business_account?: { id: string; username?: string; name?: string; profile_picture_url?: string };
          }>;
        };

        const accountsSaved: Array<Record<string, unknown>> = [];
        for (const page of pages.data || []) {
          const encPageToken = await encryptString(page.access_token, env.TOKEN_ENCRYPTION_KEY);
          const fbKey = `${stateRow.owner_id}:facebook:${page.id}`;
          await env.DB.prepare(
            `INSERT OR REPLACE INTO oauth_tokens (id, owner_id, platform, account_id, account_name, handle, avatar_url, encrypted_access_token, expires_at, scope, status, updated_at)
             VALUES (?, ?, 'facebook', ?, ?, ?, ?, ?, ?, ?, 'connected', ?)`,
          )
            .bind(
              fbKey,
              stateRow.owner_id,
              page.id,
              page.name,
              `Page ID: ${page.id}`,
              page.picture?.data?.url || '',
              encPageToken,
              expiresAt,
              META_SCOPES.join(','),
              Date.now(),
            )
            .run();
          accountsSaved.push({
            platform: 'facebook',
            workspaceId: stateRow.workspace_id,
            accountId: page.id,
            accountName: page.name,
            handle: `Page ID: ${page.id}`,
            avatarUrl: page.picture?.data?.url || '',
            tokenExpiresAt: new Date(expiresAt).toISOString(),
          });

          if (page.instagram_business_account?.id) {
            const ig = page.instagram_business_account;
            const igKey = `${stateRow.owner_id}:instagram:${ig.id}`;
            await env.DB.prepare(
              `INSERT OR REPLACE INTO oauth_tokens (id, owner_id, platform, account_id, account_name, handle, avatar_url, encrypted_access_token, expires_at, scope, status, updated_at)
               VALUES (?, ?, 'instagram', ?, ?, ?, ?, ?, ?, ?, 'connected', ?)`,
            )
              .bind(
                igKey,
                stateRow.owner_id,
                ig.id,
                ig.name || ig.username || `Instagram ${ig.id}`,
                ig.username ? `@${ig.username}` : ig.id,
                ig.profile_picture_url || '',
                encPageToken,
                expiresAt,
                META_SCOPES.join(','),
                Date.now(),
              )
              .run();
            accountsSaved.push({
              platform: 'instagram',
              workspaceId: stateRow.workspace_id,
              accountId: ig.id,
              accountName: ig.name || ig.username || `Instagram ${ig.id}`,
              handle: ig.username ? `@${ig.username}` : ig.id,
              avatarUrl: ig.profile_picture_url || '',
              tokenExpiresAt: new Date(expiresAt).toISOString(),
            });
          }
        }

        const primary = accountsSaved.find((a) => a['platform'] === platform) || accountsSaved[0];
        const resp = renderCallbackHtml(true, platform, { account: primary, accounts: accountsSaved });
        resp.headers.set('Set-Cookie', clearCookieHeader);
        return resp;
      }

      const encAccess = await encryptString(tokenData.access_token, env.TOKEN_ENCRYPTION_KEY);
      const encRefresh = tokenData.refresh_token
        ? await encryptString(tokenData.refresh_token, env.TOKEN_ENCRYPTION_KEY)
        : null;
      const expiresAt = tokenData.expires_in ? Date.now() + tokenData.expires_in * 1000 : null;
      const accId = `${platform}_connected`;
      await env.DB.prepare(
        `INSERT OR REPLACE INTO oauth_tokens (id, owner_id, platform, account_id, account_name, handle, avatar_url, encrypted_access_token, encrypted_refresh_token, expires_at, scope, status, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, '', 'connected', ?)`,
      )
        .bind(
          `${stateRow.owner_id}:${platform}:${accId}`,
          stateRow.owner_id,
          platform,
          accId,
          `${spec.name} Account`,
          `@${platform}`,
          encAccess,
          encRefresh,
          expiresAt,
          Date.now(),
        )
        .run();

      const resp = renderCallbackHtml(true, platform, {
        account: {
          platform,
          workspaceId: stateRow.workspace_id,
          accountId: accId,
          accountName: `${spec.name} Account`,
          handle: `@${platform}`,
          avatarUrl: '',
          tokenExpiresAt: expiresAt ? new Date(expiresAt).toISOString() : '',
        },
      });
      resp.headers.set('Set-Cookie', clearCookieHeader);
      return resp;
    }

    // Authenticated API routes
    if (pathname.startsWith('/api/')) {
      const authUser = await verifyFirebaseToken(request, env);
      if (!authUser) return jsonResp({ error: 'Unauthorized or unverified Firebase ID token' }, 401);

      const appUrl = getAppUrl(env, request);
      const dayKey = new Date().toISOString().slice(0, 10);

      if (pathname === '/api/integrations/platforms' && request.method === 'GET') {
        const tokensRes = await env.DB.prepare(
          'SELECT owner_id, platform, account_id, account_name, handle, avatar_url, expires_at, status FROM oauth_tokens WHERE owner_id = ?',
        )
          .bind(authUser.uid)
          .all<{
            platform: PlatformId;
            account_id: string;
            account_name: string;
            handle: string;
            avatar_url: string;
            expires_at: number | null;
            status: string;
          }>();

        const countsRes = await env.DB.prepare(
          'SELECT account_id, published_count FROM daily_publish_counters WHERE owner_id = ? AND day_key = ?',
        )
          .bind(authUser.uid, dayKey)
          .all<{ account_id: string; published_count: number }>();
        const countMap = new Map(countsRes.results.map((r) => [r.account_id, r.published_count]));

        const platforms = (Object.keys(SPECS) as PlatformId[]).map((id) => {
          const spec = SPECS[id];
          const configured = Boolean(env[spec.clientIdKey] && env[spec.clientSecretKey]);
          const matches = tokensRes.results.filter((t) => t.platform === id);
          const primary = matches[0] || null;
          const expired = primary
            ? primary.status === 'expired' || Boolean(primary.expires_at && primary.expires_at <= Date.now())
            : false;

          return {
            id: spec.id,
            name: spec.name,
            configured,
            status: primary ? (expired ? 'expired' : 'connected') : configured ? 'disconnected' : 'setup_required',
            callbackUrl: `${appUrl}/auth/callback/${id}`,
            clientIdEnv: spec.clientIdKey,
            clientSecretEnv: spec.clientSecretKey,
            developerPortalUrl: spec.developerPortalUrl,
            publishingNotes: spec.publishingNotes,
            maxCharacters: spec.maxCharacters,
            mediaRequired: spec.mediaRequired,
            supportedMedia: spec.supportedMedia,
            connectedAccounts: matches.map((m) => ({
              accountId: m.account_id,
              accountName: m.account_name,
              handle: m.handle,
              avatarUrl: m.avatar_url,
              expiresAt: m.expires_at ? new Date(m.expires_at).toISOString() : '',
              dailyPublishedCount: countMap.get(m.account_id) ?? 0,
              dailyLimit: FREE_DAILY_POSTS_PER_ACCOUNT,
            })),
            connectedAccount: primary
              ? {
                  accountId: primary.account_id,
                  accountName: primary.account_name,
                  handle: primary.handle,
                  avatarUrl: primary.avatar_url,
                  expiresAt: primary.expires_at ? new Date(primary.expires_at).toISOString() : '',
                  dailyPublishedCount: countMap.get(primary.account_id) ?? 0,
                  dailyLimit: FREE_DAILY_POSTS_PER_ACCOUNT,
                }
              : null,
          };
        });

        return jsonResp({ appUrl, dailyLimitPerAccount: FREE_DAILY_POSTS_PER_ACCOUNT, platforms });
      }

      const oauthUrlMatch = pathname.match(/^\/api\/oauth\/([^/]+)\/url$/);
      if (oauthUrlMatch && request.method === 'GET') {
        const platform = oauthUrlMatch[1] as PlatformId;
        const spec = SPECS[platform];
        if (!spec) return jsonResp({ error: 'Unsupported platform' }, 400);
        const clientId = String(env[spec.clientIdKey] || '');
        const clientSecret = String(env[spec.clientSecretKey] || '');
        if (!clientId || !clientSecret) {
          return jsonResp(
            {
              setupRequired: true,
              platform: spec.id,
              name: spec.name,
              error: `Integration Setup Required: Configure ${spec.clientIdKey} and ${spec.clientSecretKey} in Cloudflare Worker Secrets.`,
              callbackUrl: `${appUrl}/auth/callback/${spec.id}`,
            },
            400,
          );
        }

        const existingChannels = await env.DB.prepare(
          'SELECT COUNT(*) as cnt FROM oauth_tokens WHERE owner_id = ?',
        )
          .bind(authUser.uid)
          .first<{ cnt: number }>();
        if ((existingChannels?.cnt ?? 0) >= FREE_CHANNEL_LIMIT) {
          return jsonResp(
            { error: `Free Plan allows up to ${FREE_CHANNEL_LIMIT} connected social media accounts.` },
            403,
          );
        }

        const state = toBase64Url(crypto.getRandomValues(new Uint8Array(24)));
        const nonce = toBase64Url(crypto.getRandomValues(new Uint8Array(24)));
        const nonceHash = await sha256Hex(nonce);
        let codeVerifier: string | null = null;
        let codeChallenge: string | null = null;
        if (spec.usesPkce) {
          codeVerifier = toBase64Url(crypto.getRandomValues(new Uint8Array(36)));
          const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));
          codeChallenge = toBase64Url(new Uint8Array(digest));
        }

        const workspaceId = url.searchParams.get('workspaceId') || `${authUser.uid}_default`;
        await env.DB.prepare(
          'INSERT INTO oauth_states (state, nonce_hash, platform, owner_id, workspace_id, code_verifier, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        )
          .bind(state, nonceHash, platform, authUser.uid, workspaceId, codeVerifier, Date.now() + 600_000)
          .run();

        const params = new URLSearchParams({
          response_type: 'code',
          redirect_uri: `${appUrl}/auth/callback/${platform}`,
          scope: spec.scopes.join(platform === 'x' || platform === 'youtube' || platform === 'linkedin' ? ' ' : ','),
          state,
        });
        params.set(platform === 'tiktok' ? 'client_key' : 'client_id', clientId);
        if (codeChallenge) {
          params.set('code_challenge', codeChallenge);
          params.set('code_challenge_method', 'S256');
        }

        return jsonResp(
          { url: `${spec.authorizeUrl}?${params.toString()}` },
          200,
          {
            'Set-Cookie': `oauth_state_nonce=${nonce}; HttpOnly; Secure; SameSite=None; Path=/auth/callback; Max-Age=600`,
          },
        );
      }

      if (pathname === '/api/scheduler/register' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as { jobs?: Array<Record<string, unknown>> };
        const nowIso = new Date().toISOString();
        const saved = [];
        for (const item of (body.jobs || []).slice(0, 10)) {
          const jobId = String(item['id'] || `job_${crypto.randomUUID()}`);
          const postId = String(item['postId'] || '');
          const platform = String(item['platform'] || '') as PlatformId;
          if (!SPECS[platform] || !postId) continue;
          await env.DB.prepare(
            `INSERT OR REPLACE INTO scheduled_jobs (id, owner_id, post_id, platform, account_id, content, hashtags_text, media_url, media_type, status, run_at, attempts, max_attempts, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, 0, 3, ?, ?)`,
          )
            .bind(
              jobId,
              authUser.uid,
              postId,
              platform,
              String(item['accountId'] || ''),
              String(item['content'] || '').slice(0, 5000),
              String(item['hashtagsText'] || '').slice(0, 1000),
              String(item['mediaUrl'] || '').slice(0, 1000),
              item['mediaType'] === 'image' || item['mediaType'] === 'video' ? item['mediaType'] : 'none',
              String(item['runAt'] || nowIso),
              nowIso,
              nowIso,
            )
            .run();
          saved.push({ id: jobId, postId, platform, status: 'Pending' });
        }
        return jsonResp({ ok: true, jobs: saved });
      }

      if (pathname === '/api/scheduler/publish-now' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as { jobs?: Array<Record<string, unknown>> };
        const nowIso = new Date().toISOString();
        const results = [];
        for (const item of (body.jobs || []).slice(0, 10)) {
          const jobId = String(item['id'] || `job_${crypto.randomUUID()}`);
          const postId = String(item['postId'] || '');
          const platform = String(item['platform'] || '') as PlatformId;
          if (!SPECS[platform] || !postId) continue;
          const jobRecord = {
            id: jobId,
            owner_id: authUser.uid,
            post_id: postId,
            platform,
            account_id: String(item['accountId'] || ''),
            content: String(item['content'] || '').slice(0, 5000),
            hashtags_text: String(item['hashtagsText'] || '').slice(0, 1000),
            media_url: String(item['mediaUrl'] || '').slice(0, 1000),
            media_type: (item['mediaType'] === 'image' || item['mediaType'] === 'video'
              ? item['mediaType']
              : 'none') as 'none' | 'image' | 'video',
            attempts: 0,
            max_attempts: 3,
          };
          await env.DB.prepare(
            `INSERT OR REPLACE INTO scheduled_jobs (id, owner_id, post_id, platform, account_id, content, hashtags_text, media_url, media_type, status, run_at, attempts, max_attempts, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Processing', ?, 0, 3, ?, ?)`,
          )
            .bind(
              jobRecord.id,
              jobRecord.owner_id,
              jobRecord.post_id,
              jobRecord.platform,
              jobRecord.account_id,
              jobRecord.content,
              jobRecord.hashtags_text,
              jobRecord.media_url,
              jobRecord.media_type,
              nowIso,
              nowIso,
              nowIso,
            )
            .run();

          const res = await publishJobRecord(env, jobRecord);
          results.push({
            id: jobRecord.id,
            platform: jobRecord.platform,
            accountId: jobRecord.account_id,
            status: res.status,
            attempts: 1,
            lastError: res.error,
            apiResponseId: res.apiResponseId,
          });
        }
        return jsonResp({ ok: true, results });
      }

      if (pathname === '/api/scheduler/jobs' && request.method === 'GET') {
        const res = await env.DB.prepare(
          'SELECT id, post_id as postId, platform, account_id as accountId, status, run_at as runAt, attempts, last_error as lastError, api_response_id as apiResponseId FROM scheduled_jobs WHERE owner_id = ? ORDER BY run_at DESC LIMIT 100',
        )
          .bind(authUser.uid)
          .all();
        return jsonResp({ jobs: res.results });
      }

      const oauthRefreshMatch = pathname.match(/^\/api\/oauth\/([^/]+)\/refresh$/);
      if (oauthRefreshMatch && request.method === 'POST') {
        const platform = oauthRefreshMatch[1] as PlatformId;
        const spec = SPECS[platform];
        if (!spec) return jsonResp({ error: 'Unsupported platform' }, 400);
        const body = (await request.json().catch(() => ({}))) as { accountId?: string };
        const rawId = String(body.accountId || '');
        const prefix = `${authUser.uid}_${platform}_`;
        const normId = rawId.startsWith(prefix) ? rawId.slice(prefix.length) : rawId;

        const tokenRow = await env.DB.prepare(
          'SELECT * FROM oauth_tokens WHERE owner_id = ? AND platform = ? AND (account_id = ? OR ? = "") LIMIT 1',
        )
          .bind(authUser.uid, platform, normId, rawId)
          .first<{
            id: string;
            encrypted_access_token: string;
            encrypted_refresh_token: string | null;
          }>();
        if (!tokenRow) return jsonResp({ error: `No connected ${spec.name} token found.` }, 404);

        if (platform === 'facebook' || platform === 'instagram') {
          const currentToken = await decryptString(tokenRow.encrypted_access_token, env.TOKEN_ENCRYPTION_KEY);
          const exchUrl = new URL('https://graph.facebook.com/v21.0/oauth/access_token');
          exchUrl.searchParams.set('grant_type', 'fb_exchange_token');
          exchUrl.searchParams.set('client_id', String(env[spec.clientIdKey] || ''));
          exchUrl.searchParams.set('client_secret', String(env[spec.clientSecretKey] || ''));
          exchUrl.searchParams.set('fb_exchange_token', currentToken);
          const resp = await fetch(exchUrl.toString());
          const data = (await resp.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
          const nextToken = data.access_token || currentToken;
          const nextExp = Date.now() + (data.expires_in || 60 * 24 * 60 * 60) * 1000;
          const encNext = await encryptString(nextToken, env.TOKEN_ENCRYPTION_KEY);
          await env.DB.prepare(
            'UPDATE oauth_tokens SET encrypted_access_token = ?, expires_at = ?, status = "connected", updated_at = ? WHERE id = ?',
          )
            .bind(encNext, nextExp, Date.now(), tokenRow.id)
            .run();
          return jsonResp({ ok: true, tokenExpiresAt: new Date(nextExp).toISOString() });
        }

        if (!tokenRow.encrypted_refresh_token) {
          return jsonResp({ error: `Token refresh unavailable for ${spec.name}. Reconnect via OAuth.` }, 400);
        }
        const refreshTok = await decryptString(tokenRow.encrypted_refresh_token, env.TOKEN_ENCRYPTION_KEY);
        const clientId = String(env[spec.clientIdKey] || '');
        const clientSecret = String(env[spec.clientSecretKey] || '');
        const headers: Record<string, string> = {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        };
        const params = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshTok });
        if (spec.useBasicAuth) {
          headers['Authorization'] = `Basic ${btoa(`${clientId}:${clientSecret}`)}`;
        } else {
          params.set(platform === 'tiktok' ? 'client_key' : 'client_id', clientId);
          params.set('client_secret', clientSecret);
        }
        const resp = await fetch(spec.tokenUrl, { method: 'POST', headers, body: params });
        const data = (await resp.json().catch(() => ({}))) as {
          access_token?: string;
          refresh_token?: string;
          expires_in?: number;
          error?: string;
        };
        if (!resp.ok || !data.access_token) {
          return jsonResp({ error: data.error || 'Refresh rejected by provider' }, 400);
        }
        const nextExp = data.expires_in ? Date.now() + data.expires_in * 1000 : null;
        const encAcc = await encryptString(data.access_token, env.TOKEN_ENCRYPTION_KEY);
        const encRef = data.refresh_token
          ? await encryptString(data.refresh_token, env.TOKEN_ENCRYPTION_KEY)
          : tokenRow.encrypted_refresh_token;
        await env.DB.prepare(
          'UPDATE oauth_tokens SET encrypted_access_token = ?, encrypted_refresh_token = ?, expires_at = ?, status = "connected", updated_at = ? WHERE id = ?',
        )
          .bind(encAcc, encRef, nextExp, Date.now(), tokenRow.id)
          .run();
        return jsonResp({ ok: true, tokenExpiresAt: nextExp ? new Date(nextExp).toISOString() : '' });
      }

      const oauthDisconnectMatch = pathname.match(/^\/api\/oauth\/([^/]+)\/disconnect$/);
      if (oauthDisconnectMatch && request.method === 'POST') {
        const platform = oauthDisconnectMatch[1] as PlatformId;
        if (!SPECS[platform]) return jsonResp({ error: 'Unsupported platform' }, 400);
        const body = (await request.json().catch(() => ({}))) as { accountId?: string };
        const rawId = String(body.accountId || '');
        const prefix = `${authUser.uid}_${platform}_`;
        const normId = rawId.startsWith(prefix) ? rawId.slice(prefix.length) : rawId;
        if (rawId) {
          await env.DB.prepare(
            'DELETE FROM oauth_tokens WHERE owner_id = ? AND platform = ? AND (account_id = ? OR account_id = ?)',
          )
            .bind(authUser.uid, platform, normId, rawId)
            .run();
        } else {
          await env.DB.prepare('DELETE FROM oauth_tokens WHERE owner_id = ? AND platform = ?')
            .bind(authUser.uid, platform)
            .run();
        }
        return jsonResp({ ok: true });
      }

      const retryMatch = pathname.match(/^\/api\/scheduler\/retry\/([^/]+)$/);
      if (retryMatch && request.method === 'POST') {
        const jobId = decodeURIComponent(retryMatch[1]);
        const jobRow = await env.DB.prepare('SELECT * FROM scheduled_jobs WHERE id = ? AND owner_id = ?')
          .bind(jobId, authUser.uid)
          .first<{
            id: string;
            owner_id: string;
            post_id: string;
            platform: PlatformId;
            account_id: string;
            content: string;
            hashtags_text: string;
            media_url: string;
            media_type: 'none' | 'image' | 'video';
            attempts: number;
            max_attempts: number;
          }>();
        if (!jobRow) return jsonResp({ error: 'Scheduled job not found' }, 404);
        const res = await publishJobRecord(env, jobRow);
        return jsonResp({
          ok: true,
          job: {
            status: res.status,
            lastError: res.error,
            apiResponseId: res.apiResponseId,
            attempts: jobRow.attempts + 1,
          },
        });
      }

      const cancelMatch = pathname.match(/^\/api\/scheduler\/cancel\/([^/]+)$/);
      if (cancelMatch && request.method === 'POST') {
        const jobId = decodeURIComponent(cancelMatch[1]);
        await env.DB.prepare(
          'UPDATE scheduled_jobs SET status = "Cancelled", updated_at = ? WHERE id = ? AND owner_id = ? AND status != "Published"',
        )
          .bind(new Date().toISOString(), jobId, authUser.uid)
          .run();
        return jsonResp({ ok: true });
      }

      if (pathname === '/api/analytics/sync' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as { accounts?: Array<{ platform?: PlatformId; accountId?: string }> };
        const results = (body.accounts || []).slice(0, 15).map((acc) => ({
          accountId: String(acc.accountId || ''),
          platform: acc.platform,
          available: false,
          message: 'Connect official platform insights scope in Meta / LinkedIn / X to sync post metrics.',
        }));
        return jsonResp({ results });
      }

      if (pathname === '/api/ai/generate' && request.method === 'POST') {
        if (!env.GEMINI_API_KEY) return jsonResp({ error: 'GEMINI_API_KEY not configured' }, 500);
        const body = (await request.json().catch(() => ({}))) as {
          mode?: string;
          topic?: string;
          platform?: string;
          language?: string;
          tone?: string;
          targetAudience?: string;
          existingDraft?: string;
        };
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: `Generate JSON with keys caption, hashtags (array), suggestedCta, ideas (array), calendarEntries (array) for mode=${body.mode}, topic=${body.topic}, platform=${body.platform}, language=${body.language}, tone=${body.tone}, audience=${body.targetAudience}. ${body.existingDraft || ''}`,
                    },
                  ],
                },
              ],
              generationConfig: { responseMimeType: 'application/json' },
            }),
          },
        );
        const gemData = (await resp.json().catch(() => ({}))) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = gemData.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!resp.ok || !text) return jsonResp({ error: 'Gemini API request failed' }, 500);
        return jsonResp({ ok: true, result: JSON.parse(text) });
      }

      return jsonResp({ error: 'API route not found' }, 404);
    }

    return env.ASSETS.fetch(request);
  },

  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runDueCronJobs(env));
  },
};
