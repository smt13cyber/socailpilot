import { getServerToken, markServerTokenExpired } from './oauthHelpers.ts';
import { PLATFORM_SPECS, isPlatformConfigured, type SocialPlatformId } from './oauthConfig.ts';

export const FREE_PLAN_DAILY_POSTS_PER_ACCOUNT = 5;

export interface ServerJob {
  id: string;
  ownerUid: string;
  postId: string;
  platform: SocialPlatformId;
  accountId: string;
  content: string;
  hashtagsText: string;
  mediaUrl: string;
  mediaType: 'none' | 'image' | 'video';
  runAt: string;
  status: 'Pending' | 'Processing' | 'Published' | 'Failed' | 'Cancelled';
  attempts: number;
  maxAttempts: number;
  nextRetryAt?: number;
  lastError: string;
  apiResponseId: string;
  updatedAt: string;
}

interface PublishResult {
  ok: boolean;
  retryable: boolean;
  tokenExpired?: boolean;
  apiResponseId?: string;
  error?: string;
}

const globalScheduler = globalThis as typeof globalThis & {
  __spJobs?: Map<string, ServerJob>;
  __spInFlight?: Set<string>;
  __spDailyCounters?: Map<string, number>;
  __spWorkerStarted?: boolean;
};

const jobsStore = (globalScheduler.__spJobs ??= new Map());
const inFlightSet = (globalScheduler.__spInFlight ??= new Set());
const dailyCounters = (globalScheduler.__spDailyCounters ??= new Map());

function getUtcDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getAccountDailyCount(ownerUid: string, accountId: string, dayKey = getUtcDayKey()): number {
  return dailyCounters.get(`${ownerUid}:${accountId}:${dayKey}`) ?? 0;
}

function incrementAccountDailyCount(ownerUid: string, accountId: string, dayKey = getUtcDayKey()): number {
  const key = `${ownerUid}:${accountId}:${dayKey}`;
  const next = (dailyCounters.get(key) ?? 0) + 1;
  dailyCounters.set(key, next);
  return next;
}

async function pollInstagramContainer(
  igContainerId: string,
  accessToken: string,
  maxPolls = 10,
): Promise<{ ready: boolean; error?: string }> {
  for (let i = 0; i < maxPolls; i++) {
    const resp = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(igContainerId)}?fields=status_code,status&access_token=${encodeURIComponent(accessToken)}`,
    );
    const data = (await resp.json().catch(() => ({}))) as {
      status_code?: string;
      status?: string;
      error?: { message?: string };
    };
    if (!resp.ok) {
      return { ready: false, error: data.error?.message || `Instagram status check failed (${resp.status})` };
    }
    if (data.status_code === 'FINISHED') {
      return { ready: true };
    }
    if (data.status_code === 'ERROR' || data.status_code === 'EXPIRED') {
      return { ready: false, error: data.status || `Instagram media container ${data.status_code}` };
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return { ready: false, error: 'Instagram media container processing timed out. Try again shortly.' };
}

async function dispatchToOfficialApi(job: ServerJob): Promise<PublishResult> {
  const spec = PLATFORM_SPECS[job.platform];
  if (!isPlatformConfigured(job.platform)) {
    return {
      ok: false,
      retryable: false,
      error: `Integration Setup Required: ${spec.name} API credentials (${spec.clientIdEnv} / ${spec.clientSecretEnv}) are not configured.`,
    };
  }

  const token = getServerToken(job.ownerUid, job.platform, job.accountId);
  if (!token) {
    return {
      ok: false,
      retryable: false,
      error: `Integration Setup Required: No active ${spec.name} OAuth access token found for account ${job.accountId || 'selected'}. Connect your account first.`,
    };
  }

  if (token.status === 'expired' || (token.expiresAt && token.expiresAt <= Date.now())) {
    markServerTokenExpired(job.ownerUid, job.platform, token.accountId);
    return {
      ok: false,
      retryable: false,
      tokenExpired: true,
      error: `Token Expired: ${spec.name} OAuth access token has expired. Reconnect the account in Social Accounts.`,
    };
  }

  const usedToday = getAccountDailyCount(job.ownerUid, token.accountId);
  if (usedToday >= FREE_PLAN_DAILY_POSTS_PER_ACCOUNT) {
    return {
      ok: false,
      retryable: false,
      error: `Daily Plan Limit Reached: ${token.accountName} has already published ${usedToday} / ${FREE_PLAN_DAILY_POSTS_PER_ACCOUNT} posts today (UTC).`,
    };
  }

  if (spec.mediaRequired && job.mediaType === 'none') {
    return {
      ok: false,
      retryable: false,
      error: `Platform Restriction: ${spec.name} requires ${spec.supportedMedia.join(' or ')} media.`,
    };
  }

  const fullText = [job.content, job.hashtagsText].filter(Boolean).join('\n\n').slice(0, spec.maxCharacters);

  try {
    if (job.platform === 'facebook') {
      let endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(token.accountId)}/feed`;
      let payload: Record<string, string> = { message: fullText, access_token: token.accessToken };

      if (job.mediaType === 'image' && job.mediaUrl) {
        endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(token.accountId)}/photos`;
        payload = { url: job.mediaUrl, caption: fullText, access_token: token.accessToken };
      } else if (job.mediaType === 'video' && job.mediaUrl) {
        endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(token.accountId)}/videos`;
        payload = { file_url: job.mediaUrl, description: fullText, access_token: token.accessToken };
      }

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = (await resp.json().catch(() => ({}))) as {
        id?: string;
        post_id?: string;
        error?: { message?: string; code?: number };
      };
      if (body.error?.code === 190) {
        markServerTokenExpired(job.ownerUid, 'facebook', token.accountId);
        return {
          ok: false,
          retryable: false,
          tokenExpired: true,
          error: `Facebook Page token expired: ${body.error.message || 'Reconnect Meta account'}`,
        };
      }
      const confirmedId = body.post_id || body.id;
      if (!resp.ok || !confirmedId) {
        return {
          ok: false,
          retryable: resp.status === 429 || resp.status >= 500,
          error: body.error?.message || `Facebook Graph API returned HTTP ${resp.status}`,
        };
      }
      return { ok: true, retryable: false, apiResponseId: confirmedId };
    }

    if (job.platform === 'instagram') {
      if (!job.mediaUrl) {
        return { ok: false, retryable: false, error: 'Instagram requires a publicly accessible HTTPS image or video URL.' };
      }
      const containerBody: Record<string, string> =
        job.mediaType === 'video'
          ? {
              media_type: 'REELS',
              video_url: job.mediaUrl,
              caption: fullText,
              access_token: token.accessToken,
            }
          : {
              image_url: job.mediaUrl,
              caption: fullText,
              access_token: token.accessToken,
            };

      const createResp = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(token.accountId)}/media`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(containerBody),
        },
      );
      const container = (await createResp.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string; code?: number };
      };
      if (container.error?.code === 190) {
        markServerTokenExpired(job.ownerUid, 'instagram', token.accountId);
        return {
          ok: false,
          retryable: false,
          tokenExpired: true,
          error: `Instagram token expired: ${container.error.message || 'Reconnect Meta account'}`,
        };
      }
      if (!createResp.ok || !container.id) {
        return {
          ok: false,
          retryable: createResp.status === 429 || createResp.status >= 500,
          error: container.error?.message || `Instagram Container API returned HTTP ${createResp.status}`,
        };
      }

      const poll = await pollInstagramContainer(container.id, token.accessToken);
      if (!poll.ready) {
        return { ok: false, retryable: true, error: poll.error };
      }

      const pubResp = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(token.accountId)}/media_publish`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            creation_id: container.id,
            access_token: token.accessToken,
          }),
        },
      );
      const pubData = (await pubResp.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string; code?: number };
      };
      if (!pubResp.ok || !pubData.id) {
        return {
          ok: false,
          retryable: pubResp.status === 429 || pubResp.status >= 500,
          error: pubData.error?.message || `Instagram Publish API returned HTTP ${pubResp.status}`,
        };
      }
      return { ok: true, retryable: false, apiResponseId: pubData.id };
    }

    if (job.platform === 'x') {
      const resp = await fetch('https://api.twitter.com/2/tweets', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: fullText }),
      });
      const body = (await resp.json().catch(() => ({}))) as { data?: { id?: string }; detail?: string; title?: string };
      if (resp.status === 401) {
        markServerTokenExpired(job.ownerUid, 'x', token.accountId);
      }
      if (!resp.ok || !body.data?.id) {
        return {
          ok: false,
          retryable: resp.status === 429 || resp.status >= 500,
          tokenExpired: resp.status === 401,
          error: body.detail || body.title || `X API returned HTTP ${resp.status}`,
        };
      }
      return { ok: true, retryable: false, apiResponseId: body.data.id };
    }

    if (job.platform === 'linkedin') {
      const resp = await fetch('https://api.linkedin.com/v2/ugcPosts', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token.accessToken}`,
          'Content-Type': 'application/json',
          'X-Restli-Protocol-Version': '2.0.0',
        },
        body: JSON.stringify({
          author: `urn:li:person:${token.accountId}`,
          lifecycleState: 'PUBLISHED',
          specificContent: {
            'com.linkedin.ugc.ShareContent': {
              shareCommentary: { text: fullText },
              shareMediaCategory: 'NONE',
            },
          },
          visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC' },
        }),
      });
      const body = (await resp.json().catch(() => ({}))) as { id?: string; message?: string };
      if (resp.status === 401) {
        markServerTokenExpired(job.ownerUid, 'linkedin', token.accountId);
      }
      if (!resp.ok || !body.id) {
        return {
          ok: false,
          retryable: resp.status === 429 || resp.status >= 500,
          tokenExpired: resp.status === 401,
          error: body.message || `LinkedIn API returned HTTP ${resp.status}`,
        };
      }
      return { ok: true, retryable: false, apiResponseId: body.id };
    }

    if (job.platform === 'pinterest') {
      const resp = await fetch('https://api.pinterest.com/v5/pins', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: fullText.slice(0, 100),
          description: fullText,
          media_source: { source_type: 'image_url', url: job.mediaUrl },
        }),
      });
      const body = (await resp.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!resp.ok || !body.id) {
        return {
          ok: false,
          retryable: resp.status === 429 || resp.status >= 500,
          error: body.message || `Pinterest API returned HTTP ${resp.status}`,
        };
      }
      return { ok: true, retryable: false, apiResponseId: body.id };
    }

    return {
      ok: false,
      retryable: false,
      error: `${spec.name} media upload requires multipart binary streaming configured with approved app credentials.`,
    };
  } catch (err) {
    return {
      ok: false,
      retryable: true,
      error: err instanceof Error ? err.message : 'Network error during platform API call',
    };
  }
}

export async function processJob(jobId: string): Promise<ServerJob | null> {
  const job = jobsStore.get(jobId);
  if (!job) return null;
  if (job.status === 'Published' || job.status === 'Cancelled') return job;
  if (inFlightSet.has(jobId)) return job;

  inFlightSet.add(jobId);
  try {
    job.status = 'Processing';
    job.attempts += 1;
    job.updatedAt = new Date().toISOString();

    const result = await dispatchToOfficialApi(job);
    if (result.ok && result.apiResponseId) {
      const token = getServerToken(job.ownerUid, job.platform, job.accountId);
      incrementAccountDailyCount(job.ownerUid, token?.accountId || job.accountId || job.platform);
      job.status = 'Published';
      job.apiResponseId = result.apiResponseId;
      job.lastError = '';
      job.nextRetryAt = undefined;
    } else if (result.retryable && job.attempts < job.maxAttempts) {
      const backoffMs = Math.pow(2, job.attempts) * 15_000;
      job.status = 'Pending';
      job.nextRetryAt = Date.now() + backoffMs;
      job.lastError = `${result.error || 'Transient error'} (retry ${job.attempts}/${job.maxAttempts} scheduled)`;
    } else {
      job.status = 'Failed';
      job.lastError = result.error || 'Publishing failed';
      job.nextRetryAt = undefined;
    }
    job.updatedAt = new Date().toISOString();
    jobsStore.set(jobId, job);
    return job;
  } finally {
    inFlightSet.delete(jobId);
  }
}

export function registerJob(
  job: Omit<ServerJob, 'attempts' | 'maxAttempts' | 'lastError' | 'apiResponseId' | 'updatedAt'>,
): ServerJob {
  const existing = jobsStore.get(job.id);
  if (existing && existing.status === 'Published') {
    return existing;
  }
  const record: ServerJob = {
    ...job,
    attempts: existing?.attempts ?? 0,
    maxAttempts: 3,
    lastError: '',
    apiResponseId: existing?.apiResponseId ?? '',
    updatedAt: new Date().toISOString(),
  };
  jobsStore.set(record.id, record);
  return record;
}

export function cancelJob(ownerUid: string, jobId: string): ServerJob | null {
  const job = jobsStore.get(jobId);
  if (!job || job.ownerUid !== ownerUid) return null;
  if (job.status === 'Published') return job;
  job.status = 'Cancelled';
  job.updatedAt = new Date().toISOString();
  jobsStore.set(jobId, job);
  return job;
}

export function listUserJobs(ownerUid: string): ServerJob[] {
  const result: ServerJob[] = [];
  for (const job of jobsStore.values()) {
    if (job.ownerUid === ownerUid) {
      result.push(job);
    }
  }
  return result;
}

export function listAllJobsForAdmin(): ServerJob[] {
  return Array.from(jobsStore.values());
}

export function startBackgroundSchedulerWorker(): void {
  if (globalScheduler.__spWorkerStarted) return;
  globalScheduler.__spWorkerStarted = true;

  setInterval(() => {
    const now = Date.now();
    for (const job of jobsStore.values()) {
      if (job.status !== 'Pending') continue;
      if (inFlightSet.has(job.id)) continue;
      const runAtMs = Date.parse(job.runAt);
      const dueByTime = !Number.isNaN(runAtMs) && runAtMs <= now;
      const dueByRetry = job.nextRetryAt !== undefined ? job.nextRetryAt <= now : true;
      if (dueByTime && dueByRetry) {
        void processJob(job.id);
      }
    }
  }, 15_000);
}
