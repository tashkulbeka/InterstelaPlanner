'use client';

import React, { useState } from 'react';
import { Check } from 'lucide-react';
import type { CanonicalDataset, MissingDataHandling } from '@/types/studio';

interface AdminDataQualityPageProps {
  dataset: CanonicalDataset;
  missingDataHandling: MissingDataHandling;
  onChangeHandling: (method: MissingDataHandling) => void;
}

const CLEANING_STRATEGIES: {
  id: MissingDataHandling;
  title: string;
  desc: string;
}[] = [
  {
    id: 'interpolate',
    title: 'Linear Interpolation',
    desc: 'Smoothly connects neighboring valid values across empty gaps.',
  },
  {
    id: 'moving_average',
    title: 'Moving-Average Smoothing',
    desc: 'Replaces empty cells with the local surrounding window average.',
  },
  {
    id: 'locf',
    title: 'Carry Forward / Backward',
    desc: 'Propagates the nearest prior observation into empty cells.',
  },
  {
    id: 'median',
    title: 'Column Median',
    desc: 'Fills empty cells with the robust median of that column.',
  },
  {
    id: 'zero',
    title: 'Fill with Zero (0)',
    desc: 'Treats every empty cell strictly as zero activity.',
  },
  {
    id: 'drop_rows',
    title: 'Drop Incomplete Rows',
    desc: 'Removes time rows that contain any empty cells.',
  },
];

export function AdminDataQualityPage({
  dataset,
  missingDataHandling,
  onChangeHandling,
}: AdminDataQualityPageProps) {
  const [hoverInfo, setHoverInfo] = useState<string | null>(null);

  const grid = dataset.emptyCellGrid;
  const colCount = grid[0]?.cells.length ?? 0;
  const totalCells = grid.length * colCount;
  const emptyTotal = dataset.totalEmptyCells;
  const completenessPct =
    totalCells > 0 ? (((totalCells - emptyTotal) / totalCells) * 100).toFixed(1) : '100.0';

  const tickEvery = Math.max(1, Math.floor(colCount / 7));

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Page Title & Summary Pills */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-ink tracking-tight">
            Data Quality
          </h1>
          <p className="text-sm text-muted mt-1">
            Inspect empty cells across <span className="font-medium text-ink">{dataset.name}</span> and choose how missing data is treated before analysis.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-lg border border-border bg-surface px-4 py-2 shadow-panel">
            <div className="text-xs text-muted">Raw Empty Cells</div>
            <div className="text-lg font-semibold text-semantic-warn tabular-nums">
              {emptyTotal} <span className="text-xs font-normal text-muted">/ {totalCells}</span>
            </div>
          </div>
          <div className="rounded-lg border border-border bg-surface px-4 py-2 shadow-panel">
            <div className="text-xs text-muted">Completeness</div>
            <div className="text-lg font-semibold text-ink tabular-nums">
              {completenessPct}%
            </div>
          </div>
          <div className="rounded-lg border border-semantic-success/25 bg-semantic-success-bg/60 px-4 py-2">
            <div className="text-xs text-semantic-success font-medium">After Treatment</div>
            <div className="text-lg font-semibold text-semantic-success tabular-nums">
              0 empty
            </div>
          </div>
        </div>
      </div>

      {/* Empty-Cell Data Map (Strictly Present vs Missing Data — no hardcoded labels) */}
      <div className="rounded-xl border border-border bg-surface p-6 shadow-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-5">
            <h2 className="text-base font-semibold text-ink">Missing Data Map</h2>
            <div className="flex items-center gap-4 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-[2px] bg-[#edf1f7] border border-border" />
                Present value
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-[2px] bg-[#f59e0b]" />
                Missing data (empty cell)
              </span>
            </div>
          </div>

          <div className="text-xs text-muted min-h-[18px] tabular-nums">
            {hoverInfo ?? 'Hover over any cell to inspect position'}
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="min-w-[680px] space-y-1.5">
            {grid.map((row) => (
              <div key={row.rowLabel} className="flex items-center gap-3">
                <div className="w-24 shrink-0 text-right text-xs font-medium text-muted truncate">
                  {row.rowLabel}
                </div>
                <div
                  className="flex-1 grid gap-[2px]"
                  style={{
                    gridTemplateColumns: `repeat(${Math.max(1, row.cells.length)}, minmax(0, 1fr))`,
                  }}
                >
                  {row.cells.map((cell, cIdx) => (
                    <div
                      key={cIdx}
                      onMouseEnter={() =>
                        setHoverInfo(
                          `${row.rowLabel} · ${cell.colLabel} — ${
                            cell.isEmpty ? 'Missing data (empty cell)' : 'Present value'
                          }`
                        )
                      }
                      onMouseLeave={() => setHoverInfo(null)}
                      className={`h-6 rounded-[2px] transition-opacity hover:opacity-80 ${
                        cell.isEmpty ? 'bg-[#f59e0b]' : 'bg-[#edf1f7]'
                      }`}
                    />
                  ))}
                </div>
                <div className="w-16 shrink-0 text-right text-xs tabular-nums text-muted">
                  {row.emptyCount > 0 ? (
                    <span className="font-semibold text-[#b45309]">
                      {row.emptyCount} empty
                    </span>
                  ) : (
                    <span>0</span>
                  )}
                </div>
              </div>
            ))}

            {/* Timeline / Column Axis Labels */}
            {colCount > 0 && (
              <div className="flex items-center gap-3 pt-1.5">
                <div className="w-24 shrink-0" />
                <div className="flex-1 relative h-5">
                  {grid[0].cells.map((c, idx) => {
                    if (idx % tickEvery !== 0 && idx !== colCount - 1) return null;
                    if (idx !== colCount - 1 && colCount - 1 - idx < tickEvery * 0.6) {
                      return null;
                    }
                    const leftPct = (idx / Math.max(1, colCount - 1)) * 100;
                    return (
                      <span
                        key={idx}
                        className="absolute -translate-x-1/2 text-[11px] text-muted tabular-nums whitespace-nowrap"
                        style={{ left: `${leftPct}%` }}
                      >
                        {c.colLabel}
                      </span>
                    );
                  })}
                </div>
                <div className="w-16 shrink-0" />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Action Selector: What to do with missing data? */}
      <div className="rounded-xl border border-border bg-surface p-6 shadow-panel space-y-4">
        <div>
          <h2 className="text-base font-semibold text-ink">
            How should missing data be treated?
          </h2>
          <p className="text-xs text-muted mt-0.5">
            Select a cleaning method below. All charts, aggregations, and forecasting models update immediately.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {CLEANING_STRATEGIES.map((st) => {
            const active = missingDataHandling === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => onChangeHandling(st.id)}
                className={`text-left rounded-xl border p-4 transition-all cursor-pointer active:scale-[0.99] ${
                  active
                    ? 'border-accent bg-accent-soft/70 ring-1 ring-accent/25 shadow-panel'
                    : 'border-border bg-surface hover:border-border-strong hover:bg-subtle/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-ink">{st.title}</span>
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                      active
                        ? 'border-accent bg-accent text-white'
                        : 'border-border-strong bg-surface'
                    }`}
                  >
                    {active && <Check className="w-3 h-3" strokeWidth={2.5} />}
                  </span>
                </div>
                <p className="text-xs text-muted mt-1.5 leading-relaxed">{st.desc}</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
