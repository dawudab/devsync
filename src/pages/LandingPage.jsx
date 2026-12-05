import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Sparkles,
  Lock,
  Check,
  Languages,
  ShieldCheck,
  Smartphone,
  GitBranch,
  Play,
  Menu,
  X,
  Eye,
  Building2,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/context/ToastContext';
import { InteractiveDemoMockup } from '@/components/landing/InteractiveDemoMockup';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { cn, isAuthPopupDismissed } from '@/lib/utils';

const CURRENT_YEAR = new Date().getFullYear();

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden>
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.96 10.96 0 0 0 12 1 11 11 0 0 0 2.18 7.06L5.84 9.9C6.71 7.3 9.14 5.38 12 5.38z" />
    </svg>
  );
}

export function LandingPage() {
  const { signInWithGoogle, enterSandbox } = useAuth();
  const { t, lang, setLang } = useLanguage();
  const toast = useToast();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    const onPageShow = (e) => {
      if (e.persisted) setSigningIn(false);
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  const handleGoogleStart = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setSigningIn(false);
      if (isAuthPopupDismissed(err)) return;
      toast.error(err);
      navigate('/signin');
    }
  };

  const handleOpenDemo = () => {
    enterSandbox('owner');
    navigate('/demo');
  };

  const navLinks = [
    { href: '#how-it-works', label: t('landing.nav.howItWorks') },
    { href: '#live-preview', label: t('landing.nav.livePreview') },
    { href: '#vision', label: t('landing.nav.vision') },
    { href: '#pricing', label: t('landing.nav.pricing') },
  ];

  const steps = [
    {
      num: '01',
      tag: t('landing.how.s1Tag'),
      title: t('landing.how.s1Title'),
      desc: t('landing.how.s1Desc'),
      icon: GitBranch,
      accent: 'bg-brand-50 text-brand-600 ring-brand-200',
    },
    {
      num: '02',
      tag: t('landing.how.s2Tag'),
      title: t('landing.how.s2Title'),
      desc: t('landing.how.s2Desc'),
      icon: Sparkles,
      accent: 'bg-violet-50 text-violet-600 ring-violet-200',
    },
    {
      num: '03',
      tag: t('landing.how.s3Tag'),
      title: t('landing.how.s3Title'),
      desc: t('landing.how.s3Desc'),
      icon: Smartphone,
      accent: 'bg-emerald-50 text-emerald-600 ring-emerald-200',
    },
  ];

  const visionPillars = [
    { icon: Eye, title: t('landing.vision.v1Title'), desc: t('landing.vision.v1Desc') },
    { icon: ShieldCheck, title: t('landing.vision.v2Title'), desc: t('landing.vision.v2Desc') },
    { icon: Building2, title: t('landing.vision.v3Title'), desc: t('landing.vision.v3Desc') },
  ];

  const tiers = [
    {
      id: 'free',
      name: t('landing.pricing.freeName'),
      badge: t('landing.pricing.freeBadge'),
      badgeTone: 'emerald',
      price: '$0',
      desc: t('landing.pricing.freeDesc'),
      features: [
        t('landing.pricing.freeF1'),
        t('landing.pricing.freeF2'),
        t('landing.pricing.freeF3'),
        t('landing.pricing.freeF4'),
      ],
      active: true,
      highlighted: true,
      ctaLabel: t('landing.pricing.freeCta'),
    },
    {
      id: 'pro',
      name: t('landing.pricing.proName'),
      badge: t('landing.pricing.proBadge'),
      badgeTone: 'brand',
      price: '$20',
      desc: t('landing.pricing.proDesc'),
      features: [
        t('landing.pricing.proF1'),
        t('landing.pricing.proF2'),
        t('landing.pricing.proF3'),
        t('landing.pricing.proF4'),
      ],
      active: false,
      highlighted: false,
      ctaLabel: t('landing.pricing.proCta'),
    },
    {
      id: 'agency',
      name: t('landing.pricing.agencyName'),
      badge: t('landing.pricing.agencyBadge'),
      badgeTone: 'violet',
      price: '$79',
      desc: t('landing.pricing.agencyDesc'),
      features: [
        t('landing.pricing.agencyF1'),
        t('landing.pricing.agencyF2'),
        t('landing.pricing.agencyF3'),
        t('landing.pricing.agencyF4'),
      ],
      active: false,
      highlighted: false,
      ctaLabel: t('landing.pricing.agencyCta'),
    },
  ];

  return (
    <div className="min-h-dvh bg-ink-50 text-ink-900">
      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-ink-200/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <a href="#" className="flex items-center gap-2.5">
            <img src="/favicon.svg" alt="DevBrief" className="h-9 w-9 rounded-xl shadow-sm" />
            <span className="font-display text-lg font-bold tracking-tight text-ink-900">DevBrief</span>
          </a>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Landing navigation">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="rounded-xl px-3.5 py-2 text-sm font-medium text-ink-600 transition hover:bg-ink-100/80 hover:text-ink-900"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
              aria-label="Switch language"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink-100 px-3 text-xs font-semibold text-ink-700 ring-1 ring-inset ring-ink-200/80 transition hover:bg-ink-200"
            >
              <Languages className="h-3.5 w-3.5 text-ink-500" />
              <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </button>

            <Button
              size="sm"
              variant="secondary"
              onClick={handleOpenDemo}
              className="hidden sm:inline-flex"
            >
              <Play className="h-3.5 w-3.5 fill-brand-600 text-brand-600" />
              {t('landing.nav.tryDemo')}
            </Button>

            <Button
              size="sm"
              variant="primary"
              loading={signingIn}
              onClick={handleGoogleStart}
              className="hidden md:inline-flex"
            >
              {!signingIn && <GoogleMark />}
              {t('landing.nav.signInGoogle')}
            </Button>

            <Link
              to="/signin"
              className="inline-flex h-9 items-center rounded-xl bg-brand-600 px-3 text-xs font-semibold text-white shadow-sm hover:bg-brand-700 md:hidden"
            >
              {t('landing.nav.signIn')}
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-ink-600 hover:bg-ink-100 lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-ink-100 bg-white px-4 py-4 shadow-lg lg:hidden">
            <div className="flex flex-col gap-1">
              {navLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-3 py-2.5 text-sm font-medium text-ink-700 hover:bg-ink-50"
                >
                  {link.label}
                </a>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2 pt-3 border-t border-ink-100 sm:grid-cols-2">
              <Button size="md" variant="secondary" onClick={handleOpenDemo} className="w-full">
                <Play className="h-4 w-4 fill-brand-600 text-brand-600" />
                {t('landing.nav.tryDemo')}
              </Button>
              <Button size="md" variant="primary" loading={signingIn} onClick={handleGoogleStart} className="w-full">
                {!signingIn && <GoogleMark />}
                {t('landing.nav.signInGoogle')}
              </Button>
            </div>
          </div>
        )}
      </header>

      {/* Hero + Embedded Interactive Preview */}
      <section className="relative overflow-hidden pb-16 pt-12 sm:pb-24 sm:pt-16">
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[560px] bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,rgba(56,101,248,0.16),transparent)]" />

        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-10">
            {/* Hero Copy */}
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3.5 py-1.5 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-brand-200/80">
                <Sparkles className="h-3.5 w-3.5" />
                <span>{t('landing.hero.badge')}</span>
              </div>

              <h1 className="mt-5 font-display text-3xl font-bold leading-[1.12] tracking-tight text-ink-950 sm:text-5xl lg:text-[3.35rem]">
                {t('landing.hero.headline')}{' '}
                <span className="bg-gradient-to-r from-brand-600 to-brand-400 bg-clip-text text-transparent">
                  {t('landing.hero.headlineAccent')}
                </span>
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-ink-600 sm:text-lg">
                {t('landing.hero.sub')}
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <Button
                  size="lg"
                  variant="primary"
                  loading={signingIn}
                  onClick={handleGoogleStart}
                  className="shadow-glow"
                >
                  {!signingIn && (
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white">
                      <GoogleMark />
                    </span>
                  )}
                  {t('landing.hero.ctaPrimary')}
                </Button>

                <Button
                  size="lg"
                  variant="secondary"
                  onClick={handleOpenDemo}
                  className="!ring-ink-300 hover:!ring-brand-300"
                >
                  <Play className="h-4 w-4 fill-brand-600 text-brand-600" />
                  {t('landing.hero.ctaSecondary')}
                </Button>
              </div>

              <ul className="mt-8 grid grid-cols-1 gap-2.5 text-sm text-ink-600 sm:grid-cols-3">
                {[t('landing.hero.trust1'), t('landing.hero.trust2'), t('landing.hero.trust3')].map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
                      <Check className="h-3 w-3" />
                    </span>
                    <span className="text-xs font-medium text-ink-700">{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Interactive Embedded Mobile Mockup */}
            <div id="live-preview" className="scroll-mt-24 lg:col-span-5">
              <InteractiveDemoMockup onOpenSandbox={handleOpenDemo} />
            </div>
          </div>
        </div>
      </section>

      {/* How It Works (3-Step Visual Flow) */}
      <section id="how-it-works" className="scroll-mt-20 border-y border-ink-200/70 bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <Badge tone="brand">{t('landing.how.badge')}</Badge>
            <h2 className="mt-3 font-display text-2xl font-bold tracking-tight text-ink-950 sm:text-4xl">
              {t('landing.how.title')}
            </h2>
            <p className="mt-3 text-base text-ink-500">{t('landing.how.sub')}</p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
            {steps.map(({ num, tag, title, desc, icon: Icon, accent }) => (
              <div
                key={num}
                className="relative flex flex-col rounded-3xl bg-ink-50/70 p-6 ring-1 ring-inset ring-ink-200/80 transition hover:bg-white hover:shadow-card"
              >
                <div className="flex items-center justify-between">
                  <span className={cn('flex h-11 w-11 items-center justify-center rounded-2xl ring-1 ring-inset', accent)}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="font-mono text-2xl font-bold text-ink-200">{num}</span>
                </div>
                <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-brand-600">{tag}</p>
                <h3 className="mt-1.5 font-display text-lg font-bold text-ink-900">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-600">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* The Vision Section */}
      <section id="vision" className="scroll-mt-20 py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="overflow-hidden rounded-[2rem] bg-gradient-to-br from-ink-950 via-ink-900 to-brand-950 p-7 text-white shadow-elevated sm:p-12">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-7">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-brand-300 ring-1 ring-inset ring-white/15">
                  {t('landing.vision.badge')}
                </span>
                <h2 className="mt-4 font-display text-2xl font-bold leading-tight text-white sm:text-4xl">
                  {t('landing.vision.title')}
                </h2>
                <p className="mt-4 text-base font-medium leading-relaxed text-brand-100 sm:text-lg">
                  {t('landing.vision.lead')}
                </p>
                <p className="mt-4 text-sm leading-relaxed text-ink-300 sm:text-base">{t('landing.vision.p1')}</p>
                <p className="mt-3 text-sm leading-relaxed text-ink-300 sm:text-base">{t('landing.vision.p2')}</p>
              </div>

              <div className="space-y-4 lg:col-span-5">
                {visionPillars.map(({ icon: Icon, title, desc }) => (
                  <div
                    key={title}
                    className="rounded-2xl bg-white/5 p-4 ring-1 ring-inset ring-white/10 backdrop-blur-sm"
                  >
                    <div className="flex items-start gap-3.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-500/20 text-brand-300 ring-1 ring-brand-400/30">
                        <Icon className="h-5 w-5" />
                      </span>
                      <div>
                        <h3 className="font-display text-base font-semibold text-white">{title}</h3>
                        <p className="mt-1 text-xs leading-relaxed text-ink-300 sm:text-sm">{desc}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3-Tier Pricing Section */}
      <section id="pricing" className="scroll-mt-20 border-t border-ink-200/70 bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <Badge tone="brand">{t('landing.pricing.badge')}</Badge>
            <h2 className="mt-3 font-display text-2xl font-bold tracking-tight text-ink-950 sm:text-4xl">
              {t('landing.pricing.title')}
            </h2>
            <p className="mt-3 text-base text-ink-500">{t('landing.pricing.sub')}</p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-3 lg:items-stretch">
            {tiers.map((tier) => (
              <div
                key={tier.id}
                className={cn(
                  'flex flex-col rounded-3xl p-6 transition sm:p-7',
                  tier.highlighted
                    ? 'bg-white shadow-glow ring-2 ring-brand-600'
                    : 'bg-ink-50/60 ring-1 ring-inset ring-ink-200/80',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-bold text-ink-900">{tier.name}</h3>
                  <Badge tone={tier.badgeTone}>{tier.badge}</Badge>
                </div>

                <div className="mt-4 flex items-baseline gap-1">
                  <span className="font-display text-4xl font-bold tracking-tight text-ink-950">{tier.price}</span>
                  <span className="text-sm font-medium text-ink-500">{t('landing.pricing.perMonth')}</span>
                </div>

                <p className="mt-3 text-sm leading-relaxed text-ink-500">{tier.desc}</p>

                <ul className="mt-6 flex-1 space-y-3 border-t border-ink-200/70 pt-6">
                  {tier.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5 text-sm text-ink-700">
                      <span
                        className={cn(
                          'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
                          tier.active ? 'bg-brand-50 text-brand-600' : 'bg-ink-200/70 text-ink-600',
                        )}
                      >
                        <Check className="h-3 w-3" />
                      </span>
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-8">
                  {tier.active ? (
                    <Button
                      size="lg"
                      variant="primary"
                      loading={signingIn}
                      onClick={handleGoogleStart}
                      className="w-full"
                    >
                      {!signingIn && (
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white">
                          <GoogleMark />
                        </span>
                      )}
                      {tier.ctaLabel}
                    </Button>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="inline-flex h-12 w-full cursor-not-allowed items-center justify-center gap-2 rounded-2xl bg-ink-200/70 px-5 text-sm font-semibold text-ink-500 ring-1 ring-inset ring-ink-300/60"
                    >
                      <Lock className="h-4 w-4 text-ink-400" />
                      <span>{tier.ctaLabel}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Minimalist Footer */}
      <footer className="border-t border-ink-200/80 bg-ink-50 py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 px-4 sm:flex-row sm:px-6">
          <div className="flex flex-col items-center gap-2 sm:items-start">
            <div className="flex items-center gap-2">
              <img src="/favicon.svg" alt="DevBrief" className="h-7 w-7 rounded-lg" />
              <span className="font-display text-base font-bold text-ink-900">DevBrief</span>
            </div>
            <p className="text-center text-xs text-ink-500 sm:text-start">{t('landing.footer.tagline')}</p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-medium text-ink-600">
            {navLinks.map((link) => (
              <a key={link.href} href={link.href} className="hover:text-ink-900">
                {link.label}
              </a>
            ))}
            <button type="button" onClick={handleOpenDemo} className="hover:text-brand-600">
              {t('landing.nav.tryDemo')}
            </button>
            <Link to="/signin" className="font-semibold text-brand-600 hover:text-brand-700">
              {t('landing.nav.signIn')}
            </Link>
            <button
              type="button"
              onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
              className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-ink-700 ring-1 ring-ink-200 hover:bg-ink-100"
            >
              <Languages className="h-3 w-3 text-ink-500" />
              <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
            </button>
          </div>
        </div>
        <div className="mx-auto mt-6 max-w-6xl border-t border-ink-200/60 px-4 pt-5 text-center text-xs text-ink-400 sm:px-6">
          {t('landing.footer.rights', { year: CURRENT_YEAR })}
        </div>
      </footer>
    </div>
  );
}
