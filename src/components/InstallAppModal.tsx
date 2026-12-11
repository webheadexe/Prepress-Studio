import React, { useState } from 'react';
import { Check, Copy, Download, Laptop, Monitor, Terminal, X } from 'lucide-react';
import { DesktopOs } from '../hooks/usePWAInstall';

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
  const [activeTab, setActiveTab] = useState<'app' | 'desktop'>('app');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!open) return null;

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const copyText = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      onNotify(`Copied ${label} to clipboard.`);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      onNotify('Clipboard access blocked. Copy the command manually.', 'err');
    }
  };

  const handleInstallClick = async () => {
    const ok = await onPromptNativeInstall();
    if (ok) {
      onNotify('ChromaPress Prepress installed as a standalone desktop app.');
      onClose();
    }
  };

  const downloadQuickScript = (platform: 'win' | 'mac') => {
    const isWin = platform === 'win';
    const content = isWin
      ? `@echo off
echo Building ChromaPress Prepress Windows Installer (.exe)...
call npm install
set ELECTRON_BUILD=true
call npm run build
call npx --yes electron-builder --config electron-builder.json --win
echo Installer created inside release\\ folder.
pause
`
      : `#!/usr/bin/env bash
set -euo pipefail
echo "Building ChromaPress Prepress macOS Installer (.dmg)..."
npm install
ELECTRON_BUILD=true npm run build
npx --yes electron-builder --config electron-builder.json --mac
echo "Installer created inside release/ directory."
`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = isWin ? 'build-windows-installer.bat' : 'build-mac-installer.command';
    a.click();
    URL.revokeObjectURL(url);
    onNotify(
      isWin
        ? 'Downloaded build-windows-installer.bat for Windows.'
        : 'Downloaded build-mac-installer.command for macOS.',
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-xl rounded-xl bg-[#131A26] border border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div>
            <h2 id="install-modal-title" className="text-base font-semibold text-slate-100">
              Install ChromaPress for Windows &amp; Mac
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Run offline as a standalone desktop app or build native .exe and .dmg packages.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#192232] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B0F17] border border-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab('app')}
              className={`inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'app'
                  ? 'bg-[#192232] text-cyan-300 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Instant App Install (Win &amp; Mac)</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('desktop')}
              className={`inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'desktop'
                  ? 'bg-[#192232] text-cyan-300 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>Native .exe &amp; .dmg Builders</span>
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4 text-xs text-slate-300">
          {activeTab === 'app' ? (
            <>
              {isInstallable ? (
                <div className="p-4 rounded-lg bg-[#0B0F17] border border-cyan-500/40 space-y-3">
                  <div className="text-sm font-semibold text-slate-100">
                    One-Click Desktop Installer Ready
                  </div>
                  <p className="text-slate-400 leading-relaxed">
                    Install ChromaPress directly onto your{' '}
                    {os === 'mac' ? 'Mac Applications & Dock' : 'Windows Start Menu & Desktop'} with offline service-worker caching.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleInstallClick()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" />
                    <span>Install Desktop App Now</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {isEmbedded && (
                    <div className="p-3 rounded-lg bg-[#0B0F17] border border-amber-500/40 text-amber-200 space-y-2">
                      <div className="font-semibold">Open Standalone URL to Trigger OS Installer</div>
                      <p className="text-slate-400 leading-relaxed">
                        Embedded preview frames block native OS app prompts. Open this URL directly in Chrome, Edge, or Safari to install with one click:
                      </p>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 truncate px-2.5 py-1.5 rounded bg-[#131A26] border border-slate-800 text-cyan-300 font-mono text-[11px]">
                          {appUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => void copyText('url', appUrl, 'app URL')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#192232] border border-slate-700 text-slate-200 hover:border-slate-600 cursor-pointer shrink-0 whitespace-nowrap"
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
                    <div className="p-3.5 rounded-lg bg-[#0B0F17] border border-slate-800 space-y-2">
                      <div className="flex items-center gap-2 font-semibold text-slate-100">
                        <Monitor className="w-4 h-4 text-cyan-400" />
                        <span>Windows 10 / 11</span>
                      </div>
                      <p className="text-slate-400 leading-relaxed">
                        In Chrome or Microsoft Edge, click the <strong className="text-slate-200">Install ChromaPress</strong> icon in the address bar (or menu → Apps → Install) to add a Start Menu &amp; Desktop app.
                      </p>
                    </div>

                    <div className="p-3.5 rounded-lg bg-[#0B0F17] border border-slate-800 space-y-2">
                      <div className="flex items-center gap-2 font-semibold text-slate-100">
                        <Laptop className="w-4 h-4 text-cyan-400" />
                        <span>macOS (Apple Silicon &amp; Intel)</span>
                      </div>
                      <p className="text-slate-400 leading-relaxed">
                        In Safari, choose <strong className="text-slate-200">File → Add to Dock</strong> to create a native Mac app bundle. In Chrome/Edge, click the Install icon in the address bar.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <p className="text-slate-400 leading-relaxed">
                This project includes full Electron packaging (<code className="text-slate-200 font-mono">electron/main.cjs</code> and <code className="text-slate-200 font-mono">electron-builder.json</code>) to generate signed-ready offline installers on each target OS.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-lg bg-[#0B0F17] border border-slate-800 space-y-2.5">
                  <div className="font-semibold text-slate-100">Windows Installer (.exe)</div>
                  <div className="text-[11px] font-mono text-cyan-300 bg-[#131A26] border border-slate-800 rounded px-2.5 py-1.5 select-all">
                    npm run dist:win
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyText('win', 'npm run dist:win', 'Windows build command')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#192232] border border-slate-700 text-slate-200 hover:border-slate-600 cursor-pointer whitespace-nowrap"
                    >
                      {copiedKey === 'win' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>Copy Cmd</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadQuickScript('win')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/25 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3 h-3" />
                      <span>.bat Script</span>
                    </button>
                  </div>
                </div>

                <div className="p-3.5 rounded-lg bg-[#0B0F17] border border-slate-800 space-y-2.5">
                  <div className="font-semibold text-slate-100">macOS Universal (.dmg &amp; .zip)</div>
                  <div className="text-[11px] font-mono text-cyan-300 bg-[#131A26] border border-slate-800 rounded px-2.5 py-1.5 select-all">
                    npm run dist:mac
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyText('mac', 'npm run dist:mac', 'Mac build command')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#192232] border border-slate-700 text-slate-200 hover:border-slate-600 cursor-pointer whitespace-nowrap"
                    >
                      {copiedKey === 'mac' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>Copy Cmd</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadQuickScript('mac')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/25 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3 h-3" />
                      <span>.command Script</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
