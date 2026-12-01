import { useMemo } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import {
  canAddWorkspaceMember,
  canCreateWorkspace,
  countOwnedWorkspaces,
  getPlanEntitlements,
  normalizePlan,
  resolveEffectivePlan,
} from '@/lib/plans';

/**
 * Reactive subscription & entitlement hook for the current user and active workspace.
 */
export function usePlan() {
  const { user, account } = useAuth();
  const { workspaces, workspace } = useWorkspace();

  return useMemo(() => {
    const userPlan = normalizePlan(account?.plan ?? user?.plan);
    const workspacePlan = normalizePlan(workspace?.plan);
    const effectivePlan = resolveEffectivePlan(userPlan, workspacePlan);
    const limits = getPlanEntitlements(effectivePlan);
    const userLimits = getPlanEntitlements(userPlan);

    const ownedCount = countOwnedWorkspaces(workspaces || []);
    const memberCount = Object.keys(workspace?.members || {}).length;

    return {
      userPlan,
      workspacePlan,
      effectivePlan,
      isFree: effectivePlan === 'free',
      isPro: effectivePlan === 'pro',
      isAgency: effectivePlan === 'agency',
      limits,
      userLimits,
      ownedWorkspaceCount: ownedCount,
      canCreateMoreWorkspaces: canCreateWorkspace(userPlan, ownedCount),
      memberCount,
      canInviteMoreMembers: canAddWorkspaceMember(effectivePlan, memberCount),
    };
  }, [account?.plan, user?.plan, workspace?.plan, workspace?.members, workspaces]);
}
