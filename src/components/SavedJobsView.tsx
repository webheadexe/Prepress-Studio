import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Calculator, Cloud, FileCheck2, Search, Trash2 } from 'lucide-react';
import { formatCurrency, fromMm } from '../lib/calculatorEngine';
import { PreflightReportRecord, SavedJob, UnitSystem } from '../types/prepress';

interface SavedJobsViewProps {
  savedJobs: SavedJob[];
  reports: PreflightReportRecord[];
  unit: UnitSystem;
  isLoading: boolean;
  isSignedIn: boolean;
  onPromptSignIn: () => void;
  onLoadJob: (job: SavedJob) => void;
  onDeleteJob: (id: string) => Promise<void>;
  onDeleteReport: (id: string) => Promise<void>;
  onGoToCalculator: () => void;
}

export const SavedJobsView: React.FC<SavedJobsViewProps> = ({
  savedJobs,
  reports,
  unit,
  isLoading,
  isSignedIn,
  onPromptSignIn,
  onLoadJob,
  onDeleteJob,
  onDeleteReport,
  onGoToCalculator,
}) => {
  const [tab, setTab] = useState<'jobs' | 'audits'>('jobs');
  const [queryText, setQueryText] = useState('');

  const filteredJobs = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return savedJobs;
    return savedJobs.filter(
      (j) =>
        j.jobName.toLowerCase().includes(q) ||
        j.clientName.toLowerCase().includes(q) ||
        j.stockName.toLowerCase().includes(q),
    );
  }, [savedJobs, queryText]);

  const filteredReports = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter(
      (r) => r.fileName.toLowerCase().includes(q) || r.profileName.toLowerCase().includes(q),
    );
  }, [reports, queryText]);

  if (!isSignedIn) {
    return (
      <div className="bg-[#131A26] border border-slate-800 rounded-xl p-12 text-center space-y-4">
        <div className="mx-auto w-12 h-12 rounded-xl bg-[#192232] border border-slate-800 flex items-center justify-center text-cyan-400">
          <Cloud className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-semibold text-slate-100">
          Saved Jobs & Audit History
        </h2>
        <p className="text-sm text-slate-400 max-w-md mx-auto">
          Save production estimates from the calculator to review or reload them here.
        </p>
        <button
          type="button"
          onClick={onPromptSignIn}
          className="px-5 py-2.5 rounded-lg bg-cyan-500 text-slate-950 text-sm font-semibold hover:bg-cyan-400 transition-colors cursor-pointer"
        >
          Open Calculator
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-100 tracking-tight">
            Cloud Saved Jobs & Preflight History
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Reload saved production estimates into the imposition calculator or review past PDF preflight summaries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Filter jobs or files..."
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              className="bg-[#131A26] border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#131A26] border border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('jobs')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === 'jobs' ? 'bg-[#192232] text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Production Jobs ({savedJobs.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('audits')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === 'audits' ? 'bg-[#192232] text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Preflight Audits ({reports.length})
            </button>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="bg-[#131A26] border border-slate-800 rounded-xl p-6 space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-10 bg-slate-800/40 rounded animate-pulse" />
          ))}
        </div>
      ) : tab === 'jobs' ? (
        filteredJobs.length === 0 ? (
          <div className="bg-[#131A26] border border-slate-800 rounded-xl p-10 text-center space-y-3">
            <Calculator className="w-7 h-7 text-slate-500 mx-auto" />
            <div className="text-sm font-medium text-slate-200">No saved production jobs yet</div>
            <p className="text-xs text-slate-400">
              Configure a print run in the Production Calculator and click Save Job Estimate.
            </p>
            <button
              type="button"
              onClick={onGoToCalculator}
              className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 cursor-pointer"
            >
              Open Production Calculator
            </button>
          </div>
        ) : (
          <div className="bg-[#131A26] border border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0B0F17] text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4 font-medium">Job / Client</th>
                    <th className="py-3 px-4 font-medium">Stock</th>
                    <th className="py-3 px-4 font-medium text-right">Qty</th>
                    <th className="py-3 px-4 font-medium text-right">Gross Sheets</th>
                    <th className="py-3 px-4 font-medium text-right">Total Cost</th>
                    <th className="py-3 px-4 font-medium text-right">Unit</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredJobs.map((job) => (
                    <tr key={job.id} className="hover:bg-[#192232]/50">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-100">{job.jobName}</div>
                        <div className="text-[11px] text-slate-500">
                          {job.clientName || 'Internal'} ·{' '}
                          {unit === 'in'
                            ? `${fromMm(job.trimWidthMm, 'in').toFixed(2)}×${fromMm(job.trimHeightMm, 'in').toFixed(2)} in`
                            : `${job.trimWidthMm}×${job.trimHeightMm} mm`}{' '}
                          · {job.sides}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-300">{job.stockName}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">
                        {job.quantity.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                        {job.grossSheets.toLocaleString()} ({job.upsPerSheet}-up)
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-cyan-400">
                        {formatCurrency(job.totalCost)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                        {formatCurrency(job.unitCost)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onLoadJob(job)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0B0F17] border border-slate-800 text-xs text-slate-200 hover:border-slate-700 cursor-pointer"
                          >
                            Load
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteJob(job.id)}
                            className="p-1.5 rounded text-slate-400 hover:text-red-400 cursor-pointer"
                            aria-label="Delete saved job"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : filteredReports.length === 0 ? (
        <div className="bg-[#131A26] border border-slate-800 rounded-xl p-10 text-center space-y-3">
          <FileCheck2 className="w-7 h-7 text-slate-500 mx-auto" />
          <div className="text-sm font-medium text-slate-200">No cloud preflight audits saved yet</div>
          <p className="text-xs text-slate-400">
            Inspect a PDF and click Save Audit to store a structured preflight record in Firestore.
          </p>
        </div>
      ) : (
        <div className="bg-[#131A26] border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0B0F17] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-medium">PDF File</th>
                  <th className="py-3 px-4 font-medium">Profile</th>
                  <th className="py-3 px-4 font-medium">Color Spaces</th>
                  <th className="py-3 px-4 font-medium text-right">Min PPI</th>
                  <th className="py-3 px-4 font-medium text-right">Findings</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredReports.map((r) => (
                  <tr key={r.id} className="hover:bg-[#192232]/50">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-100">{r.fileName}</div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {r.pageCount}p · {(r.fileSizeBytes / 1024).toFixed(1)} KB
                        {r.optimizedSizeBytes > 0 && ` → ${(r.optimizedSizeBytes / 1024).toFixed(1)} KB`}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-300">{r.profileName}</td>
                    <td className="py-3 px-4 text-slate-300">{r.colorSpaces.join(', ')}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">
                      {r.minDetectedPpi > 0 ? `${r.minDetectedPpi} PPI` : 'Vector'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className={r.errorCount > 0 ? 'text-red-400' : 'text-emerald-400'}>
                        {r.errorCount}E
                      </span>
                      <span className="text-slate-500"> · </span>
                      <span className="text-amber-400">{r.warningCount}W</span>
                      <span className="text-slate-500"> · </span>
                      <span className="text-emerald-400">{r.passCount}P</span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => void onDeleteReport(r.id)}
                        className="p-1.5 rounded text-slate-400 hover:text-red-400 cursor-pointer"
                        aria-label="Delete audit report"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
