import React, { useMemo } from 'react';
import {
  Download,
  Layers,
  Package,
  Ruler,
  Save,
  Scale,
} from 'lucide-react';
import {
  computeImposition,
  computeProductionCost,
  computeQuantityTiers,
  formatCurrency,
  fromMm,
} from '../lib/calculatorEngine';
import {
  CalculatorInput,
  PaperStock,
  UnitSystem,
} from '../types/prepress';
import { DimensionInput } from './DimensionInput';

interface ProductionCalculatorViewProps {
  input: CalculatorInput;
  onChangeInput: (next: CalculatorInput) => void;
  unit: UnitSystem;
  onChangeUnit: (unit: UnitSystem) => void;
  stocks: PaperStock[];
  selectedStockId: string;
  onSelectStock: (id: string) => void;
  customStock: PaperStock;
  onChangeCustomStock: (next: PaperStock) => void;
  onSaveJob: () => void;
  isSavingJob: boolean;
}

const TRIM_QUICK_PRESETS_MM = [
  { label: 'A4 (210×297)', w: 210, h: 297 },
  { label: 'A5 (148×210)', w: 148, h: 210 },
  { label: 'DL (99×210)', w: 99, h: 210 },
  { label: 'Card (90×50)', w: 90, h: 50 },
];

const TRIM_QUICK_PRESETS_IN = [
  { label: 'Letter (8.5×11")', w: 215.9, h: 279.4 },
  { label: 'Half (5.5×8.5")', w: 139.7, h: 215.9 },
  { label: 'Tabloid (11×17")', w: 279.4, h: 431.8 },
  { label: 'Card (3.5×2")', w: 88.9, h: 50.8 },
];

export const ProductionCalculatorView: React.FC<ProductionCalculatorViewProps> = ({
  input,
  onChangeInput,
  unit,
  onChangeUnit,
  stocks,
  selectedStockId,
  onSelectStock,
  customStock,
  onChangeCustomStock,
  onSaveJob,
  isSavingJob,
}) => {
  const isCustomStock = selectedStockId === customStock.id;
  const activeStock = useMemo(() => {
    if (selectedStockId === customStock.id) return customStock;
    return stocks.find((s) => s.id === selectedStockId) || stocks[0];
  }, [stocks, selectedStockId, customStock]);

  const imposition = useMemo(() => computeImposition(input, activeStock), [input, activeStock]);
  const costs = useMemo(
    () => computeProductionCost(input, activeStock, imposition),
    [input, activeStock, imposition],
  );
  const tiers = useMemo(
    () => computeQuantityTiers(input, activeStock, imposition),
    [input, activeStock, imposition],
  );

  const displayDim = (mm: number) =>
    unit === 'in' ? Number(fromMm(mm, 'in').toFixed(3)) : Number(mm.toFixed(1));

  const handleExportCsv = () => {
    const rows = [
      ['Fruz Prepress Studio Production Quote'],
      ['Job Name', input.jobName],
      ['Client', input.clientName || 'N/A'],
      ['Currency', activeStock.currency],
      ['Paper Stock', activeStock.name],
      [`Trim Size (${unit})`, `${displayDim(input.trimWidthMm)} x ${displayDim(input.trimHeightMm)}`],
      [`Bleed (${unit})`, String(displayDim(input.bleedMm))],
      ['Page Count', String(input.pageCount)],
      ['Sides', input.sides],
      ['Target Quantity', String(input.quantity)],
      ['Imposition (N-up)', `${imposition.upsPerSheet} (${imposition.cols}x${imposition.rows})`],
      ['Sheet Utilization (%)', imposition.utilizationPct.toFixed(1)],
      ['Net Sheets', String(costs.netSheets)],
      ['Makeready Waste Sheets', String(costs.makereadySheets)],
      ['Run Spoilage Sheets', String(costs.spoilageSheets)],
      ['Gross Sheets', String(costs.grossSheets)],
      ['Total Weight (kg)', costs.totalWeightKg.toFixed(2)],
      ['Paper Stock Cost', costs.paperCost.toFixed(2)],
      ['Setup & Plate Cost', costs.setupCost.toFixed(2)],
      ['Impression Cost', costs.impressionCost.toFixed(2)],
      ['Finishing Cost', costs.finishingCost.toFixed(2)],
      ['Total Production Cost', costs.totalCost.toFixed(2)],
      ['Unit Cost', costs.unitCost.toFixed(4)],
      [],
      ['Tier', 'Quantity', 'Gross Sheets', 'Weight (kg)', 'Total Cost', 'Unit Cost'],
      ...tiers.map((t) => [
        t.multiplierLabel,
        String(t.quantity),
        String(t.grossSheets),
        t.totalWeightKg.toFixed(2),
        t.totalCost.toFixed(2),
        t.unitCost.toFixed(4),
      ]),
    ];

    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(input.jobName || 'print-quote').replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-100 tracking-tight">
            Production & Sheet Imposition Calculator
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Calculate optimal N-up sheet imposition, makeready and spoilage waste, stock weight, and run economics across commercial press sheets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-[#131A26] border border-slate-800 rounded-lg">
            {(['mm', 'in'] as UnitSystem[]).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => onChangeUnit(u)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  unit === u ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {u}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#192232] border border-slate-700 text-xs font-medium text-slate-200 hover:border-slate-600 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Quote CSV
          </button>

          <button
            type="button"
            disabled={isSavingJob || imposition.upsPerSheet === 0}
            onClick={onSaveJob}
            title="Save production job estimate locally"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {isSavingJob ? 'Saving...' : 'Save Job Estimate'}
          </button>
        </div>
      </div>

      {/* Main Split: Specifications vs Imposition Diagram & Financials */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Column: Job & Press Inputs */}
        <div className="xl:col-span-5 bg-[#131A26] border border-slate-800 rounded-xl p-5 space-y-5">
          {/* Job Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="calc-job-name" className="block text-xs text-slate-400 mb-1.5">
                Job Title
              </label>
              <input
                id="calc-job-name"
                type="text"
                maxLength={120}
                value={input.jobName}
                onChange={(e) => onChangeInput({ ...input, jobName: e.target.value })}
                className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label htmlFor="calc-client-name" className="block text-xs text-slate-400 mb-1.5">
                Client / Account
              </label>
              <input
                id="calc-client-name"
                type="text"
                maxLength={120}
                placeholder="Optional"
                value={input.clientName}
                onChange={(e) => onChangeInput({ ...input, clientName: e.target.value })}
                className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          {/* Trim Size & Quick Presets */}
          <div className="pt-4 border-t border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Ruler className="w-3.5 h-3.5 text-cyan-400" />
                Finish Trim & Run Specs
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(unit === 'in' ? TRIM_QUICK_PRESETS_IN : TRIM_QUICK_PRESETS_MM).map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      onChangeInput({ ...input, trimWidthMm: preset.w, trimHeightMm: preset.h })
                    }
                    className="px-2 py-0.5 rounded bg-[#0B0F17] border border-slate-800 text-[11px] text-slate-400 hover:text-slate-200 hover:border-slate-700 cursor-pointer whitespace-nowrap"
                  >
                    {preset.label.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Width ({unit})</label>
                <DimensionInput
                  valueMm={input.trimWidthMm}
                  unit={unit}
                  decimals={unit === 'in' ? 3 : 1}
                  minMm={10}
                  maxMm={2500}
                  step={unit === 'in' ? 0.125 : 1}
                  onCommitMm={(mm) => onChangeInput({ ...input, trimWidthMm: mm })}
                  className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Height ({unit})</label>
                <DimensionInput
                  valueMm={input.trimHeightMm}
                  unit={unit}
                  decimals={unit === 'in' ? 3 : 1}
                  minMm={10}
                  maxMm={2500}
                  step={unit === 'in' ? 0.125 : 1}
                  onCommitMm={(mm) => onChangeInput({ ...input, trimHeightMm: mm })}
                  className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Bleed ({unit})</label>
                <DimensionInput
                  valueMm={input.bleedMm}
                  unit={unit}
                  decimals={unit === 'in' ? 3 : 1}
                  minMm={0}
                  maxMm={25}
                  step={unit === 'in' ? 0.0625 : 0.5}
                  onCommitMm={(mm) => onChangeInput({ ...input, bleedMm: mm })}
                  className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Gutter ({unit})</label>
                <DimensionInput
                  valueMm={input.gutterMm}
                  unit={unit}
                  decimals={unit === 'in' ? 3 : 1}
                  minMm={0}
                  maxMm={40}
                  step={unit === 'in' ? 0.0625 : 0.5}
                  onCommitMm={(mm) => onChangeInput({ ...input, gutterMm: mm })}
                  className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Quantity</label>
                <input
                  type="number"
                  min={1}
                  max={10000000}
                  step={100}
                  value={input.quantity}
                  onChange={(e) =>
                    onChangeInput({ ...input, quantity: Math.max(1, Math.round(Number(e.target.value) || 1)) })
                  }
                  className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Pages</label>
                <input
                  type="number"
                  min={1}
                  max={2000}
                  value={input.pageCount}
                  onChange={(e) =>
                    onChangeInput({ ...input, pageCount: Math.max(1, Math.round(Number(e.target.value) || 1)) })
                  }
                  className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Ink Sides</label>
                <select
                  value={input.sides}
                  onChange={(e) => onChangeInput({ ...input, sides: e.target.value as '4/0' | '4/4' })}
                  className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                >
                  <option value="4/0">4/0 (Single-Sided)</option>
                  <option value="4/4">4/4 (Duplex)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Paper Stock & Grain Selection */}
          <div className="pt-4 border-t border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-cyan-400" />
                Parent Paper Stock
              </span>
            </div>

            <select
              aria-label="Select Paper Stock"
              value={activeStock.id}
              onChange={(e) => onSelectStock(e.target.value)}
              className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
            >
              {stocks.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} — {formatCurrency(s.costPerSheet, s.currency)}/sh
                </option>
              ))}
              <option value={customStock.id}>
                Custom Paper Sheet Size (Manual Input)
              </option>
            </select>

            {isCustomStock && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 p-3 rounded-lg bg-[#0B0F17] border border-slate-800">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Sheet W ({unit})</label>
                  <DimensionInput
                    valueMm={customStock.sheetWidthMm}
                    unit={unit}
                    decimals={unit === 'in' ? 2 : 1}
                    minMm={50}
                    maxMm={2500}
                    step={unit === 'in' ? 0.25 : 1}
                    onCommitMm={(mm) => onChangeCustomStock({ ...customStock, sheetWidthMm: mm })}
                    className="w-full bg-[#131A26] border border-slate-800 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Sheet H ({unit})</label>
                  <DimensionInput
                    valueMm={customStock.sheetHeightMm}
                    unit={unit}
                    decimals={unit === 'in' ? 2 : 1}
                    minMm={50}
                    maxMm={2500}
                    step={unit === 'in' ? 0.25 : 1}
                    onCommitMm={(mm) => onChangeCustomStock({ ...customStock, sheetHeightMm: mm })}
                    className="w-full bg-[#131A26] border border-slate-800 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Gripper ({unit})</label>
                  <DimensionInput
                    valueMm={customStock.gripperMm}
                    unit={unit}
                    decimals={unit === 'in' ? 3 : 1}
                    minMm={0}
                    maxMm={50}
                    step={unit === 'in' ? 0.0625 : 1}
                    onCommitMm={(mm) => onChangeCustomStock({ ...customStock, gripperMm: mm })}
                    className="w-full bg-[#131A26] border border-slate-800 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Margin ({unit})</label>
                  <DimensionInput
                    valueMm={customStock.marginMm}
                    unit={unit}
                    decimals={unit === 'in' ? 3 : 1}
                    minMm={0}
                    maxMm={50}
                    step={unit === 'in' ? 0.0625 : 1}
                    onCommitMm={(mm) => onChangeCustomStock({ ...customStock, marginMm: mm })}
                    className="w-full bg-[#131A26] border border-slate-800 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">GSM</label>
                  <input
                    type="number"
                    min={30}
                    max={1200}
                    value={customStock.gsm}
                    onChange={(e) =>
                      onChangeCustomStock({
                        ...customStock,
                        gsm: Math.max(30, Math.min(1200, Number(e.target.value) || 30)),
                      })
                    }
                    className="w-full bg-[#131A26] border border-slate-800 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Cost/Sh ({customStock.currency})</label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={customStock.costPerSheet}
                    onChange={(e) =>
                      onChangeCustomStock({
                        ...customStock,
                        costPerSheet: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full bg-[#131A26] border border-slate-800 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono tabular-nums">
              <span>
                Sheet: {displayDim(activeStock.sheetWidthMm)}×{displayDim(activeStock.sheetHeightMm)} {unit}
              </span>
              <span aria-hidden="true">·</span>
              <span>Gripper: {displayDim(activeStock.gripperMm)} {unit}</span>
              <span aria-hidden="true">·</span>
              <span>{activeStock.gsm} gsm</span>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Imposition Grain Rule</label>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
                {[
                  { id: 'auto', label: 'Auto Best-Fit' },
                  { id: 'long', label: 'Long Grain' },
                  { id: 'short', label: 'Short Grain' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onChangeInput({ ...input, grainLock: opt.id as CalculatorInput['grainLock'] })
                    }
                    className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      input.grainLock === opt.id
                        ? 'bg-[#192232] text-cyan-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Waste & Press Rate Controls */}
          <div className="pt-4 border-t border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Scale className="w-3.5 h-3.5 text-cyan-400" />
              Spoilage & Press Cost Rates
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Makeready / Pass</label>
                <input
                  type="number"
                  min={0}
                  max={2000}
                  value={input.makereadySheetsPerPass}
                  onChange={(e) =>
                    onChangeInput({
                      ...input,
                      makereadySheetsPerPass: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Run Spoilage %</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={0.5}
                  value={input.spoilagePct}
                  onChange={(e) =>
                    onChangeInput({
                      ...input,
                      spoilagePct: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Setup / Plate ({activeStock.currency})</label>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={input.setupPlateCostPerForm}
                  onChange={(e) =>
                    onChangeInput({
                      ...input,
                      setupPlateCostPerForm: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Run / 1k ({activeStock.currency})</label>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={input.impressionCostPer1000}
                  onChange={(e) =>
                    onChangeInput({
                      ...input,
                      impressionCostPer1000: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Finishing Flat ({activeStock.currency})</label>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={input.finishingCostFlat}
                  onChange={(e) =>
                    onChangeInput({
                      ...input,
                      finishingCostFlat: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Finishing / Unit ({activeStock.currency})</label>
                <input
                  type="number"
                  min={0}
                  step={0.25}
                  value={input.finishingCostPerUnit}
                  onChange={(e) =>
                    onChangeInput({
                      ...input,
                      finishingCostPerUnit: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Live Imposition Blueprint + Cost Breakdown + Quantity Matrix */}
        <div className="xl:col-span-7 space-y-5">
          {/* Interactive SVG Press Sheet Imposition Blueprint */}
          <div className="bg-[#131A26] border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Press Sheet Imposition Blueprint
                </h2>
                <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                  <span>{imposition.upsPerSheet} up ({imposition.cols}×{imposition.rows})</span>
                  <span aria-hidden="true"> · </span>
                  <span>{imposition.utilizationPct.toFixed(1)}% sheet utilization</span>
                  <span aria-hidden="true"> · </span>
                  <span>{imposition.orientation === 'landscape' ? '90° Rotated' : '0° Upright'}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{imposition.grainAligned ? 'Grain Matched' : 'Cross-Grain'}</span>
                </div>
              </div>
              <div className="flex items-center gap-4 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 inline-block border border-cyan-400 bg-cyan-500/20" />
                  Trim
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 inline-block border border-pink-500/80" />
                  Bleed
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 inline-block bg-amber-500/25 border border-amber-500/60" />
                  Gripper
                </span>
              </div>
            </div>

            {imposition.upsPerSheet === 0 ? (
              <div className="py-12 text-center text-sm text-red-400 bg-[#0B0F17] border border-slate-800 rounded-lg">
                Trim size ({displayDim(input.trimWidthMm)}×{displayDim(input.trimHeightMm)} {unit} + bleed) exceeds printable area of {activeStock.name}. Select a larger parent press sheet.
              </div>
            ) : (
              <div className="bg-[#0B0F17] border border-slate-800 rounded-lg p-5 flex items-center justify-center">
                <svg
                  viewBox={`0 0 ${activeStock.sheetWidthMm} ${activeStock.sheetHeightMm}`}
                  className="w-full max-h-[340px] overflow-visible"
                  role="img"
                  aria-label="Press sheet imposition blueprint"
                >
                  <defs>
                    <pattern id="gripperHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                      <line x1="0" y1="0" x2="0" y2="8" stroke="#F59E0B" strokeOpacity="0.35" strokeWidth="2" />
                    </pattern>
                  </defs>

                  {/* Parent Press Sheet */}
                  <rect
                    x={0}
                    y={0}
                    width={activeStock.sheetWidthMm}
                    height={activeStock.sheetHeightMm}
                    fill="#131A26"
                    stroke="#334155"
                    strokeWidth={1.5}
                  />

                  {/* Printable Area */}
                  <rect
                    x={activeStock.marginMm}
                    y={activeStock.marginMm}
                    width={imposition.printableWidthMm}
                    height={imposition.printableHeightMm}
                    fill="none"
                    stroke="#1E293B"
                    strokeDasharray="4 4"
                    strokeWidth={1}
                  />

                  {/* Gripper Margin at Bottom Lead Edge */}
                  <rect
                    x={0}
                    y={activeStock.sheetHeightMm - activeStock.gripperMm}
                    width={activeStock.sheetWidthMm}
                    height={activeStock.gripperMm}
                    fill="url(#gripperHatch)"
                    stroke="#F59E0B"
                    strokeOpacity={0.5}
                    strokeWidth={0.8}
                  />

                  {/* Imposed Trim & Bleed Tiles */}
                  {imposition.tiles.map((tile) => (
                    <g key={`${tile.row}-${tile.col}`}>
                      {tile.bleedMm > 0 && (
                        <rect
                          x={tile.xMm - tile.bleedMm}
                          y={tile.yMm - tile.bleedMm}
                          width={tile.widthMm + tile.bleedMm * 2}
                          height={tile.heightMm + tile.bleedMm * 2}
                          fill="none"
                          stroke="#EC4899"
                          strokeOpacity={0.75}
                          strokeWidth={0.9}
                        />
                      )}
                      <rect
                        x={tile.xMm}
                        y={tile.yMm}
                        width={tile.widthMm}
                        height={tile.heightMm}
                        fill="#06B6D4"
                        fillOpacity={0.14}
                        stroke="#22D3EE"
                        strokeWidth={1.2}
                      />
                    </g>
                  ))}
                </svg>
              </div>
            )}
          </div>

          {/* Sheet Volume & Cost Breakdown */}
          <div className="bg-[#131A26] border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="text-xs text-slate-400">Total Production Estimate</div>
                <div className="text-3xl font-mono tabular-nums font-semibold text-cyan-400 mt-1">
                  {formatCurrency(costs.totalCost, activeStock.currency)}
                </div>
              </div>
              <div className="flex flex-wrap gap-6 text-right">
                <div>
                  <div className="text-xs text-slate-400">Unit Cost</div>
                  <div className="text-base font-mono tabular-nums font-semibold text-slate-100 mt-0.5">
                    {formatCurrency(costs.unitCost, activeStock.currency)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Per 1,000 (CPM)</div>
                  <div className="text-base font-mono tabular-nums font-semibold text-slate-100 mt-0.5">
                    {formatCurrency(costs.costPerThousand, activeStock.currency)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Gross Sheets</div>
                  <div className="text-base font-mono tabular-nums font-semibold text-slate-100 mt-0.5">
                    {costs.grossSheets.toLocaleString()}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
              <div className="space-y-2">
                <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-cyan-400" />
                  Sheet & Paper Stock Logistics
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Press Forms ({input.sides})</span>
                  <span className="font-mono tabular-nums text-slate-200">{costs.formsCount}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Net Production Sheets</span>
                  <span className="font-mono tabular-nums text-slate-200">{costs.netSheets.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Makeready Setup Waste</span>
                  <span className="font-mono tabular-nums text-amber-300">+{costs.makereadySheets.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Run Spoilage ({input.spoilagePct}%)</span>
                  <span className="font-mono tabular-nums text-amber-300">+{costs.spoilageSheets.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-slate-400 pt-1.5 border-t border-slate-800/80">
                  <span>Reams Required (500/rm)</span>
                  <span className="font-mono tabular-nums text-slate-200">{costs.reamsRequired.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Total Paper Weight</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {costs.totalWeightKg.toFixed(1)} kg ({costs.totalWeightLbs.toFixed(1)} lbs)
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-slate-200">Cost Allocation</div>
                <div className="flex justify-between text-slate-400">
                  <span>Paper Stock ({costs.grossSheets.toLocaleString()} sh)</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {formatCurrency(costs.paperCost, activeStock.currency)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Setup & Plates</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {formatCurrency(costs.setupCost, activeStock.currency)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Press Impressions</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {formatCurrency(costs.impressionCost, activeStock.currency)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Finishing & Cutting</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {formatCurrency(costs.finishingCost, activeStock.currency)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-200 font-semibold pt-1.5 border-t border-slate-800/80">
                  <span>Total Run Cost</span>
                  <span className="font-mono tabular-nums text-cyan-400">
                    {formatCurrency(costs.totalCost, activeStock.currency)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 5-Tier Quantity Comparison Matrix */}
          <div className="bg-[#131A26] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">
                Quantity Tier Economies of Scale
              </h3>
              <span className="text-xs text-slate-400 font-mono">
                {activeStock.gsm} gsm · {imposition.upsPerSheet}-up
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0B0F17] text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Run Tier</th>
                    <th className="py-2.5 px-4 font-medium text-right">Quantity</th>
                    <th className="py-2.5 px-4 font-medium text-right">Gross Sheets</th>
                    <th className="py-2.5 px-4 font-medium text-right">Stock Weight</th>
                    <th className="py-2.5 px-4 font-medium text-right">Paper Cost</th>
                    <th className="py-2.5 px-4 font-medium text-right">Total Cost</th>
                    <th className="py-2.5 px-4 font-medium text-right">Unit Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                  {tiers.map((row) => {
                    const isTarget = row.multiplierLabel.includes('Target');
                    return (
                      <tr
                        key={row.multiplierLabel}
                        className={isTarget ? 'bg-cyan-500/10' : 'hover:bg-[#192232]/50'}
                      >
                        <td className="py-2.5 px-4 font-sans font-medium text-slate-200">
                          {row.multiplierLabel}
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-200">
                          {row.quantity.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-300">
                          {row.grossSheets.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-300">
                          {row.totalWeightKg.toFixed(1)} kg
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-300">
                          {formatCurrency(row.paperCost, activeStock.currency)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-slate-100">
                          {formatCurrency(row.totalCost, activeStock.currency)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-cyan-400">
                          {formatCurrency(row.unitCost, activeStock.currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
