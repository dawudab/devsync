import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Lock,
  MessageCircle,
  ClipboardList,
  Sparkles,
  UserRound,
  KeyRound,
  Languages,
  ArrowLeft,
  ShieldAlert,
  Eye,
  EyeOff,
} from 'lucide-react';
import { isFirebaseConfigured } from '@/config/firebase';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { isAuthPopupDismissed } from '@/lib/utils';

const FEATURES = [
  { icon: Sparkles, key: 'signin.f1' },
  { icon: MessageCircle, key: 'signin.f2' },
  { icon: ClipboardList, key: 'signin.f3' },
];

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.96 10.96 0 0 0 12 1 11 11 0 0 0 2.18 7.06L5.84 9.9C6.71 7.3 9.14 5.38 12 5.38z" />
    </svg>
  );
}

export function SignInPage() {
  const { signInWithGoogle, signInAsGuest, adminLogin } = useAuth();
  const { t, lang, setLang } = useLanguage();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const inviteCode = (params.get('invite') || params.get('code') || '').toUpperCase();

  const [busy, setBusy] = useState(null);
  const [guestName, setGuestName] = useState('');

  useEffect(() => {
    const onPageShow = (e) => {
      if (e.persisted) setBusy(null);
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  // Super Admin login modal state (zero hardcoded credentials in frontend)
  const [adminOpen, setAdminOpen] = useState(() => params.get('admin') === '1');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);

  const closeAdminModal = () => {
    setAdminOpen(false);
    setAdminPassword('');
    if (params.get('admin')) {
      const next = new URLSearchParams(params);
      next.delete('admin');
      setParams(next, { replace: true });
    }
  };

  const run = (key, fn) => async () => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      if (isAuthPopupDismissed(e)) {
        setBusy(null);
        return;
      }
      toast.error(e);
      setBusy(null);
    }
  };

  const submitAdminLogin = async (e) => {
    e.preventDefault();
    if (!adminUsername.trim() || !adminPassword || busy === 'admin') return;
    setBusy('admin');
    try {
      await adminLogin({ username: adminUsername.trim(), password: adminPassword });
      setAdminPassword('');
      setAdminOpen(false);
      navigate('/admin', { replace: true });
    } catch (err) {
      toast.error(err);
      setBusy(null);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-gradient-to-b from-brand-600 via-brand-700 to-ink-950 px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-[calc(env(safe-area-inset-top)+1.5rem)] text-white md:justify-center md:py-12">
      <div className="mx-auto mb-4 flex w-full max-w-sm items-center justify-between md:max-w-md">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-white/85 ring-1 ring-inset ring-white/15 transition hover:bg-white/20 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
          <span>{t('landing.backHome')}</span>
        </Link>
        <button
          type="button"
          onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
          className="inline-flex h-8 items-center gap-1 rounded-full bg-white/15 px-3 text-xs font-semibold text-white ring-1 ring-inset ring-white/20 transition hover:bg-white/25"
        >
          <Languages className="h-3.5 w-3.5" />
          <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
        </button>
      </div>

      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col md:max-w-md md:flex-initial md:rounded-3xl md:bg-white/10 md:p-8 md:shadow-2xl md:ring-1 md:ring-white/15 md:backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <img src="/favicon.svg" alt="" className="h-10 w-10 rounded-xl ring-2 ring-white/20" />
          <span className="font-display text-xl font-bold tracking-tight">DevBrief</span>
        </div>

        <h1 className="mt-8 font-display text-[2rem] font-bold leading-tight tracking-tight">{t('signin.headline')}</h1>
        <p className="mt-3 text-white/75">{t('signin.sub')}</p>

        {inviteCode && (
          <div className="mt-6 flex items-center gap-3 rounded-2xl bg-white/15 p-3.5 ring-1 ring-inset ring-white/25">
            <KeyRound className="h-5 w-5 shrink-0 text-amber-300" />
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-white/80">{t('signin.inviteTitle')}</p>
              <p className="text-sm text-white">
                {t('signin.inviteSub')} <code className="font-mono font-bold">{inviteCode}</code>
              </p>
            </div>
          </div>
        )}

        <ul className="mt-8 space-y-3">
          {FEATURES.map(({ icon: Icon, key }) => (
            <li key={key} className="flex items-center gap-3 text-sm text-white/90">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10">
                <Icon className="h-4 w-4" />
              </span>
              {t(key)}
            </li>
          ))}
        </ul>

        <div className="mt-auto space-y-3 pt-10">
          <Button
            size="lg"
            variant="secondary"
            className="w-full !text-ink-900"
            loading={busy === 'google'}
            onClick={run('google', signInWithGoogle)}
          >
            {busy !== 'google' && <GoogleIcon />} {t('signin.google')}
          </Button>
          <div className="flex gap-2">
            <input
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder={t('signin.namePlaceholder')}
              className="h-12 min-w-0 flex-1 rounded-2xl bg-white/10 px-4 text-sm text-white ring-1 ring-inset ring-white/20 placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/60"
            />
            <Button
              size="lg"
              variant="ghost"
              icon={UserRound}
              className="!text-white ring-1 ring-inset ring-white/20 hover:!bg-white/10"
              loading={busy === 'guest'}
              onClick={run('guest', () => signInAsGuest(guestName.trim() || 'Guest'))}
            >
              {t('signin.guest')}
            </Button>
          </div>
          <p className="flex items-center justify-center gap-1.5 pt-2 text-xs text-white/50">
            <Lock className="h-3 w-3" /> {t('signin.privacy')}
          </p>
        </div>
      </div>

      {/* Subtle, low-profile Admin entry link at the very bottom */}
      <div className="mt-6 text-center">
        <button
          type="button"
          onClick={() => setAdminOpen(true)}
          className="text-[11px] font-medium text-white/35 transition hover:text-white/70 focus:outline-none"
        >
          {t('admin.entryLink')}
        </button>
      </div>

      {/* Super Admin Sign-In Sheet/Modal */}
      <Sheet
        open={adminOpen}
        onClose={closeAdminModal}
        title={t('admin.modalTitle')}
        subtitle={t('admin.modalSub')}
        footer={
          <Button
            type="submit"
            form="super-admin-login-form"
            size="lg"
            variant="dark"
            icon={ShieldAlert}
            className="w-full"
            loading={busy === 'admin'}
            disabled={!adminUsername.trim() || !adminPassword}
          >
            {t('admin.signInBtn')}
          </Button>
        }
      >
        <form id="super-admin-login-form" onSubmit={submitAdminLogin} className="space-y-4">
          {!isFirebaseConfigured && (
            <div className="rounded-2xl bg-amber-50 p-3 text-xs text-amber-800 ring-1 ring-inset ring-amber-200">
              {t('admin.localHint')}
            </div>
          )}

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-600">
              {t('admin.username')}
            </span>
            <input
              autoFocus
              required
              autoComplete="username"
              value={adminUsername}
              onChange={(e) => setAdminUsername(e.target.value)}
              placeholder={t('admin.usernamePlaceholder')}
              className="h-12 w-full rounded-xl border-0 bg-ink-50 px-4 text-sm text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-600">
              {t('admin.password')}
            </span>
            <div className="relative">
              <input
                required
                type={showAdminPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder={t('admin.passwordPlaceholder')}
                className="h-12 w-full rounded-xl border-0 bg-ink-50 pe-11 ps-4 text-sm text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
              <button
                type="button"
                onClick={() => setShowAdminPassword((v) => !v)}
                aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 end-0 flex items-center px-3.5 text-ink-400 hover:text-ink-700"
              >
                {showAdminPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>
        </form>
      </Sheet>
    </div>
  );
}
