import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Ban, LogOut, Languages } from 'lucide-react';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { WorkspaceProvider, useWorkspace } from '@/context/WorkspaceContext';
import { ToastProvider } from '@/context/ToastContext';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/Button';
import { FullScreenLoader } from '@/components/ui/Feedback';
import { LandingPage } from '@/pages/LandingPage';
import { SignInPage } from '@/pages/SignInPage';
import { AdminPage } from '@/pages/AdminPage';
import { OnboardingPage } from '@/pages/OnboardingPage';
import { FeedPage } from '@/pages/FeedPage';
import { RoadmapPage } from '@/pages/RoadmapPage';
import { RequestsPage } from '@/pages/RequestsPage';
import { ActivityPage } from '@/pages/ActivityPage';
import { SettingsPage } from '@/pages/SettingsPage';

function DemoSandboxLauncher() {
  const { enterSandbox } = useAuth();
  useEffect(() => {
    enterSandbox('owner');
  }, [enterSandbox]);
  return <Navigate to="/" replace />;
}

function SuspendedAccountScreen() {
  const { user, signOut } = useAuth();
  const { t, lang, setLang } = useLanguage();

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-ink-50 px-5 py-12">
      <div className="w-full max-w-md rounded-3xl bg-white p-7 text-center shadow-elevated ring-1 ring-ink-200/80">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
            className="inline-flex h-8 items-center gap-1 rounded-full bg-ink-100 px-2.5 text-xs font-semibold text-ink-700 hover:bg-ink-200"
          >
            <Languages className="h-3.5 w-3.5 text-ink-500" />
            <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
          </button>
        </div>

        <span className="mx-auto mt-2 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 ring-1 ring-rose-200">
          <Ban className="h-7 w-7" />
        </span>

        <h1 className="mt-4 font-display text-2xl font-bold text-ink-950">{t('suspended.title')}</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-600">{t('suspended.desc')}</p>
        <p className="mt-2 text-xs text-ink-400">{t('suspended.hint')}</p>

        {user?.email && (
          <p className="mt-4 rounded-xl bg-ink-50 px-3 py-2 font-mono text-xs text-ink-600 ring-1 ring-inset ring-ink-200">
            {user.email}
          </p>
        )}

        <Button
          size="lg"
          variant="dark"
          icon={LogOut}
          onClick={signOut}
          className="mt-6 w-full"
        >
          {t('suspended.signOut')}
        </Button>
      </div>
    </div>
  );
}

function AppRoutes() {
  const { user, isSuperAdmin, isSuspended, loading: authLoading } = useAuth();
  const { workspaces, workspace, loading } = useWorkspace();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const inviteParam = params.get('invite') || params.get('code');

  if (authLoading) return <FullScreenLoader />;

  // 1. Unauthenticated visitors: Public Landing Page at /, Sign-In at /signin, Full Sandbox at /demo
  if (!user) {
    if (inviteParam && location.pathname !== '/signin') {
      return <Navigate to={`/signin?invite=${encodeURIComponent(inviteParam)}`} replace />;
    }
    return (
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/signin" element={<SignInPage />} />
        <Route path="/demo" element={<DemoSandboxLauncher />} />
        <Route path="/admin" element={<Navigate to="/signin?admin=1" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  }

  // 2. Super Admin session: strictly routed to /admin
  if (isSuperAdmin) {
    return (
      <Routes>
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    );
  }

  // 3. Suspended account: immediately block workspace access
  if (isSuspended) {
    return <SuspendedAccountScreen />;
  }

  // 4. Authenticated active user: bypass Landing Page & Sign-In Page and open workspace
  if (location.pathname === '/demo') {
    return <Navigate to="/" replace />;
  }
  if (workspaces === null) return <FullScreenLoader label="Loading your workspaces…" />;
  if (workspaces.length === 0) return <OnboardingPage />;
  if ((inviteParam && location.pathname !== '/onboarding') || location.pathname === '/join') {
    const target = inviteParam ? `/onboarding?invite=${encodeURIComponent(inviteParam)}` : '/onboarding';
    return <Navigate to={target} replace />;
  }
  if (loading) return <FullScreenLoader label="Opening workspace…" />;
  if (!workspace) return <FullScreenLoader label="You no longer have access to this workspace." />;

  return (
    <Routes>
      <Route path="/onboarding" element={<OnboardingPage />} />
      <Route element={<AppShell />}>
        <Route index element={<FeedPage />} />
        <Route path="roadmap" element={<RoadmapPage />} />
        <Route path="requests" element={<RequestsPage />} />
        <Route path="activity" element={<ActivityPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <LanguageProvider>
        <ToastProvider>
          <AuthProvider>
            <WorkspaceProvider>
              <AppRoutes />
            </WorkspaceProvider>
          </AuthProvider>
        </ToastProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}
