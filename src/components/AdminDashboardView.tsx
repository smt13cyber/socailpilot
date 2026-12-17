import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  adminUpdateUserPlanAndStatus,
  fetchAllAdminCollections,
  logAuditEvent,
  updateAdminSettingsDoc,
} from '../services/firestoreService';
import type { PostDoc, SocialAccountDoc, SubscriptionDoc, UserProfile } from '../types/socialpilot';

interface SystemStatusResponse {
  platformStatus: Array<{
    id: string;
    name: string;
    configured: boolean;
    clientIdEnv: string;
    callbackUrl: string;
  }>;
  schedulerQueue: {
    total: number;
    pending: number;
    processing: number;
    published: number;
    failed: number;
  };
  geminiConfigured: boolean;
}

export function AdminDashboardView() {
  const { user, isAdmin, adminSettings, apiFetch } = useAuth();
  const [loading, setLoading] = useState(true);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [postsList, setPostsList] = useState<PostDoc[]>([]);
  const [accountsList, setAccountsList] = useState<SocialAccountDoc[]>([]);
  const [subsList, setSubsList] = useState<SubscriptionDoc[]>([]);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [systemStatus, setSystemStatus] = useState<SystemStatusResponse | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [freeChannels, setFreeChannels] = useState(adminSettings.freeChannelLimit);
  const [freeScheduledPerChannel, setFreeScheduledPerChannel] = useState(
    adminSettings.freeScheduledPerChannelLimit,
  );
  const [freeAiLimit, setFreeAiLimit] = useState(adminSettings.freeAiMonthlyLimit);
  const [proChannels, setProChannels] = useState(adminSettings.proChannelLimit);
  const [proScheduled, setProScheduled] = useState(adminSettings.proScheduledLimit);
  const [agencyChannels, setAgencyChannels] = useState(adminSettings.agencyChannelLimit);
  const [maintenanceMode, setMaintenanceMode] = useState(adminSettings.maintenanceMode);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [colData, sysData] = await Promise.all([
        fetchAllAdminCollections(),
        apiFetch<SystemStatusResponse>('/api/admin/system-status'),
      ]);
      setUsersList(colData.users);
      setPostsList(colData.posts);
      setAccountsList(colData.accounts);
      setSubsList(colData.subscriptions);
      setAuditLogs(colData.auditLogs);
      setSystemStatus(sysData);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, apiFetch]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  if (!isAdmin) {
    return (
      <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 text-center space-y-2">
        <ShieldAlert className="w-6 h-6 text-red-600 mx-auto" />
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Access Restricted</h2>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Administrator role authorization is required to open this console.
        </p>
      </div>
    );
  }

  const handleSaveLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    await updateAdminSettingsDoc(user.uid, user.email || '', {
      freeChannelLimit: Number(freeChannels),
      freeScheduledPerChannelLimit: Number(freeScheduledPerChannel),
      freeAiMonthlyLimit: Number(freeAiLimit),
      proChannelLimit: Number(proChannels),
      proScheduledLimit: Number(proScheduled),
      agencyChannelLimit: Number(agencyChannels),
      maintenanceMode,
    });
    await logAuditEvent({
      ownerId: user.uid,
      actorEmail: user.email || '',
      action: 'ADMIN_PLAN_LIMITS_UPDATED',
      resourceType: 'adminSettings',
      resourceId: 'global',
      details: `Updated Free channel limit to ${freeChannels} and scheduled/channel to ${freeScheduledPerChannel}`,
    });
    setNotice('Global plan configuration saved.');
  };

  const handleUserPlanChange = async (
    targetUser: UserProfile,
    nextPlan: 'free' | 'pro' | 'agency',
    nextStatus: 'active' | 'suspended',
  ) => {
    await adminUpdateUserPlanAndStatus(targetUser.id, {
      plan: nextPlan,
      status: nextStatus,
      role: targetUser.role,
    });
    setNotice(`Updated ${targetUser.email} (${nextPlan}, ${nextStatus}).`);
    void loadAdminData();
  };

  const totalUsers = usersList.length;
  const activeUsers = usersList.filter((u) => u.status === 'active').length;
  const freeUsers = subsList.filter((s) => s.planId === 'free').length;
  const premiumUsers = subsList.filter((s) => s.planId !== 'free').length;
  const scheduledPosts = postsList.filter((p) => p.status === 'Scheduled').length;
  const failedPosts = postsList.filter((p) => p.status === 'Failed').length;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Admin Console
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Role-protected system metrics, plan limits, user governance, and integration telemetry.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAdminData()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{notice}</span>
        </div>
      )}

      {/* Admin Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: 'Total Users', value: totalUsers },
          { label: 'Active Users', value: activeUsers },
          { label: 'Free Users', value: freeUsers },
          { label: 'Premium Users', value: premiumUsers },
          { label: 'Connected Accounts', value: accountsList.length },
          { label: 'Scheduled Posts', value: scheduledPosts },
          { label: 'Publish Failures', value: failedPosts },
        ].map((item) => (
          <div
            key={item.label}
            className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
          >
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.label}</div>
            <div className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {item.value}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Plan Limits Configuration */}
        <form
          onSubmit={handleSaveLimits}
          className="lg:col-span-5 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
        >
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Plan Limits Configuration</h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">Free Channels</label>
              <input
                type="number"
                min={1}
                max={100}
                value={freeChannels}
                onChange={(e) => setFreeChannels(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                Free Posts / Channel
              </label>
              <input
                type="number"
                min={1}
                max={1000}
                value={freeScheduledPerChannel}
                onChange={(e) => setFreeScheduledPerChannel(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">Free AI / Month</label>
              <input
                type="number"
                min={1}
                max={5000}
                value={freeAiLimit}
                onChange={(e) => setFreeAiLimit(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">Pro Channels</label>
              <input
                type="number"
                min={1}
                max={500}
                value={proChannels}
                onChange={(e) => setProChannels(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">Pro Posts Limit</label>
              <input
                type="number"
                min={1}
                max={50000}
                value={proScheduled}
                onChange={(e) => setProScheduled(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">Agency Channels</label>
              <input
                type="number"
                min={1}
                max={5000}
                value={agencyChannels}
                onChange={(e) => setAgencyChannels(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={maintenanceMode}
              onChange={(e) => setMaintenanceMode(e.target.checked)}
            />
            Maintenance Mode
          </label>

          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
          >
            Save Global Limits
          </button>
        </form>

        {/* Platform Integration Status */}
        <div className="lg:col-span-7 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Platform OAuth &amp; Worker Status
            </h2>
            {systemStatus && (
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                Gemini AI: {systemStatus.geminiConfigured ? 'Ready' : 'Key Missing'} · Queue:{' '}
                {systemStatus.schedulerQueue.pending} pending
              </span>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="pb-2 font-medium">Platform</th>
                  <th className="pb-2 font-medium">Secret Key</th>
                  <th className="pb-2 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {(systemStatus?.platformStatus || []).map((pl) => (
                  <tr key={pl.id}>
                    <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">{pl.name}</td>
                    <td className="py-2.5 font-mono text-slate-500 dark:text-slate-400">{pl.clientIdEnv}</td>
                    <td className="py-2.5 text-right font-semibold">
                      <span className={pl.configured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                        {pl.configured ? 'Configured' : 'Setup Required'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* User & Subscription Management */}
      <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-4">User &amp; Subscription Management</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="pb-2 font-medium">User</th>
                <th className="pb-2 font-medium">Role</th>
                <th className="pb-2 font-medium">Plan</th>
                <th className="pb-2 font-medium">Status</th>
                <th className="pb-2 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {usersList.map((u) => (
                <tr key={u.id}>
                  <td className="py-3">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{u.displayName}</div>
                    <div className="text-slate-500 dark:text-slate-400">{u.email}</div>
                  </td>
                  <td className="py-3 capitalize">{u.role}</td>
                  <td className="py-3 capitalize font-medium">{u.plan}</td>
                  <td className="py-3 capitalize">{u.status}</td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        void handleUserPlanChange(u, u.plan, u.status === 'active' ? 'suspended' : 'active')
                      }
                      className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {u.status === 'active' ? 'Suspend' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* System Audit Logs */}
      <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-3">System Audit Logs</h2>
        <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
          {auditLogs.map((log, i) => (
            <div
              key={String(log['id'] || i)}
              className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2"
            >
              <div>
                <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                  {String(log['action'] || '')}
                </span>
                <span className="text-slate-600 dark:text-slate-400"> · {String(log['details'] || '')}</span>
              </div>
              <span className="text-slate-500 dark:text-slate-400">{String(log['actorEmail'] || '')}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
