import { useState } from 'react';
import {
  Sparkles,
  CheckCircle2,
  RotateCcw,
  GitBranch,
  GitCommit,
  ArrowRight,
  Building2,
  Code2,
  Lock,
  Loader2,
  Terminal,
} from 'lucide-react';
import { Github } from '@/components/ui/GithubIcon';
import { useLanguage } from '@/context/LanguageContext';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { REACTIONS } from '@/lib/constants';
import { cn } from '@/lib/utils';

const MOCK_SCENARIOS = [
  {
    id: 'stripe-race',
    sha: '9f3c81a',
    branch: 'main',
    author: 'alex-dev',
    rawCommit: 'fix(checkout): resolve stripe webhook race condition on duplicate payment_intent',
    files: ['src/server/stripe/webhook.ts', 'src/checkout/ConfirmOrder.tsx'],
    additions: 84,
    deletions: 19,
    impactKey: 'impact.fix',
    impactTone: 'emerald',
    headlineKey: 'landing.mockup.s1Headline',
    bulletKeys: ['landing.mockup.s1B1', 'landing.mockup.s1B2', 'landing.mockup.s1B3'],
  },
  {
    id: 'wallet-pay',
    sha: '4d21e0b',
    branch: 'main',
    author: 'alex-dev',
    rawCommit: 'feat(checkout): mount PaymentRequestButtonElement for Apple Pay & Google Pay',
    files: ['src/checkout/ExpressWallet.tsx', 'src/server/payments/intent.ts'],
    additions: 216,
    deletions: 28,
    impactKey: 'impact.feature',
    impactTone: 'violet',
    headlineKey: 'landing.mockup.s2Headline',
    bulletKeys: ['landing.mockup.s2B1', 'landing.mockup.s2B2', 'landing.mockup.s2B3'],
  },
];

const APPROVAL_BADGE = {
  pending: { key: 'approval.pending', tone: 'amber' },
  approved: { key: 'approval.approved', tone: 'emerald' },
  changes_requested: { key: 'approval.changes_requested', tone: 'rose' },
};

export function InteractiveDemoMockup({ onOpenSandbox }) {
  const { t } = useLanguage();
  const [viewRole, setViewRole] = useState('owner'); // 'owner' | 'lead_dev'
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const [phase, setPhase] = useState('ready'); // 'pushing' | 'translating' | 'ready'
  const [approval, setApproval] = useState('pending');
  const [reactions, setReactions] = useState({ '🚀': 2, '👍': 1, '❤️': 0, '👀': 0 });
  const [myReactions, setMyReactions] = useState(() => new Set(['🚀']));

  const active = MOCK_SCENARIOS[scenarioIdx];
  const statusBadge = APPROVAL_BADGE[approval] || APPROVAL_BADGE.pending;

  const handleSimulatePush = () => {
    if (phase !== 'ready') return;
    const nextIdx = (scenarioIdx + 1) % MOCK_SCENARIOS.length;
    setPhase('pushing');
    setTimeout(() => {
      setScenarioIdx(nextIdx);
      setPhase('translating');
      setApproval('pending');
      setReactions({ '🚀': 1, '👍': 0, '❤️': 0, '👀': 0 });
      setMyReactions(new Set());
      setTimeout(() => {
        setPhase('ready');
      }, 650);
    }, 550);
  };

  const toggleEmoji = (emoji) => {
    const nextMine = new Set(myReactions);
    const activeNow = nextMine.has(emoji);
    if (activeNow) nextMine.delete(emoji);
    else nextMine.add(emoji);
    setMyReactions(nextMine);
    setReactions((prev) => ({
      ...prev,
      [emoji]: Math.max(0, (prev[emoji] || 0) + (activeNow ? -1 : 1)),
    }));
  };

  return (
    <div className="flex flex-col items-center">
      {/* Top interactive control bar outside the phone */}
      <div className="mb-5 flex flex-wrap items-center justify-center gap-2.5">
        <div className="inline-flex rounded-2xl bg-ink-100 p-1 ring-1 ring-inset ring-ink-200/80">
          <button
            type="button"
            onClick={() => setViewRole('owner')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all',
              viewRole === 'owner' ? 'bg-white text-ink-900 shadow-sm ring-1 ring-ink-200/70' : 'text-ink-600 hover:text-ink-900',
            )}
          >
            <Building2 className="h-3.5 w-3.5 text-brand-600" />
            {t('landing.mockup.ownerView')}
          </button>
          <button
            type="button"
            onClick={() => setViewRole('lead_dev')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all',
              viewRole === 'lead_dev' ? 'bg-white text-ink-900 shadow-sm ring-1 ring-ink-200/70' : 'text-ink-600 hover:text-ink-900',
            )}
          >
            <Code2 className="h-3.5 w-3.5 text-sky-600" />
            {t('landing.mockup.leadDevView')}
          </button>
        </div>

        <Button
          size="sm"
          variant="dark"
          icon={phase === 'ready' ? Github : undefined}
          onClick={handleSimulatePush}
          disabled={phase !== 'ready'}
          className="rounded-2xl px-4 shadow-sm"
        >
          {phase !== 'ready' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {phase === 'ready' ? t('landing.mockup.simulateBtn') : t('landing.mockup.simulating')}
        </Button>
      </div>

      {/* Realistic iPhone / Mobile Frame */}
      <div className="relative w-full max-w-[390px]">
        <div className="pointer-events-none absolute -inset-4 -z-10 rounded-[3.25rem] bg-gradient-to-b from-brand-500/20 via-brand-400/5 to-transparent blur-2xl" />

        <div className="overflow-hidden rounded-[2.75rem] border-[8px] border-ink-900 bg-ink-50 shadow-elevated ring-1 ring-ink-950/10">
          {/* Phone Notch / Status Bar */}
          <div className="flex items-center justify-between bg-white px-6 pb-2 pt-3 text-[11px] font-semibold text-ink-900">
            <span className="font-mono">9:41</span>
            <div className="h-4 w-24 rounded-full bg-ink-900" />
            <div className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span className="text-[10px] text-ink-500">5G</span>
            </div>
          </div>

          {/* App Header inside Mockup */}
          <div className="flex items-center justify-between border-b border-ink-200/70 bg-white px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-xs font-bold text-white">
                A
              </span>
              <div className="min-w-0">
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-ink-400">
                  <Lock className="h-2.5 w-2.5" /> {t('workspace.private')}
                </p>
                <p className="truncate text-xs font-bold text-ink-900">{t('landing.mockup.workspaceTitle')}</p>
              </div>
            </div>
            <Badge tone={viewRole === 'owner' ? 'brand' : 'sky'}>
              {viewRole === 'owner' ? t('role.ownerShort') : t('role.lead_devShort')}
            </Badge>
          </div>

          {/* Phone Body */}
          <div className="space-y-3 p-3.5">
            {/* Raw Git Commit Stream Banner (always visible during push or in Lead Dev View) */}
            {(viewRole === 'lead_dev' || phase !== 'ready') && (
              <div className="animate-fade-in rounded-2xl bg-ink-900 p-3 text-white shadow-sm">
                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-brand-300">
                  <span className="inline-flex items-center gap-1">
                    <Terminal className="h-3 w-3" /> {t('landing.mockup.rawCommitLabel')}
                  </span>
                  <span className="font-mono text-emerald-400">
                    +{active.additions} -{active.deletions}
                  </span>
                </div>
                <p className="mt-1.5 font-mono text-[11px] leading-relaxed text-white/90">{active.rawCommit}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-ink-300">
                  <span className="inline-flex items-center gap-1 font-mono">
                    <GitCommit className="h-3 w-3 text-ink-400" /> {active.sha}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono">
                    <GitBranch className="h-3 w-3 text-ink-400" /> {active.branch}
                  </span>
                  <span className="font-mono text-ink-400">acme-coffee/storefront</span>
                </div>
              </div>
            )}

            {/* AI Plain-English Summary Card */}
            <div
              key={`${active.id}-${phase}`}
              className={cn(
                'rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-200/80 transition-all duration-300',
                phase !== 'ready' && 'opacity-60 blur-[1px]',
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={active.impactTone} dot>
                    {t(active.impactKey)}
                  </Badge>
                  <Badge tone={statusBadge.tone}>{t(statusBadge.key)}</Badge>
                </div>
                <span className="text-[11px] text-ink-400">{t('landing.mockup.justNow')}</span>
              </div>

              <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-semibold text-brand-600">
                <Sparkles className="h-3.5 w-3.5" />
                <span>{t('landing.mockup.aiCardLabel')}</span>
              </div>

              <h4 className="mt-1 text-[15px] font-bold leading-snug text-ink-900">{t(active.headlineKey)}</h4>

              <ul className="mt-2.5 space-y-1.5">
                {active.bulletKeys.map((bKey) => (
                  <li key={bKey} className="flex items-start gap-2 text-xs leading-relaxed text-ink-600">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
                    <span>{t(bKey)}</span>
                  </li>
                ))}
              </ul>

              {approval === 'changes_requested' && (
                <div className="mt-3 rounded-2xl bg-rose-50 px-3 py-2 text-xs text-rose-800 ring-1 ring-inset ring-rose-200">
                  <span className="font-semibold">{t('feed.ownerTweaks')}</span> {t('landing.mockup.tweakSample')}
                </div>
              )}

              {approval === 'approved' && (
                <div className="mt-3 flex items-center gap-1.5 rounded-2xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 ring-1 ring-inset ring-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{t('feed.signedOffBy', { name: 'Sarah Lee' })}</span>
                </div>
              )}

              {/* Emoji Reaction Bar */}
              <div className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-ink-100 pt-3">
                {REACTIONS.map((emoji) => {
                  const count = reactions[emoji] || 0;
                  const mine = myReactions.has(emoji);
                  return (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => toggleEmoji(emoji)}
                      className={cn(
                        'inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-medium ring-1 ring-inset transition active:scale-95',
                        mine
                          ? 'bg-brand-50 text-brand-700 ring-brand-300'
                          : 'bg-ink-50 text-ink-600 ring-ink-200 hover:bg-ink-100',
                      )}
                    >
                      <span>{emoji}</span>
                      {count > 0 && <span className="tabular-nums">{count}</span>}
                    </button>
                  );
                })}
              </div>

              {/* Owner Sign-Off Controls */}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setApproval('approved')}
                  className={cn(
                    'inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition',
                    approval === 'approved'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-100',
                  )}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t('landing.mockup.approveBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => setApproval('changes_requested')}
                  className={cn(
                    'inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition',
                    approval === 'changes_requested'
                      ? 'bg-rose-600 text-white shadow-sm'
                      : 'bg-ink-50 text-ink-700 ring-1 ring-inset ring-ink-200 hover:bg-ink-100',
                  )}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {t('landing.mockup.tweaksBtn')}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* CTA underneath phone frame */}
      <button
        type="button"
        onClick={onOpenSandbox}
        className="group mt-6 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-brand-700 shadow-card ring-1 ring-ink-200/80 transition hover:-translate-y-0.5 hover:bg-brand-50 hover:ring-brand-300"
      >
        <span>{t('landing.mockup.openSandbox')}</span>
        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" />
      </button>
    </div>
  );
}
