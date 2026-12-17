# SocialPilot Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Verified Identity**: All writes and private reads require `request.auth != null && request.auth.token.email_verified == true`.
2. **Ownership Isolation**: Every user-scoped document (`users`, `workspaces`, `socialAccounts`, `posts`, `scheduledJobs`, `subscriptions`, `usage`, `analytics`, `notifications`, `auditLogs`) enforces `ownerId == request.auth.uid` on create and `existing().ownerId == request.auth.uid` on read/list/update/delete (unless `isAdmin()`).
3. **No OAuth Token Leakage**: `socialAccounts` strictly forbids token or secret fields (`hasOnly` allowlist). All OAuth access/refresh tokens stay strictly server-side.
4. **No Self-Assigned Privilege or Paid Plan**: On `users` create, `role == 'user'`, `plan == 'free'`, `status == 'active'`. On `subscriptions` create, `planId == 'free'`. Users cannot modify `role`, `plan`, `status`, or `planId` on update. Only `isAdmin()` may modify `adminSettings`, `admins`, or user roles/plans.
5. **Terminal State Locking**: Once a `posts` document reaches `status == 'Published'`, users cannot revert or alter its published content or status (only `isAdmin()` or deletion).
6. **Immutable Audit Trail**: `auditLogs` cannot be updated or deleted by any client.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Fail with PERMISSION_DENIED)
1. **Unauthenticated read on `/posts/p1`**: `auth: null` -> Rejected by Master Gate.
2. **Unverified email write on `/posts/p1`**: `auth: { uid: 'u1', token: { email_verified: false } }` -> Rejected by `isVerifiedUser()`.
3. **Shadow field on `/users/u1`**: `{ ..., isAdmin: true }` -> Rejected by `keys().hasOnly(...)`.
4. **Privilege escalation on `/users/u1` create**: `{ ..., role: 'admin', plan: 'agency' }` -> Rejected by `role == 'user' && plan == 'free'`.
5. **Cross-user read on `/users/u2`**: `auth.uid = 'u1'` -> Rejected by `isOwner(userId) || isAdmin()`.
6. **Cross-user list on `/posts`**: `getDocs(collection(db, 'posts'))` without `where('ownerId', '==', uid)` -> Rejected by `allow list: if isVerifiedUser() && (resource.data.ownerId == request.auth.uid || isAdmin())`.
7. **Owner ID spoofing on `/posts/p1`**: `{ ownerId: 'victim_uid', ... }` -> Rejected by `incoming().ownerId == request.auth.uid`.
8. **ID Poisoning on `/posts/<200-char-string>`**: -> Rejected by `isValidId(postId)`.
9. **Client timestamp forgery on `/posts/p1`**: `{ createdAt: '2020-01-01', ... }` -> Rejected by `incoming().createdAt == request.time`.
10. **Token injection on `/socialAccounts/sa1`**: `{ ..., accessToken: 'secret' }` -> Rejected by `keys().hasOnly(...)`.
11. **Self-upgrade on `/subscriptions/u1`**: `updateDoc` setting `planId: 'pro'` -> Rejected by `affectedKeys().hasOnly(...)` / `!isAdmin()`.
12. **Audit log tampering**: `updateDoc` or `deleteDoc` on `/auditLogs/log1` -> Rejected by `allow update, delete: if false`.
