import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Laptop,
  Monitor,
  RefreshCw,
  Terminal,
  X,
} from 'lucide-react';
import { DesktopOs } from '../hooks/usePWAInstall';
import {
  fetchLatestGitHubInstallers,
  formatBytesCompact,
  GitHubReleaseSummary,
  loadSavedGitHubRepo,
  normalizeGitHubRepoInput,
  saveGitHubRepo,
} from '../lib/githubReleases';

interface InstallAppModalProps {
  open: boolean;
  onClose: () => void;
  os: DesktopOs;
  isInstallable: boolean;
  isEmbedded: boolean;
  onPromptNativeInstall: () => Promise<boolean>;
  onNotify: (message: string, kind?: 'ok' | 'err') => void;
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({
  open,
  onClose,
  os,
  isInstallable,
  isEmbedded,
  onPromptNativeInstall,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'github' | 'pwa'>('github');
  const [savedRepo, setSavedRepo] = useState<string>(() => loadSavedGitHubRepo());
  const [repoInput, setRepoInput] = useState<string>(() => loadSavedGitHubRepo());
  const [validationError, setValidationError] = useState<string | null>(null);
  const [editingRepo, setEditingRepo] = useState<boolean>(() => !loadSavedGitHubRepo());

  const [releaseState, setReleaseState] = useState<{
    status: 'idle' | 'loading' | 'ready' | 'error';
    data: GitHubReleaseSummary | null;
    error: string | null;
  }>({ status: 'idle', data: null, error: null });

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadReleaseForRepo = useCallback(async (repo: string, signal?: AbortSignal) => {
    setReleaseState({ status: 'loading', data: null, error: null });
    try {
      const summary = await fetchLatestGitHubInstallers(repo, signal);
      if (signal?.aborted) return;
      setReleaseState({ status: 'ready', data: summary, error: null });
    } catch (err) {
      if (signal?.aborted) return;
      const message = err instanceof Error ? err.message : 'Unable to fetch GitHub releases.';
      setReleaseState({ status: 'error', data: null, error: message });
    }
  }, []);

  useEffect(() => {
    if (!open || !savedRepo) return;
    const controller = new AbortController();
    void loadReleaseForRepo(savedRepo, controller.signal);
    return () => controller.abort();
  }, [open, savedRepo, loadReleaseForRepo]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const copyText = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      onNotify(`Copied ${label} to clipboard.`);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      onNotify('Clipboard access blocked. Copy the value manually.', 'err');
    }
  };

  const handleInstallPwaClick = async () => {
    const ok = await onPromptNativeInstall();
    if (ok) {
      onNotify('Fruz Prepress Studio installed as a standalone desktop app.');
      onClose();
    }
  };

  const handleConnectRepo = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeGitHubRepoInput(repoInput);
    if (!normalized) {
      setValidationError('Enter a valid GitHub repository such as owner/repo or a full GitHub URL.');
      return;
    }
    setValidationError(null);
    saveGitHubRepo(normalized);
    setSavedRepo(normalized);
    setRepoInput(normalized);
    setEditingRepo(false);
    onNotify(`Connected GitHub repository ${normalized}.`);
  };

  const handleDisconnectRepo = () => {
    saveGitHubRepo('');
    setSavedRepo('');
    setRepoInput('');
    setValidationError(null);
    setEditingRepo(true);
    setReleaseState({ status: 'idle', data: null, error: null });
  };

  const formatReleaseDate = (iso: string): string => {
    if (!iso) return 'Recent build';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return 'Recent build';
    return dt.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const primaryIsMac = os === 'mac';
  const winAsset = releaseState.data?.windowsAsset ?? null;
  const macAsset = releaseState.data?.macAsset ?? null;

  const orderedPlatforms = primaryIsMac
    ? [
        {
          id: 'mac' as const,
          label: 'macOS Universal Installer (.dmg)',
          subtitle: 'Apple Silicon & Intel Macs',
          icon: <Laptop className="w-4 h-4 text-cyan-400 shrink-0" />,
          asset: macAsset,
          primary: true,
        },
        {
          id: 'win' as const,
          label: 'Windows Setup Installer (.exe)',
          subtitle: 'Windows 10 / 11 (x64 & ARM64)',
          icon: <Monitor className="w-4 h-4 text-slate-400 shrink-0" />,
          asset: winAsset,
          primary: false,
        },
      ]
    : [
        {
          id: 'win' as const,
          label: 'Windows Setup Installer (.exe)',
          subtitle: 'Windows 10 / 11 (x64 & ARM64)',
          icon: <Monitor className="w-4 h-4 text-cyan-400 shrink-0" />,
          asset: winAsset,
          primary: true,
        },
        {
          id: 'mac' as const,
          label: 'macOS Universal Installer (.dmg)',
          subtitle: 'Apple Silicon & Intel Macs',
          icon: <Laptop className="w-4 h-4 text-slate-400 shrink-0" />,
          asset: macAsset,
          primary: false,
        },
      ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-xl bg-[#131A26] border border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-800">
          <div className="min-w-0">
            <h2
              id="install-modal-title"
              className="text-base font-semibold text-slate-100 tracking-tight"
            >
              Windows &amp; Mac Installers
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Download native .exe and .dmg builds from GitHub Releases or install directly from your browser.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#192232] transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B0F17]">
            <button
              type="button"
              onClick={() => setActiveTab('github')}
              className={`inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-400 ${
                activeTab === 'github'
                  ? 'bg-[#192232] text-cyan-300 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>GitHub (.exe &amp; .dmg)</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pwa')}
              className={`inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-400 ${
                activeTab === 'pwa'
                  ? 'bg-[#192232] text-cyan-300 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Instant Web App</span>
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4 text-xs text-slate-300">
          {activeTab === 'github' ? (
            <>
              {/* GitHub Repository Connector */}
              {editingRepo || !savedRepo ? (
                <form onSubmit={handleConnectRepo} className="space-y-2">
                  <label
                    htmlFor="github-repo-input"
                    className="block text-xs font-medium text-slate-200"
                  >
                    Connect your GitHub repository
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="github-repo-input"
                      type="text"
                      value={repoInput}
                      onChange={(e) => {
                        setRepoInput(e.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      placeholder="owner/Prepress-Studio or https://github.com/owner/repo"
                      className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs font-mono text-slate-100 placeholder:text-slate-500"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-300"
                    >
                      Connect
                    </button>
                    {savedRepo && (
                      <button
                        type="button"
                        onClick={() => {
                          setRepoInput(savedRepo);
                          setValidationError(null);
                          setEditingRepo(false);
                        }}
                        className="px-3 py-2 rounded-lg bg-[#192232] hover:bg-slate-800 text-slate-300 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                  {validationError && (
                    <p className="text-xs text-red-400 flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{validationError}</span>
                    </p>
                  )}
                </form>
              ) : (
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-[#0B0F17]">
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-400">Connected GitHub repository</div>
                    <div className="text-xs font-mono text-slate-100 truncate mt-0.5">
                      {savedRepo}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void loadReleaseForRepo(savedRepo)}
                      disabled={releaseState.status === 'loading'}
                      aria-label="Refresh latest installers"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#192232] hover:bg-slate-800 text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          releaseState.status === 'loading' ? 'animate-spin' : ''
                        }`}
                      />
                      <span>Refresh</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRepoInput(savedRepo);
                        setEditingRepo(true);
                      }}
                      className="px-2.5 py-1.5 rounded-md bg-[#192232] hover:bg-slate-800 text-slate-300 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Change
                    </button>
                  </div>
                </div>
              )}

              {/* Empty / Loading / Error / Populated States */}
              {!savedRepo ? (
                <div className="rounded-lg bg-[#0B0F17] p-4 space-y-3">
                  <div className="text-xs font-semibold text-slate-100">
                    Automatic GitHub Cloud Builds Setup
                  </div>
                  <ol className="space-y-2 text-xs text-slate-400 list-decimal list-inside leading-relaxed">
                    <li>
                      Save or push this workspace to your GitHub repository&apos;s{' '}
                      <span className="font-mono text-slate-200">main</span> branch.
                    </li>
                    <li>
                      GitHub Actions automatically compiles the Windows Setup (
                      <span className="font-mono text-slate-200">.exe</span>) and macOS Universal (
                      <span className="font-mono text-slate-200">.dmg</span>) and publishes them to{' '}
                      <span className="text-slate-200">Releases</span> and{' '}
                      <span className="text-slate-200">Actions</span>.
                    </li>
                    <li>
                      Enter your repository name above to unlock one-click installer downloads inside this window.
                    </li>
                  </ol>
                  <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span>Or build locally with Node.js:</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void copyText('win-cmd', 'npm run dist:win', 'Windows build command')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#192232] hover:bg-slate-800 text-slate-200 font-mono transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {copiedKey === 'win-cmd' ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Terminal className="w-3 h-3 text-cyan-400" />
                        )}
                        <span>npm run dist:win</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyText('mac-cmd', 'npm run dist:mac', 'Mac build command')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#192232] hover:bg-slate-800 text-slate-200 font-mono transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {copiedKey === 'mac-cmd' ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Terminal className="w-3 h-3 text-cyan-400" />
                        )}
                        <span>npm run dist:mac</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : releaseState.status === 'loading' ? (
                <div className="rounded-lg bg-[#0B0F17] p-4 space-y-3" aria-busy="true">
                  <div className="h-4 w-48 rounded bg-[#192232] animate-pulse" />
                  <div className="h-12 w-full rounded-lg bg-[#192232] animate-pulse" />
                  <div className="h-12 w-full rounded-lg bg-[#192232] animate-pulse" />
                </div>
              ) : releaseState.status === 'error' ? (
                <div className="rounded-lg bg-[#0B0F17] p-4 space-y-3">
                  <div className="flex items-start gap-2.5 text-amber-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-semibold text-slate-100">
                        Installers not fetched automatically
                      </div>
                      <p className="text-slate-400 leading-relaxed">{releaseState.error}</p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <a
                        href={`https://github.com/${savedRepo}/releases`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold transition-colors whitespace-nowrap shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open Releases</span>
                      </a>
                      <a
                        href={`https://github.com/${savedRepo}/actions`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#192232] hover:bg-slate-800 text-slate-200 font-medium transition-colors whitespace-nowrap shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open Actions</span>
                      </a>
                    </div>
                    <button
                      type="button"
                      onClick={handleDisconnectRepo}
                      className="text-xs text-slate-400 hover:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Disconnect repo
                    </button>
                  </div>
                </div>
              ) : releaseState.status === 'ready' && releaseState.data ? (
                <div className="rounded-lg bg-[#0B0F17] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-100 truncate">
                      {releaseState.data.releaseName}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                      <span>{releaseState.data.tagName}</span>
                      <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                      <span>{formatReleaseDate(releaseState.data.publishedAt)}</span>
                    </div>
                  </div>

                  <div className="divide-y divide-slate-800/80">
                    {orderedPlatforms.map((plat) => (
                      <div
                        key={plat.id}
                        className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {plat.icon}
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-100 truncate">
                              {plat.label}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono tabular-nums truncate">
                              <span>{plat.subtitle}</span>
                              {plat.asset && (
                                <>
                                  <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                                  <span>{formatBytesCompact(plat.asset.sizeBytes)}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {plat.asset ? (
                          <a
                            href={plat.asset.downloadUrl}
                            rel="noopener noreferrer"
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                              plat.primary
                                ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                                : 'bg-[#192232] hover:bg-slate-800 text-slate-100'
                            }`}
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>{plat.id === 'win' ? 'Download .exe' : 'Download .dmg'}</span>
                          </a>
                        ) : (
                          <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                            Pending CI build
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-3">
                      <a
                        href={releaseState.data.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-cyan-400 hover:text-cyan-300 transition-colors whitespace-nowrap"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>View Release on GitHub</span>
                      </a>
                      <a
                        href={`https://github.com/${savedRepo}/actions`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Actions Builds</span>
                      </a>
                    </div>
                    <button
                      type="button"
                      onClick={handleDisconnectRepo}
                      className="text-slate-400 hover:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Disconnect
                    </button>
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <>
              {isInstallable ? (
                <div className="p-4 rounded-lg bg-[#0B0F17] space-y-3">
                  <div className="text-sm font-semibold text-slate-100">
                    One-Click Desktop App Ready
                  </div>
                  <p className="text-slate-400 leading-relaxed">
                    Install Fruz Prepress Studio directly onto your{' '}
                    {os === 'mac' ? 'Mac Applications & Dock' : 'Windows Start Menu & Desktop'} with offline caching.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleInstallPwaClick()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-4 h-4" />
                    <span>Install Desktop App Now</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {isEmbedded && (
                    <div className="p-3.5 rounded-lg bg-[#0B0F17] space-y-2">
                      <div className="font-semibold text-amber-300">
                        Open Standalone URL to Trigger Browser Installer
                      </div>
                      <p className="text-slate-400 leading-relaxed">
                        Embedded preview frames block OS app prompts. Open this URL directly in Chrome, Edge, or Safari to install immediately:
                      </p>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 truncate px-2.5 py-1.5 rounded bg-[#131A26] text-cyan-300 font-mono text-[11px]">
                          {appUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => void copyText('url', appUrl, 'app URL')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#192232] hover:bg-slate-800 text-slate-200 cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          {copiedKey === 'url' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>Copy URL</span>
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-lg bg-[#0B0F17] space-y-1.5">
                      <div className="flex items-center gap-2 font-semibold text-slate-100">
                        <Monitor className="w-4 h-4 text-cyan-400" />
                        <span>Windows 10 / 11</span>
                      </div>
                      <p className="text-slate-400 leading-relaxed">
                        In Chrome or Microsoft Edge, click the{' '}
                        <strong className="text-slate-200">Install</strong> icon in the address bar to add a Start Menu and Desktop shortcut.
                      </p>
                    </div>

                    <div className="p-3.5 rounded-lg bg-[#0B0F17] space-y-1.5">
                      <div className="flex items-center gap-2 font-semibold text-slate-100">
                        <Laptop className="w-4 h-4 text-cyan-400" />
                        <span>macOS (Apple Silicon &amp; Intel)</span>
                      </div>
                      <p className="text-slate-400 leading-relaxed">
                        In Safari, choose{' '}
                        <strong className="text-slate-200">File → Add to Dock</strong> to save a standalone Mac app.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
