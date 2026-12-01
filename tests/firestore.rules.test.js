/**
 * Firestore security rules tests — run with:  npm run test:rules
 * (starts the Firestore emulator via `firebase emulators:exec`)
 */
import { after, before, beforeEach, describe, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { arrayUnion, deleteDoc, doc, getDoc, getDocs, collection, increment, serverTimestamp, setDoc, updateDoc, writeBatch, FieldPath, runTransaction } from 'firebase/firestore';

let env;
const OWNER_A = 'owner-a';
const LEAD_A = 'lead-a';
const DEV_A = 'dev-a';
const TEAM_A = 'team-a';
const INVESTOR_A = 'inv-a';
const OWNER_B = 'owner-b';

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'devsync-rules-test',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});

after(() => env?.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ws = (owner, lead, dev, team, investor) => {
      const members = { [owner]: 'owner' };
      if (lead) members[lead] = 'lead_dev';
      if (dev) members[dev] = 'developer';
      if (team) members[team] = 'team_member';
      if (investor) members[investor] = 'investor';
      return {
        name: 'Workspace',
        ownerId: owner,
        members,
        profiles: {},
        inviteCode: 'ABCD-1234',
        ticketCounter: 0,
        github: null,
        masterRepoId: null,
        masterRepoFullName: null,
      };
    };
    await setDoc(doc(db, 'workspaces/A'), ws(OWNER_A, LEAD_A, DEV_A, TEAM_A, INVESTOR_A));
    await setDoc(doc(db, 'workspaces/B'), ws(OWNER_B));
    for (const [uid, role] of [
      [OWNER_A, 'owner'],
      [LEAD_A, 'lead_dev'],
      [DEV_A, 'developer'],
      [TEAM_A, 'team_member'],
      [INVESTOR_A, 'investor'],
    ]) {
      await setDoc(doc(db, `workspaces/A/members/${uid}`), { role, displayName: uid });
    }
    for (const w of ['A', 'B']) {
      await setDoc(doc(db, `workspaces/${w}/updates/u1`), { summary: { headline: 'x' }, reactions: {}, commentCount: 0, approvalStatus: 'pending' });
      await setDoc(doc(db, `workspaces/${w}/events/e1`), { summary: { headline: 'x' } });
      await setDoc(doc(db, `workspaces/${w}/tickets/t1`), { number: 1, title: 't', kind: 'change_request', status: 'todo', activity: [{ type: 'created' }] });
      await setDoc(doc(db, `workspaces/${w}/milestones/m1`), { title: 'Phase 1', progress: 0, status: 'planned', order: 0 });
      await setDoc(doc(db, `workspaces/${w}/webhookLogs/l1`), { event: 'push' });
    }
    await setDoc(doc(db, 'installations/123'), { workspaceId: 'A' });
  });
});

const as = (uid) => env.authenticatedContext(uid, { name: uid }).firestore();

describe('tenant isolation', () => {
  test('members can read their workspace and allowed subcollections', async () => {
    const db = as(OWNER_A);
    await assertSucceeds(getDoc(doc(db, 'workspaces/A')));
    await assertSucceeds(getDocs(collection(db, 'workspaces/A/updates')));
    await assertSucceeds(getDocs(collection(db, 'workspaces/A/tickets')));
    await assertSucceeds(getDocs(collection(db, 'workspaces/A/milestones')));
    // webhookLogs are strictly technical-role-only (lead_dev & developer)
    await assertFails(getDocs(collection(db, 'workspaces/A/webhookLogs')));
    await assertFails(getDocs(collection(as(TEAM_A), 'workspaces/A/webhookLogs')));
    await assertFails(getDocs(collection(as(INVESTOR_A), 'workspaces/A/webhookLogs')));
    await assertSucceeds(getDocs(collection(as(DEV_A), 'workspaces/A/webhookLogs')));
    await assertSucceeds(getDocs(collection(as(LEAD_A), 'workspaces/A/webhookLogs')));
    await assertSucceeds(getDoc(doc(as(DEV_A), 'workspaces/A/updates/u1')));
  });

  test('Workspace B owner cannot read anything in Workspace A', async () => {
    const db = as(OWNER_B);
    await assertFails(getDoc(doc(db, 'workspaces/A')));
    await assertFails(getDocs(collection(db, 'workspaces/A/updates')));
    await assertFails(getDocs(collection(db, 'workspaces/A/tickets')));
    await assertFails(getDocs(collection(db, 'workspaces/A/webhookLogs')));
    await assertFails(getDocs(collection(db, 'workspaces/A/updates/u1/comments')));
  });

  test('cannot list all workspaces or read installation mappings', async () => {
    await assertFails(getDocs(collection(as(OWNER_A), 'workspaces')));
    await assertFails(getDoc(doc(as(OWNER_A), 'installations/123')));
  });

  test('unauthenticated users get nothing', async () => {
    const db = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'workspaces/A')));
    await assertFails(getDocs(collection(db, 'workspaces/A/updates')));
  });

  test('cannot write into another workspace', async () => {
    const db = as(OWNER_B);
    await assertFails(setDoc(doc(db, 'workspaces/A/updates/u1/comments/c1'), comment(OWNER_B, 'owner')));
    await assertFails(updateDoc(doc(db, 'workspaces/A/tickets/t1'), { status: 'completed', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, 'workspaces/A'), { [`members.${OWNER_B}`]: 'owner' }));
  });
});

function comment(uid, role, extra = {}) {
  return { text: 'hello', parentId: null, authorId: uid, authorName: uid, authorPhoto: null, authorRole: role, createdAt: serverTimestamp(), ...extra };
}

describe('workspace documents, 5-role RBAC & invites', () => {
  test('owner or lead_dev can create a workspace, but not with extra members or GitHub data', async () => {
    const db = as('new-user');
    const base = {
      name: 'New Co',
      ownerId: 'new-user',
      members: { 'new-user': 'owner' },
      profiles: { 'new-user': { name: 'N' } },
      inviteCode: 'WXYZ-9876',
      ticketCounter: 0,
      github: null,
      createdAt: serverTimestamp(),
    };
    await assertSucceeds(setDoc(doc(db, 'workspaces/N1'), base));
    await assertSucceeds(setDoc(doc(db, 'workspaces/N_DEV'), { ...base, ownerId: null, members: { 'new-user': 'lead_dev' } }));
    await assertFails(setDoc(doc(db, 'workspaces/N2'), { ...base, members: { 'new-user': 'owner', [OWNER_A]: 'developer' } }));
    await assertFails(setDoc(doc(db, 'workspaces/N3'), { ...base, github: { installationId: 123 } }));
    await assertFails(setDoc(doc(db, 'workspaces/N4'), { ...base, ownerId: OWNER_A }));
  });

  test('invited users can switch between developer, team_member, investor, but cannot self-promote to owner or lead_dev', async () => {
    // Self-switch between non-admin roles succeeds on both workspace members map and members/{uid} doc
    await assertSucceeds(updateDoc(doc(as(DEV_A), 'workspaces/A'), { [`members.${DEV_A}`]: 'team_member' }));
    await assertSucceeds(updateDoc(doc(as(DEV_A), `workspaces/A/members/${DEV_A}`), { role: 'team_member' }));
    await assertSucceeds(updateDoc(doc(as(DEV_A), 'workspaces/A'), { [`members.${DEV_A}`]: 'investor' }));
    await assertSucceeds(updateDoc(doc(as(DEV_A), `workspaces/A/members/${DEV_A}`), { role: 'investor' }));
    await assertSucceeds(updateDoc(doc(as(DEV_A), 'workspaces/A'), { [`members.${DEV_A}`]: 'developer' }));
    await assertSucceeds(updateDoc(doc(as(DEV_A), `workspaces/A/members/${DEV_A}`), { role: 'developer' }));

    // Self-promotion to owner or lead_dev is strictly blocked
    await assertFails(updateDoc(doc(as(DEV_A), 'workspaces/A'), { [`members.${DEV_A}`]: 'owner' }));
    await assertFails(updateDoc(doc(as(DEV_A), 'workspaces/A'), { [`members.${DEV_A}`]: 'lead_dev' }));
    await assertFails(updateDoc(doc(as(DEV_A), `workspaces/A/members/${DEV_A}`), { role: 'owner' }));
    await assertFails(updateDoc(doc(as(DEV_A), `workspaces/A/members/${DEV_A}`), { role: 'lead_dev' }));
    await assertFails(updateDoc(doc(as(TEAM_A), 'workspaces/A'), { [`members.${TEAM_A}`]: 'lead_dev' }));
    await assertFails(updateDoc(doc(as(INVESTOR_A), `workspaces/A/members/${INVESTOR_A}`), { role: 'owner' }));
  });

  test('maximum of 3 lead_dev members per workspace is enforced', async () => {
    const ownerDb = as(OWNER_A);
    // Workspace A starts with 1 lead_dev (LEAD_A). Promoting DEV_A (2nd) and TEAM_A (3rd) succeeds.
    await assertSucceeds(updateDoc(doc(ownerDb, 'workspaces/A'), { [`members.${DEV_A}`]: 'lead_dev' }));
    await assertSucceeds(updateDoc(doc(ownerDb, `workspaces/A/members/${DEV_A}`), { role: 'lead_dev' }));
    await assertSucceeds(updateDoc(doc(ownerDb, 'workspaces/A'), { [`members.${TEAM_A}`]: 'lead_dev' }));
    await assertSucceeds(updateDoc(doc(ownerDb, `workspaces/A/members/${TEAM_A}`), { role: 'lead_dev' }));

    // Attempting to promote a 4th member (INVESTOR_A) to lead_dev fails on both workspace doc and member subcollection doc
    await assertFails(updateDoc(doc(ownerDb, 'workspaces/A'), { [`members.${INVESTOR_A}`]: 'lead_dev' }));
    await assertFails(updateDoc(doc(ownerDb, `workspaces/A/members/${INVESTOR_A}`), { role: 'lead_dev' }));
  });

  test('only lead_dev can modify the master repo connection; only owner can rename workspace', async () => {
    await assertFails(updateDoc(doc(as(OWNER_A), 'workspaces/A'), { github: { installationId: 999 } }));
    await assertFails(updateDoc(doc(as(DEV_A), 'workspaces/A'), { masterRepoId: '101', masterRepoFullName: 'acme/app' }));
    await assertFails(updateDoc(doc(as(TEAM_A), 'workspaces/A'), { masterRepoId: '101' }));
    await assertFails(updateDoc(doc(as(INVESTOR_A), 'workspaces/A'), { masterRepoId: '101' }));
    await assertSucceeds(
      updateDoc(doc(as(LEAD_A), 'workspaces/A'), {
        masterRepoId: '101',
        masterRepoFullName: 'acme/app',
        github: { installationId: 123, status: 'connected' },
      }),
    );

    await assertFails(updateDoc(doc(as(OWNER_A), 'workspaces/A'), { 'members.stranger': 'developer' }));
    await assertSucceeds(updateDoc(doc(as(OWNER_A), 'workspaces/A'), { name: 'Renamed Co' }));
    await assertFails(updateDoc(doc(as(LEAD_A), 'workspaces/A'), { name: 'Hijacked' }));
    await assertFails(updateDoc(doc(as(DEV_A), 'workspaces/A'), { name: 'Hijacked' }));
    await assertFails(updateDoc(doc(as(TEAM_A), 'workspaces/A'), { name: 'Hijacked' }));
  });

  test('users can update their own lastSeen/isOnline, whatsapp, and email', async () => {
    const devDb = as(DEV_A);
    await assertSucceeds(
      updateDoc(doc(devDb, `workspaces/A/members/${DEV_A}`), {
        isOnline: true,
        lastSeen: serverTimestamp(),
        whatsapp: '+14155550199',
        email: 'dev@acme.example.com',
      }),
    );
    await assertSucceeds(
      updateDoc(doc(devDb, 'workspaces/A'), {
        [`profiles.${DEV_A}`]: {
          name: 'Alex',
          title: 'Engineer',
          whatsapp: '+14155550199',
          email: 'dev@acme.example.com',
        },
      }),
    );
    // Cannot overwrite another member's profile or presence
    await assertFails(
      updateDoc(doc(devDb, `workspaces/A/members/${TEAM_A}`), {
        isOnline: false,
        whatsapp: '+10000000000',
      }),
    );
    await assertFails(
      updateDoc(doc(devDb, 'workspaces/A'), {
        [`profiles.${TEAM_A}`]: { name: 'Hijacked' },
      }),
    );
  });

  test('invites enforce role creation permissions across 5 roles (only lead_dev can invite owner)', async () => {
    const base = { code: 'AB12CD', workspaceId: 'A', workspaceName: 'Workspace', role: 'team_member', createdBy: OWNER_A, usedBy: null, createdAt: serverTimestamp() };
    await assertSucceeds(setDoc(doc(as(OWNER_A), 'invites/AB12CD'), base));
    await assertFails(setDoc(doc(as(OWNER_A), 'invites/OW9999'), { ...base, code: 'OW9999', role: 'owner', createdBy: OWNER_A }));
    await assertSucceeds(setDoc(doc(as(LEAD_A), 'invites/LD1234'), { ...base, code: 'LD1234', role: 'lead_dev', createdBy: LEAD_A }));
    await assertSucceeds(setDoc(doc(as(LEAD_A), 'invites/IN1234'), { ...base, code: 'IN1234', role: 'investor', createdBy: LEAD_A }));
    await assertSucceeds(setDoc(doc(as(LEAD_A), 'invites/OW1234'), { ...base, code: 'OW1234', role: 'owner', createdBy: LEAD_A }));
    await assertFails(setDoc(doc(as(TEAM_A), 'invites/TM1234'), { ...base, code: 'TM1234', createdBy: TEAM_A }));
    await assertFails(setDoc(doc(as(INVESTOR_A), 'invites/IV1234'), { ...base, code: 'IV1234', createdBy: INVESTOR_A }));
    await assertSucceeds(setDoc(doc(as(DEV_A), 'invites/DV1234'), { ...base, code: 'DV1234', role: 'developer', createdBy: DEV_A }));
    await assertSucceeds(setDoc(doc(as(DEV_A), 'invites/TM5678'), { ...base, code: 'TM5678', role: 'team_member', createdBy: DEV_A }));
    await assertSucceeds(setDoc(doc(as(DEV_A), 'invites/IN5678'), { ...base, code: 'IN5678', role: 'investor', createdBy: DEV_A }));
    await assertFails(setDoc(doc(as(DEV_A), 'invites/OW5678'), { ...base, code: 'OW5678', role: 'owner', createdBy: DEV_A }));
    await assertFails(setDoc(doc(as(DEV_A), 'invites/LD5678'), { ...base, code: 'LD5678', role: 'lead_dev', createdBy: DEV_A }));
  });

  test('project deletion is owner-gated once an owner exists', async () => {
    await assertFails(deleteDoc(doc(as(DEV_A), 'workspaces/A')));
    await assertFails(deleteDoc(doc(as(LEAD_A), 'workspaces/A')));
    await assertSucceeds(updateDoc(doc(as(DEV_A), 'workspaces/A'), { deletionRequest: { status: 'pending', requestedBy: { uid: DEV_A, name: 'Dev' }, reason: 'cleanup' } }));
    await assertSucceeds(updateDoc(doc(as(OWNER_A), 'workspaces/A'), { deletionRequest: { status: 'rejected' } }));
    await assertSucceeds(deleteDoc(doc(as(OWNER_A), 'workspaces/A')));
  });
});

describe('feed updates & approvals & comments & lead_dev deletion', () => {
  test('feed updates are server-written only; only owner can approve; only lead_dev can delete feed posts', async () => {
    await assertFails(setDoc(doc(as(OWNER_A), 'workspaces/A/updates/fake'), { summary: {}, reactions: {}, commentCount: 0 }));
    await assertFails(updateDoc(doc(as(OWNER_A), 'workspaces/A/updates/u1'), { 'summary.headline': 'edited' }));
    await assertSucceeds(updateDoc(doc(as(OWNER_A), 'workspaces/A/updates/u1'), { approvalStatus: 'approved', approvedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(DEV_A), 'workspaces/A/updates/u1'), { approvalStatus: 'approved' }));
    await assertFails(updateDoc(doc(as(TEAM_A), 'workspaces/A/updates/u1'), { approvalStatus: 'approved' }));

    // Only lead_dev can delete feed posts / events
    await assertFails(deleteDoc(doc(as(OWNER_A), 'workspaces/A/updates/u1')));
    await assertFails(deleteDoc(doc(as(DEV_A), 'workspaces/A/updates/u1')));
    await assertFails(deleteDoc(doc(as(TEAM_A), 'workspaces/A/updates/u1')));
    await assertFails(deleteDoc(doc(as(INVESTOR_A), 'workspaces/A/updates/u1')));
    await assertFails(deleteDoc(doc(as(OWNER_A), 'workspaces/A/events/e1')));
    await assertFails(deleteDoc(doc(as(DEV_A), 'workspaces/A/events/e1')));
    await assertSucceeds(deleteDoc(doc(as(LEAD_A), 'workspaces/A/updates/u1')));
    await assertSucceeds(deleteDoc(doc(as(LEAD_A), 'workspaces/A/events/e1')));
  });

  test('members can react with allowed emoji only', async () => {
    const ref = doc(as(DEV_A), 'workspaces/A/updates/u1');
    await assertSucceeds(updateDoc(ref, new FieldPath('reactions', '🚀'), arrayUnion(DEV_A)));
    await assertSucceeds(updateDoc(ref, new FieldPath('reactions', '❤️'), arrayUnion(DEV_A)));
    await assertFails(updateDoc(ref, new FieldPath('reactions', '💩'), arrayUnion(DEV_A)));
  });

  test('comments must be authored as yourself, with your real role', async () => {
    const db = as(DEV_A);
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces/A/updates/u1/comments/c1'), comment(DEV_A, 'developer'));
    batch.update(doc(db, 'workspaces/A/updates/u1'), { commentCount: increment(1) });
    await assertSucceeds(batch.commit());
    await assertFails(setDoc(doc(db, 'workspaces/A/updates/u1/comments/c2'), comment(OWNER_A, 'owner')));
    await assertFails(setDoc(doc(db, 'workspaces/A/updates/u1/comments/c3'), comment(DEV_A, 'owner')));
    await assertFails(setDoc(doc(db, 'workspaces/A/updates/u1/comments/c4'), comment(DEV_A, 'developer', { text: '' })));
    await assertFails(updateDoc(doc(db, 'workspaces/A/updates/u1/comments/c1'), { text: 'edited' }));
  });
});

describe('tickets and milestones', () => {
  test('createTicket transaction allocates the next number and enforces kind per role', async () => {
    const db = as(OWNER_A);
    await assertSucceeds(
      runTransaction(db, async (tx) => {
        const ws = await tx.get(doc(db, 'workspaces/A'));
        const number = ws.data().ticketCounter + 1;
        tx.update(doc(db, 'workspaces/A'), { ticketCounter: number });
        tx.set(doc(db, 'workspaces/A/tickets/t2'), {
          number,
          title: 'Gift cards',
          description: '',
          priority: 'high',
          kind: 'change_request',
          milestoneId: null,
          status: 'todo',
          createdBy: { uid: OWNER_A, name: 'A' },
          linkedCommit: null,
          activity: [{ type: 'created', by: 'A', at: Date.now() }],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }),
    );

    // team_member can only create suggestions, not change_request; investor is strictly read-only
    const teamDb = as(TEAM_A);
    await assertFails(
      runTransaction(teamDb, async (tx) => {
        const ws = await tx.get(doc(teamDb, 'workspaces/A'));
        const number = ws.data().ticketCounter + 1;
        tx.update(doc(teamDb, 'workspaces/A'), { ticketCounter: number });
        tx.set(doc(teamDb, 'workspaces/A/tickets/t3'), {
          number,
          title: 'Team change req',
          description: '',
          priority: 'low',
          kind: 'change_request',
          milestoneId: null,
          status: 'todo',
          createdBy: { uid: TEAM_A, name: 'T' },
          linkedCommit: null,
          activity: [{ type: 'created', by: 'T', at: Date.now() }],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }),
    );

    const invDb = as(INVESTOR_A);
    await assertFails(
      runTransaction(invDb, async (tx) => {
        const ws = await tx.get(doc(invDb, 'workspaces/A'));
        const number = ws.data().ticketCounter + 1;
        tx.update(doc(invDb, 'workspaces/A'), { ticketCounter: number });
        tx.set(doc(invDb, 'workspaces/A/tickets/t4'), {
          number,
          title: 'Investor suggestion',
          description: '',
          priority: 'low',
          kind: 'suggestion',
          milestoneId: null,
          status: 'todo',
          createdBy: { uid: INVESTOR_A, name: 'I' },
          linkedCommit: null,
          activity: [{ type: 'created', by: 'I', at: Date.now() }],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }),
    );
  });

  test('only developer or lead_dev can update ticket status and commit links', async () => {
    const devRef = doc(as(DEV_A), 'workspaces/A/tickets/t1');
    await assertSucceeds(updateDoc(devRef, { status: 'in_progress', activity: arrayUnion({ type: 'status', to: 'in_progress', at: 1 }), updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as(LEAD_A), 'workspaces/A/tickets/t1'), { linkedCommit: { sha: 'abc' }, status: 'completed', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(devRef, { status: 'shipped', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(devRef, { title: 'changed', updatedAt: serverTimestamp() }));

    await assertFails(updateDoc(doc(as(OWNER_A), 'workspaces/A/tickets/t1'), { status: 'completed', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(TEAM_A), 'workspaces/A/tickets/t1'), { status: 'completed', updatedAt: serverTimestamp() }));
  });

  test('milestones: owner creates/deletes, developer/lead_dev updates progress only', async () => {
    await assertSucceeds(setDoc(doc(as(OWNER_A), 'workspaces/A/milestones/m2'), { title: 'Phase 2', progress: 0, status: 'planned', order: 1 }));
    await assertFails(setDoc(doc(as(DEV_A), 'workspaces/A/milestones/m3'), { title: 'Phase 3', progress: 0, status: 'planned', order: 2 }));
    await assertSucceeds(updateDoc(doc(as(DEV_A), 'workspaces/A/milestones/m1'), { progress: 50, status: 'in_progress', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as(LEAD_A), 'workspaces/A/milestones/m1'), { progress: 75, status: 'in_progress', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(DEV_A), 'workspaces/A/milestones/m1'), { title: 'Hijacked', updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(as(DEV_A), 'workspaces/A/milestones/m1')));
    await assertSucceeds(deleteDoc(doc(as(OWNER_A), 'workspaces/A/milestones/m1')));
  });
});

describe('server-only collections', () => {
  test('dev-only private AI config cannot be read or written by non-dev members', async () => {
    await assertSucceeds(setDoc(doc(as(DEV_A), 'workspaces/A/private/aiConfig'), { provider: 'openai', apiKey: 'sk-test' }));
    await assertSucceeds(getDoc(doc(as(LEAD_A), 'workspaces/A/private/aiConfig')));
    await assertFails(getDoc(doc(as(OWNER_A), 'workspaces/A/private/aiConfig')));
    await assertFails(getDoc(doc(as(TEAM_A), 'workspaces/A/private/aiConfig')));
    await assertFails(getDoc(doc(as(INVESTOR_A), 'workspaces/A/private/aiConfig')));
    await assertFails(setDoc(doc(as(OWNER_A), 'workspaces/A/private/aiConfig'), { provider: 'openai', apiKey: 'sk-hijack' }));
  });

  test('webhook logs and installations cannot be written by clients', async () => {
    await assertFails(setDoc(doc(as(OWNER_A), 'workspaces/A/webhookLogs/x'), { event: 'push' }));
    await assertFails(setDoc(doc(as(OWNER_A), 'installations/999'), { workspaceId: 'A' }));
  });

  test('user index is private to the user', async () => {
    await assertSucceeds(setDoc(doc(as(OWNER_A), `users/${OWNER_A}`), { workspaceIds: ['A'] }));
    await assertFails(getDoc(doc(as(OWNER_B), `users/${OWNER_A}`)));
    await assertFails(setDoc(doc(as(OWNER_B), `users/${OWNER_A}`), { workspaceIds: ['B'] }));
  });
});

describe('3-tier plans, suspended accounts & super-admin security', () => {
  const asSuperAdmin = () => env.authenticatedContext('devsync-super-admin', { admin: true }).firestore();

  test('non-admin users cannot escalate their own plan or status on users/{uid}', async () => {
    const userDb = as(OWNER_A);
    // Self-creation with default free/active succeeds
    await assertSucceeds(
      setDoc(doc(userDb, `users/${OWNER_A}`), {
        workspaceIds: ['A'],
        plan: 'free',
        status: 'active',
        displayName: 'Owner A',
        email: 'owner@acme.example.com',
      }),
    );
    // Self-update of profile/workspaceIds while preserving plan/status succeeds
    await assertSucceeds(
      updateDoc(doc(userDb, `users/${OWNER_A}`), {
        displayName: 'Owner A Updated',
        workspaceIds: ['A'],
      }),
    );
    // Escalating own plan to pro or agency strictly fails
    await assertFails(updateDoc(doc(userDb, `users/${OWNER_A}`), { plan: 'pro' }));
    await assertFails(updateDoc(doc(userDb, `users/${OWNER_A}`), { plan: 'agency' }));
    await assertFails(setDoc(doc(as(OWNER_B), `users/${OWNER_B}`), { workspaceIds: ['B'], plan: 'pro', status: 'active' }));
    await assertFails(setDoc(doc(as(OWNER_B), `users/${OWNER_B}`), { workspaceIds: ['B'], plan: 'free', status: 'suspended' }));
    // Deleting own user doc fails for non-admin
    await assertFails(deleteDoc(doc(userDb, `users/${OWNER_A}`)));
  });

  test('suspended users cannot read or write workspace data or un-suspend themselves', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `users/${OWNER_A}`), {
        workspaceIds: ['A'],
        plan: 'free',
        status: 'suspended',
      });
    });

    const suspendedDb = as(OWNER_A);
    // Suspended user can still read their own users/{uid} doc so the UI can show the Account Suspended screen
    await assertSucceeds(getDoc(doc(suspendedDb, `users/${OWNER_A}`)));
    // Cannot un-suspend themselves or modify their user doc
    await assertFails(updateDoc(doc(suspendedDb, `users/${OWNER_A}`), { status: 'active' }));
    await assertFails(updateDoc(doc(suspendedDb, `users/${OWNER_A}`), { displayName: 'Bypass' }));

    // Cannot read or write any workspace data
    await assertFails(getDoc(doc(suspendedDb, 'workspaces/A')));
    await assertFails(getDocs(collection(suspendedDb, 'workspaces/A/updates')));
    await assertFails(getDocs(collection(suspendedDb, 'workspaces/A/tickets')));
    await assertFails(getDocs(collection(suspendedDb, 'workspaces/A/milestones')));
    await assertFails(updateDoc(doc(suspendedDb, 'workspaces/A'), { name: 'Blocked Rename' }));
    await assertFails(updateDoc(doc(suspendedDb, 'workspaces/A/updates/u1'), { approvalStatus: 'approved' }));
    await assertFails(
      setDoc(doc(suspendedDb, 'workspaces/NEW_WS'), {
        name: 'Blocked WS',
        ownerId: OWNER_A,
        members: { [OWNER_A]: 'owner' },
        profiles: { [OWNER_A]: { name: 'Owner' } },
        inviteCode: 'BLCK-1234',
        ticketCounter: 0,
        github: null,
        createdAt: serverTimestamp(),
      }),
    );
  });

  test('only request.auth.token.admin == true can execute super-admin reads, plan overrides, suspensions, and deletions', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `users/${OWNER_A}`), {
        workspaceIds: ['A'],
        plan: 'free',
        status: 'active',
      });
    });

    // Regular authenticated user (even with admin: false) cannot list users/workspaces or edit another user's plan
    const fakeAdminDb = env.authenticatedContext('impostor', { admin: false }).firestore();
    await assertFails(getDocs(collection(fakeAdminDb, 'users')));
    await assertFails(getDocs(collection(fakeAdminDb, 'workspaces')));
    await assertFails(updateDoc(doc(fakeAdminDb, `users/${OWNER_A}`), { plan: 'pro' }));
    await assertFails(deleteDoc(doc(fakeAdminDb, 'workspaces/A')));

    // Real Super Admin (token.admin == true) succeeds across platform management operations
    const adminDb = asSuperAdmin();
    await assertSucceeds(getDocs(collection(adminDb, 'users')));
    await assertSucceeds(getDocs(collection(adminDb, 'workspaces')));
    await assertSucceeds(updateDoc(doc(adminDb, `users/${OWNER_A}`), { plan: 'pro' }));
    await assertSucceeds(updateDoc(doc(adminDb, `users/${OWNER_A}`), { plan: 'agency', status: 'suspended' }));
    await assertSucceeds(deleteDoc(doc(adminDb, 'workspaces/B')));
    await assertSucceeds(deleteDoc(doc(adminDb, `users/${OWNER_A}`)));
  });
});
