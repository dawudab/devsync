import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Copy, Check, LogOut, RotateCcw, Users, Trash2, Link as LinkIcon, Building2, UserPlus, Share2, Languages, User, Phone, Mail, MessageCircle, ShieldCheck, Sparkles, Eye, EyeOff, Lock } from 'lucide-react';
import { backend } from '@/lib/data';
import { ROLES, SELF_ASSIGNABLE_ROLES, MAX_LEAD_DEVS, countLeadDevs, roleMeta } from '@/lib/constants';
import { invitableRoles } from '@shared/roles.js';
import { isValidEmail, isValidWhatsapp, mailtoLink, normalizeEmail, normalizeWhatsapp, whatsappLink } from '@/lib/contact';
import { useAuth } from '@/context/AuthContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/context/ToastContext';
import { usePlan } from '@/hooks/usePlan';
import { useInvites } from '@/hooks/useWorkspaceData';
import { useWorkspacePresence, PresenceBadge } from '@/hooks/usePresence';
import { PageHeader } from '@/components/layout/AppShell';
import { GitHubConnection } from '@/components/settings/GitHubConnection';
import { DeleteProjectSheet, DeletionRequestBanner } from '@/components/settings/DeleteProjectSheet';
import { MemberProfileSheet } from '@/components/settings/MemberProfileSheet';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { cn, formatInviteMessage, shareInvite } from '@/lib/utils';

function Section({ title, description, children }) {
  return (
    <section className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-ink-100">
      {title && <h2 className="text-base font-semibold text-ink-900">{title}</h2>}
      {description && <p className="mb-4 mt-0.5 text-sm text-ink-500">{description}</p>}
      {!description && title && <div className="mb-4" />}
      {children}
    </section>
  );
}

const inputCls =
  'h-11 w-full rounded-xl border-0 bg-ink-50 px-3.5 text-sm text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500';

const GITHUB_ERRORS = {
  state: 'The connection link expired. Please try again.',
  installation: 'We could not verify that GitHub installation.',
  forbidden: 'Your GitHub account does not have access to that installation.',
  taken: 'That GitHub installation is already linked to another workspace.',
  oauth: 'GitHub sign-in was cancelled or failed.',
};

export function SettingsPage() {
  const { user, signOut, updateUserProfile } = useAuth();
  const { workspaces, workspace, workspaceId, role, isOwner, isLeadDev, isAdmin, isDeveloper, switchWorkspace } = useWorkspace();
  const { effectivePlan, canInviteMoreMembers } = usePlan();
  const { lang, setLang, t } = useLanguage();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const { invites } = useInvites(isAdmin || isDeveloper);
  const { presenceByUid } = useWorkspacePresence();
  const [copiedCode, setCopiedCode] = useState(null);
  const [inviteRole, setInviteRole] = useState('developer');
  const [savingKey, setSavingKey] = useState(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [selectedMemberUid, setSelectedMemberUid] = useState(null);

  const myProfile = workspace?.profiles?.[user?.uid] || {};
  const [profile, setProfile] = useState({
    displayName: myProfile.name || user?.displayName || '',
    title: myProfile.title || '',
    whatsapp: myProfile.whatsapp || '',
    email: myProfile.email || user?.email || '',
  });

  useEffect(() => {
    const current = workspace?.profiles?.[user?.uid] || {};
    setProfile({
      displayName: current.name || user?.displayName || '',
      title: current.title || '',
      whatsapp: current.whatsapp || '',
      email: current.email || user?.email || '',
    });
  }, [workspaceId, user?.uid, user?.displayName, user?.email, workspace?.profiles]);

  const [biz, setBiz] = useState({
    name: workspace?.name || '',
    tagline: workspace?.businessProfile?.tagline || '',
    industry: workspace?.businessProfile?.industry || '',
  });
  const [links, setLinks] = useState({
    productionUrl: workspace?.workspaceLinks?.productionUrl || '',
    stagingUrl: workspace?.workspaceLinks?.stagingUrl || '',
    designUrl: workspace?.workspaceLinks?.designUrl || '',
  });
  const [customAi, setCustomAi] = useState({
    provider: 'default',
    model: '',
    endpointUrl: '',
    apiKey: '',
  });
  const [hasCustomAi, setHasCustomAi] = useState(false);
  const [showAiKey, setShowAiKey] = useState(false);

  useEffect(() => {
    if (!workspaceId || !isDeveloper) return;
    let cancelled = false;
    backend
      .getCustomAiConfig?.(workspaceId)
      .then((cfg) => {
        if (cancelled) return;
        setHasCustomAi(Boolean(cfg?.apiKey));
        setCustomAi({
          provider: cfg?.provider || 'default',
          model: cfg?.model || '',
          endpointUrl: cfg?.endpointUrl || '',
          apiKey: cfg?.apiKey || '',
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [workspaceId, isDeveloper]);

  useEffect(() => {
    const status = params.get('github');
    const wsParam = params.get('ws');
    const instParam = params.get('installation_id');
    if (!status && !instParam) return;
    if (wsParam && wsParam !== workspaceId) {
      switchWorkspace(wsParam);
    }
    if (instParam && workspaceId && isLeadDev) {
      backend
        .syncGithubInstallation?.(wsParam || workspaceId, instParam)
        .then((res) => {
          if (res?.linked) toast.success('GitHub App installed — choose your repository below');
        })
        .catch(toast.error);
    } else if (status === 'connected' && isLeadDev) {
      toast.success('GitHub App installed — choose your repository below');
      backend.syncGithubInstallation?.(wsParam || workspaceId).catch(() => {});
    } else if (status) {
      toast.error(GITHUB_ERRORS[params.get('reason')] || 'GitHub connection failed');
    }
    setParams({}, { replace: true });
  }, [params, setParams, toast, workspaceId, switchWorkspace, isLeadDev]);

  const copyMessage = async (inv) => {
    const msg = formatInviteMessage({
      inviterName: user?.displayName,
      role: inv.role,
      businessName: workspace?.name,
      inviteCode: inv.code,
    });
    await navigator.clipboard.writeText(msg);
    setCopiedCode(inv.code);
    toast.success('Invite message copied');
    setTimeout(() => setCopiedCode(null), 1500);
  };

  const handleShare = async (inv) => {
    const res = await shareInvite({
      inviterName: user?.displayName,
      role: inv.role,
      businessName: workspace?.name,
      inviteCode: inv.code,
    });
    if (res === 'copied') toast.success('Invite message copied to clipboard');
    else if (res === 'shared') toast.success('Invite shared');
  };

  const savePatch = async (key, patch, msg) => {
    setSavingKey(key);
    try {
      await backend.updateWorkspace(workspaceId, patch);
      toast.success(msg);
    } catch (err) {
      toast.error(err);
    } finally {
      setSavingKey(null);
    }
  };

  const createInvite = async (targetRole) => {
    setSavingKey(`inv-${targetRole}`);
    try {
      const code = await backend.createInvite(workspaceId, workspace.name, targetRole, user.uid);
      toast.success(`Created ${roleMeta(targetRole).label} invite: ${code}`);
    } catch (err) {
      toast.error(err);
    } finally {
      setSavingKey(null);
    }
  };

  const saveMyProfile = async (e) => {
    e.preventDefault();
    if (!profile.displayName.trim()) return;
    if (!isValidWhatsapp(profile.whatsapp)) {
      toast.error(t('settings.whatsappInvalid'));
      return;
    }
    if (!isValidEmail(profile.email)) {
      toast.error(t('settings.emailInvalid'));
      return;
    }
    setSavingKey('my-profile');
    try {
      const wsIds = (workspaces || []).map((w) => w.id);
      await updateUserProfile(
        {
          displayName: profile.displayName.trim(),
          title: profile.title,
          whatsapp: normalizeWhatsapp(profile.whatsapp),
          email: normalizeEmail(profile.email),
        },
        wsIds.length ? wsIds : workspaceId ? [workspaceId] : [],
      );
      toast.success(t('settings.profileSaved'));
    } catch (err) {
      toast.error(err);
    } finally {
      setSavingKey(null);
    }
  };

  const handleSelfRoleChange = async (nextRole) => {
    if (!nextRole || nextRole === role) return;
    if (!SELF_ASSIGNABLE_ROLES.includes(nextRole)) {
      toast.error('Invited users cannot self-promote to Owner or Lead Developer');
      return;
    }
    setSavingKey('self-role');
    try {
      await backend.updateMyRole(workspaceId, user.uid, nextRole, role);
      toast.success(`Role updated to ${roleMeta(nextRole).label}`);
    } catch (err) {
      toast.error(err);
    } finally {
      setSavingKey(null);
    }
  };

  const members = Object.entries(workspace?.members || {});
  const leadDevCount = countLeadDevs(workspace?.members);
  const leadDevLimitReached = leadDevCount >= MAX_LEAD_DEVS;
  const hasOwner = Boolean(workspace?.ownerId) || Object.values(workspace?.members || {}).includes('owner');
  const allowedInviteRoles = invitableRoles(role);
  const canInvite = allowedInviteRoles.length > 0;
  const effectiveInviteRole = allowedInviteRoles.includes(inviteRole) ? inviteRole : allowedInviteRoles[0] || 'developer';
  const canSelfSwitchRole = SELF_ASSIGNABLE_ROLES.includes(role);

  return (
    <div className="space-y-4">
      <PageHeader title={t('settings.title')} subtitle={workspace?.name} />

      <DeletionRequestBanner />

      <Section title={t('settings.profile')} description={t('settings.profileDesc')}>
        <form onSubmit={saveMyProfile} className="space-y-3.5">
          <div className="flex items-center gap-3.5">
            <Avatar name={profile.displayName || user?.displayName} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink-900">{profile.displayName || user?.displayName || 'Member'}</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                {role && <Badge tone={roleMeta(role).tone}>{t(`role.${role}`)}</Badge>}
                <Badge tone={effectivePlan === 'free' ? 'ink' : 'brand'}>
                  {t('plan.currentPlan')}: {t(`plan.${effectivePlan}`)}
                </Badge>
                <PresenceBadge presence={user?.uid ? presenceByUid[user.uid] : null} />
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-600">
                <User className="h-3.5 w-3.5" /> {t('settings.displayName')}
              </span>
              <input
                required
                maxLength={80}
                value={profile.displayName}
                onChange={(e) => setProfile((p) => ({ ...p, displayName: e.target.value }))}
                placeholder={t('settings.displayNamePlaceholder')}
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-ink-600">{t('settings.jobTitle')}</span>
              <input
                maxLength={80}
                value={profile.title}
                onChange={(e) => setProfile((p) => ({ ...p, title: e.target.value }))}
                placeholder={t('settings.jobTitlePlaceholder')}
                className={inputCls}
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-600">
                <Phone className="h-3.5 w-3.5" /> {t('settings.whatsapp')}
              </span>
              <input
                type="tel"
                maxLength={24}
                value={profile.whatsapp}
                onChange={(e) => setProfile((p) => ({ ...p, whatsapp: e.target.value }))}
                placeholder={t('settings.whatsappPlaceholder')}
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-600">
                <Mail className="h-3.5 w-3.5" /> {t('settings.email')}
              </span>
              <input
                type="email"
                maxLength={120}
                value={profile.email}
                onChange={(e) => setProfile((p) => ({ ...p, email: e.target.value }))}
                placeholder={t('settings.emailPlaceholder')}
                className={inputCls}
              />
            </label>
          </div>

          <Button type="submit" size="sm" loading={savingKey === 'my-profile'} disabled={!profile.displayName.trim()}>
            {t('settings.saveMyProfile')}
          </Button>
        </form>
      </Section>

      <Section title={t('settings.myRole')} description={t('settings.myRoleDesc')}>
        {canSelfSwitchRole ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-ink-700">
              <ShieldCheck className="h-4 w-4 text-brand-600" />
              <span>{t('settings.yourLockedRole')}</span>
              <Badge tone={roleMeta(role).tone}>{t(`role.${role}`)}</Badge>
            </div>
            <select
              value={role}
              disabled={savingKey === 'self-role'}
              onChange={(e) => handleSelfRoleChange(e.target.value)}
              aria-label={t('settings.myRole')}
              className="h-10 rounded-xl border-0 bg-ink-50 px-3 text-sm font-medium text-ink-800 ring-1 ring-inset ring-ink-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              {SELF_ASSIGNABLE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {t(`role.${r}`)}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 rounded-2xl bg-ink-50 p-3 text-xs text-ink-600 ring-1 ring-inset ring-ink-200">
            <ShieldCheck className="h-4 w-4 shrink-0 text-brand-600" />
            <span>{t('settings.adminRoleLocked', { role: t(`role.${role}`) })}</span>
          </div>
        )}
      </Section>

      <Section title={t('settings.language')} description={t('settings.languageDesc')}>
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-sm text-ink-600">
            <Languages className="h-4 w-4 text-ink-400" />
            {lang === 'ar' ? 'العربية' : 'English'}
          </span>
          <SegmentedControl
            ariaLabel="Language"
            value={lang}
            onChange={(next) => {
              setLang(next);
              toast.success(next === 'ar' ? 'تم تغيير اللغة إلى العربية' : 'Language switched to English');
            }}
            options={[
              { value: 'en', label: 'English' },
              { value: 'ar', label: 'العربية' },
            ]}
          />
        </div>
      </Section>

      {isDeveloper && (
        <>
          <Section title={t('settings.github')} description={t('settings.githubDesc')}>
            <GitHubConnection />
          </Section>

          <Section title={t('settings.links')} description={t('settings.linksDesc')}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                savePatch('links', { workspaceLinks: links }, 'Preview links updated');
              }}
              className="space-y-3"
            >
              <label className="block">
                <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-600">
                  <LinkIcon className="h-3.5 w-3.5" /> {t('settings.prodUrl')}
                </span>
                <input type="url" value={links.productionUrl} onChange={(e) => setLinks((l) => ({ ...l, productionUrl: e.target.value }))} placeholder="https://yourapp.com" className={inputCls} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-ink-600">{t('settings.stagingUrl')}</span>
                <input type="url" value={links.stagingUrl} onChange={(e) => setLinks((l) => ({ ...l, stagingUrl: e.target.value }))} placeholder="https://staging.yourapp.com" className={inputCls} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-ink-600">{t('settings.designUrl')}</span>
                <input type="url" value={links.designUrl} onChange={(e) => setLinks((l) => ({ ...l, designUrl: e.target.value }))} placeholder="https://figma.com/file/..." className={inputCls} />
              </label>
              <Button type="submit" size="sm" loading={savingKey === 'links'}>
                {t('settings.saveLinks')}
              </Button>
            </form>
          </Section>

          <Section title={t('settings.customAi')} description={t('settings.customAiDesc')}>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const isDefault = customAi.provider === 'default' || !customAi.apiKey.trim();
                setSavingKey('custom-ai');
                try {
                  await backend.setCustomAiConfig(
                    workspaceId,
                    isDefault
                      ? null
                      : {
                          provider: customAi.provider,
                          model: customAi.model.trim(),
                          endpointUrl: customAi.endpointUrl.trim(),
                          apiKey: customAi.apiKey.trim(),
                        },
                  );
                  setHasCustomAi(!isDefault);
                  toast.success(isDefault ? t('settings.aiResetDone') : t('settings.aiSaved'));
                } catch (err) {
                  toast.error(err);
                } finally {
                  setSavingKey(null);
                }
              }}
              className="space-y-3"
            >
              <label className="block">
                <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-600">
                  <Sparkles className="h-3.5 w-3.5" /> {t('settings.aiProvider')}
                </span>
                <select
                  value={customAi.provider}
                  onChange={(e) => {
                    const next = e.target.value;
                    const defaultModels = {
                      default: '',
                      openai: 'gpt-4o-mini',
                      anthropic: 'claude-3-5-haiku-latest',
                      gemini: 'gemini-2.5-flash',
                      custom: '',
                    };
                    setCustomAi((c) => ({ ...c, provider: next, model: c.model || defaultModels[next] || '' }));
                  }}
                  className={inputCls}
                >
                  <option value="default">{t('settings.aiDefaultOption')}</option>
                  <option value="openai">{t('settings.aiOpenAiOption')}</option>
                  <option value="anthropic">{t('settings.aiAnthropicOption')}</option>
                  <option value="gemini">{t('settings.aiGeminiOption')}</option>
                  <option value="custom">{t('settings.aiCustomOption')}</option>
                </select>
              </label>

              {customAi.provider !== 'default' && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-ink-600">{t('settings.aiModel')}</span>
                      <input
                        value={customAi.model}
                        onChange={(e) => setCustomAi((c) => ({ ...c, model: e.target.value }))}
                        placeholder={customAi.provider === 'anthropic' ? 'claude-3-5-haiku-latest' : customAi.provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'}
                        className={inputCls}
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-ink-600">{t('settings.aiApiKey')}</span>
                      <div className="relative">
                        <input
                          type={showAiKey ? 'text' : 'password'}
                          value={customAi.apiKey}
                          onChange={(e) => setCustomAi((c) => ({ ...c, apiKey: e.target.value }))}
                          placeholder={t('settings.aiApiKeyPlaceholder')}
                          className={cn(inputCls, 'pe-10 font-mono text-xs')}
                        />
                        <button
                          type="button"
                          onClick={() => setShowAiKey((s) => !s)}
                          aria-label={showAiKey ? 'Hide API key' : 'Show API key'}
                          className="absolute inset-y-0 end-0 flex items-center px-3 text-ink-400 hover:text-ink-700"
                        >
                          {showAiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </label>
                  </div>

                  {customAi.provider === 'custom' && (
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-ink-600">{t('settings.aiEndpoint')}</span>
                      <input
                        type="url"
                        required
                        value={customAi.endpointUrl}
                        onChange={(e) => setCustomAi((c) => ({ ...c, endpointUrl: e.target.value }))}
                        placeholder="https://api.groq.com/openai/v1/chat/completions"
                        className={inputCls}
                      />
                    </label>
                  )}
                </>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" size="sm" loading={savingKey === 'custom-ai'}>
                  {t('settings.aiSave')}
                </Button>
                {hasCustomAi && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    loading={savingKey === 'custom-ai'}
                    onClick={async () => {
                      setSavingKey('custom-ai');
                      try {
                        await backend.setCustomAiConfig(workspaceId, null);
                        setCustomAi({ provider: 'default', model: '', endpointUrl: '', apiKey: '' });
                        setHasCustomAi(false);
                        toast.success(t('settings.aiResetDone'));
                      } catch (err) {
                        toast.error(err);
                      } finally {
                        setSavingKey(null);
                      }
                    }}
                  >
                    {t('settings.aiReset')}
                  </Button>
                )}
              </div>
            </form>
          </Section>
        </>
      )}

      {isOwner && (
        <Section title={t('settings.businessProfile')} description={t('settings.businessProfileDesc')}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (biz.name.trim().length < 2) return;
              savePatch(
                'biz',
                { name: biz.name.trim(), businessProfile: { tagline: biz.tagline.trim(), industry: biz.industry.trim() } },
                'Business profile saved',
              );
            }}
            className="space-y-3"
          >
            <label className="block">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-600">
                <Building2 className="h-3.5 w-3.5" /> {t('settings.bizNameLabel')}
              </span>
              <input value={biz.name} onChange={(e) => setBiz((b) => ({ ...b, name: e.target.value }))} maxLength={60} className={inputCls} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-ink-600">{t('settings.taglineLabel')}</span>
              <input value={biz.tagline} onChange={(e) => setBiz((b) => ({ ...b, tagline: e.target.value }))} maxLength={100} placeholder={t('settings.taglinePlaceholder')} className={inputCls} />
            </label>
            <Button type="submit" size="sm" loading={savingKey === 'biz'} disabled={biz.name.trim().length < 2}>
              {t('settings.saveProfile')}
            </Button>
          </form>
        </Section>
      )}

      <Section
        title={t('settings.teamInvites')}
        description={canInvite ? t('settings.teamInvitesCanDesc') : t('settings.teamInvitesReadDesc')}
      >
        {canInvite && (
          <div className="mb-5 space-y-3 rounded-2xl bg-ink-50 p-3.5 ring-1 ring-inset ring-ink-100">
            {!canInviteMoreMembers ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-3.5 ring-1 ring-inset ring-ink-200">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-200">
                    <Lock className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-ink-900">{t('plan.memberLimitTitle')}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-ink-500">{t('plan.memberLimitDesc')}</p>
                  </div>
                </div>
                <Badge tone="brand" icon={Lock}>
                  {t('plan.proComingSoonBadge')}
                </Badge>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={effectiveInviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="h-10 min-w-0 max-w-full flex-1 rounded-xl border-0 bg-white px-3 text-sm font-medium text-ink-800 ring-1 ring-inset ring-ink-200 focus:outline-none focus:ring-2 focus:ring-brand-500"
                >
                  {allowedInviteRoles.includes('developer') && <option value="developer">{t('settings.roleOptionDev')}</option>}
                  {allowedInviteRoles.includes('lead_dev') && (
                    <option value="lead_dev" disabled={leadDevLimitReached}>
                      {t('settings.roleOptionLeadDev')} {leadDevLimitReached ? `(${t('settings.leadDevLimitReached')})` : ''}
                    </option>
                  )}
                  {allowedInviteRoles.includes('team_member') && <option value="team_member">{t('settings.roleOptionTeam')}</option>}
                  {allowedInviteRoles.includes('investor') && <option value="investor">{t('settings.roleOptionInvestor')}</option>}
                  {allowedInviteRoles.includes('owner') && (
                    <option value="owner">{hasOwner ? t('settings.roleOptionCoOwner') : t('settings.roleOptionOwner')}</option>
                  )}
                </select>
                <Button
                  size="sm"
                  icon={UserPlus}
                  loading={savingKey?.startsWith('inv-')}
                  disabled={effectiveInviteRole === 'lead_dev' && leadDevLimitReached}
                  onClick={() => createInvite(effectiveInviteRole)}
                >
                  {t('settings.newInvite')}
                </Button>
              </div>
            )}

            {invites.length > 0 && (
              <ul className="space-y-2">
                {invites.map((inv) => (
                  <li key={inv.code} className="rounded-xl bg-white p-3 ring-1 ring-inset ring-ink-200">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <code className="font-mono text-sm font-bold tracking-widest text-ink-900">{inv.code}</code>
                        <Badge tone={roleMeta(inv.role).tone}>{t(`role.${inv.role}Short`)}</Badge>
                        {inv.usedBy && <span className="text-[11px] font-medium text-emerald-600">{t('settings.claimed')}</span>}
                      </div>
                      <button
                        onClick={() => backend.deleteInvite(inv.code).catch(toast.error)}
                        aria-label="Revoke invite"
                        className="rounded-full p-1.5 text-ink-300 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Button variant="secondary" size="sm" onClick={() => copyMessage(inv)}>
                        {copiedCode === inv.code ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                        {t('settings.copyInviteMessage')}
                      </Button>
                      <Button variant="ghost" size="sm" icon={Share2} onClick={() => handleShare(inv)}>
                        {t('settings.share')}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {isAdmin && (
          <p className="mb-3 rounded-xl bg-ink-50 px-3 py-2 text-xs text-ink-600 ring-1 ring-inset ring-ink-100">
            {t('settings.leadDevLimitNote', { count: leadDevCount })}
          </p>
        )}

        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {members.map(([uid, memberRole]) => {
            const memberProfile = workspace.profiles?.[uid] || {};
            const meta = roleMeta(memberRole);
            const isSelf = uid === user?.uid;
            const memberPresence = presenceByUid[uid];
            const cleanPhone = normalizeWhatsapp(memberProfile.whatsapp);
            const cleanMail = normalizeEmail(memberProfile.email);
            const canEditThisMember = isAdmin && !isSelf && (isOwner || memberRole !== 'owner');

            return (
              <li key={uid} className="rounded-2xl bg-ink-50/60 p-3 ring-1 ring-inset ring-ink-100 transition hover:ring-brand-200">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedMemberUid(uid)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-start focus:outline-none"
                  >
                    <Avatar name={memberProfile.name || 'Member'} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-ink-900 hover:text-brand-700">
                          {memberProfile.name || 'Member'} {isSelf && <span className="font-normal text-ink-400">{t('settings.you')}</span>}
                        </p>
                        <PresenceBadge presence={memberPresence} />
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <Badge tone={meta.tone}>{t(`role.${memberRole}`)}</Badge>
                        {memberProfile.title && <span className="truncate text-xs text-ink-500">· {memberProfile.title}</span>}
                      </div>
                    </div>
                  </button>
                  {canEditThisMember && (
                    <div className="flex items-center gap-1.5">
                      <select
                        value={memberRole}
                        onChange={(e) =>
                          backend
                            .updateMemberRole(workspaceId, uid, e.target.value)
                            .then(() => toast.success('Role updated'))
                            .catch(toast.error)
                        }
                        aria-label={`Role for ${memberProfile.name}`}
                        className="h-8 rounded-lg border-0 bg-white px-2 text-xs font-medium text-ink-700 ring-1 ring-inset ring-ink-200"
                      >
                        {Object.values(ROLES).map((r) => {
                          const disableLeadDev = r.value === 'lead_dev' && memberRole !== 'lead_dev' && leadDevLimitReached;
                          const disableOwner = r.value === 'owner' && !isOwner;
                          return (
                            <option key={r.value} value={r.value} disabled={disableLeadDev || disableOwner}>
                              {t(`role.${r.value}Short`)}
                              {disableLeadDev ? ' (max 3)' : ''}
                            </option>
                          );
                        })}
                      </select>
                      <button
                        onClick={() => backend.removeMember(workspaceId, uid).then(() => toast.success('Member removed')).catch(toast.error)}
                        aria-label="Remove member"
                        className="rounded-full p-1.5 text-ink-300 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>

                {(cleanPhone || cleanMail) && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-ink-100 pt-2">
                    {cleanPhone && (
                      <a
                        href={whatsappLink(cleanPhone)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200 transition hover:bg-emerald-100"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>{t('settings.contactWhatsapp')}</span>
                        <span className="font-mono text-[11px] text-emerald-800">{cleanPhone}</span>
                      </a>
                    )}
                    {cleanMail && (
                      <a
                        href={mailtoLink(cleanMail)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-ink-700 ring-1 ring-inset ring-ink-200 transition hover:bg-ink-100"
                      >
                        <Mail className="h-3.5 w-3.5 text-ink-400" />
                        <span className="truncate">{cleanMail}</span>
                      </a>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-4 flex items-center gap-1.5 text-xs text-ink-400">
          <Users className="h-3.5 w-3.5" /> {t('settings.yourLockedRole')} <span className="font-semibold text-ink-600">{t(`role.${role}`)}</span>
        </p>

        <MemberProfileSheet
          open={Boolean(selectedMemberUid)}
          onClose={() => setSelectedMemberUid(null)}
          member={
            selectedMemberUid && workspace?.members?.[selectedMemberUid]
              ? {
                  uid: selectedMemberUid,
                  role: workspace.members[selectedMemberUid],
                  name: workspace.profiles?.[selectedMemberUid]?.name || 'Member',
                  title: workspace.profiles?.[selectedMemberUid]?.title || '',
                  whatsapp: workspace.profiles?.[selectedMemberUid]?.whatsapp || '',
                  email: workspace.profiles?.[selectedMemberUid]?.email || '',
                  presence: presenceByUid[selectedMemberUid] || null,
                  isSelf: selectedMemberUid === user?.uid,
                }
              : null
          }
        />
      </Section>

      {(isOwner || isDeveloper) && (
        <Section
          title={t('settings.dangerZone')}
          description={isDeveloper && hasOwner ? t('settings.dangerDevHasOwnerDesc') : t('settings.dangerOwnerDesc')}
        >
          <Button
            variant="danger"
            size="sm"
            icon={Trash2}
            disabled={isDeveloper && hasOwner && workspace?.deletionRequest?.status === 'pending'}
            onClick={() => setDeleteOpen(true)}
          >
            {isDeveloper && hasOwner ? t('settings.requestDeletion') : t('settings.deleteProject')}
          </Button>
          <DeleteProjectSheet open={deleteOpen} onClose={() => setDeleteOpen(false)} />
        </Section>
      )}

      <Section title={backend.mode === 'demo' ? t('settings.demoAccounts') : t('settings.account')}>
        {backend.mode === 'demo' ? (
          <div className="space-y-3">
            <p className="text-xs text-ink-500">{t('settings.demoAccountsDesc')}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {[
                { key: 'owner', label: 'Sarah Lee', sub: t('role.ownerShort') },
                { key: 'lead_dev', label: 'Alex Rivera', sub: t('role.lead_devShort') },
                { key: 'developer', label: 'Maya Patel', sub: t('role.developerShort') },
                { key: 'team_member', label: 'Jordan Kim', sub: t('role.team_memberShort') },
                { key: 'investor', label: 'Marcus Vance', sub: t('role.investorShort') },
              ].map((p) => (
                <button
                  key={p.key}
                  onClick={() => backend.setDemoPersona(p.key)}
                  className={cn(
                    'rounded-2xl p-2.5 text-start ring-1 ring-inset transition',
                    role === p.key ? 'bg-brand-50 ring-2 ring-brand-500' : 'bg-ink-50 ring-ink-200 hover:bg-white',
                  )}
                >
                  <p className="truncate text-xs font-semibold text-ink-900">{p.label}</p>
                  <p className="text-[11px] text-ink-500">{p.sub}</p>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon={RotateCcw}
                onClick={() => {
                  if (window.confirm('Reset all demo data in this browser?')) {
                    backend.resetDemo();
                    toast.success('Demo data reset');
                  }
                }}
              >
                {t('settings.resetDemo')}
              </Button>
              <Button variant="ghost" size="sm" icon={LogOut} onClick={signOut}>
                {t('settings.signOut')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <Button variant="secondary" icon={LogOut} onClick={signOut}>
              {t('settings.signOut')}
            </Button>
            <p className="text-xs text-ink-400">
              {t('settings.signedInAs', { name: user?.displayName || '' })}{user?.isAnonymous ? t('settings.guestTag') : ''}
            </p>
          </div>
        )}
      </Section>
    </div>
  );
}
