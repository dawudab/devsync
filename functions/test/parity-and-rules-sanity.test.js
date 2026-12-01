import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function walkFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

test('firestore.rules has balanced blocks and enforces Super Admin, suspension, and plan escalation locks', () => {
  const rules = readFileSync(join(ROOT, 'firestore.rules'), 'utf8');
  assert.match(rules, /rules_version\s*=\s*'2';/);

  // Verify balanced braces and parentheses
  let braces = 0;
  let parens = 0;
  for (const ch of rules) {
    if (ch === '{') braces++;
    else if (ch === '}') braces--;
    else if (ch === '(') parens++;
    else if (ch === ')') parens--;
    assert.ok(braces >= 0, 'Unbalanced closing brace in firestore.rules');
    assert.ok(parens >= 0, 'Unbalanced closing paren in firestore.rules');
  }
  assert.equal(braces, 0, 'Unclosed brace in firestore.rules');
  assert.equal(parens, 0, 'Unclosed parenthesis in firestore.rules');

  // Verify key security invariants
  assert.match(rules, /function\s+isSuperAdmin\(\)\s*\{\s*return\s+request\.auth\s*!=\s*null\s*&&\s*request\.auth\.token\.admin\s*==\s*true;/);
  assert.match(rules, /function\s+isNotSuspended\(\)/);
  assert.match(rules, /request\.resource\.data\.plan\s*==\s*'free'/);
  assert.match(rules, /request\.resource\.data\.status\s*==\s*'active'/);
  assert.match(rules, /request\.resource\.data\.plan\s*==\s*resource\.data\.plan/);
  assert.match(rules, /request\.resource\.data\.status\s*==\s*resource\.data\.status/);
});

test('LanguageContext.jsx maintains 100% EN <-> AR key parity', () => {
  const src = readFileSync(join(ROOT, 'src/context/LanguageContext.jsx'), 'utf8');
  const enBlockMatch = src.match(/en:\s*\{([\s\S]*?)\n\s*\},\n\s*ar:\s*\{([\s\S]*?)\n\s*\},\n\};/);
  assert.ok(enBlockMatch, 'Could not locate en and ar dictionary blocks in LanguageContext.jsx');

  const extractKeys = (block) =>
    [...block.matchAll(/^\s*'([^']+)':/gm)].map((m) => m[1]);

  const enKeys = new Set(extractKeys(enBlockMatch[1]));
  const arKeys = new Set(extractKeys(enBlockMatch[2]));

  const missingInAr = [...enKeys].filter((k) => !arKeys.has(k));
  const missingInEn = [...arKeys].filter((k) => !enKeys.has(k));

  assert.deepEqual(missingInAr, [], `Keys missing in Arabic dictionary: ${missingInAr.join(', ')}`);
  assert.deepEqual(missingInEn, [], `Keys missing in English dictionary: ${missingInEn.join(', ')}`);
  assert.ok(enKeys.size > 250, 'Expected comprehensive bilingual dictionary');
});

test('No hardcoded admin credentials exist in frontend src/', () => {
  const files = walkFiles(join(ROOT, 'src'));
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    assert.equal(content.includes('2f4d4a3M4I'), false, `Hardcoded secret found in ${file}`);
  }
});

test('firestoreBackend.js and localBackend.js implement matching method contracts', () => {
  const fsSrc = readFileSync(join(ROOT, 'src/lib/data/firestoreBackend.js'), 'utf8');
  const localSrc = readFileSync(join(ROOT, 'src/lib/data/localBackend.js'), 'utf8');

  const requiredMethods = [
    'onAuthChange',
    'signInWithGoogle',
    'signInAsGuest',
    'adminLogin',
    'signOut',
    'ensureUserAccount',
    'subscribeUserAccount',
    'updateUserProfile',
    'subscribeMyWorkspaces',
    'subscribeWorkspace',
    'createWorkspace',
    'updateWorkspace',
    'deleteWorkspace',
    'joinWorkspace',
    'subscribeInvites',
    'createInvite',
    'deleteInvite',
    'updateMemberRole',
    'updateMyRole',
    'removeMember',
    'subscribeMembers',
    'updatePresence',
    'subscribeUpdates',
    'toggleReaction',
    'setUpdateApproval',
    'deleteFeedEvent',
    'retranslateUpdate',
    'retranslateAllUpdates',
    'translatePreview',
    'subscribeComments',
    'addComment',
    'subscribeTickets',
    'createTicket',
    'updateTicket',
    'subscribeMilestones',
    'createMilestone',
    'updateMilestone',
    'deleteMilestone',
    'subscribeWeeklyDigests',
    'startGithubInstall',
    'selectRepository',
    'syncGithubInstallation',
    'disconnectGithub',
    'subscribeWebhookLogs',
    'simulateEvent',
    'adminGetDashboard',
    'adminSetUserPlan',
    'adminSetUserStatus',
    'adminDeleteUser',
    'adminDeleteWorkspace',
  ];

  for (const m of requiredMethods) {
    assert.ok(fsSrc.includes(m), `firestoreBackend.js missing method: ${m}`);
    assert.ok(localSrc.includes(m), `localBackend.js missing method: ${m}`);
  }
});
