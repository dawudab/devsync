import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from './admin.js';
import { createGitHubApp, signState } from './github.js';
import { backfillRepositoryActivity, getCustomAiConfig, translate } from './pipeline.js';
import { filterAvailableRepos, lockRepoInTx, wipeWorkspaceFeed } from './repoLock.js';
import { normalizeGithubEvent } from './shared/github-events.js';
import { getMasterRepo, masterRepoFields } from './shared/master-repo.js';
import { ADMIN_ROLES, ALL_ROLES, MAX_LEAD_DEVS, TECH_ROLES, countLeadDevs, validateRoleAssignment } from './shared/roles.js';
import { canAddWorkspaceMember, normalizeAccountStatus, resolveEffectivePlan } from './shared/plans.js';
import { createSampleEvent } from './shared/sample-events.js';
import { ALLOW_SIMULATION, GEMINI_API_KEY, GITHUB_APP_ID, GITHUB_APP_SLUG, GITHUB_PRIVATE_KEY, STATE_SECRET } from './config.js';

const ID = /^[A-Za-z0-9_-]{1,128}$/;

async function assertCallerActive(uid) {
  const userSnap = await db.doc(`users/${uid}`).get();
  if (userSnap.exists && normalizeAccountStatus(userSnap.data()?.status) === 'suspended') {
    throw new HttpsError('permission-denied', 'Your account has been suspended');
  }
  return userSnap;
}

async function requireMember(request, workspaceId, roles) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first');
  if (typeof workspaceId !== 'string' || !ID.test(workspaceId)) throw new HttpsError('invalid-argument', 'Invalid workspace');
  await assertCallerActive(request.auth.uid);
  const ref = db.doc(`workspaces/${workspaceId}`);
  const snap = await ref.get();
  const role = snap.data()?.members?.[request.auth.uid];
  if (!role || (roles && !roles.includes(role))) throw new HttpsError('permission-denied', 'You do not have access to this workspace');
  return { ref, ws: snap.data(), role };
}

const opts = { maxInstances: 10, enforceAppCheck: false };

export const createInstallUrl = onCall({ ...opts, secrets: [STATE_SECRET] }, async (request) => {
  const { workspaceId } = request.data || {};
  await requireMember(request, workspaceId, ['lead_dev']);
  const state = signState({ ws: workspaceId, uid: request.auth.uid }, STATE_SECRET.value());
  return { url: `https://github.com/apps/${GITHUB_APP_SLUG.value()}/installations/new?state=${encodeURIComponent(state)}` };
});

export const selectRepository = onCall({ ...opts, secrets: [GITHUB_PRIVATE_KEY] }, async (request) => {
  const { workspaceId, repoId } = request.data || {};
  const { ref, ws } = await requireMember(request, workspaceId, ['lead_dev']);
  const repo = ws.github?.repos?.find((r) => String(r.id) === String(repoId));
  if (!repo) throw new HttpsError('not-found', 'Repository is not part of this installation');

  let switched = false;
  await db.runTransaction(async (tx) => {
    const freshSnap = await tx.get(ref);
    const freshWs = freshSnap.data();
    const prevMaster = getMasterRepo(freshWs);
    switched = Boolean(prevMaster) && String(prevMaster.id) !== String(repo.id);
    await lockRepoInTx(tx, {
      workspaceId,
      repo,
      previousRepoId: prevMaster?.id,
      installationId: ws.github?.installationId,
      uid: request.auth.uid,
    });
    tx.update(ref, {
      'github.repos': [repo],
      'github.selectedRepo': repo,
      'github.status': 'connected',
      'github.connectedAt': FieldValue.serverTimestamp(),
      ...masterRepoFields(repo),
    });
  });

  if (switched) {
    await wipeWorkspaceFeed(workspaceId);
  }
  const { imported } = await backfillRepositoryActivity(workspaceId, ws.github.installationId, repo);
  return { ok: true, imported, wiped: switched };
});

export const syncGithubInstallation = onCall({ ...opts, secrets: [GITHUB_PRIVATE_KEY] }, async (request) => {
  const { workspaceId, installationId: requestedInstId } = request.data || {};
  const { ref, ws } = await requireMember(request, workspaceId, ['lead_dev']);
  try {
    const github = createGitHubApp({ appId: GITHUB_APP_ID.value(), privateKey: GITHUB_PRIVATE_KEY.value() });

    let installationId = requestedInstId ? Number(requestedInstId) : ws.github?.installationId;
    let installation = null;

    if (installationId) {
      installation = await github.getInstallation(installationId).catch(() => null);
    }

    if (!installation) {
      const all = await github.listAppInstallations().catch(() => []);
      for (const candidate of all || []) {
        if (candidate.suspended_at) continue;
        installation = candidate;
        installationId = candidate.id;
        break;
      }
    }

    if (!installation || !installationId) {
      return { linked: false };
    }

    const allRepos = await github.listInstallationRepos(installationId);
    const availableRepos = await filterAvailableRepos(allRepos, workspaceId);
    const prevMaster = getMasterRepo(ws);
    const existingSelected = prevMaster && availableRepos.find((r) => String(r.id) === String(prevMaster.id));
    const selectedRepo = existingSelected || (availableRepos.length === 1 ? availableRepos[0] : null);
    const status = selectedRepo ? 'connected' : 'pending_selection';
    const switched = Boolean(prevMaster) && (!selectedRepo || String(prevMaster.id) !== String(selectedRepo.id));

    const linkRef = db.doc(`installations/${installationId}`);
    await db.runTransaction(async (tx) => {
      if (selectedRepo) {
        await lockRepoInTx(tx, {
          workspaceId,
          repo: selectedRepo,
          previousRepoId: prevMaster?.id,
          installationId,
          uid: request.auth.uid,
        });
      }
      tx.set(
        linkRef,
        {
          workspaceId,
          account: installation.account?.login || null,
          linkedBy: request.auth.uid,
          linkedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      tx.update(ref, {
        github: {
          installationId,
          account: { login: installation.account?.login || null, type: installation.account?.type || null },
          repos: availableRepos,
          selectedRepo,
          status,
          connectedAt: FieldValue.serverTimestamp(),
        },
        ...masterRepoFields(selectedRepo),
      });
    });

    if (switched) {
      await wipeWorkspaceFeed(workspaceId);
    }
    let imported = 0;
    if (selectedRepo) {
      const res = await backfillRepositoryActivity(workspaceId, installationId, selectedRepo);
      imported = res.imported;
    }
    return { linked: true, status, selectedRepo, repoCount: availableRepos.length, imported, wiped: switched };
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    return { linked: false, reason: err.message };
  }
});

export const disconnectGithub = onCall(opts, async (request) => {
  const { workspaceId } = request.data || {};
  const { ref, ws } = await requireMember(request, workspaceId, ['lead_dev']);
  const prevMaster = getMasterRepo(ws);
  const batch = db.batch();
  if (prevMaster?.id) {
    batch.delete(db.doc(`repoLinks/${prevMaster.id}`));
  }
  batch.update(ref, { github: null, ...masterRepoFields(null) });
  await batch.commit();
  await wipeWorkspaceFeed(workspaceId);
  return { ok: true, wiped: true };
});

export const joinWorkspace = onCall(opts, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first');
  const code = String(request.data?.inviteCode || '').trim().toUpperCase();
  const isShort = /^[A-Z0-9]{6}$/.test(code);
  const isLegacy = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code);
  if (!isShort && !isLegacy) throw new HttpsError('invalid-argument', 'That invite code is not valid');

  const { uid, token } = request.auth;
  const callerSnap = await assertCallerActive(uid);

  if (isShort) {
    const inviteRef = db.doc(`invites/${code}`);
    const inviteSnap = await inviteRef.get();
    if (!inviteSnap.exists) throw new HttpsError('not-found', 'That invite code is not valid');
    const invite = inviteSnap.data();
    const assignedRole = ALL_ROLES.includes(invite.role) ? invite.role : 'team_member';
    if (assignedRole === 'owner' && invite.usedBy && invite.usedBy !== uid) {
      throw new HttpsError('already-exists', 'This owner invite has already been claimed');
    }
    const wsRef = db.doc(`workspaces/${invite.workspaceId}`);
    await db.runTransaction(async (tx) => {
      const wsSnap = await tx.get(wsRef);
      if (!wsSnap.exists) throw new HttpsError('not-found', 'Workspace no longer exists');
      const ws = wsSnap.data();
      if (!ws.members?.[uid]) {
        const ownerSnap = ws.ownerId ? await tx.get(db.doc(`users/${ws.ownerId}`)) : null;
        const wsPlan = resolveEffectivePlan(ws.plan, ownerSnap?.data()?.plan);
        if (!canAddWorkspaceMember(wsPlan, Object.keys(ws.members || {}).length)) {
          throw new HttpsError('failed-precondition', 'This Free workspace has reached its 3-member limit (Pro — Coming Soon)');
        }
        if (assignedRole === 'lead_dev' && countLeadDevs(ws.members) >= MAX_LEAD_DEVS) {
          throw new HttpsError('failed-precondition', `This workspace already has ${MAX_LEAD_DEVS} Lead Developers`);
        }
        const patch = {
          [`members.${uid}`]: assignedRole,
          [`profiles.${uid}`]: { name: token.name || 'Member', title: '', whatsapp: '', email: token.email || '' },
        };
        if (assignedRole === 'owner' && !ws.ownerId) patch.ownerId = uid;
        tx.update(wsRef, patch);
        tx.set(wsRef.collection('members').doc(uid), {
          role: assignedRole,
          displayName: token.name || 'Member',
          joinedAt: FieldValue.serverTimestamp(),
        });
      }
      if (assignedRole === 'owner') {
        tx.update(inviteRef, { usedBy: uid });
      }
      tx.set(
        db.doc(`users/${uid}`),
        {
          workspaceIds: FieldValue.arrayUnion(wsRef.id),
          ...(!callerSnap.exists ? { plan: 'free', status: 'active', createdAt: FieldValue.serverTimestamp() } : {}),
        },
        { merge: true },
      );
    });
    return { workspaceId: wsRef.id, role: assignedRole };
  }

  const match = await db.collection('workspaces').where('inviteCode', '==', code).limit(1).get();
  if (match.empty) throw new HttpsError('not-found', 'That invite code is not valid');
  const wsRef = match.docs[0].ref;
  await db.runTransaction(async (tx) => {
    const ws = (await tx.get(wsRef)).data();
    if (!ws.members?.[uid]) {
      const ownerSnap = ws.ownerId ? await tx.get(db.doc(`users/${ws.ownerId}`)) : null;
      const wsPlan = resolveEffectivePlan(ws.plan, ownerSnap?.data()?.plan);
      if (!canAddWorkspaceMember(wsPlan, Object.keys(ws.members || {}).length)) {
        throw new HttpsError('failed-precondition', 'This Free workspace has reached its 3-member limit (Pro — Coming Soon)');
      }
      tx.update(wsRef, {
        [`members.${uid}`]: 'developer',
        [`profiles.${uid}`]: { name: token.name || 'Developer', title: '', whatsapp: '', email: token.email || '' },
      });
      tx.set(wsRef.collection('members').doc(uid), {
        role: 'developer',
        displayName: token.name || 'Developer',
        joinedAt: FieldValue.serverTimestamp(),
      });
    }
    tx.set(
      db.doc(`users/${uid}`),
      {
        workspaceIds: FieldValue.arrayUnion(wsRef.id),
        ...(!callerSnap.exists ? { plan: 'free', status: 'active', createdAt: FieldValue.serverTimestamp() } : {}),
      },
      { merge: true },
    );
  });
  return { workspaceId: wsRef.id, role: 'developer' };
});

export const updateMemberRole = onCall(opts, async (request) => {
  const { workspaceId, targetUid, role } = request.data || {};
  const { ref } = await requireMember(request, workspaceId, ADMIN_ROLES);
  if (typeof targetUid !== 'string' || !ID.test(targetUid)) throw new HttpsError('invalid-argument', 'Invalid target member');
  await db.runTransaction(async (tx) => {
    const wsSnap = await tx.get(ref);
    const ws = wsSnap.data();
    const error = validateRoleAssignment({
      members: ws?.members,
      actorUid: request.auth.uid,
      targetUid,
      newRole: role,
    });
    if (error) throw new HttpsError('failed-precondition', error);
    tx.update(ref, { [`members.${targetUid}`]: role });
    tx.set(ref.collection('members').doc(targetUid), { role }, { merge: true });
  });
  return { ok: true };
});

export const removeMember = onCall(opts, async (request) => {
  const { workspaceId, targetUid } = request.data || {};
  const { ref, ws, role } = await requireMember(request, workspaceId, ADMIN_ROLES);
  if (!ID.test(targetUid) || targetUid === request.auth.uid) throw new HttpsError('invalid-argument', 'Cannot remove yourself');
  if (!ws.members?.[targetUid]) throw new HttpsError('not-found', 'Member not found');
  if (role === 'lead_dev' && ws.members[targetUid] === 'owner') {
    throw new HttpsError('permission-denied', 'Only a Business Owner can remove an Owner');
  }
  const batch = db.batch();
  batch.update(ref, {
    [`members.${targetUid}`]: FieldValue.delete(),
    [`profiles.${targetUid}`]: FieldValue.delete(),
  });
  batch.delete(ref.collection('members').doc(targetUid));
  batch.update(db.doc(`users/${targetUid}`), { workspaceIds: FieldValue.arrayRemove(workspaceId) });
  await batch.commit();
  return { ok: true };
});

export const retranslateUpdate = onCall({ ...opts, secrets: [GEMINI_API_KEY], timeoutSeconds: 60 }, async (request) => {
  const { workspaceId, updateId } = request.data || {};
  await requireMember(request, workspaceId, TECH_ROLES);
  if (typeof updateId !== 'string' || !ID.test(updateId)) throw new HttpsError('invalid-argument', 'Invalid update');
  const ref = db.doc(`workspaces/${workspaceId}/updates/${updateId}`);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', 'Update not found');
  const customAi = await getCustomAiConfig(workspaceId);
  const summary = await translate(snap.data(), customAi);
  await ref.update({ summary });
  return summary;
});

/** Lead Dev only: re-generates summaries for existing feed updates using the latest AI + contextual rules. */
export const retranslateAllUpdates = onCall({ ...opts, secrets: [GEMINI_API_KEY], timeoutSeconds: 300 }, async (request) => {
  const { workspaceId } = request.data || {};
  await requireMember(request, workspaceId, ['lead_dev']);
  const customAi = await getCustomAiConfig(workspaceId);
  const snap = await db.collection(`workspaces/${workspaceId}/updates`).orderBy('createdAt', 'desc').limit(30).get();
  let updated = 0;
  for (const docSnap of snap.docs) {
    const summary = await translate(docSnap.data(), customAi);
    await docSnap.ref.update({ summary });
    updated++;
  }
  return { updated };
});

function sanitizePreview(change) {
  const str = (v, max) => String(v ?? '').slice(0, max);
  return {
    kind: 'push',
    repo: str(change?.repo, 140),
    branch: str(change?.branch, 120),
    defaultBranch: str(change?.defaultBranch, 120),
    commits: (Array.isArray(change?.commits) ? change.commits : []).slice(0, 20).map((c) => ({ sha: str(c.sha, 40), message: str(c.message, 2000), author: str(c.author, 80) })),
    pr: null,
    stats: {
      additions: Number(change?.stats?.additions) || 0,
      deletions: Number(change?.stats?.deletions) || 0,
      filesChanged: Number(change?.stats?.filesChanged) || 0,
      files: (change?.stats?.files || []).slice(0, 50).map((f) => str(f, 200)),
    },
    diffExcerpt: change?.diffExcerpt ? str(change.diffExcerpt, 12_000) : undefined,
  };
}

export const translatePreview = onCall({ ...opts, secrets: [GEMINI_API_KEY], timeoutSeconds: 60 }, async (request) => {
  const { workspaceId, change } = request.data || {};
  await requireMember(request, workspaceId, TECH_ROLES);
  const clean = sanitizePreview(change);
  if (!clean.commits.length) throw new HttpsError('invalid-argument', 'Provide at least one commit message');
  const customAi = await getCustomAiConfig(workspaceId);
  return translate(clean, customAi);
});

/** Testing aid: queues a realistic fake GitHub delivery through the real translation pipeline. */
export const simulateEvent = onCall(opts, async (request) => {
  if (!ALLOW_SIMULATION.value()) throw new HttpsError('failed-precondition', 'Simulation is disabled. Set ALLOW_SIMULATION=true in functions/.env');
  const { workspaceId } = request.data || {};
  const { ws } = await requireMember(request, workspaceId, TECH_ROLES);
  const repo = ws.github?.selectedRepo;
  if (!repo) throw new HttpsError('failed-precondition', 'Connect a GitHub repository first');
  const { event, payload } = createSampleEvent(repo);
  const { change } = normalizeGithubEvent(event, payload);
  change.stats.additions ??= 10 + Math.floor(Math.random() * 200);
  change.stats.deletions ??= Math.floor(Math.random() * 60);
  const deliveryId = `sim-${crypto.randomUUID()}`;
  await db.doc(`workspaces/${workspaceId}/webhookLogs/${deliveryId}`).create({
    event,
    action: payload.action || null,
    deliveryId,
    repo: repo.fullName,
    status: 'queued',
    message: 'Simulated delivery · queued for AI translation',
    installationId: null,
    change,
    receivedAt: FieldValue.serverTimestamp(),
  });
  return { deliveryId };
});
