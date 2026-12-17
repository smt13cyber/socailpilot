import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Image as ImageIcon,
  Save,
  Send,
  Smile,
  Upload,
  Video,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  createNotification,
  logAuditEvent,
  makeSafeId,
  savePostDocument,
  saveScheduledJobDocument,
  updatePostExecutionState,
  uploadPostMediaToStorage,
} from '../services/firestoreService';
import {
  BLUEPRINT_LIMITS,
  PLATFORM_META,
  type MediaType,
  type PostDoc,
  type SocialPlatformId,
} from '../types/socialpilot';
import { PlatformBadge } from './PlatformIcon';

const QUICK_EMOJIS = ['🚀', '✨', '💡', '📣', '🔥', '✅', '📊', '🎯'];

interface PostComposerViewProps {
  editingPost: PostDoc | null;
  prefillContent?: { content: string; hashtagsText: string; platform?: SocialPlatformId } | null;
  onClearEditing: () => void;
  onDone: (targetSection: 'drafts' | 'scheduled' | 'published') => void;
}

export function PostComposerView({
  editingPost,
  prefillContent,
  onClearEditing,
  onDone,
}: PostComposerViewProps) {
  const { user, workspace, socialAccounts, posts, usage, subscription, adminSettings, apiFetch } = useAuth();

  const [content, setContent] = useState('');
  const [hashtagsText, setHashtagsText] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<MediaType>('none');
  const [selectedPlatforms, setSelectedPlatforms] = useState<SocialPlatformId[]>(['linkedin']);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [scheduledFor, setScheduledFor] = useState(() => {
    const dt = new Date(Date.now() + 60 * 60 * 1000);
    return dt.toISOString().slice(0, 16);
  });
  const [timezone, setTimezone] = useState(() => workspace?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  const [showEmojis, setShowEmojis] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (editingPost) {
      setContent(editingPost.content);
      setHashtagsText(editingPost.hashtagsText);
      setMediaUrl(editingPost.mediaUrl);
      setMediaType(editingPost.mediaType);
      setSelectedPlatforms(editingPost.platforms.length ? editingPost.platforms : ['linkedin']);
      setSelectedAccountIds(editingPost.targetAccountIds);
      if (editingPost.scheduledFor) {
        setScheduledFor(editingPost.scheduledFor.slice(0, 16));
      }
      if (editingPost.timezone) setTimezone(editingPost.timezone);
    } else if (prefillContent) {
      setContent(prefillContent.content);
      setHashtagsText(prefillContent.hashtagsText);
      if (prefillContent.platform) {
        setSelectedPlatforms([prefillContent.platform]);
      }
    }
  }, [editingPost, prefillContent]);

  const combinedLength = useMemo(() => {
    return [content.trim(), hashtagsText.trim()].filter(Boolean).join('\n\n').length;
  }, [content, hashtagsText]);

  const validationWarnings = useMemo(() => {
    const warnings: string[] = [];
    if (!content.trim()) warnings.push('Post caption cannot be empty.');
    if (selectedPlatforms.length === 0) warnings.push('Select at least one target platform.');
    for (const p of selectedPlatforms) {
      const meta = PLATFORM_META[p];
      if (combinedLength > meta.maxChars) {
        warnings.push(`${meta.label} limit exceeded (${combinedLength} / ${meta.maxChars} characters).`);
      }
      if (meta.mediaRequired && mediaType === 'none') {
        warnings.push(`${meta.label} requires ${meta.supportedMedia.join(' or ')} media.`);
      } else if (mediaType !== 'none' && !meta.supportedMedia.includes(mediaType)) {
        warnings.push(`${meta.label} does not support ${mediaType} uploads in this API.`);
      }
    }
    return warnings;
  }, [content, combinedLength, selectedPlatforms, mediaType]);

  const togglePlatform = (platform: SocialPlatformId) => {
    setSelectedPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((item) => item !== platform) : [...prev, platform],
    );
  };

  const toggleAccount = (accountId: string, platform: SocialPlatformId) => {
    setSelectedAccountIds((prev) =>
      prev.includes(accountId) ? prev.filter((id) => id !== accountId) : [...prev, accountId],
    );
    if (!selectedPlatforms.includes(platform)) {
      setSelectedPlatforms((prev) => [...prev, platform]);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setError(null);
    setUploading(true);
    try {
      const isVideo = file.type.startsWith('video/');
      const isImage = file.type.startsWith('image/');
      if (!isVideo && !isImage) {
        throw new Error('Only image and video files are supported.');
      }
      const url = await uploadPostMediaToStorage(user.uid, file);
      setMediaUrl(url);
      setMediaType(isVideo ? 'video' : 'image');
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} (You can also paste an HTTPS media URL directly.)`
          : 'Media upload failed.',
      );
    } finally {
      setUploading(false);
    }
  };

  const activePlan = subscription?.planId || 'free';
  const maxScheduledAllowed =
    activePlan === 'free'
      ? adminSettings.freeChannelLimit * adminSettings.freeScheduledPerChannelLimit
      : adminSettings.proScheduledLimit;
  const scheduledUsed =
    usage?.scheduledPostsThisCycle ??
    posts.filter((p) => p.status === 'Scheduled' || p.status === 'Processing').length;

  const handleSave = async (action: 'draft' | 'schedule' | 'publish_now') => {
    if (!user) return;
    setError(null);
    setSuccessMsg(null);

    if (!content.trim()) {
      setError('Please enter post content before saving.');
      return;
    }

    if (action !== 'draft' && validationWarnings.length > 0) {
      setError(validationWarnings[0]);
      return;
    }

    const utcToday = new Date().toISOString().slice(0, 10);
    const dailyLimitPerAccount = 5;
    if (activePlan === 'free') {
      for (const platform of selectedPlatforms) {
        const matchedAcc = socialAccounts.find(
          (a) => a.platform === platform && (selectedAccountIds.includes(a.id) || a.status === 'connected'),
        );
        if (matchedAcc) {
          const targetDay =
            action === 'schedule' && scheduledFor
              ? new Date(scheduledFor).toISOString().slice(0, 10)
              : utcToday;
          const countForAccountDay = posts.filter(
            (p) =>
              p.id !== editingPost?.id &&
              (p.status === 'Published' || (action === 'schedule' && p.status === 'Scheduled')) &&
              (p.targetAccountIds.includes(matchedAcc.id) || p.platforms.includes(platform)) &&
              (p.publishedAt?.startsWith(targetDay) || p.scheduledFor?.startsWith(targetDay)),
          ).length;
          if (countForAccountDay >= dailyLimitPerAccount) {
            setError(
              `Free Plan daily limit reached: ${matchedAcc.accountName} already has ${countForAccountDay} / ${dailyLimitPerAccount} posts on ${targetDay} (UTC).`,
            );
            return;
          }
        }
      }
    }

    if (action === 'schedule') {
      if (!scheduledFor) {
        setError('Please select a date and time for scheduling.');
        return;
      }
      const isNewSchedule = !editingPost || editingPost.status !== 'Scheduled';
      if (isNewSchedule && scheduledUsed >= maxScheduledAllowed) {
        setError(
          `Free Plan scheduling limit reached (${scheduledUsed} / ${maxScheduledAllowed} scheduled posts used). Save as Draft or remove an older scheduled item.`,
        );
        return;
      }
    }

    setSubmitting(true);
    const workspaceId = workspace?.id || `${user.uid}_default`;
    const isoRunAt = scheduledFor ? new Date(scheduledFor).toISOString() : new Date().toISOString();

    try {
      const postId = await savePostDocument({
        existingPostId: editingPost?.id,
        ownerId: user.uid,
        workspaceId,
        content,
        hashtagsText,
        mediaUrl,
        mediaType,
        platforms: selectedPlatforms,
        targetAccountIds: selectedAccountIds,
        status: action === 'draft' ? 'Draft' : action === 'schedule' ? 'Scheduled' : 'Processing',
        scheduledFor: action === 'draft' ? '' : isoRunAt,
        timezone,
      });

      if (action === 'draft') {
        await logAuditEvent({
          ownerId: user.uid,
          actorEmail: user.email || '',
          action: 'POST_SAVED_DRAFT',
          resourceType: 'posts',
          resourceId: postId,
          details: `Saved draft for ${selectedPlatforms.join(', ')}`,
        });
        onClearEditing();
        onDone('drafts');
        return;
      }

      const jobsPayload = selectedPlatforms.map((platform) => {
        const connectedMatch = socialAccounts.find(
          (a) => a.platform === platform && (selectedAccountIds.includes(a.id) || a.status === 'connected'),
        );
        return {
          id: makeSafeId(`job_${platform}`),
          postId,
          platform,
          accountId: connectedMatch?.id || '',
          content,
          hashtagsText,
          mediaUrl,
          mediaType,
          runAt: isoRunAt,
        };
      });

      if (action === 'schedule') {
        await apiFetch('/api/scheduler/register', {
          method: 'POST',
          body: JSON.stringify({ jobs: jobsPayload }),
        });

        for (const job of jobsPayload) {
          await saveScheduledJobDocument({
            id: job.id,
            ownerId: user.uid,
            postId,
            platform: job.platform,
            accountId: job.accountId,
            status: 'Pending',
            runAt: job.runAt,
            attempts: 0,
            maxAttempts: 3,
            lastError: '',
            apiResponseId: '',
          });
        }

        await createNotification({
          ownerId: user.uid,
          title: 'Post scheduled',
          message: `Scheduled for ${new Date(isoRunAt).toLocaleString()} (${timezone}).`,
          type: 'info',
        });
        await logAuditEvent({
          ownerId: user.uid,
          actorEmail: user.email || '',
          action: 'POST_SCHEDULED',
          resourceType: 'posts',
          resourceId: postId,
          details: `Scheduled post for ${selectedPlatforms.join(', ')} at ${isoRunAt}`,
        });

        onClearEditing();
        onDone('scheduled');
        return;
      }

      // Publish Now via official backend dispatcher
      const response = await apiFetch<{
        results: Array<{
          id: string;
          platform: SocialPlatformId;
          accountId: string;
          status: 'Published' | 'Failed' | 'Pending';
          attempts: number;
          lastError: string;
          apiResponseId: string;
        }>;
      }>('/api/scheduler/publish-now', {
        method: 'POST',
        body: JSON.stringify({ jobs: jobsPayload }),
      });

      const allPublished = response.results.length > 0 && response.results.every((r) => r.status === 'Published');
      const firstError = response.results.find((r) => r.lastError)?.lastError || '';
      const firstApiId = response.results.find((r) => r.apiResponseId)?.apiResponseId || '';

      for (const resItem of response.results) {
        await saveScheduledJobDocument({
          id: resItem.id,
          ownerId: user.uid,
          postId,
          platform: resItem.platform,
          accountId: resItem.accountId,
          status: resItem.status === 'Published' ? 'Published' : 'Failed',
          runAt: new Date().toISOString(),
          attempts: resItem.attempts,
          maxAttempts: 3,
          lastError: resItem.lastError,
          apiResponseId: resItem.apiResponseId,
        });
      }

      await updatePostExecutionState(postId, {
        status: allPublished ? 'Published' : 'Failed',
        publishedAt: allPublished ? new Date().toISOString() : '',
        errorMessage: allPublished ? '' : firstError || 'Publishing failed on platform API.',
        retryCount: 1,
        apiResponseId: firstApiId,
      });

      if (allPublished) {
        await createNotification({
          ownerId: user.uid,
          title: 'Post published',
          message: `Confirmed published via official API (ID: ${firstApiId}).`,
          type: 'success',
        });
        onClearEditing();
        onDone('published');
      } else {
        const failReason =
          firstError || 'Platform API did not confirm publishing. Check Social Accounts integration setup.';
        await createNotification({
          ownerId: user.uid,
          title: 'Post publishing failed',
          message: failReason,
          type: 'error',
        });
        setError(failReason);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save or publish post.';
      if (action === 'publish_now' && user) {
        await createNotification({
          ownerId: user.uid,
          title: 'Post publishing failed',
          message: msg,
          type: 'error',
        }).catch(() => {});
      }
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {editingPost ? 'Edit Post' : 'Create Post'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Compose, attach media, preview platform limits, and schedule or publish.
          </p>
        </div>
        {editingPost && (
          <button
            type="button"
            onClick={onClearEditing}
            className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:underline"
          >
            Cancel Editing
          </button>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Editor Column */}
        <div className="lg:col-span-7 space-y-5">
          {/* Platform & Account Selection */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div>
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2.5">
                Target Platforms
              </div>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(PLATFORM_META) as SocialPlatformId[]).map((p) => {
                  const active = selectedPlatforms.includes(p);
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => togglePlatform(p)}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                        active
                          ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <PlatformBadge platform={p} size="sm" />
                      <span>{PLATFORM_META[p].label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {socialAccounts.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Connected Channels
                </div>
                <div className="flex flex-wrap gap-2">
                  {socialAccounts.map((acc) => {
                    const checked = selectedAccountIds.includes(acc.id);
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => toggleAccount(acc.id, acc.platform)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                          checked
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {acc.accountName} ({acc.platform})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Caption & Hashtags */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <label htmlFor="post-caption" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Post Caption
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowEmojis((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-indigo-600"
                >
                  <Smile className="w-3.5 h-3.5" />
                  Emoji
                </button>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {combinedLength} / {BLUEPRINT_LIMITS.MAX_CONTENT_LEN}
                </span>
              </div>
            </div>

            {showEmojis && (
              <div className="flex flex-wrap gap-1.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                {QUICK_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => setContent((prev) => `${prev}${emoji}`)}
                    className="w-8 h-8 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-base"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            <textarea
              id="post-caption"
              rows={6}
              maxLength={BLUEPRINT_LIMITS.MAX_CONTENT_LEN}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write your social post copy here..."
              className="w-full px-3.5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />

            <div>
              <label htmlFor="post-hashtags" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Hashtags
              </label>
              <input
                id="post-hashtags"
                type="text"
                maxLength={BLUEPRINT_LIMITS.MAX_HASHTAGS_LEN}
                value={hashtagsText}
                onChange={(e) => setHashtagsText(e.target.value)}
                placeholder="#SocialMedia #Marketing #CreatorTips"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-indigo-600 dark:text-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {/* Media Upload / URL */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Media Attachment (Image or Video)
                </span>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploading ? 'Uploading...' : 'Upload File'}</span>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    onChange={handleFileUpload}
                    disabled={uploading}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  aria-label="Media type"
                  value={mediaType}
                  onChange={(e) => setMediaType(e.target.value as MediaType)}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
                >
                  <option value="none">No media (text only)</option>
                  <option value="image">Image</option>
                  <option value="video">Video</option>
                </select>
                <input
                  type="url"
                  maxLength={BLUEPRINT_LIMITS.MAX_URL_LEN}
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  placeholder="https://... (uploaded URL or HTTPS media link)"
                  className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {/* Schedule Controls */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="schedule-dt" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Schedule Date &amp; Time
                </label>
                <input
                  id="schedule-dt"
                  type="datetime-local"
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="schedule-tz" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Timezone
                </label>
                <input
                  id="schedule-tz"
                  type="text"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {validationWarnings.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 space-y-1">
                {validationWarnings.map((w) => (
                  <div key={w} className="text-xs text-amber-800 dark:text-amber-300">
                    • {w}
                  </div>
                ))}
              </div>
            )}

            {/* Action Buttons */}
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSave('draft')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                Save as Draft
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSave('schedule')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                Schedule Post
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSave('publish_now')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-xs font-semibold disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                Publish Now
              </button>
            </div>
          </div>
        </div>

        {/* Live Platform Previews Column */}
        <div className="lg:col-span-5 space-y-4">
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Platform-Specific Previews
            </h2>

            {selectedPlatforms.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Select one or more platforms on the left to inspect live character limits and layout previews.
              </p>
            ) : (
              <div className="space-y-4">
                {selectedPlatforms.map((p) => {
                  const meta = PLATFORM_META[p];
                  const overLimit = combinedLength > meta.maxChars;
                  return (
                    <div
                      key={p}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <PlatformBadge platform={p} size="sm" />
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {meta.label}
                          </span>
                        </div>
                        <span
                          className={`font-mono text-xs tabular-nums ${
                            overLimit ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {combinedLength} / {meta.maxChars}
                        </span>
                      </div>

                      <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
                        {content.trim() || 'Your post preview will render here...'}
                      </p>

                      {hashtagsText.trim() && (
                        <p className="text-xs text-indigo-600 dark:text-indigo-400 break-words">{hashtagsText}</p>
                      )}

                      {mediaUrl && mediaType === 'image' && (
                        <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800">
                          <img
                            src={mediaUrl}
                            alt="Post media preview"
                            referrerPolicy="no-referrer"
                            className="w-full h-40 object-cover"
                          />
                        </div>
                      )}

                      {mediaUrl && mediaType === 'video' && (
                        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                          <Video className="w-4 h-4 text-indigo-600" />
                          <span className="truncate">Video attached: {mediaUrl}</span>
                        </div>
                      )}

                      {!mediaUrl && mediaType !== 'none' && (
                        <div className="p-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 flex items-center gap-2 text-xs text-slate-500">
                          <ImageIcon className="w-4 h-4" />
                          <span>Add media file or URL above</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
