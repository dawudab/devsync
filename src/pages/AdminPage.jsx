import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  Building2,
  Newspaper,
  ClipboardList,
  ShieldCheck,
  Search,
  RefreshCw,
  LogOut,
  Languages,
  Ban,
  CheckCircle2,
  Trash2,
  Eye,
  Layers,
  AlertTriangle,
  Lock,
} from 'lucide-react';
import { Github } from '@/components/ui/GithubIcon';
import { backend } from '@/lib/data';
import { PLAN_IDS } from '@/lib/plans';
import { roleMeta } from '@/lib/constants';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/context/ToastContext';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { CardSkeleton } from '@/components/ui/Feedback';
import { cn } from '@/lib/utils';

const PLAN_TONE = {
  free: 'ink',
  pro: 'brand',
  agency: 'violet',
};

function formatDate(ms, lang) {
  if (!ms) return '—';
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return '—';
  }
}

export function AdminPage() {
  const { signOut } = useAuth();
  const { t, lang, setLang } = useLanguage();
  const toast = useToast();

  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyKey, setBusyKey] = useState(null);

  // Filters
  const [userQuery, setUserQuery] = useState('');
  const [planFilter, setPlanFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [wsQuery, setWsQuery] = useState('');

  // Modals
  const [statusTarget, setStatusTarget] = useState(null); // { user, nextStatus }
  const [deleteUserTarget, setDeleteUserTarget] = useState(null);
  const [deleteUserConfirmText, setDeleteUserConfirmText] = useState('');
  const [inspectWs, setInspectWs] = useState(null);
  const [deleteWsTarget, setDeleteWsTarget] = useState(null);

  const loadDashboard = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await backend.adminGetDashboard();
        setDashboard(res);
      } catch (err) {
        toast.error(err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  const stats = dashboard?.stats || {
    totalUsers: 0,
    activeUsers: 0,
    suspendedUsers: 0,
    planBreakdown: { free: 0, pro: 0, agency: 0 },
    totalWorkspaces: 0,
    totalUpdates: 0,
    totalChangeRequests: 0,
  };

  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    return (dashboard?.users || []).filter((u) => {
      if (planFilter !== 'all' && u.plan !== planFilter) return false;
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.uid || '').toLowerCase().includes(q)
      );
    });
  }, [dashboard?.users, userQuery, planFilter, statusFilter]);

  const filteredWorkspaces = useMemo(() => {
    const q = wsQuery.trim().toLowerCase();
    return (dashboard?.workspaces || []).filter((ws) => {
      if (!q) return true;
      return (
        (ws.name || '').toLowerCase().includes(q) ||
        (ws.ownerName || '').toLowerCase().includes(q) ||
        (ws.masterRepo || '').toLowerCase().includes(q)
      );
    });
  }, [dashboard?.workspaces, wsQuery]);

  const handlePlanChange = async (u, nextPlan) => {
    if (!nextPlan || nextPlan === u.plan) return;
    setBusyKey(`plan-${u.uid}`);
    try {
      await backend.adminSetUserPlan(u.uid, nextPlan);
      toast.success(t('admin.planUpdated', { name: u.displayName, plan: t(`plan.${nextPlan}`) }));
      await loadDashboard(true);
    } catch (err) {
      toast.error(err);
    } finally {
      setBusyKey(null);
    }
  };

  const confirmStatusChange = async () => {
    if (!statusTarget) return;
    const { user: targetUser, nextStatus } = statusTarget;
    setBusyKey(`status-${targetUser.uid}`);
    try {
      await backend.adminSetUserStatus(targetUser.uid, nextStatus);
      toast.success(
        t('admin.statusUpdated', {
          status: nextStatus === 'suspended' ? t('admin.statusSuspended') : t('admin.statusActive'),
        }),
      );
      setStatusTarget(null);
      await loadDashboard(true);
    } catch (err) {
      toast.error(err);
    } finally {
      setBusyKey(null);
    }
  };

  const confirmDeleteUser = async (e) => {
    e.preventDefault();
    if (!deleteUserTarget || deleteUserConfirmText.trim().toUpperCase() !== 'DELETE') return;
    setBusyKey(`del-user-${deleteUserTarget.uid}`);
    try {
      await backend.adminDeleteUser(deleteUserTarget.uid);
      toast.success(t('admin.userDeleted'));
      setDeleteUserTarget(null);
      setDeleteUserConfirmText('');
      await loadDashboard(true);
    } catch (err) {
      toast.error(err);
    } finally {
      setBusyKey(null);
    }
  };

  const confirmDeleteWorkspace = async () => {
    if (!deleteWsTarget) return;
    setBusyKey(`del-ws-${deleteWsTarget.id}`);
    try {
      await backend.adminDeleteWorkspace(deleteWsTarget.id);
      toast.success(t('admin.wsDeleted'));
      setDeleteWsTarget(null);
      if (inspectWs?.id === deleteWsTarget.id) setInspectWs(null);
      await loadDashboard(true);
    } catch (err) {
      toast.error(err);
    } finally {
      setBusyKey(null);
    }
  };

  const statCards = [
    {
      label: t('admin.statTotalUsers'),
      value: stats.totalUsers,
      sub: t('admin.statActiveLabel', { active: stats.activeUsers, suspended: stats.suspendedUsers }),
      icon: Users,
      tone: 'bg-brand-50 text-brand-600',
    },
    {
      label: t('admin.statActiveUsers'),
      value: `${stats.activeUsers} / ${stats.suspendedUsers}`,
      sub: `${t('admin.statusActive')} · ${t('admin.statusSuspended')}`,
      icon: ShieldCheck,
      tone: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: t('admin.statPlanBreakdown'),
      value: `${stats.planBreakdown?.free || 0} · ${stats.planBreakdown?.pro || 0} · ${stats.planBreakdown?.agency || 0}`,
      sub: t('admin.statPlanSummary', {
        free: stats.planBreakdown?.free || 0,
        pro: stats.planBreakdown?.pro || 0,
        agency: stats.planBreakdown?.agency || 0,
      }),
      icon: Layers,
      tone: 'bg-violet-50 text-violet-600',
    },
    {
      label: t('admin.statWorkspaces'),
      value: stats.totalWorkspaces,
      sub: t('workspace.isolated'),
      icon: Building2,
      tone: 'bg-sky-50 text-sky-600',
    },
    {
      label: t('admin.statFeedUpdates'),
      value: stats.totalUpdates,
      sub: t('nav.feed'),
      icon: Newspaper,
      tone: 'bg-indigo-50 text-indigo-600',
    },
    {
      label: t('admin.statChangeRequests'),
      value: stats.totalChangeRequests,
      sub: t('nav.requests'),
      icon: ClipboardList,
      tone: 'bg-amber-50 text-amber-600',
    },
  ];

  return (
    <div className="min-h-dvh bg-ink-50 pb-16">
      {/* Admin Top Bar (NO global announcement banner) */}
      <header className="sticky top-0 z-30 border-b border-ink-200/80 bg-white/90 backdrop-blur-lg">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <img src="/favicon.svg" alt="DevBrief" className="h-9 w-9 rounded-xl shadow-sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-display text-base font-bold text-ink-900">DevBrief</span>
                <Badge tone="brand" icon={ShieldCheck}>
                  {t('admin.badge')}
                </Badge>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink-100 px-3 text-xs font-semibold text-ink-700 transition hover:bg-ink-200"
            >
              <Languages className="h-3.5 w-3.5 text-ink-500" />
              <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </button>

            <Button
              size="sm"
              variant="secondary"
              icon={RefreshCw}
              loading={refreshing}
              onClick={() => loadDashboard(true)}
            >
              <span className="hidden sm:inline">{t('admin.refresh')}</span>
            </Button>

            <Button size="sm" variant="ghost" icon={LogOut} onClick={signOut}>
              <span className="hidden sm:inline">{t('admin.signOut')}</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 pt-6 sm:px-6 sm:pt-8">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl">
            {t('admin.panelTitle')}
          </h1>
          <p className="mt-1 text-sm text-ink-500">{t('admin.panelSub')}</p>
        </div>

        {/* 1. Platform Overview Stats */}
        <section aria-label="Platform stats">
          {loading && !dashboard ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <CardSkeleton />
              <CardSkeleton />
              <CardSkeleton />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {statCards.map(({ label, value, sub, icon: Icon, tone }) => (
                <div
                  key={label}
                  className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-ink-200/70"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-ink-500">{label}</span>
                    <span className={cn('flex h-9 w-9 items-center justify-center rounded-xl', tone)}>
                      <Icon className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-3 font-display text-2xl font-bold tabular-nums text-ink-950">{value}</p>
                  <p className="mt-1 truncate text-xs text-ink-500">{sub}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 2. Users Management */}
        <section className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-ink-200/70 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="font-display text-lg font-bold text-ink-900">
              {t('admin.tabUsers', { count: filteredUsers.length })}
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1 sm:w-64">
                <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                <input
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  placeholder={t('admin.searchUsers')}
                  className="h-10 w-full rounded-xl border-0 bg-ink-50 pe-3 ps-9 text-sm text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>

              <select
                value={planFilter}
                onChange={(e) => setPlanFilter(e.target.value)}
                aria-label="Filter by plan"
                className="h-10 rounded-xl border-0 bg-ink-50 px-3 text-xs font-semibold text-ink-700 ring-1 ring-inset ring-ink-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="all">{t('admin.allPlans')}</option>
                {PLAN_IDS.map((p) => (
                  <option key={p} value={p}>
                    {t(`plan.${p}`)}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status"
                className="h-10 rounded-xl border-0 bg-ink-50 px-3 text-xs font-semibold text-ink-700 ring-1 ring-inset ring-ink-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="all">{t('admin.allStatuses')}</option>
                <option value="active">{t('admin.statusActive')}</option>
                <option value="suspended">{t('admin.statusSuspended')}</option>
              </select>
            </div>
          </div>

          <div className="mt-5 space-y-3">
            {filteredUsers.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-400">{t('admin.noUsersFound')}</p>
            ) : (
              filteredUsers.map((u) => {
                const suspended = u.status === 'suspended';
                return (
                  <div
                    key={u.uid}
                    className={cn(
                      'flex flex-col gap-3 rounded-2xl p-4 ring-1 ring-inset transition lg:flex-row lg:items-center lg:justify-between',
                      suspended ? 'bg-rose-50/40 ring-rose-200' : 'bg-ink-50/50 ring-ink-200/70 hover:bg-white',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={u.displayName} size="md" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-bold text-ink-900">{u.displayName}</p>
                          <Badge tone={suspended ? 'rose' : 'emerald'} dot>
                            {suspended ? t('admin.statusSuspended') : t('admin.statusActive')}
                          </Badge>
                          <Badge tone={PLAN_TONE[u.plan] || 'ink'}>{t(`plan.${u.plan}`)}</Badge>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-500">
                          {u.email && <span className="truncate">{u.email}</span>}
                          <span>· {t('admin.workspacesCount', { count: u.workspaceCount })}</span>
                          {u.createdAt && <span>· {formatDate(u.createdAt, lang)}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Plan Control Dropdown */}
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-600">
                        <span className="sr-only">{t('admin.planLabel')}</span>
                        <select
                          value={u.plan}
                          disabled={busyKey === `plan-${u.uid}`}
                          onChange={(e) => handlePlanChange(u, e.target.value)}
                          aria-label={`Plan for ${u.displayName}`}
                          className="h-9 rounded-xl border-0 bg-white px-3 text-xs font-semibold text-ink-800 ring-1 ring-inset ring-ink-200 focus:outline-none focus:ring-2 focus:ring-brand-500"
                        >
                          {PLAN_IDS.map((p) => (
                            <option key={p} value={p}>
                              {t(`plan.${p}`)}
                            </option>
                          ))}
                        </select>
                      </label>

                      {/* Suspend / Reactivate */}
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={suspended ? CheckCircle2 : Ban}
                        onClick={() =>
                          setStatusTarget({
                            user: u,
                            nextStatus: suspended ? 'active' : 'suspended',
                          })
                        }
                      >
                        {suspended ? t('admin.reactivateBtn') : t('admin.suspendBtn')}
                      </Button>

                      {/* Permanently Delete Account */}
                      <Button
                        size="sm"
                        variant="danger"
                        icon={Trash2}
                        onClick={() => {
                          setDeleteUserTarget(u);
                          setDeleteUserConfirmText('');
                        }}
                      >
                        {t('admin.deleteUserBtn')}
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* 3. Workspaces Management */}
        <section className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-ink-200/70 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="font-display text-lg font-bold text-ink-900">
              {t('admin.tabWorkspaces', { count: filteredWorkspaces.length })}
            </h2>

            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <input
                value={wsQuery}
                onChange={(e) => setWsQuery(e.target.value)}
                placeholder={t('admin.searchWorkspaces')}
                className="h-10 w-full rounded-xl border-0 bg-ink-50 pe-3 ps-9 text-sm text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </div>

          <div className="mt-5 space-y-3">
            {filteredWorkspaces.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-400">{t('admin.noWorkspacesFound')}</p>
            ) : (
              filteredWorkspaces.map((ws) => (
                <div
                  key={ws.id}
                  className="flex flex-col gap-3 rounded-2xl bg-ink-50/50 p-4 ring-1 ring-inset ring-ink-200/70 transition hover:bg-white lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-xs font-bold text-white">
                        {(ws.name || 'W').charAt(0)}
                      </span>
                      <h3 className="truncate text-sm font-bold text-ink-900">{ws.name}</h3>
                      <Badge tone={PLAN_TONE[ws.plan] || 'ink'}>{t(`plan.${ws.plan || 'free'}`)}</Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-500">
                      <span>{t('admin.wsOwnerLeads', { owners: ws.ownerCount, leads: ws.leadDevCount })}</span>
                      <span>· {t('admin.wsMembersCount', { count: ws.memberCount })}</span>
                      <span>· {t('admin.wsEventsCount', { count: ws.eventCount })}</span>
                      <span>· {t('admin.wsTicketsCount', { count: ws.ticketCount })}</span>
                    </div>

                    <div className="flex items-center gap-1.5 pt-0.5 text-xs">
                      <Github className="h-3.5 w-3.5 text-ink-400" />
                      {ws.masterRepo ? (
                        <span className="inline-flex items-center gap-1 font-mono text-ink-700">
                          {ws.masterRepo}
                          {ws.isPrivateRepo && <Lock className="h-3 w-3 text-ink-400" />}
                        </span>
                      ) : (
                        <span className="text-ink-400">{t('admin.noRepo')}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={Eye}
                      onClick={() => setInspectWs(ws)}
                    >
                      {t('admin.inspectBtn')}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      icon={Trash2}
                      onClick={() => setDeleteWsTarget(ws)}
                    >
                      {t('admin.deleteWsBtn')}
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </main>

      {/* Suspend / Reactivate Confirmation Modal */}
      <Sheet
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title={
          statusTarget?.nextStatus === 'suspended'
            ? t('admin.suspendConfirmTitle', { name: statusTarget?.user?.displayName || '' })
            : t('admin.reactivateConfirmTitle', { name: statusTarget?.user?.displayName || '' })
        }
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" size="lg" className="flex-1" onClick={() => setStatusTarget(null)}>
              {t('feed.cancel')}
            </Button>
            <Button
              variant={statusTarget?.nextStatus === 'suspended' ? 'danger' : 'primary'}
              size="lg"
              className="flex-1"
              loading={Boolean(busyKey?.startsWith('status-'))}
              onClick={confirmStatusChange}
            >
              {statusTarget?.nextStatus === 'suspended' ? t('admin.suspendBtn') : t('admin.reactivateBtn')}
            </Button>
          </div>
        }
      >
        <p className="text-sm leading-relaxed text-ink-600">
          {statusTarget?.nextStatus === 'suspended'
            ? t('admin.suspendConfirmDesc')
            : t('admin.reactivateConfirmDesc')}
        </p>
      </Sheet>

      {/* Permanently Delete User Modal (Requires typing DELETE) */}
      <Sheet
        open={Boolean(deleteUserTarget)}
        onClose={() => setDeleteUserTarget(null)}
        title={t('admin.deleteUserTitle', { name: deleteUserTarget?.displayName || '' })}
        footer={
          <Button
            type="submit"
            form="confirm-delete-user-form"
            variant="danger"
            size="lg"
            icon={Trash2}
            className="w-full"
            loading={Boolean(busyKey?.startsWith('del-user-'))}
            disabled={deleteUserConfirmText.trim().toUpperCase() !== 'DELETE'}
          >
            {t('admin.confirmPermanentDelete')}
          </Button>
        }
      >
        <form id="confirm-delete-user-form" onSubmit={confirmDeleteUser} className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-2xl bg-rose-50 p-3.5 text-xs leading-relaxed text-rose-800 ring-1 ring-inset ring-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{t('admin.deleteUserDesc')}</span>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-ink-700">{t('admin.typeDeleteLabel')}</span>
            <input
              autoFocus
              value={deleteUserConfirmText}
              onChange={(e) => setDeleteUserConfirmText(e.target.value)}
              placeholder="DELETE"
              className="h-11 w-full rounded-xl border-0 bg-ink-50 px-3.5 font-mono text-sm uppercase tracking-widest text-ink-900 ring-1 ring-inset ring-ink-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </label>
        </form>
      </Sheet>

      {/* Inspect Workspace Details Modal */}
      <Sheet
        open={Boolean(inspectWs)}
        onClose={() => setInspectWs(null)}
        title={inspectWs?.name || t('admin.inspectTitle')}
        subtitle={inspectWs?.tagline || inspectWs?.id}
      >
        {inspectWs && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-ink-50 p-3 text-center ring-1 ring-inset ring-ink-200/70">
              <div>
                <p className="font-display text-lg font-bold text-ink-900">{inspectWs.memberCount}</p>
                <p className="text-[11px] text-ink-500">{t('admin.wsMembersCount', { count: inspectWs.memberCount })}</p>
              </div>
              <div className="border-x border-ink-200/70">
                <p className="font-display text-lg font-bold text-ink-900">{inspectWs.eventCount}</p>
                <p className="text-[11px] text-ink-500">{t('nav.feed')}</p>
              </div>
              <div>
                <p className="font-display text-lg font-bold text-ink-900">{inspectWs.ticketCount}</p>
                <p className="text-[11px] text-ink-500">{t('nav.requests')}</p>
              </div>
            </div>

            <div className="rounded-2xl bg-ink-50 p-3.5 text-xs ring-1 ring-inset ring-ink-200/70">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-ink-700">GitHub Master Repo</span>
                <span className="font-mono text-ink-900">{inspectWs.masterRepo || t('admin.noRepo')}</span>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span className="font-semibold text-ink-700">{t('admin.planLabel')}</span>
                <Badge tone={PLAN_TONE[inspectWs.plan] || 'ink'}>{t(`plan.${inspectWs.plan || 'free'}`)}</Badge>
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-400">
                {t('admin.wsMembersCount', { count: inspectWs.members?.length || 0 })}
              </h4>
              <ul className="space-y-2">
                {(inspectWs.members || []).map((m) => (
                  <li
                    key={m.uid}
                    className="flex items-center justify-between gap-2 rounded-xl bg-white p-2.5 ring-1 ring-inset ring-ink-200"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-ink-900">{m.name}</p>
                      {m.email && <p className="truncate text-[11px] text-ink-500">{m.email}</p>}
                    </div>
                    <Badge tone={roleMeta(m.role).tone}>{t(`role.${m.role}Short`)}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Sheet>

      {/* Delete Workspace Confirmation Modal */}
      <Sheet
        open={Boolean(deleteWsTarget)}
        onClose={() => setDeleteWsTarget(null)}
        title={t('admin.deleteWsTitle', { name: deleteWsTarget?.name || '' })}
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" size="lg" className="flex-1" onClick={() => setDeleteWsTarget(null)}>
              {t('feed.cancel')}
            </Button>
            <Button
              variant="danger"
              size="lg"
              icon={Trash2}
              className="flex-1"
              loading={Boolean(busyKey?.startsWith('del-ws-'))}
              onClick={confirmDeleteWorkspace}
            >
              {t('admin.confirmDeleteWs')}
            </Button>
          </div>
        }
      >
        <div className="flex items-start gap-2.5 rounded-2xl bg-rose-50 p-3.5 text-xs leading-relaxed text-rose-800 ring-1 ring-inset ring-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{t('admin.deleteWsDesc')}</span>
        </div>
      </Sheet>
    </div>
  );
}
