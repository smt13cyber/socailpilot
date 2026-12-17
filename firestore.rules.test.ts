// Phase 0 Security Rules Verification Spec
// Validates the 12 adversarial "Dirty Dozen" payloads against firestore.rules.
export const dirtyDozenCases = [
  { name: 'Unauthenticated read on posts', path: '/posts/p1', op: 'get', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified email write on posts', path: '/posts/p1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Shadow field isAdmin on users', path: '/users/u1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Privilege escalation role=admin on users create', path: '/users/u1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-user read on users', path: '/users/u2', op: 'get', expected: 'PERMISSION_DENIED' },
  { name: 'Unscoped list query on posts', path: '/posts', op: 'list', expected: 'PERMISSION_DENIED' },
  { name: 'Owner ID spoofing on posts create', path: '/posts/p1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'ID Poisoning >128 chars on posts', path: '/posts/' + 'a'.repeat(200), op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Client timestamp forgery on posts', path: '/posts/p1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Token injection accessToken on socialAccounts', path: '/socialAccounts/sa1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Self-upgrade planId=pro on subscriptions', path: '/subscriptions/u1', op: 'update', expected: 'PERMISSION_DENIED' },
  { name: 'Audit log tampering update/delete', path: '/auditLogs/log1', op: 'update', expected: 'PERMISSION_DENIED' },
];
