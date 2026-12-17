import React, { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Edit3, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  deletePostDocument,
  logAuditEvent,
  savePostDocument,
} from '../services/firestoreService';
import {
  PLATFORM_META,
  type PostDoc,
  type PostStatus,
  type SocialPlatformId,
} from '../types/socialpilot';
import { PlatformBadge } from './PlatformIcon';

type CalendarViewMode = 'month' | 'week' | 'day';

interface ContentCalendarViewProps {
  onEditPost: (post: PostDoc) => void;
  onCreateNew: () => void;
}

export function ContentCalendarView({ onEditPost, onCreateNew }: ContentCalendarViewProps) {
  const { user, workspace, posts, apiFetch } = useAuth();
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [anchorDate, setAnchorDate] = useState(() => new Date());
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [rescheduleTarget, setRescheduleTarget] = useState<PostDoc | null>(null);
  const [newScheduleTime, setNewScheduleTime] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filteredPosts = useMemo(() => {
    return posts.filter((post) => {
      if (statusFilter === 'all') {
        if (post.status === 'Draft') return false;
      } else if (post.status !== statusFilter) {
        return false;
      }
      if (platformFilter !== 'all' && !post.platforms.includes(platformFilter as SocialPlatformId)) {
        return false;
      }
      return Boolean(post.scheduledFor || post.publishedAt);
    });
  }, [posts, platformFilter, statusFilter]);

  const getPostDateKey = (post: PostDoc) => {
    const raw = post.scheduledFor || post.publishedAt;
    if (!raw) return '';
    return new Date(raw).toISOString().slice(0, 10);
  };

  const shiftAnchor = (delta: number) => {
    const next = new Date(anchorDate);
    if (viewMode === 'month') next.setMonth(next.getMonth() + delta);
    else if (viewMode === 'week') next.setDate(next.getDate() + delta * 7);
    else next.setDate(next.getDate() + delta);
    setAnchorDate(next);
  };

  const calendarDays = useMemo(() => {
    const year = anchorDate.getFullYear();
    const month = anchorDate.getMonth();
    if (viewMode === 'day') {
      return [new Date(anchorDate)];
    }
    if (viewMode === 'week') {
      const start = new Date(anchorDate);
      start.setDate(start.getDate() - start.getDay());
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return d;
      });
    }
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const start = new Date(year, month, 1 - startOffset);
    return Array.from({ length: 35 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [anchorDate, viewMode]);

  const handleDelete = async (post: PostDoc) => {
    setBusyId(post.id);
    try {
      await deletePostDocument(post.id);
      if (user) {
        await logAuditEvent({
          ownerId: user.uid,
          actorEmail: user.email || '',
          action: 'CALENDAR_POST_DELETED',
          resourceType: 'posts',
          resourceId: post.id,
          details: `Deleted ${post.status} post from calendar`,
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRescheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget || !newScheduleTime || !user) return;
    setBusyId(rescheduleTarget.id);
    try {
      const iso = new Date(newScheduleTime).toISOString();
      await savePostDocument({
        existingPostId: rescheduleTarget.id,
        ownerId: user.uid,
        workspaceId: rescheduleTarget.workspaceId,
        content: rescheduleTarget.content,
        hashtagsText: rescheduleTarget.hashtagsText,
        mediaUrl: rescheduleTarget.mediaUrl,
        mediaType: rescheduleTarget.mediaType,
        platforms: rescheduleTarget.platforms,
        targetAccountIds: rescheduleTarget.targetAccountIds,
        status: 'Scheduled',
        scheduledFor: iso,
        timezone: rescheduleTarget.timezone || workspace?.timezone || 'UTC',
      });
      await apiFetch('/api/scheduler/register', {
        method: 'POST',
        body: JSON.stringify({
          jobs: rescheduleTarget.platforms.map((platform) => ({
            id: `resched_${rescheduleTarget.id}_${platform}`,
            postId: rescheduleTarget.id,
            platform,
            accountId: rescheduleTarget.targetAccountIds[0] || '',
            content: rescheduleTarget.content,
            hashtagsText: rescheduleTarget.hashtagsText,
            mediaUrl: rescheduleTarget.mediaUrl,
            mediaType: rescheduleTarget.mediaType,
            runAt: iso,
          })),
        }),
      });
      setRescheduleTarget(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Content Calendar
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Timezone: <span className="font-medium text-slate-900 dark:text-slate-100">{workspace?.timezone || 'UTC'}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            {(['month', 'week', 'day'] as CalendarViewMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                  viewMode === m
                    ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {m}ly
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by platform"
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200"
          >
            <option value="all">All Platforms</option>
            {(Object.keys(PLATFORM_META) as SocialPlatformId[]).map((p) => (
              <option key={p} value={p}>
                {PLATFORM_META[p].label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200"
          >
            <option value="all">Scheduled &amp; Published</option>
            {(['Scheduled', 'Processing', 'Published', 'Failed', 'Cancelled'] as PostStatus[]).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onCreateNew}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            + Schedule Post
          </button>
        </div>
      </div>

      {/* Calendar Navigator */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
            <CalendarIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>
              {anchorDate.toLocaleDateString(undefined, {
                month: 'long',
                year: 'numeric',
                ...(viewMode === 'day' ? { day: 'numeric' } : {}),
              })}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => shiftAnchor(-1)}
              aria-label="Previous period"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setAnchorDate(new Date())}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => shiftAnchor(1)}
              aria-label="Next period"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Grid */}
        <div
          className={`grid ${
            viewMode === 'day' ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-7'
          } divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800`}
        >
          {calendarDays.map((day) => {
            const key = day.toISOString().slice(0, 10);
            const dayPosts = filteredPosts.filter((p) => getPostDateKey(p) === key);
            const isToday = key === new Date().toISOString().slice(0, 10);

            return (
              <div
                key={key}
                className={`min-h-32 p-3 border-b border-slate-200 dark:border-slate-800 ${
                  isToday ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {day.toLocaleDateString(undefined, { weekday: 'short' })}
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums font-bold ${
                      isToday ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {day.getDate()}
                  </span>
                </div>

                <div className="space-y-2">
                  {dayPosts.map((post) => (
                    <div
                      key={post.id}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                          {new Date(post.scheduledFor || post.publishedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <span
                          className={`text-[10px] font-semibold ${
                            post.status === 'Published'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : post.status === 'Failed'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-indigo-600 dark:text-indigo-400'
                          }`}
                        >
                          {post.status}
                        </span>
                      </div>

                      <p className="text-xs text-slate-800 dark:text-slate-200 line-clamp-2">{post.content}</p>

                      <div className="flex items-center justify-between pt-1">
                        <div className="flex items-center gap-1">
                          {post.platforms.slice(0, 3).map((pl) => (
                            <PlatformBadge key={pl} platform={pl} size="sm" />
                          ))}
                        </div>

                        {post.status !== 'Published' && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setRescheduleTarget(post);
                                setNewScheduleTime((post.scheduledFor || new Date().toISOString()).slice(0, 16));
                              }}
                              title="Reschedule"
                              className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline px-1"
                            >
                              Move
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditPost(post)}
                              aria-label="Edit post"
                              className="p-1 text-slate-500 hover:text-indigo-600"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={busyId === post.id}
                              onClick={() => void handleDelete(post)}
                              aria-label="Delete post"
                              className="p-1 text-slate-500 hover:text-red-600"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleRescheduleSubmit}
            className="max-w-sm w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Reschedule Post</h3>
            <input
              type="datetime-local"
              required
              value={newScheduleTime}
              onChange={(e) => setNewScheduleTime(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === rescheduleTarget.id}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
              >
                Save Time
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
