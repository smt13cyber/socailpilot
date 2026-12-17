import crypto from 'node:crypto';
import type { SocialPlatformId } from './oauthConfig.ts';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const MAX_TOKEN_RECORDS = 5000;

export interface PendingOAuthState {
  nonceHash: string;
  platform: SocialPlatformId;
  ownerUid: string;
  workspaceId: string;
  codeVerifier?: string;
  expiresAt: number;
}

export interface StoredOAuthToken {
  ownerUid: string;
  platform: SocialPlatformId;
  accountId: string;
  accountName: string;
  handle: string;
  avatarUrl: string;
  encryptedAccessToken: string;
  encryptedRefreshToken?: string;
  expiresAt?: number;
  scope?: string;
  status: 'connected' | 'expired';
  updatedAt: number;
}

export interface DecryptedOAuthToken extends Omit<StoredOAuthToken, 'encryptedAccessToken' | 'encryptedRefreshToken'> {
  accessToken: string;
  refreshToken?: string;
}

const globalStore = globalThis as typeof globalThis & {
  __spPendingStates?: Map<string, PendingOAuthState>;
  __spTokenVault?: Map<string, StoredOAuthToken>;
  __spEphemeralKey?: Buffer;
};

const pendingStates = (globalStore.__spPendingStates ??= new Map());
const tokenVault = (globalStore.__spTokenVault ??= new Map());

function getEncryptionKey(): Buffer {
  const envSecret = process.env['TOKEN_ENCRYPTION_KEY'];
  if (envSecret && envSecret.trim().length > 0) {
    return crypto.createHash('sha256').update(envSecret.trim(), 'utf8').digest();
  }
  if (!globalStore.__spEphemeralKey) {
    globalStore.__spEphemeralKey = crypto.randomBytes(32);
  }
  return globalStore.__spEphemeralKey;
}

function encryptToken(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function decryptToken(payload: string): string {
  const parts = payload.split('.');
  if (parts.length !== 3) throw new Error('Invalid encrypted token format');
  const iv = Buffer.from(parts[0], 'base64url');
  const tag = Buffer.from(parts[1], 'base64url');
  const data = Buffer.from(parts[2], 'base64url');
  const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export const STATE_COOKIE_NAME = 'oauth_state_nonce';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    return originHeader === getExpectedOrigin();
  } catch {
    return false;
  }
}

export function getPlatformRedirectUri(platform: SocialPlatformId): string {
  return `${getAppUrl()}/auth/callback/${platform}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(48).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

export function createOAuthState(
  platform: SocialPlatformId,
  ownerUid: string,
  workspaceId: string,
  codeVerifier?: string,
): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    platform,
    ownerUid,
    workspaceId,
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
  expectedPlatform: SocialPlatformId,
): PendingOAuthState | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return null;
  if (entry.platform !== expectedPlatform) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return null;
  }
  return entry;
}

export function saveServerToken(input: {
  ownerUid: string;
  platform: SocialPlatformId;
  accountId: string;
  accountName: string;
  handle: string;
  avatarUrl: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  scope?: string;
  updatedAt: number;
}): void {
  while (tokenVault.size >= MAX_TOKEN_RECORDS) {
    const oldestKey = tokenVault.keys().next().value;
    if (!oldestKey) break;
    tokenVault.delete(oldestKey);
  }
  const key = `${input.ownerUid}:${input.platform}:${input.accountId}`;
  tokenVault.set(key, {
    ownerUid: input.ownerUid,
    platform: input.platform,
    accountId: input.accountId,
    accountName: input.accountName,
    handle: input.handle,
    avatarUrl: input.avatarUrl,
    encryptedAccessToken: encryptToken(input.accessToken),
    encryptedRefreshToken: input.refreshToken ? encryptToken(input.refreshToken) : undefined,
    expiresAt: input.expiresAt,
    scope: input.scope,
    status: 'connected',
    updatedAt: input.updatedAt,
  });
}

function makeFirestoreDocId(ownerUid: string, platform: SocialPlatformId, rawAccountId: string): string {
  return `${ownerUid}_${platform}_${rawAccountId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function findMatchingTokenRecord(
  ownerUid: string,
  platform: SocialPlatformId,
  accountId: string,
): StoredOAuthToken | undefined {
  const exact = tokenVault.get(`${ownerUid}:${platform}:${accountId}`);
  if (exact) return exact;
  for (const item of tokenVault.values()) {
    if (item.ownerUid === ownerUid && item.platform === platform) {
      if (accountId && makeFirestoreDocId(ownerUid, platform, item.accountId) === accountId) {
        return item;
      }
    }
  }
  return undefined;
}

export function markServerTokenExpired(ownerUid: string, platform: SocialPlatformId, accountId: string): void {
  const rec = findMatchingTokenRecord(ownerUid, platform, accountId);
  if (rec) {
    rec.status = 'expired';
    rec.updatedAt = Date.now();
    tokenVault.set(`${ownerUid}:${platform}:${rec.accountId}`, rec);
  }
}

export function getServerToken(
  ownerUid: string,
  platform: SocialPlatformId,
  accountId: string,
): DecryptedOAuthToken | null {
  let rec = accountId ? findMatchingTokenRecord(ownerUid, platform, accountId) : undefined;
  if (!rec && !accountId) {
    for (const item of tokenVault.values()) {
      if (item.ownerUid === ownerUid && item.platform === platform) {
        rec = item;
        break;
      }
    }
  }
  if (!rec) return null;
  return {
    ownerUid: rec.ownerUid,
    platform: rec.platform,
    accountId: rec.accountId,
    accountName: rec.accountName,
    handle: rec.handle,
    avatarUrl: rec.avatarUrl,
    accessToken: decryptToken(rec.encryptedAccessToken),
    refreshToken: rec.encryptedRefreshToken ? decryptToken(rec.encryptedRefreshToken) : undefined,
    expiresAt: rec.expiresAt,
    scope: rec.scope,
    status: rec.status,
    updatedAt: rec.updatedAt,
  };
}

export function listUserServerTokens(
  ownerUid: string,
): Array<Omit<StoredOAuthToken, 'encryptedAccessToken' | 'encryptedRefreshToken'>> {
  const results: Array<Omit<StoredOAuthToken, 'encryptedAccessToken' | 'encryptedRefreshToken'>> = [];
  for (const record of tokenVault.values()) {
    if (record.ownerUid === ownerUid) {
      const { encryptedAccessToken: _a, encryptedRefreshToken: _r, ...safeMetadata } = record;
      results.push(safeMetadata);
    }
  }
  return results;
}

export function deleteServerToken(ownerUid: string, platform: SocialPlatformId, accountId?: string): void {
  for (const [key, record] of tokenVault.entries()) {
    if (record.ownerUid === ownerUid && record.platform === platform) {
      const fsId = makeFirestoreDocId(ownerUid, platform, record.accountId);
      if (!accountId || record.accountId === accountId || fsId === accountId || key.endsWith(`:${accountId}`)) {
        tokenVault.delete(key);
      }
    }
  }
}

export function renderOAuthCallbackHtml(
  success: boolean,
  platform: SocialPlatformId,
  payloadData?: Record<string, unknown>,
  errorMessage?: string,
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', platform, ...(payloadData || {}) }
    : { type: 'OAUTH_AUTH_ERROR', platform, error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? `${platform} account connected. This window will close automatically.`
    : `Authentication failed: ${errorMessage || 'Unknown error'}. You can close this window and try again.`;

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>SocialPilot OAuth Callback</title></head>
  <body style="font-family: system-ui, sans-serif; padding: 24px; color: #0f172a;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
