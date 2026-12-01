import { isFirebaseConfigured } from '@/config/firebase';
import { createFirestoreBackend } from './firestoreBackend';
import { createLocalBackend } from './localBackend';

const SANDBOX_KEY = 'devsync:sandbox-mode';
const modeListeners = new Set();

let firestoreInstance = null;
let localInstance = null;

function getFirestoreInstance() {
  if (!firestoreInstance) firestoreInstance = createFirestoreBackend();
  return firestoreInstance;
}

function getLocalInstance() {
  if (!localInstance) localInstance = createLocalBackend();
  return localInstance;
}

export function isSandboxMode() {
  try {
    return sessionStorage.getItem(SANDBOX_KEY) === '1';
  } catch {
    return false;
  }
}

export function enterSandboxMode(role = 'owner') {
  try {
    sessionStorage.setItem(SANDBOX_KEY, '1');
  } catch {
    // ignore storage errors
  }
  getLocalInstance().enterSandboxSession(role);
  modeListeners.forEach((cb) => cb(true));
}

export function exitSandboxMode() {
  try {
    sessionStorage.removeItem(SANDBOX_KEY);
  } catch {
    // ignore storage errors
  }
  modeListeners.forEach((cb) => cb(false));
}

export function subscribeSandboxMode(cb) {
  modeListeners.add(cb);
  return () => modeListeners.delete(cb);
}

function resolveActiveBackend() {
  if (isSandboxMode() || !isFirebaseConfigured) {
    return getLocalInstance();
  }
  return getFirestoreInstance();
}

/**
 * Backend contract (implemented identically by both firestoreBackend and localBackend):
 *
 * mode: 'firebase' | 'demo'
 * Roles:      'owner' | 'lead_dev' (max 3) | 'developer' | 'team_member' | 'investor'  (see shared/roles.js)
 * Plans:      'free' | 'pro' | 'agency', status: 'active' | 'suspended'                (see shared/plans.js)
 * Auth:       onAuthChange(cb), signInWithGoogle(), signInAsGuest(name), adminLogin({ username, password }), signOut(),
 *             ensureUserAccount(user), subscribeUserAccount(uid, cb),
 *             updateUserProfile(user, { displayName, title, whatsapp, email }, workspaceIds?)
 * Workspaces: subscribeMyWorkspaces(uid, cb), subscribeWorkspace(wsId, cb),
 *             createWorkspace(user, name, creatorRole?, extras?)  — 'developer' creators become 'lead_dev',
 *             updateWorkspace(wsId, patch), deleteWorkspace(wsId, uid?),
 *             requestWorkspaceDeletion(wsId, reason, actor), resolveDeletionRequest(wsId, status),
 *             joinWorkspace(code)
 * Invites:    subscribeInvites(wsId, cb), createInvite(wsId, workspaceName, role, creatorUid), deleteInvite(code)
 * Members:    updateMemberRole(wsId, targetUid, role)  — owner/lead_dev only, max 3 lead_dev,
 *             updateMyRole(wsId, uid, newRole, currentRole) — developer/team_member/investor only,
 *             removeMember(wsId, targetUid), subscribeMembers(wsId, cb),
 *             updatePresence([{ id: wsId, role }], uid, isOnline)  — writes { isOnline, lastSeen }
 * Feed:       subscribeUpdates(wsId, cb), toggleReaction(wsId, updateId, emoji, uid, currentlyActive),
 *             setUpdateApproval(wsId, updateId, { approvalStatus, approvalNote? }, author),
 *             deleteFeedEvent(wsId, eventId)  — lead_dev only,
 *             retranslateUpdate(wsId, updateId), retranslateAllUpdates(wsId), translatePreview(wsId, change)
 * Comments:   subscribeComments(wsId, updateId, cb), addComment(wsId, updateId, { text, parentId }, author)
 * Tickets:    subscribeTickets(wsId, cb), createTicket(wsId, data, author), updateTicket(wsId, ticketId, patch, actor, activityEntry?)
 * Milestones: subscribeMilestones(wsId, cb), createMilestone(wsId, data, uid), updateMilestone(wsId, milestoneId, patch), deleteMilestone(wsId, milestoneId)
 * Digests:    subscribeWeeklyDigests(wsId, cb)
 * GitHub:     (lead_dev only) startGithubInstall(wsId), selectRepository(wsId, repoId), syncGithubInstallation(wsId, installationId?),
 *             disconnectGithub(wsId); subscribeWebhookLogs(wsId, cb).
 * Admin:      adminGetDashboard(), adminSetUserPlan(uid, plan), adminSetUserStatus(uid, status),
 *             adminDeleteUser(uid), adminDeleteWorkspace(wsId)
 * Testing:    simulateEvent(wsId)
 */
export const backend = new Proxy(
  {},
  {
    get(_, prop) {
      const target = resolveActiveBackend();
      const val = target[prop];
      return typeof val === 'function' ? val.bind(target) : val;
    },
  },
);
