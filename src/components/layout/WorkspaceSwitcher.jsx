import { useState } from 'react';
import { Check, ChevronDown, Plus, Lock, KeyRound } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useLanguage } from '@/context/LanguageContext';
import { usePlan } from '@/hooks/usePlan';
import { roleMeta } from '@/lib/constants';
import { Badge } from '@/components/ui/Badge';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/lib/utils';

export function WorkspaceSwitcher() {
  const { workspaces, workspace, workspaceId, switchWorkspace } = useWorkspace();
  const { userPlan, userLimits, ownedWorkspaceCount, canCreateMoreWorkspaces } = usePlan();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  return (
    <>
      <button onClick={() => setOpen(true)} className="group flex min-w-0 items-center gap-2 rounded-xl py-1 pe-1 text-start">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-sm font-bold text-white shadow-sm">
          {(workspace?.name || 'D').charAt(0)}
        </span>
        <span className="min-w-0">
          <span className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-ink-400">
            <Lock className="h-3 w-3" /> {t('workspace.private')}
          </span>
          <span className="flex items-center gap-1 truncate text-[15px] font-semibold leading-tight text-ink-900">
            <span className="truncate">{workspace?.name || 'DevBrief'}</span>
            <ChevronDown className="h-4 w-4 shrink-0 text-ink-400 transition group-hover:text-ink-600" />
          </span>
        </span>
      </button>

      <Sheet open={open} onClose={() => setOpen(false)} title={t('workspace.yourWorkspaces')} subtitle={t('workspace.isolated')}>
        <div className="mb-3 flex items-center justify-between rounded-2xl bg-ink-50 px-3.5 py-2.5 text-xs ring-1 ring-inset ring-ink-200/70">
          <span className="font-medium text-ink-600">
            {t('plan.currentPlan')}: <strong className="text-ink-900">{t(`plan.${userPlan}`)}</strong>
          </span>
          <Badge tone={userPlan === 'free' ? 'ink' : 'brand'}>
            {ownedWorkspaceCount}/{userLimits.maxWorkspaces}
          </Badge>
        </div>

        <ul className="space-y-2">
          {(workspaces || []).map((w) => (
            <li key={w.id}>
              <button
                onClick={() => {
                  switchWorkspace(w.id);
                  setOpen(false);
                  navigate('/');
                }}
                className={cn(
                  'flex w-full items-center gap-3 rounded-2xl p-3 text-start ring-1 ring-inset transition',
                  w.id === workspaceId ? 'bg-brand-50 ring-brand-200' : 'ring-ink-200 hover:bg-ink-50',
                )}
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-sm font-bold text-brand-700 ring-1 ring-ink-200">
                  {w.name.charAt(0)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-ink-900">{w.name}</span>
                  <span className="text-xs text-ink-500">{t(`role.${w.role}`) || roleMeta(w.role).label}</span>
                </span>
                {w.id === workspaceId && <Check className="h-5 w-5 text-brand-600" />}
              </button>
            </li>
          ))}

          {canCreateMoreWorkspaces ? (
            <li>
              <button
                onClick={() => {
                  setOpen(false);
                  navigate('/onboarding');
                }}
                className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-ink-300 p-3 text-start text-brand-700 hover:bg-ink-50"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50">
                  <Plus className="h-5 w-5" />
                </span>
                <span className="font-medium">{t('workspace.addOrJoin')}</span>
              </button>
            </li>
          ) : (
            <li className="space-y-2 pt-1">
              <div className="rounded-2xl bg-ink-50 p-3 ring-1 ring-inset ring-ink-200">
                <div className="flex items-center gap-2 text-xs font-semibold text-ink-800">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                  <span>{t('plan.workspaceLimitTitle')}</span>
                </div>
              </div>
              <button
                onClick={() => {
                  setOpen(false);
                  navigate('/onboarding?mode=join');
                }}
                className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-ink-300 p-3 text-start text-ink-700 hover:bg-ink-50"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink-100">
                  <KeyRound className="h-4 w-4 text-ink-600" />
                </span>
                <span className="text-sm font-medium">{t('onboarding.joinTab')}</span>
              </button>
            </li>
          )}
        </ul>
      </Sheet>
    </>
  );
}
