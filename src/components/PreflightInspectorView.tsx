import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  FileCheck2,
  FileUp,
  Layers,
  SlidersHorizontal,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { fromMm } from '../lib/calculatorEngine';
import { renderPdfPageToCanvas } from '../lib/pdfEngine';
import {
  FindingSeverity,
  PdfInspectionResult,
  PreflightFinding,
  PreflightProfile,
  UnitSystem,
} from '../types/prepress';

interface PreflightInspectorViewProps {
  pdfBytes: Uint8Array | null;
  inspection: PdfInspectionResult | null;
  findings: PreflightFinding[];
  profiles: PreflightProfile[];
  activeProfileId: string;
  onSelectProfile: (id: string) => void;
  unit: UnitSystem;
  onChangeUnit: (unit: UnitSystem) => void;
  onUploadFile: (file: File) => void;
  onLoadSample: (kind: 'print-ready' | 'flawed-draft') => void;
  isParsing: boolean;
  onGoToOptimizer: () => void;
  onSendToCalculator: (trimW: number, trimH: number, pageCount: number, bleedMm: number) => void;
  onSaveReportToCloud: () => void;
  canSaveCloud: boolean;
  isSavingReport: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const PreflightInspectorView: React.FC<PreflightInspectorViewProps> = ({
  pdfBytes,
  inspection,
  findings,
  profiles,
  activeProfileId,
  onSelectProfile,
  unit,
  onChangeUnit,
  onUploadFile,
  onLoadSample,
  isParsing,
  onGoToOptimizer,
  onSendToCalculator,
  onSaveReportToCloud,
  canSaveCloud,
  isSavingReport,
}) => {
  const fmtDim = (mm: number) =>
    unit === 'in' ? fromMm(mm, 'in').toFixed(2) : Number(mm.toFixed(1)).toString();
  const [activePage, setActivePage] = useState(1);
  const [zoom, setZoom] = useState(1.2);
  const [showTrimOverlay, setShowTrimOverlay] = useState(true);
  const [showBleedOverlay, setShowBleedOverlay] = useState(true);
  const [showSafeOverlay, setShowSafeOverlay] = useState(false);
  const [severityFilter, setSeverityFilter] = useState<'all' | FindingSeverity>('all');
  const [detailTab, setDetailTab] = useState<'checks' | 'images' | 'fonts'>('checks');
  const [isDragging, setIsDragging] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setActivePage(1);
  }, [inspection?.fileName]);

  useEffect(() => {
    if (!pdfBytes || !inspection || !canvasRef.current) return;
    let cancelled = false;
    void renderPdfPageToCanvas(pdfBytes, activePage, canvasRef.current, zoom).catch((err) => {
      if (!cancelled) console.error('Render error:', err);
    });
    return () => {
      cancelled = true;
    };
  }, [pdfBytes, inspection, activePage, zoom]);

  const counts = useMemo(() => {
    return {
      error: findings.filter((f) => f.severity === 'error').length,
      warning: findings.filter((f) => f.severity === 'warning').length,
      pass: findings.filter((f) => f.severity === 'pass').length,
    };
  }, [findings]);

  const filteredFindings = useMemo(() => {
    if (severityFilter === 'all') return findings;
    return findings.filter((f) => f.severity === severityFilter);
  }, [findings, severityFilter]);

  const currentPageInfo = useMemo(() => {
    if (!inspection) return null;
    return inspection.pages[activePage - 1] || inspection.pages[0] || null;
  }, [inspection, activePage]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
      onUploadFile(file);
    }
  };

  if (!inspection || !pdfBytes) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-slate-100 tracking-tight">
              Automated PDF Preflight Inspector
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Inspect page boxes, bleed margins, CMYK/spot separations, effective image PPI, and font embedding directly in your browser.
            </p>
          </div>

          <div className="flex items-center gap-3">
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
            <label htmlFor="profile-select-empty" className="text-xs text-slate-400 whitespace-nowrap">
              Target Standard
            </label>
            <select
              id="profile-select-empty"
              value={activeProfileId}
              onChange={(e) => onSelectProfile(e.target.value)}
              className="bg-[#131A26] border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`bg-[#131A26] border-2 border-dashed rounded-xl p-12 text-center transition-colors ${
            isDragging ? 'border-cyan-400 bg-cyan-500/5' : 'border-slate-800 hover:border-slate-700'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadFile(file);
              e.target.value = '';
            }}
          />
          <div className="mx-auto w-12 h-12 rounded-xl bg-[#192232] border border-slate-800 flex items-center justify-center text-cyan-400 mb-4">
            <FileUp className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-semibold text-slate-100">
            {isParsing ? 'Analyzing PDF Structure & Separations...' : 'Drop a Print PDF for Automated Preflight'}
          </h2>
          <p className="text-sm text-slate-400 max-w-xl mx-auto mt-2">
            Files are parsed locally in memory. Zero server uploads—embedded ICC profiles, spot channels, and native raster streams stay completely private and intact.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={isParsing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-cyan-500 text-slate-950 font-medium text-sm hover:bg-cyan-400 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <FileUp className="w-4 h-4" />
              Select PDF File
            </button>
            <button
              type="button"
              disabled={isParsing}
              onClick={() => onLoadSample('print-ready')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#192232] border border-slate-700 text-slate-200 font-medium text-sm hover:border-slate-600 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <FileCheck2 className="w-4 h-4 text-emerald-400" />
              Load Sample: Print-Ready CMYK Brochure
            </button>
            <button
              type="button"
              disabled={isParsing}
              onClick={() => onLoadSample('flawed-draft')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#192232] border border-slate-700 text-slate-200 font-medium text-sm hover:border-slate-600 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              Load Sample: Flawed RGB Draft Flyer
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="bg-[#131A26] border border-slate-800 rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-semibold text-slate-100">Box & Bleed Geometry</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Reads explicit MediaBox, TrimBox, and BleedBox dictionaries across all pages to verify 3mm commercial bleed and uniform trim size.
            </p>
          </div>
          <div className="bg-[#131A26] border border-slate-800 rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-semibold text-slate-100">Color Spaces & Effective PPI</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Calculates true placed PPI from XObject pixel dimensions and PDF CTM transform matrices while flagging stray DeviceRGB, spot plates, and high TAC.
            </p>
          </div>
          <div className="bg-[#131A26] border border-slate-800 rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-semibold text-slate-100">Lossless Optimization</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Packs PDF object streams, prunes orphaned incremental saves, and tags missing boxes while preserving ICC profiles and raster DPI verbatim.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Compute SVG overlay coordinates relative to page MediaBox
  const pageTrim = currentPageInfo?.trimBox || currentPageInfo?.mediaBox;
  const pageBleed = currentPageInfo?.bleedBox || currentPageInfo?.mediaBox;
  const media = currentPageInfo?.mediaBox;

  const toOverlayRect = (box: { x: number; y: number; width: number; height: number } | null | undefined) => {
    if (!box || !media || media.width <= 0 || media.height <= 0) return null;
    const leftPct = ((box.x - media.x) / media.width) * 100;
    // PDF y-axis is bottom-up; CSS/SVG top-down
    const topPct = ((media.y + media.height - (box.y + box.height)) / media.height) * 100;
    const widthPct = (box.width / media.width) * 100;
    const heightPct = (box.height / media.height) * 100;
    return { leftPct, topPct, widthPct, heightPct };
  };

  const trimOverlay = toOverlayRect(pageTrim);
  const bleedOverlay = toOverlayRect(pageBleed);

  return (
    <div className="space-y-5">
      {/* Top File Summary & Controls */}
      <div className="bg-[#131A26] border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold text-slate-100 truncate max-w-md">
              {inspection.fileName}
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
                counts.error > 0
                  ? 'text-red-400'
                  : counts.warning > 0
                    ? 'text-amber-400'
                    : 'text-emerald-400'
              }`}
            >
              {counts.error > 0 ? (
                <AlertCircle className="w-3.5 h-3.5" />
              ) : counts.warning > 0 ? (
                <AlertTriangle className="w-3.5 h-3.5" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              {counts.error > 0
                ? `${counts.error} Critical Error${counts.error > 1 ? 's' : ''}`
                : counts.warning > 0
                  ? `${counts.warning} Warning${counts.warning > 1 ? 's' : ''}`
                  : 'Press Ready'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
            <span>{formatBytes(inspection.fileSizeBytes)}</span>
            <span aria-hidden="true">·</span>
            <span>{inspection.pageCount} page{inspection.pageCount > 1 ? 's' : ''}</span>
            <span aria-hidden="true">·</span>
            <span>PDF {inspection.pdfVersion}</span>
            <span aria-hidden="true">·</span>
            <span>{inspection.colorSpaces.join(', ')}</span>
            <span aria-hidden="true">·</span>
            <span>
              {inspection.minDetectedPpi !== null ? `Min ${inspection.minDetectedPpi} PPI` : 'Vector Only'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
            {(['mm', 'in'] as UnitSystem[]).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => onChangeUnit(u)}
                className={`px-2 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                  unit === u ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {u}
              </button>
            ))}
          </div>

          <select
            aria-label="Preflight Profile"
            value={activeProfileId}
            onChange={(e) => onSelectProfile(e.target.value)}
            className="bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs font-medium text-slate-200 focus:outline-none focus:border-cyan-500"
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadFile(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#192232] border border-slate-700 text-xs font-medium text-slate-200 hover:border-slate-600 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileUp className="w-3.5 h-3.5" />
            Replace PDF
          </button>

          {pageTrim && (
            <button
              type="button"
              onClick={() =>
                onSendToCalculator(
                  pageTrim.width,
                  pageTrim.height,
                  inspection.pageCount,
                  Math.max(0, currentPageInfo?.bleedMarginsMm.min || 3),
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#192232] border border-slate-700 text-xs font-medium text-slate-200 hover:border-slate-600 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Calculator className="w-3.5 h-3.5 text-cyan-400" />
              Estimate Cost
            </button>
          )}

          <button
            type="button"
            onClick={onSaveReportToCloud}
            disabled={isSavingReport}
            title={canSaveCloud ? 'Save preflight summary to workspace' : 'Save preflight summary'}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#192232] border border-slate-700 text-xs font-medium text-slate-200 hover:border-slate-600 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <CloudUpload className="w-3.5 h-3.5 text-cyan-400" />
            {isSavingReport ? 'Saving...' : 'Save Audit'}
          </button>

          <button
            type="button"
            onClick={onGoToOptimizer}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Optimize PDF
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Page Canvas + Diagnostic Drawer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left/Center: Page Canvas & Geometry Telemetry */}
        <div className="xl:col-span-7 bg-[#131A26] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={activePage <= 1}
                onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-md bg-[#0B0F17] border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
                aria-label="Previous Page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono tabular-nums text-slate-300 px-1.5">
                Page {activePage} / {inspection.pageCount}
              </span>
              <button
                type="button"
                disabled={activePage >= inspection.pageCount}
                onClick={() => setActivePage((p) => Math.min(inspection.pageCount, p + 1))}
                className="p-1.5 rounded-md bg-[#0B0F17] border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
                aria-label="Next Page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowTrimOverlay((v) => !v)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  showTrimOverlay
                    ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300'
                    : 'bg-[#0B0F17] border-slate-800 text-slate-400'
                }`}
              >
                TrimBox
              </button>
              <button
                type="button"
                onClick={() => setShowBleedOverlay((v) => !v)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  showBleedOverlay
                    ? 'bg-pink-500/15 border-pink-500/50 text-pink-300'
                    : 'bg-[#0B0F17] border-slate-800 text-slate-400'
                }`}
              >
                BleedBox
              </button>
              <button
                type="button"
                onClick={() => setShowSafeOverlay((v) => !v)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  showSafeOverlay
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                    : 'bg-[#0B0F17] border-slate-800 text-slate-400'
                }`}
              >
                Safe Margin
              </button>
              <div className="h-4 w-px bg-slate-800 mx-1" />
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(1))))}
                className="p-1.5 rounded-md bg-[#0B0F17] border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
                aria-label="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-mono tabular-nums text-slate-300 w-11 text-center">
                {Math.round((zoom / 1.2) * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.2).toFixed(1))))}
                className="p-1.5 rounded-md bg-[#0B0F17] border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
                aria-label="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="bg-[#0B0F17] p-6 flex items-center justify-center overflow-auto min-h-[460px] max-h-[600px]">
            <div className="relative inline-block shadow-2xl border border-slate-800">
              <canvas ref={canvasRef} className="block max-w-full h-auto" />
              {showBleedOverlay && bleedOverlay && (
                <div
                  className="pointer-events-none absolute border border-pink-500/90"
                  style={{
                    left: `${bleedOverlay.leftPct}%`,
                    top: `${bleedOverlay.topPct}%`,
                    width: `${bleedOverlay.widthPct}%`,
                    height: `${bleedOverlay.heightPct}%`,
                  }}
                />
              )}
              {showTrimOverlay && trimOverlay && (
                <div
                  className="pointer-events-none absolute border border-dashed border-cyan-400"
                  style={{
                    left: `${trimOverlay.leftPct}%`,
                    top: `${trimOverlay.topPct}%`,
                    width: `${trimOverlay.widthPct}%`,
                    height: `${trimOverlay.heightPct}%`,
                  }}
                />
              )}
              {showSafeOverlay && trimOverlay && (
                <div
                  className="pointer-events-none absolute border border-dotted border-amber-400/90"
                  style={{
                    left: `${trimOverlay.leftPct + 2.5}%`,
                    top: `${trimOverlay.topPct + 2.5}%`,
                    width: `${Math.max(5, trimOverlay.widthPct - 5)}%`,
                    height: `${Math.max(5, trimOverlay.heightPct - 5)}%`,
                  }}
                />
              )}
            </div>
          </div>

          {/* Page Geometry & Ink Density Strip */}
          {currentPageInfo && (
            <div className="border-t border-slate-800 p-4 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-slate-300">
                  Page {currentPageInfo.pageNumber} Box Geometry ({unit})
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-400">
                    <span>MediaBox</span>
                    <span className="font-mono tabular-nums text-slate-200">
                      {fmtDim(currentPageInfo.mediaBox.width)} × {fmtDim(currentPageInfo.mediaBox.height)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>TrimBox</span>
                    <span className="font-mono tabular-nums text-cyan-300">
                      {currentPageInfo.trimBox
                        ? `${fmtDim(currentPageInfo.trimBox.width)} × ${fmtDim(currentPageInfo.trimBox.height)}`
                        : 'Fallback'}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>BleedBox</span>
                    <span className="font-mono tabular-nums text-pink-300">
                      {currentPageInfo.bleedBox
                        ? `${fmtDim(currentPageInfo.bleedBox.width)} × ${fmtDim(currentPageInfo.bleedBox.height)}`
                        : 'Missing'}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Min Bleed</span>
                    <span className="font-mono tabular-nums text-slate-200">
                      {unit === 'in'
                        ? `${fromMm(currentPageInfo.bleedMarginsMm.min, 'in').toFixed(3)} in`
                        : `${currentPageInfo.bleedMarginsMm.min.toFixed(1)} mm`}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-300">Estimated CMYK Channel Density</span>
                  <span className="font-mono tabular-nums text-slate-300">
                    Peak TAC {currentPageInfo.estimatedMaxTacPct}%
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2 text-xs">
                  {[
                    { label: 'C', val: currentPageInfo.channelAveragesPct.c, bar: 'bg-cyan-400' },
                    { label: 'M', val: currentPageInfo.channelAveragesPct.m, bar: 'bg-pink-500' },
                    { label: 'Y', val: currentPageInfo.channelAveragesPct.y, bar: 'bg-yellow-400' },
                    { label: 'K', val: currentPageInfo.channelAveragesPct.k, bar: 'bg-slate-400' },
                  ].map((ch) => (
                    <div key={ch.label} className="space-y-1">
                      <div className="flex justify-between font-mono tabular-nums text-slate-400">
                        <span>{ch.label}</span>
                        <span className="text-slate-200">{ch.val}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div className={`h-full ${ch.bar}`} style={{ width: `${Math.min(100, ch.val)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right: Findings, Images & Font Audit Drawer */}
        <div className="xl:col-span-5 bg-[#131A26] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#0B0F17] rounded-lg">
              <button
                type="button"
                onClick={() => setDetailTab('checks')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  detailTab === 'checks' ? 'bg-[#192232] text-slate-100' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Checks ({findings.length})
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('images')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  detailTab === 'images' ? 'bg-[#192232] text-slate-100' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Images ({inspection.images.length})
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('fonts')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  detailTab === 'fonts' ? 'bg-[#192232] text-slate-100' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Fonts ({inspection.fonts.length})
              </button>
            </div>
          </div>

          {detailTab === 'checks' && (
            <div>
              <div className="px-4 py-2.5 border-b border-slate-800/80 flex items-center gap-2 overflow-x-auto">
                {[
                  { id: 'all', label: `All (${findings.length})` },
                  { id: 'error', label: `Errors (${counts.error})` },
                  { id: 'warning', label: `Warnings (${counts.warning})` },
                  { id: 'pass', label: `Passed (${counts.pass})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSeverityFilter(tab.id as 'all' | FindingSeverity)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      severityFilter === tab.id
                        ? 'bg-cyan-500/15 text-cyan-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="divide-y divide-slate-800/80 max-h-[560px] overflow-y-auto">
                {filteredFindings.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-400">
                    No findings match this filter.
                  </div>
                ) : (
                  filteredFindings.map((f) => (
                    <div key={f.id} className="p-4 space-y-1.5 hover:bg-[#192232]/50 transition-colors">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          {f.severity === 'error' ? (
                            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                          ) : f.severity === 'warning' ? (
                            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          )}
                          <div>
                            <div className="text-sm font-medium text-slate-100">{f.title}</div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              <span>{f.category}</span>
                              {f.pageNumbers && f.pageNumbers.length > 0 && (
                                <>
                                  <span aria-hidden="true"> · </span>
                                  <span>Pages {f.pageNumbers.join(', ')}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                        {f.metric && (
                          <span className="text-xs font-mono tabular-nums text-slate-300 shrink-0">
                            {f.metric}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed pl-6">{f.detail}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {detailTab === 'images' && (
            <div className="max-h-[560px] overflow-y-auto">
              {inspection.images.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400 space-y-1">
                  <Layers className="w-6 h-6 mx-auto text-slate-500 mb-2" />
                  <div>No embedded raster XObjects found in this PDF.</div>
                  <div className="text-xs text-slate-500">All artwork appears to be resolution-independent vector or text.</div>
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#0B0F17] text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">Page</th>
                      <th className="py-2.5 px-3 font-medium">Pixels</th>
                      <th className="py-2.5 px-3 font-medium">Color</th>
                      <th className="py-2.5 px-3 font-medium text-right">Effective PPI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                    {inspection.images.map((img) => (
                      <tr key={img.id} className="hover:bg-[#192232]/50">
                        <td className="py-2.5 px-3 text-slate-300">P{img.pageNumber}</td>
                        <td className="py-2.5 px-3 text-slate-300">
                          {img.pixelWidth}×{img.pixelHeight}
                          <div className="text-[11px] text-slate-500 font-sans">
                            {fmtDim(img.placedWidthMm)}×{fmtDim(img.placedHeightMm)} {unit}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-300 font-sans">{img.colorSpace}</td>
                        <td
                          className={`py-2.5 px-3 text-right font-semibold ${
                            img.effectivePpiMin < 240
                              ? 'text-red-400'
                              : img.effectivePpiMin < 300
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                          }`}
                        >
                          {img.effectivePpiMin} PPI
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {detailTab === 'fonts' && (
            <div className="max-h-[560px] overflow-y-auto">
              {inspection.fonts.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400 space-y-1">
                  <SlidersHorizontal className="w-6 h-6 mx-auto text-slate-500 mb-2" />
                  <div>No font dictionaries detected.</div>
                  <div className="text-xs text-slate-500">Typography may be converted to vector outlines.</div>
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#0B0F17] text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">Typeface</th>
                      <th className="py-2.5 px-3 font-medium">Format</th>
                      <th className="py-2.5 px-3 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {inspection.fonts.map((font) => (
                      <tr key={`${font.name}-${font.subtype}`} className="hover:bg-[#192232]/50">
                        <td className="py-2.5 px-3 text-slate-200 font-medium truncate max-w-[180px]">
                          {font.name}
                          <div className="text-[11px] text-slate-500 font-mono">
                            Pages {font.pages.join(', ')}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-400 font-mono">
                          {font.subtype}
                          {font.subsetted ? ' · Subset' : ''}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-medium whitespace-nowrap ${
                            font.embedded ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {font.embedded ? 'Embedded' : 'Not Embedded'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
