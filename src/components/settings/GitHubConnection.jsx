import { useEffect, useRef, useState } from 'react';
import { Github } from '@/components/ui/GithubIcon';
import { Lock, Globe, CheckCircle2, ShieldCheck, Eye, GitPullRequest, Unplug, RefreshCw, ExternalLink } from 'lucide-react';
import { backend } from '@/lib/data';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { cn, formatDateTime } from '@/lib/utils';

const PERMISSIONS = [
  { icon: Eye, text: 'Read-only access to code & commit history' },
  { icon: GitPullRequest, text: 'Read pull requests to explain merged work' },
  { icon: ShieldCheck, text: 'No write access — DevBrief can never change your code' },
];

function RepoPicker({ repos, selectedId, onSelect, busyId, disabled }) {
  if (!repos.length) {
    return (
      <p className="rounded-2xl bg-ink-50 p-4 text-center text-xs text-ink-500 ring-1 ring-inset ring-ink-200">
        All repositories in this GitHub installation are already locked to other businesses. Grant access to another repository on GitHub and click Refresh.
      </p>
    );
  }
  return (
    <ul className="space-y-2">
      {repos.map((r) => (
        <li key={r.id}>
          <button
            onClick={() => onSelect(r.id)}
            disabled={disabled || busyId != null}
            className={cn(
              'flex w-full items-center gap-3 rounded-2xl p-3 text-start ring-1 ring-inset transition',
              r.id === selectedId ? 'bg-brand-50 ring-brand-300' : 'bg-white ring-ink-200 hover:bg-ink-50',
              disabled && 'cursor-not-allowed opacity-70',
            )}
          >
            {r.private ? <Lock className="h-4 w-4 text-ink-400" /> : <Globe className="h-4 w-4 text-ink-400" />}
            <span className="min-w-0 flex-1 truncate font-mono text-sm text-ink-800">{r.fullName}</span>
            <Badge tone={r.private ? 'ink' : 'sky'}>{r.private ? 'Private' : 'Public'}</Badge>
            {busyId === r.id ? <RefreshCw className="h-4 w-4 animate-spin text-brand-600" /> : r.id === selectedId && <CheckCircle2 className="h-5 w-5 text-brand-600" />}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function GitHubConnection() {
  const { workspaceId, workspace, isDeveloper, isLeadDev } = useWorkspace();
  const toast = useToast();
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [busyRepo, setBusyRepo] = useState(null);
  const [changing, setChanging] = useState(false);
  const autoSyncedRef = useRef(null);
  const gh = workspace?.github;

  // Only Lead Dev can connect, select, switch, or disconnect the master repository.
  const canManage = isLeadDev;

  // Auto-discover existing GitHub App installation if workspace has no github record yet (Lead Dev only)
  useEffect(() => {
    if (!workspaceId || !canManage || backend.mode !== 'firebase') return;
    if (gh && gh.status !== 'removed') return;
    if (autoSyncedRef.current === workspaceId) return;
    autoSyncedRef.current = workspaceId;
    backend.syncGithubInstallation?.(workspaceId).catch(() => {});
  }, [workspaceId, gh, canManage]);

  // Owner, Team Member, and Investor see zero GitHub controls.
  if (!isDeveloper) return null;

  const connect = async () => {
    if (!canManage) return;
    setConnecting(true);
    try {
      const { redirected } = await backend.startGithubInstall(workspaceId);
      if (!redirected) toast.success('DevBrief GitHub App installed');
    } catch (e) {
      toast.error(e);
    } finally {
      setConnecting(false);
    }
  };

  const syncInstallation = async () => {
    if (!canManage) return;
    setSyncing(true);
    try {
      const res = await backend.syncGithubInstallation(workspaceId);
      if (res?.linked) {
        toast.success(
          res.imported > 0
            ? `Synced GitHub (${res.imported} recent commits imported into feed)`
            : 'GitHub installation synced',
        );
      } else {
        toast.error(res?.reason || 'No GitHub App installation found yet — click Install GitHub App first.');
      }
    } catch (e) {
      toast.error(e);
    } finally {
      setSyncing(false);
    }
  };

  const select = async (repoId) => {
    if (!canManage) return;
    const currentRepo = gh?.selectedRepo;
    const targetRepo = (gh?.repos || []).find((r) => String(r.id) === String(repoId));
    const isSwitching = Boolean(currentRepo?.id) && String(currentRepo.id) !== String(repoId);
    if (isSwitching) {
      const confirmed = window.confirm(
        `Switch master repository from "${currentRepo.fullName}" to "${targetRepo?.fullName || repoId}"?\n\nWarning: Switching the master repository will permanently clear all existing feed posts and webhook logs from the previous repository before importing the new repository.`,
      );
      if (!confirmed) return;
    }
    setBusyRepo(repoId);
    try {
      const res = await backend.selectRepository(workspaceId, repoId);
      setChanging(false);
      toast.success(
        res?.wiped
          ? `Switched master repository · cleared previous feed and imported ${res.imported || 0} recent commits`
          : res?.imported > 0
            ? `Repository connected · imported ${res.imported} recent commits`
            : 'Repository connected',
      );
    } catch (e) {
      toast.error(e);
    } finally {
      setBusyRepo(null);
    }
  };

  const disconnect = async () => {
    if (!canManage) return;
    const repoName = gh?.selectedRepo?.fullName || 'this repository';
    const confirmed = window.confirm(
      `Disconnect "${repoName}" from this workspace?\n\nWarning: Disconnecting the master repository will permanently wipe all existing feed posts and webhook logs for this repository.`,
    );
    if (!confirmed) return;
    try {
      await backend.disconnectGithub(workspaceId);
      toast.success('Master repository disconnected and previous feed posts cleared');
    } catch (e) {
      toast.error(e);
    }
  };

  if (!gh || gh.status === 'removed') {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-ink-900 text-white">
            <Github className="h-6 w-6" />
          </span>
          <div>
            <h3 className="font-semibold text-ink-900">Connect your master repository</h3>
            <p className="text-sm text-ink-500">
              {canManage
                ? 'Install the DevBrief GitHub App and lock 1 public or private repository to this workspace.'
                : 'No master repository is connected yet. Only a Lead Developer can connect GitHub.'}
            </p>
          </div>
        </div>
        <ul className="space-y-2 rounded-2xl bg-ink-50 p-3">
          {PERMISSIONS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-2.5 text-sm text-ink-700">
              <Icon className="h-4 w-4 shrink-0 text-emerald-600" /> {text}
            </li>
          ))}
        </ul>
        {canManage ? (
          <div className="space-y-2">
            <Button variant="dark" size="lg" icon={Github} loading={connecting} onClick={connect} className="w-full">
              Install GitHub App
            </Button>
            {backend.mode === 'firebase' && (
              <Button variant="secondary" size="sm" icon={RefreshCw} loading={syncing} onClick={syncInstallation} className="w-full">
                Already installed on GitHub? Sync installation
              </Button>
            )}
          </div>
        ) : (
          <p className="rounded-xl bg-ink-50 px-3 py-2 text-center text-xs font-medium text-ink-500 ring-1 ring-inset ring-ink-200">
            Read-only view · Only a Lead Developer can connect or modify the master repository.
          </p>
        )}
      </div>
    );
  }

  if (gh.status === 'pending_selection' || (changing && canManage) || !gh.selectedRepo) {
    return (
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-semibold text-ink-900">Choose the master repository</h3>
            <p className="text-sm text-ink-500">
              The app is installed on <span className="font-medium text-ink-700">{gh.account?.login}</span>. Pick the single repository this workspace will follow (public or private).
            </p>
          </div>
          {backend.mode === 'firebase' && canManage && (
            <Button variant="ghost" size="sm" icon={RefreshCw} loading={syncing} onClick={syncInstallation}>
              Refresh
            </Button>
          )}
        </div>
        {changing && gh.selectedRepo && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-inset ring-amber-200">
            Switching the master repository will clear all existing feed posts from <span className="font-mono font-semibold">{gh.selectedRepo.fullName}</span> before importing the newly selected repository.
          </p>
        )}
        <RepoPicker repos={gh.repos || []} selectedId={gh.selectedRepo?.id} onSelect={select} busyId={busyRepo} disabled={!canManage} />
        {!canManage && (
          <p className="text-center text-xs text-ink-500">Waiting for a Lead Developer to select the master repository.</p>
        )}
        <div className="flex flex-wrap gap-2">
          {changing && (
            <Button variant="ghost" size="sm" onClick={() => setChanging(false)}>
              Cancel
            </Button>
          )}
          {canManage && (
            <Button variant="secondary" size="sm" icon={Github} loading={connecting} onClick={connect}>
              Grant repo access on GitHub
            </Button>
          )}
          {canManage && (
            <Button variant="danger" size="sm" icon={Unplug} onClick={disconnect} className="ms-auto">
              Disconnect
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-2xl bg-emerald-50/70 p-3 ring-1 ring-inset ring-emerald-100">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-ink-900 ring-1 ring-ink-200">
          <Github className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-mono text-sm font-semibold text-ink-900">{gh.selectedRepo.fullName}</p>
          <p className="text-xs text-emerald-700">
            Master repository locked (1 repo = 1 workspace) {gh.connectedAt ? `· ${formatDateTime(gh.connectedAt)}` : ''}
          </p>
        </div>
        <Badge tone={gh.status === 'suspended' ? 'amber' : 'emerald'} dot>
          {gh.status === 'suspended' ? 'Suspended' : 'Live'}
        </Badge>
      </div>

      <dl className="grid grid-cols-2 gap-2 font-mono text-[11.5px]">
        {[
          ['master_repo_id', workspace?.masterRepoId ?? gh.selectedRepo.id],
          ['account', gh.account?.login],
          ['default_branch', gh.selectedRepo.defaultBranch],
          ['visibility', gh.selectedRepo.private ? 'private' : 'public'],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-ink-50 px-3 py-2">
            <dt className="text-ink-400">{k}</dt>
            <dd className="truncate text-ink-800">{String(v ?? '—')}</dd>
          </div>
        ))}
      </dl>

      {!canManage && (
        <p className="rounded-xl bg-ink-50 px-3 py-2 text-xs text-ink-500 ring-1 ring-inset ring-ink-200">
          Read-only status · Only a Lead Developer can switch or disconnect the master repository.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {backend.mode === 'firebase' && canManage && (
          <Button variant="secondary" size="sm" icon={RefreshCw} loading={syncing} onClick={syncInstallation}>
            Sync commits
          </Button>
        )}
        {canManage && (gh.repos?.length > 1 || backend.mode === 'firebase') && (
          <Button
            variant="secondary"
            size="sm"
            icon={RefreshCw}
            onClick={() => {
              setChanging(true);
              if (backend.mode === 'firebase') syncInstallation();
            }}
          >
            Switch master repo
          </Button>
        )}
        {gh.selectedRepo.htmlUrl && (
          <a href={gh.selectedRepo.htmlUrl} target="_blank" rel="noreferrer">
            <Button variant="ghost" size="sm" icon={ExternalLink}>
              Open on GitHub
            </Button>
          </a>
        )}
        {canManage && (
          <Button variant="danger" size="sm" icon={Unplug} onClick={disconnect} className="ms-auto">
            Disconnect
          </Button>
        )}
      </div>
    </div>
  );
}
