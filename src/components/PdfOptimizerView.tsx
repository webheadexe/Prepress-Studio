import React from 'react';
import {
  CheckCircle2,
  Download,
  FileCheck2,
  FileOutput,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { fromMm, toMm } from '../lib/calculatorEngine';
import {
  OptimizationOptions,
  OptimizationResult,
  PdfInspectionResult,
  PreflightFinding,
  UnitSystem,
} from '../types/prepress';

interface PdfOptimizerViewProps {
  inspection: PdfInspectionResult | null;
  findings: PreflightFinding[];
  options: OptimizationOptions;
  onChangeOptions: (next: OptimizationOptions) => void;
  unit: UnitSystem;
  onChangeUnit: (unit: UnitSystem) => void;
  onRunOptimize: () => void;
  isOptimizing: boolean;
  optimizationResult: OptimizationResult | null;
  onDownloadOptimized: () => void;
  onExportCertificate: () => void;
  onApplyOptimizedToInspector: () => void;
  onLoadSample: (kind: 'print-ready' | 'flawed-draft') => void;
  onGoToInspector: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const PdfOptimizerView: React.FC<PdfOptimizerViewProps> = ({
  inspection,
  findings,
  options,
  onChangeOptions,
  unit,
  onChangeUnit,
  onRunOptimize,
  isOptimizing,
  optimizationResult,
  onDownloadOptimized,
  onExportCertificate,
  onApplyOptimizedToInspector,
  onLoadSample,
  onGoToInspector,
}) => {
  if (!inspection) {
    return (
      <div className="bg-[#131A26] border border-slate-800 rounded-xl p-10 text-center space-y-4">
        <div className="mx-auto w-12 h-12 rounded-xl bg-[#192232] border border-slate-800 flex items-center justify-center text-cyan-400">
          <FileOutput className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-semibold text-slate-100">
          No Active PDF Loaded for Optimization
        </h2>
        <p className="text-sm text-slate-400 max-w-lg mx-auto">
          Upload a print PDF in the Preflight Inspector or load a sample brochure to run lossless stream packing and box tagging without touching color profiles or image DPI.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onGoToInspector}
            className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 font-medium text-sm hover:bg-cyan-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            Go to Preflight Inspector
          </button>
          <button
            type="button"
            onClick={() => onLoadSample('print-ready')}
            className="px-4 py-2 rounded-lg bg-[#192232] border border-slate-700 text-slate-200 font-medium text-sm hover:border-slate-600 transition-colors cursor-pointer whitespace-nowrap"
          >
            Load Sample CMYK Brochure
          </button>
        </div>
      </div>
    );
  }

  const toggle = (key: keyof Omit<OptimizationOptions, 'defaultBleedMm'>) => {
    onChangeOptions({ ...options, [key]: !options[key] });
  };

  const errorCount = findings.filter((f) => f.severity === 'error').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-100 tracking-tight">
            Lossless PDF Print Optimizer
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Structural PDF compaction and TrimBox/BleedBox tagging with strict preservation of ICC profiles, CMYK/spot plates, and native image DPI.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#131A26] border border-slate-800 rounded-lg">
            {(['mm', 'in'] as UnitSystem[]).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => onChangeUnit(u)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  unit === u ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {u}
              </button>
            ))}
          </div>

          <div className="text-xs font-mono tabular-nums text-slate-400">
            <span>Active File: </span>
            <span className="text-slate-200">{inspection.fileName}</span>
            <span aria-hidden="true"> · </span>
            <span>{formatBytes(inspection.fileSizeBytes)}</span>
          </div>
        </div>
      </div>

      {/* Integrity Locks Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#131A26] border border-slate-800 rounded-xl p-4 flex items-start gap-3">
          <Lock className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-semibold text-slate-100">Color Profiles Locked</div>
            <div className="text-xs text-slate-400 mt-0.5">
              All DeviceCMYK, Separation spot inks, and embedded ICC OutputIntents pass through bit-for-bit untouched.
            </div>
          </div>
        </div>
        <div className="bg-[#131A26] border border-slate-800 rounded-xl p-4 flex items-start gap-3">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-semibold text-slate-100">Native Resolution Intact</div>
            <div className="text-xs text-slate-400 mt-0.5">
              Zero JPEG re-encoding or raster downsampling. Every image retains original pixel matrix ({inspection.minDetectedPpi ?? 'Vector'} PPI).
            </div>
          </div>
        </div>
        <div className="bg-[#131A26] border border-slate-800 rounded-xl p-4 flex items-start gap-3">
          <FileCheck2 className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-semibold text-slate-100">Preflight Audit Ready</div>
            <div className="text-xs text-slate-400 mt-0.5">
              {errorCount === 0
                ? 'File passes critical preflight checks and is ready for lossless RIP packaging.'
                : `${errorCount} critical preflight issue(s) flagged; structural cleanup still preserves print data.`}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Optimization Options */}
        <div className="lg:col-span-6 bg-[#131A26] border border-slate-800 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-100">
            Lossless Structural Passes
          </h2>

          <div className="divide-y divide-slate-800/80">
            {[
              {
                key: 'compressObjectStreams' as const,
                title: 'Compress PDF Object Streams',
                desc: 'Packs indirect dictionaries and font tables into compressed PDF 1.5+ object streams without altering raster image streams.',
              },
              {
                key: 'pruneOrphanedObjects' as const,
                title: 'Prune Orphaned Incremental Objects',
                desc: 'Garbage-collects unreferenced objects left behind by repeated Illustrator or InDesign incremental saves.',
              },
              {
                key: 'stripOutlinesAndMetadataBloat' as const,
                title: 'Strip Bookmarks & XMP Edit History Bloat',
                desc: 'Removes screen-only outline trees and bloated XMP editing logs while strictly retaining PDF/X OutputIntents.',
              },
              {
                key: 'stripNonPrintAnnotations' as const,
                title: 'Remove Non-Print Comments & Link Annotations',
                desc: 'Strips interactive popups, review notes, and web links while preserving PrinterMark and TrapNet annotations.',
              },
              {
                key: 'normalizeMissingBoxes' as const,
                title: 'Tag Missing TrimBox & BleedBox Boundaries',
                desc: 'Adds non-destructive TrimBox and BleedBox coordinates on pages relying solely on MediaBox fallback.',
              },
            ].map((item) => {
              const checked = options[item.key];
              return (
                <label
                  key={item.key}
                  className="py-3.5 first:pt-1 last:pb-1 flex items-start justify-between gap-4 cursor-pointer"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-100">{item.title}</div>
                    <div className="text-xs text-slate-400 mt-0.5 leading-relaxed">{item.desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(item.key)}
                    className="mt-1 h-4 w-4 accent-cyan-500 rounded cursor-pointer shrink-0"
                  />
                </label>
              );
            })}
          </div>

          {options.normalizeMissingBoxes && (
            <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-4">
              <label htmlFor="default-bleed-opt" className="text-xs text-slate-300">
                Trim Inset Bleed Allowance ({unit})
              </label>
              <input
                id="default-bleed-opt"
                type="number"
                min={0}
                max={unit === 'in' ? 0.6 : 15}
                step={unit === 'in' ? 0.0625 : 0.5}
                value={
                  unit === 'in'
                    ? Number(fromMm(options.defaultBleedMm, 'in').toFixed(3))
                    : Number(options.defaultBleedMm.toFixed(1))
                }
                onChange={(e) =>
                  onChangeOptions({
                    ...options,
                    defaultBleedMm: Math.max(
                      0,
                      Math.min(15, toMm(Number(e.target.value) || 0, unit)),
                    ),
                  })
                }
                className="w-24 bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-1.5 text-xs font-mono tabular-nums text-slate-100 text-right focus:outline-none focus:border-cyan-500"
              />
            </div>
          )}

          <div className="pt-2">
            <button
              type="button"
              disabled={isOptimizing}
              onClick={onRunOptimize}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-sm hover:bg-cyan-400 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {isOptimizing ? 'Optimizing PDF Structure...' : 'Run Lossless Optimization'}
            </button>
          </div>
        </div>

        {/* Right: Results & Export */}
        <div className="lg:col-span-6 bg-[#131A26] border border-slate-800 rounded-xl p-5 space-y-5">
          <h2 className="text-base font-semibold text-slate-100">
            Optimization Output & Verification
          </h2>

          {!optimizationResult ? (
            <div className="py-12 text-center text-sm text-slate-400 space-y-2 border-t border-slate-800/80">
              <div>Configure your lossless passes and click Run Lossless Optimization.</div>
              <div className="text-xs text-slate-500">
                Before/after byte metrics and verified export downloads will appear here.
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-3 gap-4 border-t border-b border-slate-800 py-4">
                <div>
                  <div className="text-xs text-slate-400">Original Size</div>
                  <div className="text-lg font-mono tabular-nums font-semibold text-slate-200 mt-1">
                    {formatBytes(optimizationResult.originalSizeBytes)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Optimized Size</div>
                  <div className="text-lg font-mono tabular-nums font-semibold text-cyan-400 mt-1">
                    {formatBytes(optimizationResult.optimizedSizeBytes)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Net Reduction</div>
                  <div
                    className={`text-lg font-mono tabular-nums font-semibold mt-1 ${
                      optimizationResult.savingsBytes >= 0 ? 'text-emerald-400' : 'text-slate-300'
                    }`}
                  >
                    {optimizationResult.savingsBytes >= 0
                      ? `-${optimizationResult.savingsPct}% (${formatBytes(optimizationResult.savingsBytes)})`
                      : '0% (Already Compact)'}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-300">Applied Operations</div>
                <ul className="space-y-2">
                  {optimizationResult.actionsApplied.map((act, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs text-slate-300">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{act}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onDownloadOptimized}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-sm hover:bg-cyan-400 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  Download Optimized PDF
                </button>
                <button
                  type="button"
                  onClick={onApplyOptimizedToInspector}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#192232] border border-slate-700 text-slate-200 font-medium text-sm hover:border-slate-600 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-4 h-4 text-cyan-400" />
                  Re-Inspect Optimized Output
                </button>
                <button
                  type="button"
                  onClick={onExportCertificate}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#192232] border border-slate-700 text-slate-200 font-medium text-sm hover:border-slate-600 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileCheck2 className="w-4 h-4" />
                  Export Certificate (JSON)
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
