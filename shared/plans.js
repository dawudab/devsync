/**
 * DevSync 3-tier subscription model & entitlement helpers.
 * Shared single source of truth between frontend (`src/lib/plans.js`) and Cloud Functions (`functions/src/shared/plans.js`).
 */

export const PLAN_IDS = ['free', 'pro', 'agency'];
export const ACCOUNT_STATUSES = ['active', 'suspended'];

const PLAN_RANK = {
  free: 0,
  pro: 1,
  agency: 2,
};

export const PLANS = {
  free: {
    id: 'free',
    name: 'Free',
    priceMonthly: 0,
    comingSoon: false,
    maxWorkspaces: 1,
    maxMembersPerWorkspace: 3,
    maxLeadDevsPerWorkspace: 1,
    feedHistoryLimit: 15,
    unlimitedHistory: false,
    roadmapUnlocked: false,
    executiveDigestUnlocked: false,
    releaseSignOffsFull: true,
    customBranding: false,
    exportableReports: false,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    priceMonthly: 20,
    comingSoon: true,
    maxWorkspaces: 3,
    maxMembersPerWorkspace: Infinity,
    maxLeadDevsPerWorkspace: 1,
    feedHistoryLimit: null,
    unlimitedHistory: true,
    roadmapUnlocked: true,
    executiveDigestUnlocked: true,
    releaseSignOffsFull: true,
    customBranding: false,
    exportableReports: false,
  },
  agency: {
    id: 'agency',
    name: 'Agency',
    priceMonthly: 79,
    comingSoon: true,
    maxWorkspaces: 15,
    maxMembersPerWorkspace: Infinity,
    maxLeadDevsPerWorkspace: 3,
    feedHistoryLimit: null,
    unlimitedHistory: true,
    roadmapUnlocked: true,
    executiveDigestUnlocked: true,
    releaseSignOffsFull: true,
    customBranding: true,
    exportableReports: true,
  },
};

export function normalizePlan(plan) {
  return PLAN_IDS.includes(plan) ? plan : 'free';
}

export function normalizeAccountStatus(status) {
  return ACCOUNT_STATUSES.includes(status) ? status : 'active';
}

export function getPlanEntitlements(plan) {
  return PLANS[normalizePlan(plan)];
}

/**
 * Resolves the highest effective tier across one or more plan sources
 * (e.g. signed-in user's account plan + workspace owner's plan).
 */
export function resolveEffectivePlan(...candidates) {
  let best = 'free';
  for (const c of candidates) {
    const clean = normalizePlan(c);
    if (PLAN_RANK[clean] > PLAN_RANK[best]) {
      best = clean;
    }
  }
  return best;
}

/** Counts workspaces created or owned by the user (roles 'owner' or 'lead_dev'). */
export function countOwnedWorkspaces(workspaces = []) {
  if (!Array.isArray(workspaces)) return 0;
  return workspaces.filter((w) => w && (w.role === 'owner' || w.role === 'lead_dev')).length;
}

export function canCreateWorkspace(plan, ownedWorkspaceCount) {
  const limits = getPlanEntitlements(plan);
  return ownedWorkspaceCount < limits.maxWorkspaces;
}

export function canAddWorkspaceMember(plan, currentMemberCount) {
  const limits = getPlanEntitlements(plan);
  return currentMemberCount < limits.maxMembersPerWorkspace;
}
