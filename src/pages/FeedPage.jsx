import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Inbox, Rocket, Hammer, ClipboardList, Eye, RefreshCw, Lock } from 'lucide-react';
import { Github } from '@/components/ui/GithubIcon';
import { backend } from '@/lib/data';
import { useNow } from '@/hooks/useNow';
import { usePlan } from '@/hooks/usePlan';
import { isFromMasterRepo } from '@shared/master-repo.js';
import { useAuth } from '@/context/AuthContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/context/ToastContext';
import { useFeed, useTickets, useMilestones, useWeeklyDigests } from '@/hooks/useWorkspaceData';
import { FeedCard } from '@/components/feed/FeedCard';
import { DevStats } from '@/components/feed/DevStats';
import { ExecutiveDigestCard } from '@/components/feed/ExecutiveDigestCard';
import { LiveLinksBar } from '@/components/feed/LiveLinksBar';
import { DeletionRequestBanner } from '@/components/settings/DeleteProjectSheet';
import { SimulateEventButton } from '@/components/dev/SimulateEventButton';
import { CardSkeleton, EmptyState } from '@/components/ui/Feedback';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { PageHeader } from '@/components/layout/AppShell';
import { cn, deliveryStatus, greeting } from '@/lib/utils';

const FILTERS = [
  { value: 'all', key: 'feed.filter.all' },
  { value: 'feature', key: 'feed.filter.feature' },
  { value: 'fix', key: 'feed.filter.fix' },
  { value: 'improvement', key: 'feed.filter.improvement' },
  { value: 'maintenance', key: 'feed.filter.maintenance' },
];

const WEEK = 7 * 24 * 3600 * 1000;

function OwnerOverview({ updates, tickets }) {
  const { t } = useLanguage();
  const since = useNow() - WEEK;
  const recent = updates.filter((u) => u.createdAt >= since);
  const shipped = recent.filter((u) => deliveryStatus(u).label === 'Shipped').length;
  const inProgress = recent.length - shipped;
  const openRequests = tickets.filter((t) => t.status !== 'completed').length;
  const items = [
    { label: t('feed.shippedWeek'), value: shipped, icon: Rocket, color: 'bg-emerald-50 text-emerald-600' },
    { label: t('feed.inWorks'), value: inProgress, icon: Hammer, color: 'bg-sky-50 text-sky-600' },
    { label: t('feed.openRequests'), value: openRequests, icon: ClipboardList, color: 'bg-amber-50 text-amber-600', to: '/requests' },
  ];
  return (
    <div className="grid grid-cols-3 gap-2.5">
      {items.map(({ label, value, icon: Icon, color, to }) => {
        const body = (
          <>
            <span className={cn('flex h-8 w-8 items-center justify-center rounded-xl', color)}>
              <Icon className="h-4 w-4" />
            </span>
            <p className="mt-2 text-2xl font-bold tabular-nums text-ink-900">{value}</p>
            <p className="text-xs leading-tight text-ink-500">{label}</p>
          </>
        );
        const cls = 'rounded-2xl bg-white p-3.5 shadow-card ring-1 ring-ink-100';
        return to ? (
          <Link key={label} to={to} className={cn(cls, 'transition hover:ring-brand-200')}>
            {body}
          </Link>
        ) : (
          <div key={label} className={cls}>
            {body}
          </div>
        );
      })}
    </div>
  );
}

export function FeedPage() {
  const { user } = useAuth();
  const { workspace, workspaceId, isDeveloper, isLeadDev } = useWorkspace();
  const { limits } = usePlan();
  const { t, lang } = useLanguage();
  const toast = useToast();
  const { updates: rawUpdates, loading } = useFeed();
  const { tickets } = useTickets();
  const { milestones } = useMilestones();
  const { digests } = useWeeklyDigests();
  const [filter, setFilter] = useState('all');
  const [ownerPreview, setOwnerPreview] = useState(false);
  const [retranslatingAll, setRetranslatingAll] = useState(false);
  const { hash } = useLocation();
  const highlightId = hash.startsWith('#update-') ? hash.slice(8) : null;

  useEffect(() => {
    if (!highlightId || loading) return;
    document.getElementById(`update-${highlightId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [highlightId, loading]);

  const updates = useMemo(() => rawUpdates.filter((u) => isFromMasterRepo(workspace, u)), [rawUpdates, workspace]);
  const filteredUpdates = useMemo(
    () => (filter === 'all' ? updates : updates.filter((u) => u.summary?.impact === filter)),
    [updates, filter],
  );
  const feedCap = limits.feedHistoryLimit;
  const visible = useMemo(
    () => (feedCap ? filteredUpdates.slice(0, feedCap) : filteredUpdates),
    [filteredUpdates, feedCap],
  );
  const hiddenUpdatesCount = feedCap ? Math.max(0, filteredUpdates.length - feedCap) : 0;
  const repo = workspace?.github?.selectedRepo;

  const handleRegenerateAll = async () => {
    if (!isLeadDev || retranslatingAll) return;
    setRetranslatingAll(true);
    try {
      const res = await backend.retranslateAllUpdates(workspaceId);
      toast.success(t('feed.regeneratedAll', { count: res?.updated ?? updates.length }));
    } catch (e) {
      toast.error(e);
    } finally {
      setRetranslatingAll(false);
    }
  };

  return (
    <div className="space-y-5">
      {isDeveloper ? (
        <PageHeader
          title={t('feed.devTitle')}
          subtitle={repo ? <span className="font-mono text-xs">{repo.fullName}</span> : t('feed.noRepo')}
          action={
            <div className="flex flex-wrap items-center gap-2">
              {updates.length > 0 && (
                <Button
                  size="sm"
                  variant={ownerPreview ? 'primary' : 'secondary'}
                  icon={Eye}
                  onClick={() => setOwnerPreview((v) => !v)}
                >
                  {ownerPreview ? t('feed.techView') : t('feed.ownerViewPreview')}
                </Button>
              )}
              {isLeadDev && updates.length > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={RefreshCw}
                  loading={retranslatingAll}
                  onClick={handleRegenerateAll}
                >
                  {t('feed.regenerateAll')}
                </Button>
              )}
              {repo && <SimulateEventButton />}
            </div>
          }
        />
      ) : (
        <PageHeader title={greeting(user?.displayName, lang)} subtitle={workspace?.businessProfile?.tagline || t('feed.ownerSub')} />
      )}

      <DeletionRequestBanner />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {(repo || !isDeveloper) && (
          <aside className="space-y-4 lg:sticky lg:top-24 lg:col-span-5">
            {!isDeveloper && (
              <>
                <ExecutiveDigestCard updates={updates} milestones={milestones} digests={digests} />
                <LiveLinksBar />
              </>
            )}
            {repo && (isDeveloper ? <DevStats updates={updates} /> : <OwnerOverview updates={updates} tickets={tickets} />)}
          </aside>
        )}

        <div className={cn('space-y-4', repo || !isDeveloper ? 'lg:col-span-7' : 'lg:col-span-12')}>
          {!repo && isLeadDev && (
            <EmptyState
              icon={Github}
              title={t('feed.connectGithubTitle')}
              action={
                <Link to="/settings">
                  <Button icon={Github}>{t('feed.connectGithubBtn')}</Button>
                </Link>
              }
            >
              {t('feed.connectGithubDesc')}
            </EmptyState>
          )}

          {!repo && !isLeadDev && (
            <EmptyState icon={Inbox} title={t('feed.waitingDevTitle')}>
              {t('feed.waitingDevDesc')}
            </EmptyState>
          )}

          {repo && !isDeveloper && updates.length > 0 && (
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0">
              {FILTERS.map((f) => (
                <button
                  key={f.value}
                  onClick={() => setFilter(f.value)}
                  className={cn(
                    'h-9 shrink-0 rounded-full px-4 text-sm font-medium ring-1 ring-inset transition',
                    filter === f.value ? 'bg-ink-900 text-white ring-ink-900' : 'bg-white text-ink-600 ring-ink-200 hover:bg-ink-50',
                  )}
                >
                  {t(f.key)}
                </button>
              ))}
            </div>
          )}

          <section className="space-y-4" aria-live="polite">
            {loading && !updates.length ? (
              <>
                <CardSkeleton />
                <CardSkeleton />
              </>
            ) : repo && visible.length === 0 ? (
              <EmptyState icon={Inbox} title={updates.length ? t('feed.nothingCategory') : t('feed.waitingFirst')} action={!updates.length && isDeveloper && <SimulateEventButton />}>
                {updates.length ? t('feed.tryFilter') : t('feed.waitingFirstDesc')}
              </EmptyState>
            ) : (
              <>
                {visible.map((u, i) => (
                  <FeedCard
                    key={u.id}
                    update={u}
                    highlighted={u.id === highlightId}
                    forceOwnerView={ownerPreview}
                    style={{ animationDelay: `${Math.min(i, 6) * 40}ms` }}
                  />
                ))}
                {feedCap && (hiddenUpdatesCount > 0 || visible.length >= feedCap) && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white p-5 shadow-card ring-1 ring-ink-200/80">
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-200">
                        <Lock className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-ink-900">{t('plan.feedHistoryLockedTitle')}</p>
                        {hiddenUpdatesCount > 0 && (
                          <p className="mt-0.5 text-xs text-ink-500">
                            {t('plan.feedHistoryLockedDesc', { hidden: hiddenUpdatesCount })}
                          </p>
                        )}
                      </div>
                    </div>
                    <Badge tone="brand" icon={Lock}>
                      {t('plan.proComingSoonBadge')}
                    </Badge>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
