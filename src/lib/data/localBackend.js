import { createSampleEvent } from '@shared/sample-events.js';
import { normalizeGithubEvent, buildUpdateDoc } from '@shared/github-events.js';
import { heuristicTranslate } from '@shared/translator-core.js';
import { getMasterRepo, masterRepoFields, matchesMasterRepo } from '@shared/master-repo.js';
import {
  ADMIN_ROLES,
  MAX_LEAD_DEVS,
  TECH_ROLES,
  countLeadDevs,
  creatorRoleFor,
  invitableRoles,
  validateRoleAssignment,
  validateSelfRoleChange,
} from '@shared/roles.js';
import {
  PLAN_IDS,
  ACCOUNT_STATUSES,
  canAddWorkspaceMember,
  canCreateWorkspace,
  getPlanEntitlements,
  normalizeAccountStatus,
  normalizePlan,
  resolveEffectivePlan,
} from '@shared/plans.js';
import { normalizeEmail, normalizeWhatsapp } from '@/lib/contact';
import { store } from './localStore';
import { buildDemoSeed, DEMO_PERSONAS } from './demoSeed';
import { generateId, generateInviteCode, generateShortInviteCode } from './ids';

const PERSONA_KEY = 'devsync:demo-persona';
const DEMO_PROFILES_KEY = 'devsync:demo-profiles';
const DEMO_AUTH_KEY = 'devsync:demo-auth-state';
const SANDBOX_KEY = 'devsync:sandbox-mode';

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const byDesc = (key) => (a, b) => (b[key] || 0) - (a[key] || 0);
const byAsc = (key) => (a, b) => (a[key] || 0) - (b[key] || 0);

function readDemoProfileOverrides() {
  try {
    return JSON.parse(localStorage.getItem(DEMO_PROFILES_KEY) || '{}');
  } catch {
    return {};
  }
}

function isSandboxSession() {
  try {
    return sessionStorage.getItem(SANDBOX_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Demo / Sandbox Mode backend: same contract as the Firestore backend, backed by localStorage.
 * Enforces the same 5-role permissions per workspace plus 3-tier subscription limits and Super Admin controls.
 */
export function createLocalBackend() {
  if (store.isEmpty()) store.reset(buildDemoSeed());

  const authListeners = new Set();

  const persona = () => {
    const base = DEMO_PERSONAS[localStorage.getItem(PERSONA_KEY) || 'owner'] || DEMO_PERSONAS.owner;
    const override = readDemoProfileOverrides()[base.uid];
    const userDoc = store.get(`users/${base.uid}`);
    return {
      ...base,
      ...(override || {}),
      plan: normalizePlan(userDoc?.plan),
      status: normalizeAccountStatus(userDoc?.status),
      isSuperAdmin: false,
      isSandbox: isSandboxSession(),
    };
  };

  const resolveAuthUser = () => {
    const authState = localStorage.getItem(DEMO_AUTH_KEY);
    if (isSandboxSession() && authState !== 'super_admin') {
      return persona();
    }
    if (authState === 'super_admin') {
      return {
        uid: 'devsync-super-admin',
        displayName: 'Super Admin',
        email: 'admin@devsync.local',
        photoURL: null,
        isAnonymous: false,
        isSuperAdmin: true,
      };
    }
    if (authState === 'user') {
      return persona();
    }
    return null;
  };

  const emitAuth = () => {
    const current = resolveAuthUser();
    authListeners.forEach((cb) => cb(current ? { ...current } : null));
  };

  const wsPath = (wsId) => `workspaces/${wsId}`;
  const memberPath = (wsId, uid) => `${wsPath(wsId)}/members/${uid}`;

  function assertSuperAdmin() {
    const u = resolveAuthUser();
    if (!u?.isSuperAdmin) {
      throw new Error('Permission denied: Super Admin privileges required');
    }
    return u;
  }

  function assertActiveAccount(uid) {
    const userDoc = store.get(`users/${uid}`);
    if (normalizeAccountStatus(userDoc?.status) === 'suspended') {
      throw new Error('Your account has been suspended');
    }
    return userDoc;
  }

  function assertMember(wsId, allowedRoles) {
    const p = persona();
    assertActiveAccount(p.uid);
    const ws = store.get(wsPath(wsId));
    const role = ws?.members?.[p.uid];
    if (!ws || !role) throw new Error('You do not have access to this workspace');
    if (allowedRoles && !allowedRoles.includes(role)) {
      throw new Error(`Permission denied: requires ${allowedRoles.join(' or ')} role`);
    }
    return { ws, role, user: p };
  }

  function effectiveWorkspacePlan(ws) {
    const ownerDoc = ws?.ownerId ? store.get(`users/${ws.ownerId}`) : null;
    return resolveEffectivePlan(ws?.plan, ownerDoc?.plan);
  }

  function log(wsId, entry) {
    const id = generateId();
    store.set(`${wsPath(wsId)}/webhookLogs/${id}`, { receivedAt: Date.now(), ...entry });
    return id;
  }

  function setMemberDoc(wsId, uid, patch) {
    const path = memberPath(wsId, uid);
    const current = store.get(path);
    store.set(path, { ...(current || {}), ...patch, id: undefined });
  }

  /** Wipes every feed post (with comments) and webhook log from the previous master repo. */
  function wipeFeed(wsId) {
    store.removeCollection(`${wsPath(wsId)}/updates`);
    store.removeCollection(`${wsPath(wsId)}/webhookLogs`);
  }

  function backfill(wsId, repo) {
    const now = Date.now();
    let imported = 0;
    [0, 1, 2].forEach((scenarioIdx, i) => {
      const at = new Date(now - (3 - i) * 3600_000);
      const { event, payload } = createSampleEvent(repo, scenarioIdx, at);
      const { change } = normalizeGithubEvent(event, payload);
      if (!change) return;
      change.stats.additions ??= 18 + i * 24;
      change.stats.deletions ??= 4 + i * 6;
      const deliveryId = `backfill-${repo.id}-${i}`;
      store.set(`${wsPath(wsId)}/updates/${generateId()}`, {
        ...buildUpdateDoc(change, heuristicTranslate(change), { deliveryId }),
        approvalStatus: 'pending',
        createdAt: at.getTime(),
      });
      log(wsId, {
        event,
        action: 'backfill',
        deliveryId,
        status: 'processed',
        message: `Initial sync · translated ${change.commits.length} commit(s) on ${change.branch}`,
        repo: repo.fullName,
        durationMs: 420,
      });
      imported++;
    });
    return imported;
  }

  return {
    mode: 'demo',

    enterSandboxSession(role = 'owner') {
      if (store.isEmpty()) store.reset(buildDemoSeed());
      localStorage.setItem(PERSONA_KEY, DEMO_PERSONAS[role] ? role : 'owner');
      localStorage.setItem(DEMO_AUTH_KEY, 'user');
      emitAuth();
    },

    setDemoPersona(role) {
      localStorage.setItem(PERSONA_KEY, DEMO_PERSONAS[role] ? role : 'owner');
      localStorage.setItem(DEMO_AUTH_KEY, 'user');
      emitAuth();
    },

    resetDemo() {
      store.reset(buildDemoSeed());
      emitAuth();
    },

    onAuthChange(cb) {
      authListeners.add(cb);
      queueMicrotask(() => {
        const current = resolveAuthUser();
        cb(current ? { ...current } : null);
      });
      return () => authListeners.delete(cb);
    },

    async signInWithGoogle() {
      await delay(200);
      localStorage.setItem(DEMO_AUTH_KEY, 'user');
      emitAuth();
    },

    async signInAsGuest(name) {
      await delay(150);
      const p = persona();
      if (name?.trim()) {
        const overrides = readDemoProfileOverrides();
        overrides[p.uid] = { displayName: name.trim() };
        localStorage.setItem(DEMO_PROFILES_KEY, JSON.stringify(overrides));
      }
      localStorage.setItem(DEMO_AUTH_KEY, 'user');
      emitAuth();
    },

    async adminLogin({ username, password }) {
      await delay(300);
      const cleanUser = String(username || '').trim();
      const cleanPass = String(password || '');
      if (!cleanUser || !cleanPass) {
        throw new Error('Enter both admin username and password');
      }
      const envUser = import.meta.env.VITE_DEV_ADMIN_USER;
      const envPass = import.meta.env.VITE_DEV_ADMIN_PASS;
      if (envUser && envPass && (cleanUser !== envUser || cleanPass !== envPass)) {
        throw new Error('Invalid admin credentials');
      }
      try {
        sessionStorage.removeItem(SANDBOX_KEY);
      } catch {
        // ignore storage errors
      }
      localStorage.setItem(DEMO_AUTH_KEY, 'super_admin');
      emitAuth();
      return { ok: true };
    },

    async signOut() {
      try {
        sessionStorage.removeItem(SANDBOX_KEY);
      } catch {
        // ignore
      }
      localStorage.setItem(DEMO_AUTH_KEY, 'signed_out');
      emitAuth();
    },

    async ensureUserAccount(user) {
      if (!user || user.isSuperAdmin) return;
      const existing = store.get(`users/${user.uid}`);
      if (!existing) {
        store.set(`users/${user.uid}`, {
          uid: user.uid,
          displayName: user.displayName || 'Member',
          email: user.email || null,
          photoURL: user.photoURL || null,
          plan: 'free',
          status: 'active',
          workspaceIds: [],
          createdAt: Date.now(),
          lastLoginAt: Date.now(),
        });
      } else {
        store.update(`users/${user.uid}`, {
          displayName: user.displayName || existing.displayName || 'Member',
          email: user.email || existing.email || null,
          lastLoginAt: Date.now(),
        });
      }
    },

    subscribeUserAccount(uid, cb) {
      return store.watch(() => {
        const doc = store.get(`users/${uid}`);
        return {
          uid,
          plan: normalizePlan(doc?.plan),
          status: normalizeAccountStatus(doc?.status),
          workspaceIds: doc?.workspaceIds || [],
          displayName: doc?.displayName || null,
          email: doc?.email || null,
        };
      }, cb);
    },

    async updateUserProfile(user, { displayName, title = '', whatsapp = '', email = '' }, workspaceIds = []) {
      assertActiveAccount(user.uid);
      const cleanName = (displayName || '').trim() || user.displayName || 'Member';
      const overrides = readDemoProfileOverrides();
      overrides[user.uid] = { displayName: cleanName };
      localStorage.setItem(DEMO_PROFILES_KEY, JSON.stringify(overrides));
      const profileEntry = {
        name: cleanName,
        title: (title || '').trim().slice(0, 80),
        whatsapp: normalizeWhatsapp(whatsapp),
        email: normalizeEmail(email),
      };
      if (store.get(`users/${user.uid}`)) {
        store.update(`users/${user.uid}`, {
          displayName: cleanName,
          email: normalizeEmail(email) || user.email || null,
        });
      }
      for (const wsId of workspaceIds) {
        const ws = store.get(wsPath(wsId));
        if (ws?.members?.[user.uid]) {
          store.update(wsPath(wsId), { profiles: { ...ws.profiles, [user.uid]: profileEntry } });
        }
      }
      emitAuth();
      return { displayName: cleanName };
    },

    subscribeMyWorkspaces(uid, cb) {
      return store.watch(() => {
        const userDoc = store.get(`users/${uid}`);
        if (normalizeAccountStatus(userDoc?.status) === 'suspended') return [];
        const ids = userDoc?.workspaceIds || [];
        return ids
          .map((id) => store.get(wsPath(id)))
          .filter((w) => w && w.members?.[uid])
          .map((w) => ({ id: w.id, name: w.name, role: w.members[uid] }));
      }, cb);
    },

    subscribeWorkspace(wsId, cb) {
      return store.watch(() => {
        const p = persona();
        const userDoc = store.get(`users/${p.uid}`);
        if (normalizeAccountStatus(userDoc?.status) === 'suspended') return null;
        const ws = store.get(wsPath(wsId));
        return ws && ws.members?.[p.uid] ? ws : null;
      }, cb);
    },

    async createWorkspace(user, name, creatorRole = 'owner', extras = {}) {
      const userDoc = assertActiveAccount(user.uid);
      const userPlan = normalizePlan(userDoc?.plan);
      const limits = getPlanEntitlements(userPlan);
      const existingOwnedCount = store
        .list('workspaces')
        .filter((w) => w.members?.[user.uid] === 'owner' || w.members?.[user.uid] === 'lead_dev').length;
      if (!canCreateWorkspace(userPlan, existingOwnedCount)) {
        throw new Error(
          `Free Plan Limit (${existingOwnedCount}/${limits.maxWorkspaces} Workspace) — Pro ($20/mo) Coming Soon`,
        );
      }

      const role = creatorRoleFor(creatorRole);
      const id = `ws-${generateId().slice(0, 10)}`;
      store.set(wsPath(id), {
        name: name.trim(),
        ownerId: role === 'owner' ? user.uid : null,
        plan: userPlan,
        members: { [user.uid]: role },
        profiles: { [user.uid]: { name: user.displayName, title: '', whatsapp: '', email: '' } },
        inviteCode: generateInviteCode(),
        businessProfile: extras.businessProfile || { tagline: '', industry: '' },
        workspaceLinks: extras.workspaceLinks || { productionUrl: '', stagingUrl: '', designUrl: '' },
        deletionRequest: null,
        ticketCounter: 0,
        github: null,
        masterRepoId: null,
        masterRepoFullName: null,
        createdAt: Date.now(),
      });
      store.set(memberPath(id, user.uid), { role, displayName: user.displayName, joinedAt: Date.now(), isOnline: true, lastSeen: Date.now() });
      const ids = userDoc?.workspaceIds || [];
      store.set(`users/${user.uid}`, {
        ...(userDoc || { uid: user.uid, displayName: user.displayName, email: user.email || null, plan: 'free', status: 'active', createdAt: Date.now() }),
        workspaceIds: [...ids, id],
      });
      return id;
    },

    async updateWorkspace(wsId, patch) {
      const keys = Object.keys(patch || {});
      if (keys.every((k) => k === 'workspaceLinks')) {
        assertMember(wsId, TECH_ROLES);
      } else {
        assertMember(wsId, ['owner']);
      }
      store.update(wsPath(wsId), patch);
    },

    async getCustomAiConfig(wsId) {
      assertMember(wsId, TECH_ROLES);
      return store.get(`${wsPath(wsId)}/private/aiConfig`);
    },

    async setCustomAiConfig(wsId, config) {
      assertMember(wsId, TECH_ROLES);
      const path = `${wsPath(wsId)}/private/aiConfig`;
      if (!config) {
        store.remove(path);
        return;
      }
      store.set(path, config);
    },

    async deleteWorkspace(wsId) {
      const { ws, role } = assertMember(wsId, ['owner', 'lead_dev']);
      const hasOwner = Boolean(ws.ownerId) || Object.values(ws.members || {}).includes('owner');
      if (role === 'lead_dev' && hasOwner) {
        throw new Error('Owner approval is required to delete this project');
      }
      for (const uid of Object.keys(ws.members || {})) {
        const uDoc = store.get(`users/${uid}`);
        if (uDoc) {
          store.update(`users/${uid}`, { workspaceIds: (uDoc.workspaceIds || []).filter((i) => i !== wsId) });
        }
      }
      store.remove(wsPath(wsId));
    },

    async requestWorkspaceDeletion(wsId, reason, actor) {
      assertMember(wsId, TECH_ROLES);
      store.update(wsPath(wsId), {
        deletionRequest: {
          status: 'pending',
          requestedBy: { uid: actor.uid, name: actor.displayName },
          requestedAt: Date.now(),
          reason: (reason || '').trim(),
        },
      });
    },

    async resolveDeletionRequest(wsId, status) {
      assertMember(wsId, ['owner', ...TECH_ROLES]);
      store.update(wsPath(wsId), {
        deletionRequest: status === 'clear' ? null : { status, resolvedAt: Date.now() },
      });
    },

    async joinWorkspace(code) {
      const p = persona();
      const userDoc = assertActiveAccount(p.uid);
      const clean = code.trim().toUpperCase();
      const invite = store.get(`invites/${clean}`);
      if (invite) {
        const ws = store.get(wsPath(invite.workspaceId));
        if (!ws) throw new Error('Workspace no longer exists');
        if (invite.role === 'owner' && invite.usedBy && invite.usedBy !== p.uid) {
          throw new Error('This owner invite has already been claimed');
        }
        if (!ws.members?.[p.uid]) {
          const wsPlan = effectiveWorkspacePlan(ws);
          if (!canAddWorkspaceMember(wsPlan, Object.keys(ws.members || {}).length)) {
            throw new Error('This Free workspace has reached its 3-member limit (Pro — Coming Soon)');
          }
          if (invite.role === 'lead_dev' && countLeadDevs(ws.members) >= MAX_LEAD_DEVS) {
            throw new Error(`This workspace already has ${MAX_LEAD_DEVS} Lead Developers`);
          }
          store.update(wsPath(invite.workspaceId), {
            members: { ...ws.members, [p.uid]: invite.role },
            profiles: { ...ws.profiles, [p.uid]: { name: p.displayName, title: '', whatsapp: '', email: '' } },
            ...(invite.role === 'owner' && !ws.ownerId ? { ownerId: p.uid } : {}),
          });
          setMemberDoc(invite.workspaceId, p.uid, { role: invite.role, displayName: p.displayName, joinedAt: Date.now() });
          if (invite.role === 'owner') {
            store.update(`invites/${clean}`, { usedBy: p.uid });
          }
          const ids = userDoc?.workspaceIds || [];
          if (!ids.includes(invite.workspaceId)) {
            store.set(`users/${p.uid}`, {
              ...(userDoc || { uid: p.uid, displayName: p.displayName, email: p.email || null, plan: 'free', status: 'active' }),
              workspaceIds: [...ids, invite.workspaceId],
            });
          }
        }
        return invite.workspaceId;
      }

      const match = store.list('workspaces').find((w) => w.inviteCode === clean);
      if (!match) throw new Error('That invite code is not valid');
      if (!match.members?.[p.uid]) {
        const wsPlan = effectiveWorkspacePlan(match);
        if (!canAddWorkspaceMember(wsPlan, Object.keys(match.members || {}).length)) {
          throw new Error('This Free workspace has reached its 3-member limit (Pro — Coming Soon)');
        }
        store.update(wsPath(match.id), {
          members: { ...match.members, [p.uid]: 'developer' },
          profiles: { ...match.profiles, [p.uid]: { name: p.displayName, title: '', whatsapp: '', email: '' } },
        });
        setMemberDoc(match.id, p.uid, { role: 'developer', displayName: p.displayName, joinedAt: Date.now() });
        const ids = userDoc?.workspaceIds || [];
        if (!ids.includes(match.id)) {
          store.set(`users/${p.uid}`, {
            ...(userDoc || { uid: p.uid, displayName: p.displayName, email: p.email || null, plan: 'free', status: 'active' }),
            workspaceIds: [...ids, match.id],
          });
        }
      }
      return match.id;
    },

    subscribeInvites(wsId, cb) {
      return store.watch(() => {
        if (!store.get(wsPath(wsId))?.members?.[persona().uid]) return [];
        return store.list('invites').filter((inv) => inv.workspaceId === wsId).sort(byDesc('createdAt'));
      }, cb);
    },

    async createInvite(wsId, workspaceName, role, creatorUid) {
      const { ws, role: myRole } = assertMember(wsId, [...ADMIN_ROLES, 'developer']);
      if (!invitableRoles(myRole).includes(role)) throw new Error('You cannot create an invite for that role');
      const wsPlan = effectiveWorkspacePlan(ws);
      if (!canAddWorkspaceMember(wsPlan, Object.keys(ws.members || {}).length)) {
        throw new Error('Free plan workspaces support up to 3 members (Pro — Coming Soon)');
      }
      const code = generateShortInviteCode();
      store.set(`invites/${code}`, {
        code,
        workspaceId: wsId,
        workspaceName,
        role,
        createdBy: creatorUid,
        usedBy: null,
        createdAt: Date.now(),
      });
      return code;
    },

    async deleteInvite(code) {
      const invite = store.get(`invites/${code}`);
      if (!invite) return;
      const { role, user } = assertMember(invite.workspaceId);
      if (!ADMIN_ROLES.includes(role) && invite.createdBy !== user.uid) throw new Error('Permission denied');
      store.remove(`invites/${code}`);
    },

    async updateMemberRole(wsId, targetUid, role) {
      const { ws, user } = assertMember(wsId, ADMIN_ROLES);
      const error = validateRoleAssignment({ members: ws.members, actorUid: user.uid, targetUid, newRole: role });
      if (error) throw new Error(error);
      store.update(wsPath(wsId), { members: { ...ws.members, [targetUid]: role } });
      setMemberDoc(wsId, targetUid, { role });
    },

    async updateMyRole(wsId, uid, newRole) {
      const { ws, role, user } = assertMember(wsId);
      if (uid !== user.uid) throw new Error('You can only change your own role here');
      const error = validateSelfRoleChange({ currentRole: role, newRole });
      if (error) throw new Error(error);
      store.update(wsPath(wsId), { members: { ...ws.members, [uid]: newRole } });
      setMemberDoc(wsId, uid, { role: newRole });
    },

    async removeMember(wsId, targetUid) {
      const { ws, role } = assertMember(wsId, ADMIN_ROLES);
      if (targetUid === persona().uid) throw new Error('Cannot remove yourself');
      if (role === 'lead_dev' && ws.members?.[targetUid] === 'owner') throw new Error('Only a Business Owner can remove an Owner');
      const members = { ...ws.members };
      const profiles = { ...ws.profiles };
      delete members[targetUid];
      delete profiles[targetUid];
      store.update(wsPath(wsId), { members, profiles });
      store.remove(memberPath(wsId, targetUid));
      const uDoc = store.get(`users/${targetUid}`);
      if (uDoc) {
        store.update(`users/${targetUid}`, { workspaceIds: (uDoc.workspaceIds || []).filter((i) => i !== wsId) });
      }
    },

    subscribeMembers(wsId, cb) {
      return store.watch(() => (store.get(wsPath(wsId))?.members?.[persona().uid] ? store.list(`${wsPath(wsId)}/members`) : []), cb);
    },

    async updatePresence(memberships, uid, isOnline) {
      for (const { id, role } of memberships) {
        if (!store.get(wsPath(id))?.members?.[uid]) continue;
        setMemberDoc(id, uid, { role, isOnline, lastSeen: Date.now() });
      }
    },

    subscribeUpdates(wsId, cb) {
      return store.watch(() => (store.get(wsPath(wsId))?.members?.[persona().uid] ? store.list(`${wsPath(wsId)}/updates`).sort(byDesc('createdAt')) : []), cb);
    },

    async toggleReaction(wsId, updateId, emoji, uid, active) {
      assertMember(wsId);
      store.update(`${wsPath(wsId)}/updates/${updateId}`, (u) => {
        const current = new Set(u.reactions?.[emoji] || []);
        if (active) current.delete(uid);
        else current.add(uid);
        return { reactions: { ...u.reactions, [emoji]: [...current] } };
      });
    },

    async setUpdateApproval(wsId, updateId, { approvalStatus, approvalNote = null }, author) {
      assertMember(wsId, ['owner']);
      store.update(`${wsPath(wsId)}/updates/${updateId}`, {
        approvalStatus,
        approvalNote: approvalNote || null,
        approvedBy: { uid: author.uid, name: author.displayName },
        approvedAt: Date.now(),
      });
    },

    async deleteFeedEvent(wsId, eventId) {
      assertMember(wsId, ['lead_dev']);
      store.remove(`${wsPath(wsId)}/updates/${eventId}`);
    },

    async translatePreview(wsId, change) {
      assertMember(wsId, TECH_ROLES);
      await delay(700);
      return heuristicTranslate(change);
    },

    async retranslateUpdate(wsId, updateId) {
      assertMember(wsId, TECH_ROLES);
      await delay(900);
      store.update(`${wsPath(wsId)}/updates/${updateId}`, (u) => ({ summary: heuristicTranslate(u) }));
    },

    async retranslateAllUpdates(wsId) {
      assertMember(wsId, ['lead_dev']);
      await delay(900);
      const list = store.list(`${wsPath(wsId)}/updates`);
      for (const u of list) {
        store.update(`${wsPath(wsId)}/updates/${u.id}`, { summary: heuristicTranslate(u) });
      }
      return { updated: list.length };
    },

    subscribeComments(wsId, updateId, cb) {
      return store.watch(() => store.list(`${wsPath(wsId)}/updates/${updateId}/comments`).sort(byAsc('createdAt')), cb);
    },

    async addComment(wsId, updateId, { text, parentId = null }, author) {
      assertMember(wsId);
      store.set(`${wsPath(wsId)}/updates/${updateId}/comments/${generateId()}`, {
        text: text.trim(),
        parentId,
        authorId: author.uid,
        authorName: author.displayName,
        authorPhoto: null,
        authorRole: author.role,
        createdAt: Date.now(),
      });
      store.update(`${wsPath(wsId)}/updates/${updateId}`, (u) => ({ commentCount: (u.commentCount || 0) + 1 }));
    },

    subscribeTickets(wsId, cb) {
      return store.watch(() => store.list(`${wsPath(wsId)}/tickets`).sort(byDesc('createdAt')), cb);
    },

    async createTicket(wsId, { title, description, priority, kind = 'change_request', milestoneId = null }, author) {
      const { ws, role } = assertMember(wsId);
      if (role === 'investor') throw new Error('Investors have read-only access and cannot create requests');
      const effectiveKind = role === 'team_member' ? 'suggestion' : kind;
      const number = (ws.ticketCounter || 0) + 1;
      store.update(wsPath(wsId), { ticketCounter: number });
      const id = generateId();
      const now = Date.now();
      store.set(`${wsPath(wsId)}/tickets/${id}`, {
        number,
        title: title.trim(),
        description: description.trim(),
        priority,
        kind: effectiveKind,
        milestoneId: milestoneId || null,
        status: 'todo',
        createdBy: { uid: author.uid, name: author.displayName },
        linkedCommit: null,
        activity: [{ type: 'created', by: author.displayName, at: now }],
        createdAt: now,
        updatedAt: now,
      });
      return id;
    },

    async updateTicket(wsId, ticketId, patch, actor, activityEntry) {
      assertMember(wsId, TECH_ROLES);
      store.update(`${wsPath(wsId)}/tickets/${ticketId}`, (t) => ({
        ...patch,
        activity: activityEntry ? [...(t.activity || []), { ...activityEntry, by: actor.displayName, at: Date.now() }] : t.activity,
        updatedAt: Date.now(),
      }));
    },

    subscribeMilestones(wsId, cb) {
      return store.watch(() => store.list(`${wsPath(wsId)}/milestones`).sort(byAsc('order')), cb);
    },

    async createMilestone(wsId, { title, description = '', targetDate = null, order = 0 }, uid) {
      assertMember(wsId, ['owner']);
      const id = generateId();
      const now = Date.now();
      store.set(`${wsPath(wsId)}/milestones/${id}`, {
        title: title.trim(),
        description: description.trim(),
        targetDate: targetDate || null,
        order,
        progress: 0,
        status: 'planned',
        linkedUpdateIds: [],
        linkedTicketIds: [],
        createdBy: uid,
        createdAt: now,
        updatedAt: now,
      });
      return id;
    },

    async updateMilestone(wsId, milestoneId, patch) {
      const { role } = assertMember(wsId, ['owner', ...TECH_ROLES]);
      if (TECH_ROLES.includes(role)) {
        const allowed = ['progress', 'status', 'linkedUpdateIds', 'linkedTicketIds'];
        const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => allowed.includes(k)));
        store.update(`${wsPath(wsId)}/milestones/${milestoneId}`, { ...clean, updatedAt: Date.now() });
      } else {
        store.update(`${wsPath(wsId)}/milestones/${milestoneId}`, { ...patch, updatedAt: Date.now() });
      }
    },

    async deleteMilestone(wsId, milestoneId) {
      assertMember(wsId, ['owner']);
      store.remove(`${wsPath(wsId)}/milestones/${milestoneId}`);
    },

    subscribeWeeklyDigests(wsId, cb) {
      return store.watch(() => store.list(`${wsPath(wsId)}/weeklyDigests`).sort(byDesc('createdAt')), cb);
    },

    // ---- GitHub: Lead Dev exclusive -------------------------------------------------------------

    async startGithubInstall(wsId) {
      const { ws } = assertMember(wsId, ['lead_dev']);
      await delay(1200);
      const login = ws.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'my-company';
      const lockedIds = new Set(
        store
          .list('workspaces')
          .filter((w) => w.id !== wsId && getMasterRepo(w))
          .map((w) => getMasterRepo(w).id),
      );
      const repos = ['web-app', 'mobile-app', 'marketing-site']
        .map((name, i) => ({
          id: 1000 + i + Math.floor(Math.random() * 1000),
          fullName: `${login}/${name}`,
          private: i < 2,
          defaultBranch: 'main',
          htmlUrl: `https://github.com/${login}/${name}`,
        }))
        .filter((r) => !lockedIds.has(String(r.id)));
      store.update(wsPath(wsId), {
        github: { installationId: `demo-${Math.floor(Math.random() * 1e6)}`, account: { login, type: 'Organization' }, repos, selectedRepo: null, status: 'pending_selection', connectedAt: Date.now() },
      });
      log(wsId, { event: 'installation', action: 'created', deliveryId: crypto.randomUUID(), status: 'processed', message: `App installed on ${login} with access to ${repos.length} repositories`, repo: null, durationMs: 140 });
      return { redirected: false };
    },

    async selectRepository(wsId, repoId) {
      const { ws } = assertMember(wsId, ['lead_dev']);
      const repo = ws.github?.repos?.find((r) => String(r.id) === String(repoId));
      if (!repo) throw new Error('Repository not found in this installation');
      const takenByOther = store
        .list('workspaces')
        .some((w) => w.id !== wsId && getMasterRepo(w)?.id === String(repo.id));
      if (takenByOther) throw new Error('This repository is already locked to another business workspace');
      const previous = getMasterRepo(ws);
      const switched = Boolean(previous) && previous.id !== String(repo.id);
      if (switched) wipeFeed(wsId);
      store.update(wsPath(wsId), {
        github: { ...ws.github, repos: [repo], selectedRepo: repo, status: 'connected', connectedAt: Date.now() },
        ...masterRepoFields(repo),
      });
      const hasFeed = store.list(`${wsPath(wsId)}/updates`).length > 0;
      const imported = hasFeed ? 0 : backfill(wsId, repo);
      return { ok: true, imported, wiped: switched };
    },

    async syncGithubInstallation(wsId) {
      const { ws } = assertMember(wsId, ['lead_dev']);
      if (!ws.github) return { linked: false };
      return { linked: true, status: ws.github.status, selectedRepo: ws.github.selectedRepo };
    },

    async disconnectGithub(wsId) {
      assertMember(wsId, ['lead_dev']);
      wipeFeed(wsId);
      store.update(wsPath(wsId), { github: null, ...masterRepoFields(null) });
      return { ok: true, wiped: true };
    },

    subscribeWebhookLogs(wsId, cb) {
      return store.watch(() => {
        const ws = store.get(wsPath(wsId));
        if (!TECH_ROLES.includes(ws?.members?.[persona().uid])) return [];
        return store.list(`${wsPath(wsId)}/webhookLogs`).sort(byDesc('receivedAt')).slice(0, 50);
      }, cb);
    },

    async simulateEvent(wsId) {
      const { ws } = assertMember(wsId, TECH_ROLES);
      const repo = ws.github?.selectedRepo;
      if (!repo) throw new Error('Connect a GitHub repository first');
      const started = Date.now();
      const deliveryId = crypto.randomUUID();
      const { event, payload } = createSampleEvent(repo);
      const logId = log(wsId, { event, action: payload.action || null, deliveryId, status: 'processing', message: 'Signature verified · translating with AI…', repo: repo.fullName });
      if (!matchesMasterRepo(ws, payload.repository?.id, payload.repository?.full_name)) {
        store.update(`${wsPath(wsId)}/webhookLogs/${logId}`, { status: 'ignored', message: 'Delivery is not from this workspace’s master repository' });
        return;
      }
      const { change, skipReason } = normalizeGithubEvent(event, payload);
      if (!change) {
        store.update(`${wsPath(wsId)}/webhookLogs/${logId}`, { status: 'ignored', message: skipReason });
        return;
      }
      change.stats.additions ??= 10 + Math.floor(Math.random() * 200);
      change.stats.deletions ??= Math.floor(Math.random() * 60);
      await delay(1100);
      const summary = heuristicTranslate(change);
      store.set(`${wsPath(wsId)}/updates/${generateId()}`, {
        ...buildUpdateDoc(change, summary, { deliveryId }),
        approvalStatus: 'pending',
        approvedBy: null,
        approvedAt: null,
        approvalNote: null,
        createdAt: Date.now(),
      });
      store.update(`${wsPath(wsId)}/webhookLogs/${logId}`, {
        status: 'processed',
        message: `Translated ${change.commits.length} commit(s) on ${change.branch}`,
        durationMs: Date.now() - started,
      });
    },

    // ---- Super Admin Panel (strictly requires Super Admin session) ------------------------------

    async adminGetDashboard() {
      assertSuperAdmin();
      await delay(150);
      const rawUsers = store.list('users').filter((u) => u.id !== 'devsync-super-admin');
      const rawWorkspaces = store.list('workspaces');

      let totalUpdates = 0;
      let totalChangeRequests = 0;

      const workspaces = rawWorkspaces
        .map((ws) => {
          const updates = store.list(`workspaces/${ws.id}/updates`);
          const tickets = store.list(`workspaces/${ws.id}/tickets`);
          const milestones = store.list(`workspaces/${ws.id}/milestones`);
          totalUpdates += updates.length;
          totalChangeRequests += tickets.length;

          const memberEntries = Object.entries(ws.members || {});
          const ownerCount = memberEntries.filter(([, r]) => r === 'owner').length;
          const leadDevCount = memberEntries.filter(([, r]) => r === 'lead_dev').length;
          const ownerUid = ws.ownerId || memberEntries.find(([, r]) => r === 'owner')?.[0] || null;
          const ownerProfile = ownerUid ? ws.profiles?.[ownerUid] || store.get(`users/${ownerUid}`) : null;

          return {
            id: ws.id,
            name: ws.name,
            tagline: ws.businessProfile?.tagline || '',
            plan: effectiveWorkspacePlan(ws),
            ownerId: ownerUid,
            ownerName: ownerProfile?.name || ownerProfile?.displayName || 'Unassigned',
            ownerEmail: ownerProfile?.email || null,
            ownerCount,
            leadDevCount,
            memberCount: memberEntries.length,
            members: memberEntries.map(([uid, r]) => ({
              uid,
              role: r,
              name: ws.profiles?.[uid]?.name || store.get(`users/${uid}`)?.displayName || uid,
              email: ws.profiles?.[uid]?.email || store.get(`users/${uid}`)?.email || null,
            })),
            masterRepo: ws.masterRepoFullName || ws.github?.selectedRepo?.fullName || null,
            isPrivateRepo: Boolean(ws.github?.selectedRepo?.private),
            eventCount: updates.length,
            ticketCount: tickets.length,
            milestoneCount: milestones.length,
            createdAt: ws.createdAt || null,
          };
        })
        .sort(byDesc('createdAt'));

      const users = rawUsers
        .map((u) => {
          const plan = normalizePlan(u.plan);
          const status = normalizeAccountStatus(u.status);
          const wsList = rawWorkspaces.filter((w) => w.members?.[u.id]);
          return {
            uid: u.id,
            displayName: u.displayName || 'Unnamed User',
            email: u.email || null,
            photoURL: u.photoURL || null,
            plan,
            status,
            workspaceCount: wsList.length,
            workspaces: wsList.map((w) => ({ id: w.id, name: w.name, role: w.members[u.id] })),
            createdAt: u.createdAt || null,
            lastLoginAt: u.lastLoginAt || null,
          };
        })
        .sort(byDesc('createdAt'));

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
    },

    async adminSetUserPlan(uid, plan) {
      assertSuperAdmin();
      if (!PLAN_IDS.includes(plan)) throw new Error('Invalid plan');
      if (!store.get(`users/${uid}`)) throw new Error('User not found');
      store.update(`users/${uid}`, { plan, updatedAt: Date.now() });
      for (const ws of store.list('workspaces')) {
        if (ws.ownerId === uid || (!ws.ownerId && ws.members?.[uid] === 'lead_dev')) {
          store.update(`workspaces/${ws.id}`, { plan });
        }
      }
      return { ok: true, uid, plan };
    },

    async adminSetUserStatus(uid, status) {
      assertSuperAdmin();
      if (!ACCOUNT_STATUSES.includes(status)) throw new Error('Invalid account status');
      if (!store.get(`users/${uid}`)) throw new Error('User not found');
      store.update(`users/${uid}`, { status, updatedAt: Date.now() });
      return { ok: true, uid, status };
    },

    async adminDeleteUser(uid) {
      assertSuperAdmin();
      if (!uid || uid === 'devsync-super-admin') throw new Error('Invalid target user');
      for (const ws of store.list('workspaces')) {
        if (ws.members?.[uid]) {
          const members = { ...ws.members };
          const profiles = { ...ws.profiles };
          delete members[uid];
          delete profiles[uid];
          const nextOwner = ws.ownerId === uid ? Object.entries(members).find(([, r]) => r === 'owner')?.[0] || null : ws.ownerId;
          store.update(`workspaces/${ws.id}`, { members, profiles, ownerId: nextOwner });
          store.remove(`workspaces/${ws.id}/members/${uid}`);
        }
      }
      store.remove(`users/${uid}`);
      return { ok: true, uid };
    },

    async adminDeleteWorkspace(wsId) {
      assertSuperAdmin();
      const ws = store.get(wsPath(wsId));
      if (!ws) throw new Error('Workspace not found');
      for (const uid of Object.keys(ws.members || {})) {
        const uDoc = store.get(`users/${uid}`);
        if (uDoc) {
          store.update(`users/${uid}`, { workspaceIds: (uDoc.workspaceIds || []).filter((i) => i !== wsId) });
        }
      }
      for (const inv of store.list('invites')) {
        if (inv.workspaceId === wsId) store.remove(`invites/${inv.code}`);
      }
      store.remove(wsPath(wsId));
      return { ok: true, workspaceId: wsId };
    },
  };
}
