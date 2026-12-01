import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, db } from './admin.js';
import { SUPER_ADMIN_UID } from './adminAuth.js';
import { getMasterRepo } from './shared/master-repo.js';
import {
  ACCOUNT_STATUSES,
  PLAN_IDS,
  normalizeAccountStatus,
  normalizePlan,
  resolveEffectivePlan,
} from './shared/plans.js';

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const opts = { maxInstances: 10, enforceAppCheck: false };

function toMillis(v) {
  if (!v) return null;
  if (typeof v === 'number') return v;
  if (typeof v.toMillis === 'function') return v.toMillis();
  const parsed = Date.parse(String(v));
  return Number.isFinite(parsed) ? parsed : null;
}

export function requireSuperAdmin(request) {
  if (!request?.auth || request.auth.token?.admin !== true) {
    throw new HttpsError('permission-denied', 'Super Admin privileges required');
  }
}

async function listAllAuthUsers(maxTotal = 1000) {
  const out = [];
  let pageToken;
  try {
    do {
      const res = await adminAuth.listUsers(Math.min(1000, maxTotal - out.length), pageToken);
      out.push(...res.users);
      pageToken = res.pageToken;
    } while (pageToken && out.length < maxTotal);
  } catch {
    // Fallback if Auth listing is unavailable in local unit test
  }
  return out;
}

export const adminGetDashboard = onCall(opts, async (request) => {
  requireSuperAdmin(request);

  const [usersSnap, wsSnap, authUsers] = await Promise.all([
    db.collection('users').limit(1000).get(),
    db.collection('workspaces').limit(1000).get(),
    listAllAuthUsers(1000),
  ]);

  const firestoreUsers = new Map();
  for (const docSnap of usersSnap.docs) {
    if (docSnap.id === SUPER_ADMIN_UID) continue;
    firestoreUsers.set(docSnap.id, { id: docSnap.id, ...docSnap.data() });
  }

  const authMap = new Map();
  for (const au of authUsers) {
    if (au.uid === SUPER_ADMIN_UID) continue;
    authMap.set(au.uid, au);
  }

  const allUserIds = new Set([...firestoreUsers.keys(), ...authMap.keys()]);

  const wsDocs = wsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  for (const ws of wsDocs) {
    for (const memberUid of Object.keys(ws.members || {})) {
      if (memberUid !== SUPER_ADMIN_UID) allUserIds.add(memberUid);
    }
  }

  // Count feed updates & change requests across workspaces in parallel
  const countsByWs = await Promise.all(
    wsDocs.map(async (ws) => {
      const wsRef = db.doc(`workspaces/${ws.id}`);
      const [updatesCountSnap, ticketsCountSnap, milestonesCountSnap] = await Promise.all([
        wsRef.collection('updates').count().get(),
        wsRef.collection('tickets').count().get(),
        wsRef.collection('milestones').count().get(),
      ]);
      return {
        wsId: ws.id,
        eventCount: updatesCountSnap.data().count || 0,
        ticketCount: ticketsCountSnap.data().count || 0,
        milestoneCount: milestonesCountSnap.data().count || 0,
      };
    }),
  );
  const countMap = new Map(countsByWs.map((c) => [c.wsId, c]));

  let totalUpdates = 0;
  let totalChangeRequests = 0;
  for (const c of countsByWs) {
    totalUpdates += c.eventCount;
    totalChangeRequests += c.ticketCount;
  }

  const workspaces = wsDocs
    .map((ws) => {
      const memberEntries = Object.entries(ws.members || {});
      const ownerCount = memberEntries.filter(([, r]) => r === 'owner').length;
      const leadDevCount = memberEntries.filter(([, r]) => r === 'lead_dev').length;
      const ownerUid = ws.ownerId || memberEntries.find(([, r]) => r === 'owner')?.[0] || null;
      const ownerDoc = ownerUid ? firestoreUsers.get(ownerUid) : null;
      const ownerAuth = ownerUid ? authMap.get(ownerUid) : null;
      const ownerProfile = ownerUid ? ws.profiles?.[ownerUid] : null;
      const counts = countMap.get(ws.id) || { eventCount: 0, ticketCount: 0, milestoneCount: 0 };

      return {
        id: ws.id,
        name: ws.name || 'Untitled Workspace',
        tagline: ws.businessProfile?.tagline || '',
        plan: resolveEffectivePlan(ws.plan, ownerDoc?.plan),
        ownerId: ownerUid,
        ownerName: ownerProfile?.name || ownerDoc?.displayName || ownerAuth?.displayName || 'Unassigned',
        ownerEmail: ownerProfile?.email || ownerDoc?.email || ownerAuth?.email || null,
        ownerCount,
        leadDevCount,
        memberCount: memberEntries.length,
        members: memberEntries.map(([uid, role]) => {
          const fsUser = firestoreUsers.get(uid);
          const au = authMap.get(uid);
          return {
            uid,
            role,
            name: ws.profiles?.[uid]?.name || fsUser?.displayName || au?.displayName || uid,
            email: ws.profiles?.[uid]?.email || fsUser?.email || au?.email || null,
          };
        }),
        masterRepo: ws.masterRepoFullName || ws.github?.selectedRepo?.fullName || null,
        isPrivateRepo: Boolean(ws.github?.selectedRepo?.private),
        eventCount: counts.eventCount,
        ticketCount: counts.ticketCount,
        milestoneCount: counts.milestoneCount,
        createdAt: toMillis(ws.createdAt),
      };
    })
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const users = [...allUserIds]
    .map((uid) => {
      const fsUser = firestoreUsers.get(uid);
      const au = authMap.get(uid);
      const userWorkspaces = wsDocs.filter((w) => w.members?.[uid]);
      const fallbackProfile = userWorkspaces[0]?.profiles?.[uid];
      const plan = normalizePlan(fsUser?.plan);
      const status = normalizeAccountStatus(fsUser?.status);
      return {
        uid,
        displayName:
          fsUser?.displayName ||
          au?.displayName ||
          fallbackProfile?.name ||
          (au?.isAnonymous ? 'Guest User' : 'User'),
        email: fsUser?.email || au?.email || fallbackProfile?.email || null,
        photoURL: fsUser?.photoURL || au?.photoURL || null,
        plan,
        status,
        workspaceCount: userWorkspaces.length,
        workspaces: userWorkspaces.map((w) => ({ id: w.id, name: w.name, role: w.members[uid] })),
        createdAt: toMillis(fsUser?.createdAt) || toMillis(au?.metadata?.creationTime),
        lastLoginAt: toMillis(fsUser?.lastLoginAt) || toMillis(au?.metadata?.lastSignInTime),
      };
    })
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const planBreakdown = { free: 0, pro: 0, agency: 0 };
  let activeUsers = 0;
  let suspendedUsers = 0;
  for (const u of users) {
    planBreakdown[u.plan] = (planBreakdown[u.plan] || 0) + 1;
    if (u.status === 'suspended') suspendedUsers++;
    else activeUsers++;
  }

  return {
    stats: {
      totalUsers: users.length,
      activeUsers,
      suspendedUsers,
      planBreakdown,
      totalWorkspaces: workspaces.length,
      totalUpdates,
      totalChangeRequests,
    },
    users,
    workspaces,
  };
});

export const adminSetUserPlan = onCall(opts, async (request) => {
  requireSuperAdmin(request);
  const { uid, plan } = request.data || {};
  if (typeof uid !== 'string' || !ID.test(uid) || uid === SUPER_ADMIN_UID) {
    throw new HttpsError('invalid-argument', 'Invalid target user');
  }
  if (!PLAN_IDS.includes(plan)) {
    throw new HttpsError('invalid-argument', 'Invalid subscription plan');
  }

  const userRef = db.doc(`users/${uid}`);
  await userRef.set({ plan, updatedAt: FieldValue.serverTimestamp() }, { merge: true });

  // Propagate plan to workspaces owned by this user (or created by them without an owner yet)
  const ownedSnap = await db.collection('workspaces').where('ownerId', '==', uid).get();
  const batch = db.batch();
  ownedSnap.docs.forEach((d) => batch.update(d.ref, { plan }));

  const userSnap = await userRef.get();
  const wsIds = (userSnap.data()?.workspaceIds || []).slice(0, 50);
  for (const wsId of wsIds) {
    const wsRef = db.doc(`workspaces/${wsId}`);
    const s = await wsRef.get();
    if (s.exists && !s.data()?.ownerId && s.data()?.members?.[uid] === 'lead_dev') {
      batch.update(wsRef, { plan });
    }
  }
  await batch.commit();
  return { ok: true, uid, plan };
});

export const adminSetUserStatus = onCall(opts, async (request) => {
  requireSuperAdmin(request);
  const { uid, status } = request.data || {};
  if (typeof uid !== 'string' || !ID.test(uid) || uid === SUPER_ADMIN_UID) {
    throw new HttpsError('invalid-argument', 'Invalid target user');
  }
  if (!ACCOUNT_STATUSES.includes(status)) {
    throw new HttpsError('invalid-argument', 'Invalid account status');
  }

  await db.doc(`users/${uid}`).set({ status, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  if (status === 'suspended') {
    await adminAuth.revokeRefreshTokens(uid).catch(() => {});
  }
  return { ok: true, uid, status };
});

export const adminDeleteUser = onCall(opts, async (request) => {
  requireSuperAdmin(request);
  const { uid } = request.data || {};
  if (typeof uid !== 'string' || !ID.test(uid) || uid === SUPER_ADMIN_UID) {
    throw new HttpsError('invalid-argument', 'Invalid target user');
  }

  // Clean user membership across workspaces
  const userSnap = await db.doc(`users/${uid}`).get();
  const wsIds = new Set(userSnap.data()?.workspaceIds || []);
  const allWsSnap = await db.collection('workspaces').where(`members.${uid}`, 'in', ['owner', 'lead_dev', 'developer', 'team_member', 'investor']).get().catch(() => ({ docs: [] }));
  allWsSnap.docs.forEach((d) => wsIds.add(d.id));

  for (const wsId of wsIds) {
    const wsRef = db.doc(`workspaces/${wsId}`);
    const wsSnap = await wsRef.get();
    if (!wsSnap.exists) continue;
    const wsData = wsSnap.data();
    const remainingMembers = { ...(wsData.members || {}) };
    delete remainingMembers[uid];
    const nextOwner =
      wsData.ownerId === uid
        ? Object.entries(remainingMembers).find(([, r]) => r === 'owner')?.[0] || null
        : wsData.ownerId;

    const batch = db.batch();
    batch.update(wsRef, {
      [`members.${uid}`]: FieldValue.delete(),
      [`profiles.${uid}`]: FieldValue.delete(),
      ownerId: nextOwner,
    });
    batch.delete(wsRef.collection('members').doc(uid));
    await batch.commit().catch(() => {});
  }

  await db.doc(`users/${uid}`).delete().catch(() => {});
  await adminAuth.deleteUser(uid).catch((err) => {
    if (err?.code !== 'auth/user-not-found') throw err;
  });

  return { ok: true, uid };
});

export const adminDeleteWorkspace = onCall({ ...opts, timeoutSeconds: 120 }, async (request) => {
  requireSuperAdmin(request);
  const { workspaceId } = request.data || {};
  if (typeof workspaceId !== 'string' || !ID.test(workspaceId)) {
    throw new HttpsError('invalid-argument', 'Invalid workspace ID');
  }

  const wsRef = db.doc(`workspaces/${workspaceId}`);
  const wsSnap = await wsRef.get();
  if (!wsSnap.exists) {
    throw new HttpsError('not-found', 'Workspace not found');
  }
  const ws = wsSnap.data();
  const masterRepo = getMasterRepo(ws);

  // Release master repo lock, installation mapping, invites, and user workspaceIds
  const cleanupBatch = db.batch();
  if (masterRepo?.id) {
    cleanupBatch.delete(db.doc(`repoLinks/${masterRepo.id}`));
  }
  if (ws.github?.installationId) {
    cleanupBatch.delete(db.doc(`installations/${ws.github.installationId}`));
  }
  const invitesSnap = await db.collection('invites').where('workspaceId', '==', workspaceId).get();
  invitesSnap.docs.forEach((d) => cleanupBatch.delete(d.ref));

  for (const memberUid of Object.keys(ws.members || {})) {
    cleanupBatch.set(
      db.doc(`users/${memberUid}`),
      { workspaceIds: FieldValue.arrayRemove(workspaceId) },
      { merge: true },
    );
  }
  await cleanupBatch.commit();

  // Recursively delete workspace document and all nested subcollections
  await db.recursiveDelete(wsRef);
  return { ok: true, workspaceId };
});
