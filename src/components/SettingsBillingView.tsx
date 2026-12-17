import React, { useState } from 'react';
import { CheckCircle2, CreditCard, Moon, Sun } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import {
  logAuditEvent,
  updateUserProfileFields,
  updateWorkspaceFields,
} from '../services/firestoreService';

export function SettingsBillingView({ tab }: { tab: 'settings' | 'billing' }) {
  const { user, profile, workspace, subscription, usage, adminSettings, socialAccounts, posts } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [displayName, setDisplayName] = useState(profile?.displayName || user?.displayName || '');
  const [photoURL, setPhotoURL] = useState(profile?.photoURL || '');
  const [timezone, setTimezone] = useState(profile?.timezone || workspace?.timezone || 'UTC');
  const [workspaceName, setWorkspaceName] = useState(workspace?.name || 'Primary Workspace');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [billingNotice, setBillingNotice] = useState<string | null>(null);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setSavedMsg(null);
    try {
      await updateUserProfileFields(user.uid, { displayName, photoURL, timezone });
      if (workspace) {
        await updateWorkspaceFields(workspace.id, { name: workspaceName, timezone });
      }
      await logAuditEvent({
        ownerId: user.uid,
        actorEmail: user.email || '',
        action: 'PROFILE_SETTINGS_UPDATED',
        resourceType: 'users',
        resourceId: user.uid,
        details: `Updated profile & workspace timezone (${timezone})`,
      });
      setSavedMsg('Profile and workspace settings saved.');
    } finally {
      setSaving(false);
    }
  };

  if (tab === 'billing') {
    const activePlan = subscription?.planId || profile?.plan || 'free';
    const connectedCount = socialAccounts.filter((a) => a.status === 'connected').length;
    const scheduledUsed =
      usage?.scheduledPostsThisCycle ??
      posts.filter((p) => p.status === 'Scheduled' || p.status === 'Processing').length;
    const maxScheduled =
      activePlan === 'free'
        ? adminSettings.freeChannelLimit * adminSettings.freeScheduledPerChannelLimit
        : adminSettings.proScheduledLimit;
    const channelLimit =
      activePlan === 'agency'
        ? adminSettings.agencyChannelLimit
        : activePlan === 'pro'
          ? adminSettings.proChannelLimit
          : adminSettings.freeChannelLimit;

    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Plan &amp; Usage
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Monitor account-level quotas and plan tiers.
          </p>
        </div>

        {/* Active Usage Summary */}
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Current Subscription</div>
              <div className="mt-1 text-xl font-bold capitalize text-slate-900 dark:text-slate-100">
                {activePlan} Plan · Active
              </div>
            </div>
            <CreditCard className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Connected Channels</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {connectedCount} / {channelLimit}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Daily Publish Limit (Free)</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {activePlan === 'free' ? '5 / account / day' : `${scheduledUsed} / ${maxScheduled}`}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">AI Assistant Runs</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {usage?.aiGenerationsCount ?? 0} / {activePlan === 'free' ? adminSettings.freeAiMonthlyLimit : 500}
              </div>
            </div>
          </div>
        </div>

        {billingNotice && (
          <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">
            {billingNotice}
          </div>
        )}

        {/* Tier Comparison */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              id: 'free',
              name: 'Free',
              price: '$0/mo',
              details: [
                `${adminSettings.freeChannelLimit} connected channels`,
                '5 published posts per connected account / day',
                'Unlimited drafts & scheduling calendar',
                `${adminSettings.freeAiMonthlyLimit} AI generations / month`,
              ],
            },
            {
              id: 'pro',
              name: 'Pro',
              price: '$29/mo',
              details: [
                `${adminSettings.proChannelLimit} connected channels`,
                `${adminSettings.proScheduledLimit} scheduled posts`,
                'Advanced official API analytics',
                'Expanded AI content tools',
              ],
            },
            {
              id: 'agency',
              name: 'Agency',
              price: '$79/mo',
              details: [
                `${adminSettings.agencyChannelLimit} connected channels`,
                'Multiple workspaces',
                'Team collaboration & client management',
                'Advanced role permissions',
              ],
            },
          ].map((plan) => {
            const isCurrent = activePlan === plan.id;
            return (
              <div
                key={plan.id}
                className={`p-6 rounded-2xl bg-white dark:bg-slate-900 border flex flex-col justify-between ${
                  isCurrent ? 'border-indigo-600' : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{plan.name}</h2>
                    <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {plan.price}
                    </span>
                  </div>
                  <ul className="mt-4 space-y-2 text-xs text-slate-600 dark:text-slate-400">
                    {plan.details.map((d) => (
                      <li key={d}>• {d}</li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={isCurrent}
                  onClick={() =>
                    setBillingNotice(
                      `Payment Provider Integration Required: Paid ${plan.name} subscriptions cannot be activated without a connected Stripe or billing provider checkout session.`,
                    )
                  }
                  className={`mt-6 w-full py-2 px-4 rounded-xl text-xs font-semibold ${
                    isCurrent
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 cursor-default'
                      : 'border border-indigo-600 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/30'
                  }`}
                >
                  {isCurrent ? 'Current Plan' : `Upgrade to ${plan.name}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Workspace &amp; Profile Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage your profile, timezone, and appearance preferences.
        </p>
      </div>

      {savedMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{savedMsg}</span>
        </div>
      )}

      <form
        onSubmit={handleSaveSettings}
        className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
      >
        <div>
          <label htmlFor="set-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Display Name
          </label>
          <input
            id="set-name"
            type="text"
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
          />
        </div>

        <div>
          <label htmlFor="set-ws" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Workspace Name
          </label>
          <input
            id="set-ws"
            type="text"
            required
            value={workspaceName}
            onChange={(e) => setWorkspaceName(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
          />
        </div>

        <div>
          <label htmlFor="set-tz" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Default Scheduling Timezone
          </label>
          <input
            id="set-tz"
            type="text"
            required
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
          />
        </div>

        <div>
          <label htmlFor="set-photo" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Avatar URL
          </label>
          <input
            id="set-photo"
            type="url"
            value={photoURL}
            onChange={(e) => setPhotoURL(e.target.value)}
            placeholder="https://..."
            className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="pt-2 flex items-center justify-between border-t border-slate-200 dark:border-slate-800">
          <div className="text-xs">
            <div className="font-semibold text-slate-900 dark:text-slate-100">Appearance Theme</div>
            <div className="text-slate-500 dark:text-slate-400">Current: {theme === 'dark' ? 'Dark' : 'Light'}</div>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            Switch to {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
        >
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </form>
    </div>
  );
}
