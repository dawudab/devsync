import { Sparkles, CheckCircle2, AlertCircle, Clock, Milestone, Lock } from 'lucide-react';
import { useNow } from '@/hooks/useNow';
import { usePlan } from '@/hooks/usePlan';
import { useLanguage } from '@/context/LanguageContext';
import { Badge } from '@/components/ui/Badge';
import { deliveryStatus } from '@/lib/utils';

const WEEK = 7 * 24 * 3600 * 1000;

const HEALTH_META = {
  on_track: { label: 'On track', tone: 'emerald' },
  needs_attention: { label: 'Needs attention', tone: 'amber' },
  at_risk: { label: 'At risk', tone: 'rose' },
};

export function ExecutiveDigestCard({ updates, milestones, digests }) {
  const { t, lang } = useLanguage();
  const { limits } = usePlan();
  const since = useNow() - WEEK;
  const recent = updates.filter((u) => u.createdAt >= since);
  const shippedCount = recent.filter((u) => deliveryStatus(u).label === 'Shipped').length;
  const pendingApprovals = updates.filter((u) => !u.approvalStatus || u.approvalStatus === 'pending').length;
  const activeMilestones = milestones.filter((m) => m.status === 'in_progress' || m.progress > 0).length;

  const latestDigest = digests?.[0];
  const healthKey = latestDigest?.health || (pendingApprovals > 3 ? 'needs_attention' : 'on_track');
  const health = HEALTH_META[healthKey] || HEALTH_META.on_track;

  const useStoredDigest = Boolean(latestDigest) && lang !== 'ar';

  const headline =
    (useStoredDigest && latestDigest?.headline) ||
    (shippedCount === 1
      ? t('feed.digestHeadlineShippedOne')
      : shippedCount > 1
        ? t('feed.digestHeadlineShipped', { count: shippedCount })
        : t('feed.digestHeadlineQuiet'));

  const pendingText =
    pendingApprovals === 1
      ? t('feed.digestPendingOne')
      : pendingApprovals > 1
        ? t('feed.digestPending', { count: pendingApprovals })
        : t('feed.digestAllReviewed');

  const summary =
    (useStoredDigest && latestDigest?.summary) ||
    t('feed.digestSummary', {
      shipped: shippedCount,
      milestones: activeMilestones,
      pending: pendingText,
    });

  const locked = !limits.executiveDigestUnlocked;

  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 via-brand-700 to-ink-900 p-5 text-white shadow-card">
      <div className={locked ? 'pointer-events-none select-none opacity-35 blur-[5px]' : ''}>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-white/80">
            <Sparkles className="h-3.5 w-3.5" /> {t('feed.digestTitle')}
          </span>
          <Badge tone={health.tone}>{t(`feed.health.${healthKey}`)}</Badge>
        </div>

        <h2 className="mt-2.5 text-lg font-bold leading-snug">{headline}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-white/80">{summary}</p>

        <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-white/10 p-3 backdrop-blur-sm">
          <div className="text-center">
            <div className="flex items-center justify-center gap-1 text-xs text-white/70">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" /> {t('feed.shipped')}
            </div>
            <p className="mt-0.5 text-lg font-bold tabular-nums">{shippedCount}</p>
          </div>
          <div className="border-x border-white/10 text-center">
            <div className="flex items-center justify-center gap-1 text-xs text-white/70">
              <Milestone className="h-3.5 w-3.5 text-sky-300" /> {t('feed.milestones')}
            </div>
            <p className="mt-0.5 text-lg font-bold tabular-nums">{activeMilestones}</p>
          </div>
          <div className="text-center">
            <div className="flex items-center justify-center gap-1 text-xs text-white/70">
              {pendingApprovals > 0 ? (
                <AlertCircle className="h-3.5 w-3.5 text-amber-300" />
              ) : (
                <Clock className="h-3.5 w-3.5 text-white/70" />
              )}
              {t('feed.signOffs')}
            </div>
            <p className="mt-0.5 text-lg font-bold tabular-nums">{pendingApprovals}</p>
          </div>
        </div>
      </div>

      {locked && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-ink-950/55 p-5 text-center backdrop-blur-[2px]">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/15 text-amber-300 ring-1 ring-white/20">
            <Lock className="h-4 w-4" />
          </span>
          <p className="mt-2.5 text-[11px] font-semibold uppercase tracking-wider text-brand-200">
            {t('feed.digestTitle')}
          </p>
          <h3 className="mt-1 font-display text-base font-bold text-white">{t('plan.proFeatureTitle')}</h3>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-white/80">{t('plan.digestLockedDesc')}</p>
          <button
            type="button"
            disabled
            className="mt-3 inline-flex cursor-not-allowed items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white/75 ring-1 ring-inset ring-white/20"
          >
            <Lock className="h-3 w-3" />
            <span>{t('plan.proComingSoonBadge')}</span>
          </button>
        </div>
      )}
    </section>
  );
}
