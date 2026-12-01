import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { backend, enterSandboxMode, exitSandboxMode, isSandboxMode, subscribeSandboxMode } from '@/lib/data';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [sandbox, setSandbox] = useState(() => isSandboxMode());
  const [user, setUser] = useState(undefined);
  const [account, setAccount] = useState(null);

  useEffect(() => subscribeSandboxMode(setSandbox), []);

  useEffect(() => {
    let settled = false;
    setUser(undefined);
    const timer = setTimeout(() => {
      if (!settled) setUser((prev) => (prev === undefined ? null : prev));
    }, 4500);
    const unsub = backend.onAuthChange((u) => {
      settled = true;
      clearTimeout(timer);
      setUser(u);
      if (u && !u.isSuperAdmin) {
        backend.ensureUserAccount?.(u);
      }
    });
    return () => {
      clearTimeout(timer);
      unsub?.();
    };
  }, [sandbox]);

  useEffect(() => {
    if (!user || user.isSuperAdmin) {
      setAccount(null);
      return;
    }
    const unsub = backend.subscribeUserAccount?.(user.uid, (acc) => {
      setAccount(acc);
    });
    return () => unsub?.();
  }, [user, sandbox]);

  const updateUserProfile = useCallback(
    async (profile, workspaceIds = []) => {
      if (!user) return;
      const updated = await backend.updateUserProfile(user, profile, workspaceIds);
      if (updated) setUser((prev) => (prev ? { ...prev, ...updated } : prev));
    },
    [user],
  );

  const handleSignOut = useCallback(async () => {
    if (isSandboxMode()) {
      exitSandboxMode();
      return;
    }
    await backend.signOut();
  }, []);

  const value = useMemo(
    () => ({
      user: user ?? null,
      account,
      isSuperAdmin: Boolean(user?.isSuperAdmin),
      isSuspended: account?.status === 'suspended',
      isSandbox: sandbox,
      loading: user === undefined || (Boolean(user && !user.isSuperAdmin) && account === null),
      signInWithGoogle: () => backend.signInWithGoogle(),
      signInAsGuest: (name) => backend.signInAsGuest(name),
      adminLogin: (creds) => backend.adminLogin(creds),
      signOut: handleSignOut,
      enterSandbox: enterSandboxMode,
      exitSandbox: exitSandboxMode,
      updateUserProfile,
    }),
    [user, account, sandbox, handleSignOut, updateUserProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
