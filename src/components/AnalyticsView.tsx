import React, { useEffect, useState } from 'react';
import { BarChart3, RefreshCw } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { fetchUserAnalyticsRecords, saveAnalyticsRecord } from '../services/firestoreService';
import type { AnalyticsDoc, SocialPlatformId } from '../types/socialpilot';

interface SyncResult {
  accountId: string;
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

export function AnalyticsView() {
  const { user, posts, socialAccounts, apiFetch } = useAuth();
  const [records, setRecords] = useState<AnalyticsDoc[]>([]);
  const [syncResults, setSyncResults] = useState<SyncResult[]>([]);
  const [loading, setLoading] = useState(false);

  const publishedPosts = posts.filter((p) => p.status === 'Published');

  const syncAnalytics = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const saved = await fetchUserAnalyticsRecords(user.uid);
      setRecords(saved);

      if (socialAccounts.length > 0) {
        const res = await apiFetch<{ results: SyncResult[] }>('/api/analytics/sync', {
          method: 'POST',
          body: JSON.stringify({
            accounts: socialAccounts.map((a) => ({
              platform: a.platform,
              accountId: a.id,
            })),
          }),
        });
        setSyncResults(res.results);

        for (const item of res.results) {
          if (!item.integrationRequired && item.metrics) {
            await saveAnalyticsRecord({
              id: `analytics_${item.platform}_${item.accountId}`,
              ownerId: user.uid,
              accountId: item.accountId,
              platform: item.platform,
              postId: '',
              ...item.metrics,
            });
          }
        }
      } else {
        setSyncResults([]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void syncAnalytics();
  }, [user?.uid, socialAccounts.length]);

  const totals = records.reduce(
    (acc, r) => ({
      likes: acc.likes + r.likes,
      comments: acc.comments + r.comments,
      shares: acc.shares + r.shares,
      reach: acc.reach + r.reach,
      impressions: acc.impressions + r.impressions,
    }),
    { likes: 0, comments: 0, shares: 0, reach: 0, impressions: 0 },
  );

  const hasVerifiedMetrics = records.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Live engagement metrics sourced strictly from authorized social platform APIs.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void syncAnalytics()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Sync Metrics
        </button>
      </div>

      {/* Published Posts + Verified Engagement Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {[
          { label: 'Published Posts', value: String(publishedPosts.length) },
          { label: 'Likes', value: hasVerifiedMetrics ? totals.likes.toLocaleString() : '—' },
          { label: 'Comments', value: hasVerifiedMetrics ? totals.comments.toLocaleString() : '—' },
          { label: 'Shares', value: hasVerifiedMetrics ? totals.shares.toLocaleString() : '—' },
          { label: 'Reach', value: hasVerifiedMetrics ? totals.reach.toLocaleString() : '—' },
          { label: 'Impressions', value: hasVerifiedMetrics ? totals.impressions.toLocaleString() : '—' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400">{kpi.label}</div>
            <div className="mt-2 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Explicit Integration Status (Never Fabricate Metrics) */}
      {!hasVerifiedMetrics && (
        <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
          <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center mx-auto">
            <BarChart3 className="w-5 h-5" />
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Analytics integration required
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
            SocialPilot displays only verified engagement metrics returned by authorized platform insights endpoints. Connect a supported channel with OAuth insights scopes to populate real-time Likes, Comments, Shares, Reach, and Impressions.
          </p>
        </div>
      )}

      {syncResults.length > 0 && (
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">Channel Insights Status</h3>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {syncResults.map((res) => (
              <div key={`${res.platform}_${res.accountId}`} className="py-3 flex items-center justify-between gap-4">
                <span className="font-semibold capitalize text-slate-900 dark:text-slate-100">{res.platform}</span>
                <span
                  className={
                    res.integrationRequired
                      ? 'text-amber-600 dark:text-amber-400 font-medium'
                      : 'text-emerald-600 dark:text-emerald-400 font-medium'
                  }
                >
                  {res.statusMessage}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
