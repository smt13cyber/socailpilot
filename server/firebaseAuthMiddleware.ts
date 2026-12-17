import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

let projectIdCache: string | null = null;

function getFirebaseProjectId(): string {
  if (projectIdCache) return projectIdCache;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as { projectId?: string };
  if (!parsed.projectId || parsed.projectId === 'remixed-project-id') {
    throw new Error('Firebase projectId is not configured in firebase-applet-config.json');
  }
  projectIdCache = parsed.projectId;
  return projectIdCache;
}

function getAdminAuth() {
  const projectId = getFirebaseProjectId();
  const app = getApps().length ? getApp() : initializeApp({ projectId });
  return getAuth(app);
}

export interface AuthenticatedRequest extends Request {
  firebaseUser?: DecodedIdToken;
}

export async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization Bearer token' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Empty Authorization token' });
    return;
  }
  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Email verification is required before using API endpoints.' });
      return;
    }
    req.firebaseUser = decoded;
    next();
  } catch (err) {
    console.error('Token verification failed:', err);
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

export function requireAdminUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  const user = req.firebaseUser;
  if (!user || !user.email_verified || user.email !== 'teamsmtvisuals@gmail.com') {
    res.status(403).json({ error: 'Administrator privileges required' });
    return;
  }
  next();
}

const rateBucketMap = new Map<string, { count: number; resetAt: number }>();

export function rateLimitMiddleware(maxRequestsPerMinute = 60) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const entry = rateBucketMap.get(key);
    if (!entry || entry.resetAt <= now) {
      rateBucketMap.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (entry.count >= maxRequestsPerMinute) {
      res.status(429).json({ error: 'Rate limit exceeded. Please wait a moment and try again.' });
      return;
    }
    entry.count += 1;
    next();
  };
}
