import React from 'react';
import { ArrowRight, Calendar, Clock, FileText, Link2, Send } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { PLATFORM_META, type PostDoc } from '../types/socialpilot';
import { PlatformBadge } from './PlatformIcon';

export type DashboardSection =
  | 'overview'
  | 'accounts'
  | 'create'
  | 'calendar'
  | 'scheduled'
  | 'published'
  | 'drafts'
  | 'analytics'
  | 'ai'
  | 'settings'
  | 'billing'
  | 'admin';

interface OverviewViewProps {
  onNavigate: (section: DashboardSection) => void;
  onEditPost: (post: PostDoc) => void;
}

export function OverviewView({ onNavigate, onEditPost }: OverviewViewProps) {
  const {
    profile,
    socialAccounts,
    posts,
    scheduledJobs,
    notifications,
    usage,
    subscription,
    adminSettings,
  } = useAuth();

  const connectedAccounts = socialAccounts.filter((a) => a.status === 'connected');
  const scheduledPosts = posts.filter((p) => p.status === 'Scheduled' || p.status === 'Processing');
  const publishedPosts = posts.filter((p) => p.status === 'Published');
  const draftPosts = posts.filter((p) => p.status === 'Draft');
  const failedPosts = posts.filter((p) => p.status === 'Failed');

  const utcToday = new Date().toISOString().slice(0, 10);
  const publishedTodayCount = publishedPosts.filter((p) => p.publishedAt?.startsWith(utcToday)).length;

  const activePlan = subscription?.planId || profile?.plan || 'free';
  const channelLimit =
    activePlan === 'agency'
      ? adminSettings.agencyChannelLimit
      : activePlan === 'pro'
        ? adminSettings.proChannelLimit
        : adminSettings.freeChannelLimit;
  const maxScheduledAllowed =
    activePlan === 'free'
      ? adminSettings.freeChannelLimit * adminSettings.freeScheduledPerChannelLimit
      : adminSettings.proScheduledLimit;

  const scheduledUsed = usage?.scheduledPostsThisCycle ?? scheduledPosts.length;

  const upcomingPosts = [...scheduledPosts]
    .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor))
    .slice(0, 5);

  const recentJobs = [...scheduledJobs]
    .sort((a, b) => b.runAt.localeCompare(a.runAt))
    .slice(0, 5);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Workspace Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Welcome back, {profile?.displayName || 'Creator'}. Plan:{' '}
            <span className="font-semibold capitalize text-slate-900 dark:text-slate-100">{activePlan}</span>
            {' · '}
            <span className="tabular-nums">{scheduledUsed} / {maxScheduledAllowed}</span> scheduled posts used
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('create')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Send className="w-4 h-4" />
          Create Post
        </button>
      </div>

      {/* 4 Overview KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Connected Accounts',
            value: connectedAccounts.length,
            sub: `${connectedAccounts.length} / ${channelLimit} channel slots`,
            action: () => onNavigate('accounts'),
            icon: Link2,
          },
          {
            label: 'Scheduled Posts',
            value: scheduledPosts.length,
            sub: `${scheduledUsed} / ${maxScheduledAllowed} quota used`,
            action: () => onNavigate('scheduled'),
            icon: Clock,
          },
          {
            label: 'Published Posts',
            value: publishedPosts.length,
            sub: failedPosts.length > 0 ? `${failedPosts.length} failed` : 'Confirmed by platform APIs',
            action: () => onNavigate('published'),
            icon: Send,
          },
          {
            label: 'Draft Posts',
            value: draftPosts.length,
            sub: 'Unlimited on Free Plan',
            action: () => onNavigate('drafts'),
            icon: FileText,
          },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={card.action}
            className="text-left p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-600 transition-colors"
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>{card.label}</span>
              <card.icon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div className="mt-3 font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {card.value}
            </div>
            <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">{card.sub}</div>
          </button>
        ))}
      </div>

      {/* Plan Quota Bar */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Free Plan Usage · {connectedAccounts.length} / {channelLimit} accounts · {publishedTodayCount} published today (max 5/account/day)
          </span>
          <button
            type="button"
            onClick={() => onNavigate('billing')}
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline text-left sm:text-right"
          >
            View plan limits
          </button>
        </div>
        <div className="mt-3 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-indigo-600 transition-all"
            style={{ width: `${Math.min(100, Math.round((scheduledUsed / Math.max(1, maxScheduledAllowed)) * 100))}%` }}
          />
        </div>
      </div>

      {/* Main Split: Upcoming Posts & Calendar Preview + Publishing Status & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          {/* Upcoming Posts */}
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Upcoming Posts</h2>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Open Calendar
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {upcomingPosts.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm text-slate-500 dark:text-slate-400">No upcoming scheduled posts yet.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('create')}
                  className="mt-3 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                >
                  Schedule Your First Post
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {upcomingPosts.map((post) => (
                  <div key={post.id} className="py-3.5 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        <span>{post.scheduledFor ? new Date(post.scheduledFor).toLocaleString() : 'Unscheduled'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-sans font-medium text-indigo-600 dark:text-indigo-400">{post.status}</span>
                      </div>
                      <p className="mt-1 text-sm text-slate-800 dark:text-slate-200 line-clamp-2">{post.content}</p>
                      <div className="mt-2 flex items-center gap-1.5">
                        {post.platforms.map((p) => (
                          <PlatformBadge key={p} platform={p} size="sm" />
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onEditPost(post)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                    >
                      Edit
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Calendar Preview Strip */}
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">7-Day Calendar Preview</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Full Calendar
              </button>
            </div>
            <div className="grid grid-cols-7 gap-2">
              {Array.from({ length: 7 }).map((_, idx) => {
                const d = new Date();
                d.setDate(d.getDate() + idx);
                const dateKey = d.toISOString().slice(0, 10);
                const count = posts.filter((p) => p.scheduledFor?.startsWith(dateKey)).length;
                return (
                  <button
                    key={dateKey}
                    type="button"
                    onClick={() => onNavigate('calendar')}
                    className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-500 text-center transition-colors"
                  >
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {d.toLocaleDateString(undefined, { weekday: 'short' })}
                    </div>
                    <div className="mt-1 font-display text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {d.getDate()}
                    </div>
                    <div className="mt-1 text-[11px] font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                      {count > 0 ? `${count} post${count > 1 ? 's' : ''}` : '—'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          {/* Publishing Status */}
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-4">Publishing Status</h2>
            {recentJobs.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No background publishing jobs have run yet. Schedule or publish a post to track platform API confirmations.
              </p>
            ) : (
              <div className="space-y-3">
                {recentJobs.map((job) => (
                  <div
                    key={job.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {PLATFORM_META[job.platform]?.label || job.platform}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {job.lastError || (job.apiResponseId ? `API ID: ${job.apiResponseId}` : `Run: ${new Date(job.runAt).toLocaleString()}`)}
                      </div>
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        job.status === 'Published'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : job.status === 'Failed'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {job.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Activity */}
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-4">Recent Activity</h2>
            {notifications.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Workspace events—like connected channels, AI generations, and publishing results—will appear here.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {notifications.slice(0, 5).map((n) => (
                  <div key={n.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{n.title}</div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{n.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
