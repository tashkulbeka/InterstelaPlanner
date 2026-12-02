'use client';

import React, { useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import type { CanonicalDataset, MissingDataHandling } from '@/types/studio';

interface AdminDataQualityPageProps {
  dataset: CanonicalDataset;
  missingDataHandling: MissingDataHandling;
  missingSalesHandlingByColumn: Record<string, MissingDataHandling>;
  missingPriceHandlingByColumn: Record<string, MissingDataHandling>;
  onChangeHandling: (method: MissingDataHandling) => void;
  onChangeColumnHandling: (
    columnKey: string,
    target: 'sales' | 'price',
    method: MissingDataHandling | null
  ) => void;
  onResetColumnOverrides: () => void;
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
  missingSalesHandlingByColumn,
  missingPriceHandlingByColumn,
  onChangeHandling,
  onChangeColumnHandling,
  onResetColumnOverrides,
}: AdminDataQualityPageProps) {
  const [hoverInfo, setHoverInfo] = useState<string | null>(null);

  const grid = dataset.emptyCellGrid;
  const columnsWithMissing = grid.filter((r) => r.emptyCount > 0);
  const customOverrideCount =
    Object.keys(missingSalesHandlingByColumn).filter((k) =>
      grid.some((r) => r.rowLabel === k)
    ).length +
    Object.keys(missingPriceHandlingByColumn).filter((k) =>
      grid.some((r) => r.rowLabel === k)
    ).length;
  const defaultStrategyTitle =
    CLEANING_STRATEGIES.find((s) => s.id === missingDataHandling)?.title ??
    missingDataHandling;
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

      {/* Action Selector: Default Global Strategy */}
      <div className="rounded-xl border border-border bg-surface p-6 shadow-panel space-y-4">
        <div>
          <h2 className="text-base font-semibold text-ink">
            Default Missing-Data Treatment (All Columns)
          </h2>
          <p className="text-xs text-muted mt-0.5">
            Applied to every column unless overridden individually below. All charts, aggregations, and forecasting models update immediately.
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

      {/* Per-Column Missing Data Rules */}
      <div className="rounded-xl border border-border bg-surface p-6 shadow-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Per-Column Missing Data Rules ({columnsWithMissing.length}{' '}
              {columnsWithMissing.length === 1 ? 'column' : 'columns'} with empty cells)
            </h2>
            <p className="text-xs text-muted mt-0.5">
              Assign a different treatment method to each column with missing data, or leave it on the global default.
            </p>
          </div>

          {customOverrideCount > 0 && (
            <button
              type="button"
              onClick={onResetColumnOverrides}
              className="ui-btn ui-btn-secondary text-xs"
            >
              <RotateCcw className="w-3.5 h-3.5 text-muted" />
              Reset {customOverrideCount} custom{' '}
              {customOverrideCount === 1 ? 'rule' : 'rules'}
            </button>
          )}
        </div>

        {columnsWithMissing.length === 0 ? (
          <div className="rounded-lg border border-border bg-subtle/50 px-4 py-5 text-xs text-muted">
            No columns contain missing data in this dataset.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border bg-subtle text-muted">
                  <th className="py-2.5 px-3 font-semibold">Column / Series</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Empty Cells</th>
                  <th className="py-2.5 px-3 font-semibold">Missing Sales Treatment</th>
                  <th className="py-2.5 px-3 font-semibold">Missing Price Treatment</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {columnsWithMissing.map((row) => {
                  const salesOverride = missingSalesHandlingByColumn[row.rowLabel];
                  const priceOverride = missingPriceHandlingByColumn[row.rowLabel];
                  const salesEmpty = row.emptySalesCount ?? 0;
                  const priceEmpty = row.emptyPriceCount ?? 0;
                  const hasCustom = Boolean(salesOverride || priceOverride);
                  return (
                    <tr key={row.rowLabel} className="hover:bg-subtle/50">
                      <td className="py-2.5 px-3 font-semibold text-ink">
                        {row.rowLabel}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        <div className="font-semibold text-semantic-warn">
                          {row.emptyCount} / {row.cells.length}
                        </div>
                        <div className="text-[11px] text-muted">
                          {salesEmpty} sales · {priceEmpty} price
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          value={salesOverride ?? '__DEFAULT__'}
                          onChange={(e) => {
                            const val = e.target.value;
                            onChangeColumnHandling(
                              row.rowLabel,
                              'sales',
                              val === '__DEFAULT__'
                                ? null
                                : (val as MissingDataHandling)
                            );
                          }}
                          className="ui-input w-full max-w-[210px]"
                        >
                          <option value="__DEFAULT__">
                            Default ({defaultStrategyTitle})
                          </option>
                          {CLEANING_STRATEGIES.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.title}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          value={priceOverride ?? '__DEFAULT__'}
                          onChange={(e) => {
                            const val = e.target.value;
                            onChangeColumnHandling(
                              row.rowLabel,
                              'price',
                              val === '__DEFAULT__'
                                ? null
                                : (val as MissingDataHandling)
                            );
                          }}
                          className="ui-input w-full max-w-[210px]"
                        >
                          <option value="__DEFAULT__">
                            Default ({defaultStrategyTitle})
                          </option>
                          {CLEANING_STRATEGIES.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.title}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {hasCustom ? (
                          <span className="inline-flex items-center rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-accent">
                            Custom Rule
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-subtle px-2.5 py-0.5 text-[11px] font-medium text-muted">
                            Default
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
