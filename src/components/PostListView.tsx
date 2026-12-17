import React, { useMemo, useState } from 'react';
import { Edit3, RefreshCw, Search, Trash2, XCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  createNotification,
  deletePostDocument,
  logAuditEvent,
  updatePostExecutionState,
} from '../services/firestoreService';
import { PLATFORM_META, type PostDoc, type SocialPlatformId } from '../types/socialpilot';
import { PlatformBadge } from './PlatformIcon';

interface PostListViewProps {
  mode: 'scheduled' | 'published' | 'drafts';
  onEditPost: (post: PostDoc) => void;
  onCreateNew: () => void;
}

export function PostListView({ mode, onEditPost, onCreateNew }: PostListViewProps) {
  const { user, posts, scheduledJobs, apiFetch } = useAuth();
  const [search, setSearch] = useState('');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const title =
    mode === 'scheduled'
      ? 'Scheduled Posts & Queue'
      : mode === 'published'
        ? 'Published Posts'
        : 'Saved Drafts';

  const filteredPosts = useMemo(() => {
    return posts
      .filter((p) => {
        if (mode === 'drafts') return p.status === 'Draft';
        if (mode === 'published') return p.status === 'Published';
        return (
          p.status === 'Scheduled' ||
          p.status === 'Processing' ||
          p.status === 'Failed' ||
          p.status === 'Cancelled'
        );
      })
      .filter((p) => {
        if (platformFilter !== 'all' && !p.platforms.includes(platformFilter as SocialPlatformId)) {
          return false;
        }
        if (search.trim()) {
          const q = search.toLowerCase();
          return p.content.toLowerCase().includes(q) || p.hashtagsText.toLowerCase().includes(q);
        }
        return true;
      });
  }, [posts, mode, platformFilter, search]);

  const handleSyncWorker = async () => {
    setSyncNotice(null);
    try {
      const data = await apiFetch<{
        jobs: Array<{
          postId: string;
          status: 'Pending' | 'Processing' | 'Published' | 'Failed' | 'Cancelled';
          lastError: string;
          apiResponseId: string;
          attempts: number;
        }>;
      }>('/api/scheduler/jobs');

      let updatedCount = 0;
      for (const job of data.jobs) {
        const local = posts.find((p) => p.id === job.postId);
        if (!local) continue;
        if (job.status === 'Published' && local.status !== 'Published') {
          await updatePostExecutionState(local.id, {
            status: 'Published',
            publishedAt: new Date().toISOString(),
            apiResponseId: job.apiResponseId,
            retryCount: job.attempts,
          });
          updatedCount += 1;
        } else if (job.status === 'Failed' && local.status !== 'Failed') {
          await updatePostExecutionState(local.id, {
            status: 'Failed',
            errorMessage: job.lastError,
            retryCount: job.attempts,
          });
          if (user) {
            await createNotification({
              ownerId: user.uid,
              title: 'Scheduled post failed',
              message: job.lastError || 'Background publishing failed. Check Social Accounts and retry.',
              type: 'error',
            });
          }
          updatedCount += 1;
        }
      }
      setSyncNotice(
        updatedCount > 0
          ? `Synced ${updatedCount} post status updates from background scheduler.`
          : 'All post statuses are up to date with server queue.',
      );
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Unable to sync server queue.');
    }
  };

  const handleRetryPost = async (post: PostDoc) => {
    const job = scheduledJobs.find((j) => j.postId === post.id);
    if (!job) return;
    setBusyId(post.id);
    try {
      const res = await apiFetch<{
        job: { status: string; lastError: string; apiResponseId: string; attempts: number };
      }>(`/api/scheduler/retry/${encodeURIComponent(job.id)}`, { method: 'POST' });

      await updatePostExecutionState(post.id, {
        status: res.job.status === 'Published' ? 'Published' : 'Failed',
        publishedAt: res.job.status === 'Published' ? new Date().toISOString() : '',
        errorMessage: res.job.lastError,
        retryCount: res.job.attempts,
        apiResponseId: res.job.apiResponseId,
      });
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Retry failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (post: PostDoc) => {
    setBusyId(post.id);
    try {
      const job = scheduledJobs.find((j) => j.postId === post.id);
      if (job) {
        await apiFetch(`/api/scheduler/cancel/${encodeURIComponent(job.id)}`, { method: 'POST' }).catch(() => {});
      }
      await updatePostExecutionState(post.id, {
        status: 'Cancelled',
        errorMessage: 'Cancelled by user',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (post: PostDoc) => {
    setBusyId(post.id);
    try {
      await deletePostDocument(post.id);
      if (user) {
        await logAuditEvent({
          ownerId: user.uid,
          actorEmail: user.email || '',
          action: 'POST_DELETED',
          resourceType: 'posts',
          resourceId: post.id,
          details: `Deleted ${post.status} post`,
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {mode === 'scheduled' && 'Track pending jobs, failed retries, and scheduled publication times.'}
            {mode === 'published' && 'Only posts confirmed by official platform APIs appear as Published.'}
            {mode === 'drafts' && 'Unlimited saved drafts ready for editing and scheduling.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {mode === 'scheduled' && (
            <button
              type="button"
              onClick={() => void handleSyncWorker()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Sync Queue
            </button>
          )}
          <button
            type="button"
            onClick={onCreateNew}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            + Create Post
          </button>
        </div>
      </div>

      {syncNotice && (
        <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
          {syncNotice}
        </div>
      )}

      {/* Search & Platform Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search posts or hashtags..."
            className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
          />
        </div>
        <select
          aria-label="Filter by platform"
          value={platformFilter}
          onChange={(e) => setPlatformFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200"
        >
          <option value="all">All Platforms</option>
          {(Object.keys(PLATFORM_META) as SocialPlatformId[]).map((p) => (
            <option key={p} value={p}>
              {PLATFORM_META[p].label}
            </option>
          ))}
        </select>
      </div>

      {filteredPosts.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-400">No posts found in this view.</p>
          <button
            type="button"
            onClick={onCreateNew}
            className="mt-4 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
          >
            Create New Post
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPosts.map((post) => (
            <div
              key={post.id}
              className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
            >
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span
                    className={`font-semibold ${
                      post.status === 'Published'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : post.status === 'Failed'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-indigo-600 dark:text-indigo-400'
                    }`}
                  >
                    {post.status}
                  </span>
                  {post.scheduledFor && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(post.scheduledFor).toLocaleString()} ({post.timezone})
                      </span>
                    </>
                  )}
                  {post.apiResponseId && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">API ID: {post.apiResponseId}</span>
                    </>
                  )}
                </div>

                <p className="text-sm text-slate-900 dark:text-slate-100 whitespace-pre-wrap break-words">
                  {post.content}
                </p>

                {post.hashtagsText && (
                  <p className="text-xs text-indigo-600 dark:text-indigo-400">{post.hashtagsText}</p>
                )}

                {post.errorMessage && (
                  <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 p-2.5 rounded-lg border border-red-200 dark:border-red-900">
                    {post.errorMessage}
                  </p>
                )}

                <div className="flex items-center gap-1.5 pt-1">
                  {post.platforms.map((p) => (
                    <PlatformBadge key={p} platform={p} size="sm" />
                  ))}
                </div>
              </div>

              <div className="flex sm:flex-col items-end gap-2 shrink-0">
                {post.status !== 'Published' && (
                  <button
                    type="button"
                    onClick={() => onEditPost(post)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                )}
                {post.status === 'Failed' && (
                  <button
                    type="button"
                    disabled={busyId === post.id}
                    onClick={() => void handleRetryPost(post)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry
                  </button>
                )}
                {post.status === 'Scheduled' && (
                  <button
                    type="button"
                    disabled={busyId === post.id}
                    onClick={() => void handleCancel(post)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-xs font-medium text-amber-700 dark:text-amber-300"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === post.id}
                  onClick={() => void handleDelete(post)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
