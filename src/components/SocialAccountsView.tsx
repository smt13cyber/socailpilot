import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, RefreshCw, Trash2, Unplug } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  createNotification,
  deleteSocialAccountMetadata,
  logAuditEvent,
  upsertSocialAccountMetadata,
} from '../services/firestoreService';
import type { PlatformIntegrationInfo, SocialPlatformId } from '../types/socialpilot';
import { PlatformBadge } from './PlatformIcon';

export function SocialAccountsView() {
  const { user, workspace, socialAccounts, subscription, adminSettings, apiFetch } = useAuth();
  const [integrations, setIntegrations] = useState<PlatformIntegrationInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [connectingPlatform, setConnectingPlatform] = useState<SocialPlatformId | null>(null);
  const [setupGuide, setSetupGuide] = useState<PlatformIntegrationInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  const loadPlatforms = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ platforms: PlatformIntegrationInfo[] }>('/api/integrations/platforms');
      setIntegrations(data.platforms);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load platform integration status.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadPlatforms();
  }, [loadPlatforms]);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS' && (event.data.accounts || event.data.account)) {
        stopPolling();
        popupRef.current = null;
        setConnectingPlatform(null);
        type OAuthPayloadAccount = {
          platform: SocialPlatformId;
          workspaceId: string;
          accountId: string;
          accountName: string;
          handle: string;
          avatarUrl: string;
          tokenExpiresAt: string;
        };
        const incomingList: OAuthPayloadAccount[] = Array.isArray(event.data.accounts) && event.data.accounts.length > 0
          ? (event.data.accounts as OAuthPayloadAccount[])
          : event.data.account
            ? [event.data.account as OAuthPayloadAccount]
            : [];

        const existingConnected = new Set(
          socialAccounts.filter((a) => a.status === 'connected').map((a) => a.id),
        );
        let usedSlots = existingConnected.size;
        const savedNames: string[] = [];
        const skippedNames: string[] = [];

        if (user) {
          for (const acc of incomingList) {
            const candidateDocId = `${user.uid}_${acc.platform}_${acc.accountId}`
              .replace(/[^a-zA-Z0-9_-]/g, '_')
              .slice(0, 128);
            const alreadySaved = existingConnected.has(candidateDocId);
            if (!alreadySaved && usedSlots >= channelLimit) {
              skippedNames.push(`${acc.accountName} (${acc.platform})`);
              await apiFetch(`/api/oauth/${acc.platform}/disconnect`, {
                method: 'POST',
                body: JSON.stringify({ accountId: acc.accountId }),
              }).catch(() => {});
              continue;
            }
            if (!alreadySaved) {
              usedSlots += 1;
              existingConnected.add(candidateDocId);
            }
            await upsertSocialAccountMetadata({
              ownerId: user.uid,
              workspaceId: acc.workspaceId || workspace?.id || `${user.uid}_default`,
              platform: acc.platform,
              accountId: acc.accountId,
              accountName: acc.accountName,
              handle: acc.handle,
              avatarUrl: acc.avatarUrl,
              status: 'connected',
              tokenExpiresAt: acc.tokenExpiresAt,
            });
            await logAuditEvent({
              ownerId: user.uid,
              actorEmail: user.email || '',
              action: 'SOCIAL_ACCOUNT_CONNECTED',
              resourceType: 'socialAccounts',
              resourceId: acc.accountId,
              details: `Connected ${acc.platform} account (${acc.accountName})`,
            });
            await createNotification({
              ownerId: user.uid,
              title: `${acc.platform} connected`,
              message: `Authorized ${acc.accountName} via official OAuth 2.0.`,
              type: 'success',
            });
            savedNames.push(acc.accountName);
          }
        }
        if (savedNames.length > 0) {
          setSuccessMsg(
            `Connected ${savedNames.join(', ')} successfully.` +
              (skippedNames.length > 0
                ? ` Skipped ${skippedNames.join(', ')} due to the ${channelLimit}-channel plan limit.`
                : ''),
          );
        } else if (skippedNames.length > 0) {
          setError(`Plan limit reached (${channelLimit} connected channels max). Disconnect an account first.`);
        }
        void loadPlatforms();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnectingPlatform(null);
        setError(event.data.error || 'OAuth authorization failed');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [user, workspace, socialAccounts, apiFetch, loadPlatforms]);

  const activePlan = subscription?.planId || 'free';
  const channelLimit =
    activePlan === 'agency'
      ? adminSettings.agencyChannelLimit
      : activePlan === 'pro'
        ? adminSettings.proChannelLimit
        : adminSettings.freeChannelLimit;
  const connectedCount = socialAccounts.filter((a) => a.status === 'connected').length;

  const handleConnect = async (item: PlatformIntegrationInfo) => {
    setError(null);
    setSuccessMsg(null);

    if (connectedCount >= channelLimit) {
      setError(
        `Free Plan limit reached (${connectedCount} / ${channelLimit} connected channels). Disconnect an existing channel or configure a higher plan in Admin Settings.`,
      );
      return;
    }

    if (!item.configured) {
      setSetupGuide(item);
      return;
    }

    setConnectingPlatform(item.id);
    try {
      const wsId = workspace?.id || `${user?.uid}_default`;
      const res = await apiFetch<{ url: string }>(
        `/api/oauth/${item.id}/url?workspaceId=${encodeURIComponent(wsId)}`,
      );
      const popup = window.open(res.url, 'oauth_popup', 'width=620,height=720');
      if (!popup) {
        setConnectingPlatform(null);
        setError('Popups are blocked by your browser. Please allow popups for this site and click Connect again.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnectingPlatform(null);
        void loadPlatforms();
      }, 500);
    } catch (err) {
      setConnectingPlatform(null);
      setError(err instanceof Error ? err.message : 'Unable to start OAuth flow.');
    }
  };

  const handleRefreshToken = async (platform: SocialPlatformId, accountId: string) => {
    setError(null);
    try {
      await apiFetch(`/api/oauth/${platform}/refresh`, {
        method: 'POST',
        body: JSON.stringify({ accountId }),
      });
      setSuccessMsg(`Refreshed ${platform} access token.`);
      void loadPlatforms();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Token refresh failed.');
    }
  };

  const handleDisconnect = async (platform: SocialPlatformId, accountDocId: string, accountId: string) => {
    setError(null);
    try {
      await apiFetch(`/api/oauth/${platform}/disconnect`, {
        method: 'POST',
        body: JSON.stringify({ accountId }),
      });
      await deleteSocialAccountMetadata(accountDocId);
      if (user) {
        await logAuditEvent({
          ownerId: user.uid,
          actorEmail: user.email || '',
          action: 'SOCIAL_ACCOUNT_DISCONNECTED',
          resourceType: 'socialAccounts',
          resourceId: accountDocId,
          details: `Disconnected ${platform} account`,
        });
      }
      setSuccessMsg(`Disconnected ${platform} account.`);
      void loadPlatforms();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disconnect account.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Social Media Accounts
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Official OAuth 2.0 integrations ·{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {connectedCount} / {channelLimit}
            </span>{' '}
            channels connected on {activePlan.toUpperCase()} plan
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadPlatforms()}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Official Platform Directory */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {integrations.map((item) => {
          const firestoreMatch = socialAccounts.find((a) => a.platform === item.id);
          const isConnected = item.status === 'connected' && Boolean(item.connectedAccount);

          return (
            <div
              key={item.id}
              className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <PlatformBadge platform={item.id} />
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{item.name}</h2>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Max {item.maxCharacters.toLocaleString()} chars · {item.supportedMedia.join(', ')}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      isConnected
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : item.status === 'expired'
                          ? 'text-red-600 dark:text-red-400'
                          : item.configured
                            ? 'text-slate-500 dark:text-slate-400'
                            : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {isConnected
                      ? 'Connected'
                      : item.status === 'expired'
                        ? 'Expired'
                        : item.configured
                          ? 'Ready to Connect'
                          : 'Integration Setup Required'}
                  </span>
                </div>

                <p className="mt-3 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {item.publishingNotes}
                </p>

                {(item.connectedAccounts && item.connectedAccounts.length > 0
                  ? item.connectedAccounts
                  : item.connectedAccount
                    ? [item.connectedAccount]
                    : []
                ).map((conn) => (
                  <div
                    key={conn.accountId}
                    className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {conn.accountName}
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-indigo-600 dark:text-indigo-400 shrink-0">
                        {conn.dailyPublishedCount ?? 0} / {conn.dailyLimit ?? 5} today
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{conn.handle}</div>
                    {conn.expiresAt && (
                      <div className="text-[11px] text-slate-400 dark:text-slate-500">
                        Token expires {new Date(conn.expiresAt).toLocaleDateString()}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                {isConnected && item.connectedAccount ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleRefreshToken(item.id, item.connectedAccount!.accountId)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Refresh Token
                    </button>
                    {firestoreMatch && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleDisconnect(item.id, firestoreMatch.id, item.connectedAccount!.accountId)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Unplug className="w-3.5 h-3.5" />
                        Disconnect
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleConnect(item)}
                    disabled={connectingPlatform === item.id}
                    className={`w-full py-2 px-4 rounded-xl text-xs font-semibold transition-colors ${
                      item.configured
                        ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                        : 'border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/50'
                    }`}
                  >
                    {connectingPlatform === item.id
                      ? 'Waiting for OAuth...'
                      : item.configured
                        ? `Connect ${item.name}`
                        : 'View Integration Setup'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Connected Firestore Account Records Cleanup (if orphaned) */}
      {socialAccounts.length > 0 && (
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
            Saved Workspace Channel Records
          </h3>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {socialAccounts.map((acc) => (
              <div key={acc.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{acc.accountName}</span>
                  <span className="text-slate-500 dark:text-slate-400"> · {acc.platform} · {acc.status}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDisconnect(acc.platform, acc.id, acc.id)}
                  className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 hover:underline"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* LinkedIn & X Integration Architecture Reference */}
      <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          LinkedIn &amp; X Integration Architecture
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-600 dark:text-slate-400">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="font-semibold text-slate-900 dark:text-slate-100">LinkedIn (OAuth 2.0 + UGC Posts API)</div>
            <div>Scopes: <code className="font-mono">openid profile email w_member_social</code></div>
            <div>Dispatch: <code className="font-mono">POST https://api.linkedin.com/v2/ugcPosts</code> using <code className="font-mono">urn:li:person:&lt;sub&gt;</code>.</div>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="font-semibold text-slate-900 dark:text-slate-100">X (OAuth 2.0 PKCE + API v2)</div>
            <div>Scopes: <code className="font-mono">tweet.read tweet.write users.read offline.access</code></div>
            <div>Dispatch: <code className="font-mono">POST https://api.twitter.com/2/tweets</code> with refresh token rotation.</div>
          </div>
        </div>
      </div>

      {/* Integration Setup Instructions Modal */}
      {setupGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="max-w-lg w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                  Integration Setup Required
                </div>
                <h3 className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
                  Configure {setupGuide.name} OAuth 2.0
                </h3>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              SocialPilot connects strictly to official APIs. Add your {setupGuide.name} developer credentials in{' '}
              <span className="font-semibold text-slate-900 dark:text-slate-100">Settings &gt; Secrets</span> and register the exact callback URL below.
            </p>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400">OAuth Callback URL</div>
                <code className="mt-0.5 block font-mono text-indigo-600 dark:text-indigo-400 break-all">
                  {`${window.location.origin}/auth/callback/${setupGuide.id}`}
                </code>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Required Environment Secrets</div>
                <code className="mt-0.5 block font-mono text-slate-800 dark:text-slate-200">
                  {setupGuide.clientIdEnv}, {setupGuide.clientSecretEnv}
                </code>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2">
              <a
                href={setupGuide.developerPortalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Open {setupGuide.name} Developer Portal
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={() => setSetupGuide(null)}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
