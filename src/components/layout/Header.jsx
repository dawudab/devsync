import { NavLink, useNavigate } from 'react-router-dom';
import { Newspaper, Map as MapIcon, ClipboardList, Activity, Settings, Languages, Sparkles, X } from 'lucide-react';
import { backend } from '@/lib/data';
import { useAuth } from '@/context/AuthContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useLanguage } from '@/context/LanguageContext';
import { useTickets } from '@/hooks/useWorkspaceData';
import { useWorkspacePresence, PresenceBadge } from '@/hooks/usePresence';
import { roleMeta } from '@/lib/constants';
import { Badge } from '@/components/ui/Badge';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { cn } from '@/lib/utils';

export function Header() {
  const { user, isSandbox, exitSandbox } = useAuth();
  const { role, isDeveloper } = useWorkspace();
  const { t, lang, setLang } = useLanguage();
  const { tickets } = useTickets();
  const { presenceByUid } = useWorkspacePresence();
  const navigate = useNavigate();
  const meta = roleMeta(role);
  const myPresence = user?.uid ? presenceByUid[user.uid] : null;
  const openTickets = tickets.filter((tk) => tk.status !== 'completed').length;

  const navItems = [
    { to: '/', label: t('nav.feed'), icon: Newspaper, end: true },
    { to: '/roadmap', label: t('nav.roadmap'), icon: MapIcon },
    { to: '/requests', label: t('nav.requests'), icon: ClipboardList, badge: openTickets },
    ...(isDeveloper ? [{ to: '/activity', label: t('nav.webhooks'), icon: Activity }] : []),
    { to: '/settings', label: t('nav.settings'), icon: Settings },
  ];

  const handleCreateFreeAccount = () => {
    exitSandbox();
    navigate('/signin');
  };

  const handleExitSandbox = () => {
    exitSandbox();
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-30 border-b border-ink-200/70 bg-white/90 pt-[env(safe-area-inset-top)] backdrop-blur-lg">
      {isSandbox ? (
        <div className="bg-gradient-to-r from-brand-700 via-brand-600 to-ink-900 px-3 py-2 text-white">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-medium">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              <span className="font-semibold">{t('sandbox.banner')}</span>
              <span className="hidden text-white/75 sm:inline">· {t('sandbox.sub')}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCreateFreeAccount}
                className="rounded-full bg-white px-3 py-1 text-[11px] font-bold text-brand-700 shadow-sm transition hover:bg-brand-50"
              >
                {t('sandbox.cta')}
              </button>
              <button
                type="button"
                onClick={handleExitSandbox}
                aria-label={t('sandbox.exit')}
                className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium text-white/90 hover:bg-white/25"
              >
                <X className="h-3 w-3" />
                <span className="hidden sm:inline">{t('sandbox.exit')}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        backend.mode === 'demo' && (
          <div className="bg-ink-900 px-4 py-1 text-center text-[11px] font-medium text-white/80">
            {t('demo.banner')}
          </div>
        )
      )}

      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
        <WorkspaceSwitcher />

        <nav className="hidden items-center gap-1 md:flex" aria-label="Desktop primary">
          {navItems.map(({ to, label, icon: Icon, end, badge }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                  isActive ? 'bg-brand-50 text-brand-700' : 'text-ink-600 hover:bg-ink-100/70 hover:text-ink-900',
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
              {badge > 0 && (
                <span className="ms-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                  {badge}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
            aria-label={t('settings.language')}
            title={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
            className="inline-flex h-8 items-center gap-1 rounded-full bg-ink-100 px-2.5 text-xs font-semibold text-ink-700 transition hover:bg-ink-200"
          >
            <Languages className="h-3.5 w-3.5 shrink-0 text-ink-500" />
            <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
          </button>
          {user && <PresenceBadge presence={myPresence} showLastSeen={false} className="hidden sm:inline-flex" />}
          {role && (
            <Badge tone={meta.tone} className="shrink-0">
              {t(`role.${role}`)}
            </Badge>
          )}
        </div>
      </div>
    </header>
  );
}
