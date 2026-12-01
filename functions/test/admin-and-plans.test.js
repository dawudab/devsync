import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  timingSafeStringEqual,
  verifyAdminCredentials,
  createMemoryRateLimiter,
} from '../src/adminAuth.js';
import { requireSuperAdmin } from '../src/adminCallables.js';
import {
  PLANS,
  canAddWorkspaceMember,
  canCreateWorkspace,
  countOwnedWorkspaces,
  getPlanEntitlements,
  normalizeAccountStatus,
  normalizePlan,
  resolveEffectivePlan,
} from '../src/shared/plans.js';

test('timingSafeStringEqual & verifyAdminCredentials enforce constant-time exact matches', () => {
  assert.equal(timingSafeStringEqual('admin', 'admin'), true);
  assert.equal(timingSafeStringEqual('2f4d4a3M4I', '2f4d4a3M4I'), true);
  assert.equal(timingSafeStringEqual('admin', 'admin2'), false);
  assert.equal(timingSafeStringEqual('admi', 'admin'), false);
  assert.equal(timingSafeStringEqual('', ''), false);
  assert.equal(timingSafeStringEqual(null, 'admin'), false);

  assert.equal(
    verifyAdminCredentials({
      username: 'admin',
      password: 'secret-value-123',
      expectedUsername: 'admin',
      expectedPassword: 'secret-value-123',
    }),
    true,
  );
  assert.equal(
    verifyAdminCredentials({
      username: 'admin',
      password: 'wrong-password',
      expectedUsername: 'admin',
      expectedPassword: 'secret-value-123',
    }),
    false,
  );
  assert.equal(
    verifyAdminCredentials({
      username: 'wrong-user',
      password: 'secret-value-123',
      expectedUsername: 'admin',
      expectedPassword: 'secret-value-123',
    }),
    false,
  );
});

test('createMemoryRateLimiter blocks brute-force attempts within window and resets cleanly', () => {
  const limiter = createMemoryRateLimiter({ maxAttempts: 3, windowMs: 10_000 });
  const ip = 'ip-hash-1';
  assert.equal(limiter.isBlocked(ip, 1000), false);
  limiter.recordFailure(ip, 1000);
  limiter.recordFailure(ip, 2000);
  assert.equal(limiter.isBlocked(ip, 2500), false);
  limiter.recordFailure(ip, 3000);
  assert.equal(limiter.isBlocked(ip, 3500), true);

  // Window expiry unblocks
  assert.equal(limiter.isBlocked(ip, 12_000), false);

  // Explicit reset unblocks immediately
  limiter.recordFailure(ip, 20_000);
  limiter.recordFailure(ip, 20_100);
  limiter.recordFailure(ip, 20_200);
  assert.equal(limiter.isBlocked(ip, 20_300), true);
  limiter.reset(ip);
  assert.equal(limiter.isBlocked(ip, 20_300), false);
});

test('requireSuperAdmin strictly requires token.admin === true', () => {
  assert.doesNotThrow(() => requireSuperAdmin({ auth: { uid: 'devsync-super-admin', token: { admin: true } } }));
  assert.throws(() => requireSuperAdmin({}), /Super Admin/);
  assert.throws(() => requireSuperAdmin({ auth: null }), /Super Admin/);
  assert.throws(() => requireSuperAdmin({ auth: { uid: 'u1', token: {} } }), /Super Admin/);
  assert.throws(() => requireSuperAdmin({ auth: { uid: 'u1', token: { admin: false } } }), /Super Admin/);
  assert.throws(() => requireSuperAdmin({ auth: { uid: 'u1', token: { admin: 'true' } } }), /Super Admin/);
});

test('3-tier subscription plans enforce Free, Pro, and Agency entitlements', () => {
  assert.equal(normalizePlan('pro'), 'pro');
  assert.equal(normalizePlan('agency'), 'agency');
  assert.equal(normalizePlan('bogus'), 'free');
  assert.equal(normalizeAccountStatus('suspended'), 'suspended');
  assert.equal(normalizeAccountStatus(undefined), 'active');

  assert.equal(resolveEffectivePlan('free', 'pro'), 'pro');
  assert.equal(resolveEffectivePlan('pro', 'agency'), 'agency');
  assert.equal(resolveEffectivePlan(null, undefined), 'free');

  // Free limits: 1 workspace, 3 members, 15 updates, roadmap/digest locked
  const free = getPlanEntitlements('free');
  assert.equal(free.maxWorkspaces, 1);
  assert.equal(free.maxMembersPerWorkspace, 3);
  assert.equal(free.feedHistoryLimit, 15);
  assert.equal(free.roadmapUnlocked, false);
  assert.equal(free.executiveDigestUnlocked, false);
  assert.equal(canCreateWorkspace('free', 0), true);
  assert.equal(canCreateWorkspace('free', 1), false);
  assert.equal(canAddWorkspaceMember('free', 2), true);
  assert.equal(canAddWorkspaceMember('free', 3), false);

  // Pro limits: 3 workspaces, unlimited members & history, roadmap/digest unlocked
  const pro = getPlanEntitlements('pro');
  assert.equal(pro.maxWorkspaces, 3);
  assert.equal(pro.roadmapUnlocked, true);
  assert.equal(pro.executiveDigestUnlocked, true);
  assert.equal(canCreateWorkspace('pro', 2), true);
  assert.equal(canCreateWorkspace('pro', 3), false);
  assert.equal(canAddWorkspaceMember('pro', 50), true);

  // Agency limits: 15 workspaces, 3 lead devs, custom branding & exportable reports
  assert.equal(PLANS.agency.maxWorkspaces, 15);
  assert.equal(PLANS.agency.maxLeadDevsPerWorkspace, 3);
  assert.equal(PLANS.agency.customBranding, true);
  assert.equal(PLANS.agency.exportableReports, true);
  assert.equal(canCreateWorkspace('agency', 14), true);
  assert.equal(canCreateWorkspace('agency', 15), false);

  assert.equal(
    countOwnedWorkspaces([
      { id: 'w1', role: 'owner' },
      { id: 'w2', role: 'team_member' },
      { id: 'w3', role: 'lead_dev' },
    ]),
    2,
  );
});
