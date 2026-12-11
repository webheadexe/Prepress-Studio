/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  ChevronDown,
  Download,
  FileUp,
  LayoutGrid,
  Monitor,
  WifiOff,
} from 'lucide-react';
import { CtpGangUpView } from './components/CtpGangUpView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InstallAppModal } from './components/InstallAppModal';
import { ProductionCalculatorView } from './components/ProductionCalculatorView';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { DEFAULT_PAPER_STOCKS } from './data/presets';
import { computeImposition, computeProductionCost } from './lib/calculatorEngine';
import { inspectPdfDocument } from './lib/pdfEngine';
import {
  CalculatorInput,
  PaperStock,
  PdfInspectionResult,
  UnitSystem,
} from './types/prepress';

type WorkspaceView = 'ctp' | 'calculator';

const VIEW_LABELS: Record<WorkspaceView, string> = {
  ctp: 'CTP Gang-Up',
  calculator: 'Production Calculator',
};

function AppContent() {
  const [activeView, setActiveView] = useState<WorkspaceView>('ctp');
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    setIsMobileViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const allStocks = DEFAULT_PAPER_STOCKS;

  // Active PDF State (available for CTP import)
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [inspection, setInspection] = useState<PdfInspectionResult | null>(null);

  // Calculator & Workspace Unit State
  const [unit, setUnit] = useState<UnitSystem>('in');
  const [selectedStockId, setSelectedStockId] = useState<string>(DEFAULT_PAPER_STOCKS[2].id);
  const [customSheetStock, setCustomSheetStock] = useState<PaperStock>({
    id: 'custom-sheet',
    isDefault: false,
    name: 'Custom Paper Sheet Size',
    pressType: 'offset',
    sheetWidthMm: 500,
    sheetHeightMm: 707,
    gripperMm: 12,
    marginMm: 5,
    gsm: 250,
    caliperMm: 0.24,
    costPerSheet: 35,
    currency: 'PHP',
    grainDirection: 'long',
  });
  const [calcInput, setCalcInput] = useState<CalculatorInput>({
    jobName: 'Q4 Product Brochure',
    clientName: '',
    trimWidthMm: 210,
    trimHeightMm: 297,
    bleedMm: 3,
    gutterMm: 4,
    quantity: 2500,
    pageCount: 2,
    sides: '4/4',
    grainLock: 'auto',
    makereadySheetsPerPass: 120,
    spoilagePct: 4,
    setupPlateCostPerForm: 4500,
    impressionCostPer1000: 1400,
    finishingCostFlat: 2200,
    finishingCostPerUnit: 1.0,
  });

  // Saving & Toast State
  const [isSavingJob, setIsSavingJob] = useState(false);
  const [toast, setToast] = useState<{ message: string; kind: 'ok' | 'err' } | null>(null);
  const headerFileInputRef = useRef<HTMLInputElement | null>(null);

  // Desktop / PWA Install & Offline State
  const { isInstallable, isInstalled, os, isEmbedded, install } = usePWAInstall();
  const isOnline = useOnlineStatus();
  const [installModalOpen, setInstallModalOpen] = useState(false);

  const notify = useCallback((message: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ message, kind });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleUploadFile = async (file: File) => {
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const result = await inspectPdfDocument(buf, file.name);
      setPdfBytes(buf);
      setInspection(result);
      if (!isMobileViewport) {
        setActiveView('ctp');
        notify(`Loaded ${file.name} (${result.pageCount} page${result.pageCount > 1 ? 's' : ''}) — ready to import into CTP.`);
      } else {
        notify(`Loaded ${file.name} (${result.pageCount} page${result.pageCount > 1 ? 's' : ''}). Switch to desktop to use CTP Gang-Up.`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to parse PDF file.', 'err');
    }
  };

  const handleSaveJobLocal = () => {
    const activeStock =
      selectedStockId === customSheetStock.id
        ? customSheetStock
        : allStocks.find((s) => s.id === selectedStockId) || allStocks[0];
    const imp = computeImposition(calcInput, activeStock);
    const costs = computeProductionCost(calcInput, activeStock, imp);
    setIsSavingJob(true);
    try {
      const storageKey = 'chromapress_saved_jobs';
      const existingRaw = typeof window !== 'undefined' ? window.localStorage.getItem(storageKey) : null;
      const existing = existingRaw ? JSON.parse(existingRaw) : [];
      const record = {
        id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        jobName: calcInput.jobName,
        clientName: calcInput.clientName,
        trimWidthMm: calcInput.trimWidthMm,
        trimHeightMm: calcInput.trimHeightMm,
        quantity: calcInput.quantity,
        pageCount: calcInput.pageCount,
        sides: calcInput.sides,
        stockId: activeStock.id,
        stockName: activeStock.name,
        upsPerSheet: imp.upsPerSheet,
        netSheets: costs.netSheets,
        wasteSheets: costs.wasteSheets,
        grossSheets: costs.grossSheets,
        totalWeightKg: costs.totalWeightKg,
        totalCost: costs.totalCost,
        unitCost: costs.unitCost,
        savedAt: new Date().toISOString(),
      };
      const next = [record, ...(Array.isArray(existing) ? existing : [])].slice(0, 50);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      }
      notify('Production estimate saved locally.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save job estimate.', 'err');
    } finally {
      setIsSavingJob(false);
    }
  };

  const navItems: { id: WorkspaceView; label: string; icon: React.ReactNode }[] = [
    { id: 'ctp', label: 'CTP Gang-Up', icon: <LayoutGrid className="w-4 h-4" /> },
    { id: 'calculator', label: 'Production Calculator', icon: <Calculator className="w-4 h-4" /> },
  ];

  const activeNavItem = navItems.find((item) => item.id === activeView) || navItems[0];

  return (
    <div
      className={
        activeView === 'ctp' && !isMobileViewport
          ? 'min-h-screen lg:h-screen lg:overflow-hidden bg-[#0B0F17] text-slate-100 flex flex-col'
          : 'min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col'
      }
    >
      {/* Compact App Header */}
      <header className="h-12 px-4 sm:px-5 border-b border-slate-800 bg-[#131A26] flex items-center justify-between gap-4 shrink-0 sticky top-0 z-40">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-6 h-6 rounded-md bg-cyan-500 flex items-center justify-center text-slate-950 font-bold text-[11px] shrink-0">
              FP
            </div>
            <span className="font-semibold text-sm text-slate-100 tracking-tight whitespace-nowrap">
              Fruz Prepress Studio
            </span>
          </div>
          <span className="text-slate-600 hidden sm:inline" aria-hidden="true">/</span>
          <span className="text-xs text-slate-300 font-medium truncate hidden sm:inline">
            {VIEW_LABELS[activeView]}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isInstalled && (
            <button
              type="button"
              onClick={() => setInstallModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-cyan-500/40 hover:border-cyan-400 text-xs font-medium text-cyan-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Install App</span>
              <span className="sm:hidden">Install</span>
            </button>
          )}

          <div ref={menuContainerRef} className="relative shrink-0">
            <input
              ref={headerFileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadFile(file);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-slate-700 hover:border-slate-600 text-xs font-medium text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="text-cyan-400">{activeNavItem.icon}</span>
              <span>{activeNavItem.label}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                  menuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="Prepress Console Menu"
                className="absolute right-0 mt-2 w-72 bg-[#131A26] border border-slate-800 rounded-xl shadow-2xl overflow-hidden z-50"
              >
                {/* Workspace Navigation */}
                <div className="p-2 space-y-1">
                  <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Workspace
                  </div>
                  {navItems.map((item) => {
                    const active = activeView === item.id;
                    const disabled = isMobileViewport && item.id === 'ctp';
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        disabled={disabled}
                        onClick={() => {
                          if (disabled) return;
                          setActiveView(item.id);
                          setMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                          disabled
                            ? 'text-slate-500 cursor-not-allowed opacity-60'
                            : active
                              ? 'bg-cyan-500/15 text-cyan-300 cursor-pointer'
                              : 'text-slate-300 hover:text-slate-100 hover:bg-[#192232] cursor-pointer'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          {item.icon}
                          <span className="truncate">{item.label}</span>
                        </span>
                        {disabled && (
                          <span className="text-[10px] font-mono text-slate-500 shrink-0">
                            Desktop only
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Quick File Action */}
                <div className="p-2 border-t border-slate-800 space-y-1">
                  <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Print File
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      headerFileInputRef.current?.click();
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    <span>Upload Print PDF</span>
                  </button>
                </div>

                {!isInstalled && (
                  <div className="p-2 border-t border-slate-800">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setInstallModalOpen(true);
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-200 hover:text-cyan-300 hover:bg-[#192232] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Windows / Mac Installer</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main
        className={
          activeView === 'ctp' && !isMobileViewport
            ? 'flex-1 min-h-0 flex flex-col lg:overflow-hidden'
            : 'flex-1 p-5 sm:p-6 max-w-[1680px] w-full mx-auto flex flex-col'
        }
      >
          {activeView === 'ctp' &&
            (isMobileViewport ? (
              <div className="flex-1 flex items-center justify-center py-8">
                <div className="max-w-md w-full p-6 rounded-xl bg-[#131A26] border border-slate-800 text-center space-y-4">
                  <div className="w-11 h-11 rounded-xl bg-[#0B0F17] border border-slate-800 text-cyan-400 mx-auto flex items-center justify-center">
                    <Monitor className="w-5 h-5" />
                  </div>
                  <div className="space-y-1.5">
                    <h1 className="text-base font-semibold text-slate-100">
                      CTP Gang-Up Disabled on Mobile
                    </h1>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      The interactive CTP Gang-Up imposition layout and pixel preview require a desktop or tablet screen (768px or wider).
                    </p>
                  </div>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveView('calculator')}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Calculator className="w-3.5 h-3.5" />
                      Open Production Calculator
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <CtpGangUpView
                activePreflightPdfBytes={pdfBytes}
                activePreflightFileName={inspection?.fileName ?? null}
                stocks={allStocks}
                unit={unit}
                onChangeUnit={setUnit}
                onNotify={notify}
              />
            ))}

          {activeView === 'calculator' && (
            <ProductionCalculatorView
              input={calcInput}
              onChangeInput={setCalcInput}
              unit={unit}
              onChangeUnit={setUnit}
              stocks={allStocks}
              selectedStockId={selectedStockId}
              onSelectStock={setSelectedStockId}
              customStock={customSheetStock}
              onChangeCustomStock={setCustomSheetStock}
              onSaveJob={handleSaveJobLocal}
              isSavingJob={isSavingJob}
            />
          )}
        </main>

      {/* Desktop & PWA Installer Modal */}
      <InstallAppModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        os={os}
        isInstallable={isInstallable}
        isEmbedded={isEmbedded}
        onPromptNativeInstall={install}
        onNotify={notify}
      />

      {/* Offline Connectivity Banner */}
      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-5 left-5 z-50 px-3.5 py-2 rounded-lg bg-[#192232] border border-amber-500/40 text-amber-200 text-xs font-medium flex items-center gap-2 shadow-xl"
        >
          <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Offline Mode — Working from cached workspace.</span>
        </div>
      )}

      {/* Transient Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg border text-xs font-medium flex items-center gap-2 shadow-xl ${
            toast.kind === 'err'
              ? 'bg-[#192232] border-red-500/50 text-red-300'
              : 'bg-[#192232] border-slate-700 text-slate-100'
          }`}
        >
          <CheckCircle2
            className={`w-4 h-4 shrink-0 ${toast.kind === 'err' ? 'text-red-400' : 'text-cyan-400'}`}
          />
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
