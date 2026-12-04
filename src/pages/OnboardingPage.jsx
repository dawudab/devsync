import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Building2, Code2, KeyRound, Languages, Lock } from 'lucide-react';
import { backend } from '@/lib/data';
import { creatorRoleFor } from '@shared/roles.js';
import { useAuth } from '@/context/AuthContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/context/ToastContext';
import { usePlan } from '@/hooks/usePlan';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { cn } from '@/lib/utils';

const inputCls =
  'h-12 w-full rounded-xl border-0 bg-ink-50 px-4 text-[15px] text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500';

export function OnboardingPage() {
  const { user, signOut } = useAuth();
  const { workspaces, switchWorkspace, activateCreatedWorkspace } = useWorkspace();
  const { userPlan, userLimits, ownedWorkspaceCount, canCreateMoreWorkspaces } = usePlan();
  const { t, lang, setLang } = useLanguage();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initialCode = (params.get('invite') || params.get('code') || '').toUpperCase();
  const initialModeParam = params.get('mode');

  const [mode, setMode] = useState(
    initialCode || initialModeParam === 'join' ? 'join' : 'create',
  );
  const [creatorRole, setCreatorRole] = useState('owner');
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);

  const hasWorkspaces = workspaces?.length > 0;

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      if (mode === 'create') {
        if (!canCreateMoreWorkspaces) {
          throw new Error(t('plan.workspaceLimitTitle'));
        }
        const cleanName = name.trim();
        const extras = { businessProfile: { tagline: tagline.trim(), industry: '' } };
        const assignedRole = creatorRoleFor(creatorRole);
        const wsId = await backend.createWorkspace(user, cleanName, assignedRole, extras);
        activateCreatedWorkspace({ id: wsId, name: cleanName, role: assignedRole, extras });
        const targetRole = assignedRole === 'lead_dev' ? 'owner' : 'lead_dev';
        backend.createInvite(wsId, cleanName, targetRole, user.uid).catch(() => {});
        toast.success(t('onboarding.createBtn'));
        navigate(assignedRole === 'lead_dev' ? '/settings' : '/', { replace: true });
      } else {
        const wsId = await backend.joinWorkspace(code);
        switchWorkspace(wsId);
        toast.success(t('onboarding.joinBtn'));
        navigate('/', { replace: true });
      }
    } catch (err) {
      toast.error(err);
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-8 pt-[calc(env(safe-area-inset-top)+1.5rem)]">
      <div className="flex items-center justify-between">
        {hasWorkspaces ? (
          <button
            onClick={() => navigate(-1)}
            className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full text-ink-600 hover:bg-ink-100"
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5 rtl:rotate-180" />
          </button>
        ) : (
          <img src="/favicon.svg" alt="DevBrief" className="h-9 w-9 rounded-xl" />
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
            className="inline-flex h-8 items-center gap-1 rounded-full bg-ink-100 px-2.5 text-xs font-semibold text-ink-700 transition hover:bg-ink-200"
          >
            <Languages className="h-3.5 w-3.5 text-ink-500" />
            <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
          </button>
          <button onClick={signOut} className="text-sm font-medium text-ink-500 hover:text-ink-800">
            {t('onboarding.signOut')}
          </button>
        </div>
      </div>

      <h1 className="mt-8 font-display text-2xl font-bold tracking-tight text-ink-900">
        {hasWorkspaces
          ? t('onboarding.addTitle')
          : t('onboarding.welcome', { name: user?.displayName?.split(' ')[0] || t('onboarding.there') })}
      </h1>
      <p className="mt-1 text-ink-500">{t('onboarding.sub')}</p>

      <SegmentedControl
        className="mt-6 w-full"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'create', label: t('onboarding.createTab'), icon: Building2 },
          { value: 'join', label: t('onboarding.joinTab'), icon: KeyRound },
        ]}
      />

      {mode === 'create' && !canCreateMoreWorkspaces ? (
        <div className="mt-6 rounded-3xl bg-white p-6 text-center shadow-card ring-1 ring-ink-200/80">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-200">
            <Lock className="h-5 w-5" />
          </span>
          <div className="mt-3">
            <Badge tone="brand">{t('plan.proComingSoonBadge')}</Badge>
          </div>
          <h2 className="mt-3 font-display text-base font-bold text-ink-900">
            {userPlan === 'free'
              ? t('plan.workspaceLimitTitle')
              : t('plan.workspaceLimitDynamic', {
                  plan: t(`plan.${userPlan}`),
                  used: ownedWorkspaceCount,
                  max: userLimits.maxWorkspaces,
                })}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-500">{t('plan.workspaceLimitSub')}</p>

          <div className="mt-5 space-y-2.5">
            <Button
              type="button"
              variant="secondary"
              size="md"
              icon={KeyRound}
              onClick={() => setMode('join')}
              className="w-full"
            >
              {t('plan.switchToJoinBtn')}
            </Button>
            <button
              type="button"
              disabled
              className="inline-flex h-11 w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-xl bg-ink-100 px-4 text-xs font-semibold text-ink-400 ring-1 ring-inset ring-ink-200"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>{t('plan.upgradeDisabledBtn')}</span>
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-4">
          {mode === 'create' ? (
            <>
              <div>
                <span className="mb-2 block text-sm font-medium text-ink-700">{t('onboarding.roleLabel')}</span>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { value: 'owner', label: t('role.owner'), desc: t('onboarding.ownerDesc'), icon: Building2 },
                    { value: 'developer', label: t('onboarding.devTitle'), desc: t('onboarding.devDesc'), icon: Code2 },
                  ].map(({ value, label, desc, icon: Icon }) => {
                    const active = creatorRole === value;
                    return (
                      <button
                        type="button"
                        key={value}
                        onClick={() => setCreatorRole(value)}
                        className={cn(
                          'flex flex-col items-start rounded-2xl p-3.5 text-start ring-1 ring-inset transition',
                          active ? 'bg-brand-50 ring-2 ring-brand-500' : 'bg-white ring-ink-200 hover:bg-ink-50',
                        )}
                      >
                        <Icon className={cn('h-5 w-5', active ? 'text-brand-600' : 'text-ink-400')} />
                        <span className="mt-2 text-sm font-semibold text-ink-900">{label}</span>
                        <span className="mt-0.5 text-[11px] leading-snug text-ink-500">{desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-ink-700">{t('onboarding.bizName')}</span>
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={60}
                  placeholder={t('onboarding.bizPlaceholder')}
                  className={inputCls}
                />
              </label>

              {creatorRole === 'owner' && (
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium text-ink-700">{t('onboarding.tagline')}</span>
                  <input
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    maxLength={100}
                    placeholder={t('onboarding.taglinePlaceholder')}
                    className={inputCls}
                  />
                </label>
              )}
            </>
          ) : (
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-ink-700">{t('onboarding.codeLabel')}</span>
              <input
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                maxLength={9}
                placeholder="ACME99"
                className={`${inputCls} font-mono tracking-widest`}
              />
              <p className="mt-1.5 text-xs text-ink-400">{t('onboarding.codeHint')}</p>
            </label>
          )}
          <Button
            type="submit"
            size="lg"
            className="w-full"
            loading={busy}
            disabled={mode === 'create' ? name.trim().length < 2 : code.trim().length < 6}
          >
            {mode === 'create' ? t('onboarding.createBtn') : t('onboarding.joinBtn')}
          </Button>
        </form>
      )}
    </div>
  );
}
