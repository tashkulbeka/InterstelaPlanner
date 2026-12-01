'use client';

import React, { useMemo } from 'react';
import { GripVertical, Settings2, Sparkles, Trash2 } from 'lucide-react';
import {
  MODEL_CATALOG,
  applyAggregation,
  getObservationMetricValue,
} from '@/lib/analyticsEngine';
import {
  CartesianPoint,
  CartesianSeries,
  UniversalCartesianChart,
  UniversalHistogramChart,
  UniversalPieDonutChart,
  UniversalScatterChart,
  fmtVal,
} from '@/components/InteractiveSvgCharts';
import type {
  CanonicalDataset,
  CanonicalEntity,
  EntityForecastBundle,
  ForecastMethodId,
  GridSpan,
  PlannerRuntimeSettings,
  WidgetConfig,
} from '@/types/studio';

const SNAP_SPANS: GridSpan[] = [3, 4, 6, 8, 9, 12];

const METRIC_LABELS: Record<WidgetConfig['yMetric'], string> = {
  units: 'Units',
  price: 'Unit Price (€)',
  revenue: 'Revenue (€)',
  discountPct: 'Discount %',
  rowCount: 'Count',
};

const AGG_LABELS: Record<WidgetConfig['aggregation'], string> = {
  sum: 'Sum',
  avg: 'Average',
  count: 'Count',
  min: 'Min',
  max: 'Max',
  median: 'Median',
};

interface WidgetRendererProps {
  widget: WidgetConfig;
  dataset: CanonicalDataset;
  filteredEntities: CanonicalEntity[];
  visibleHistWeeks: string[];
  horizonWeeks: number;
  selectedModels: ForecastMethodId[];
  forecastBundles: Record<string, EntityForecastBundle>;
  settings: PlannerRuntimeSettings;
  seasonFilterValues: string[];
  isBuilderMode?: boolean;
  isSelected?: boolean;
  onSelect?: () => void;
  onDelete?: () => void;
  onResizeSpan?: (nextSpan: GridSpan) => void;
  onUpdateSettings?: (patch: Partial<PlannerRuntimeSettings>) => void;
}

export function WidgetRenderer({
  widget,
  dataset,
  filteredEntities,
  visibleHistWeeks,
  horizonWeeks,
  selectedModels,
  forecastBundles,
  settings,
  seasonFilterValues,
  isBuilderMode = false,
  isSelected = false,
  onSelect,
  onDelete,
  onResizeSpan,
  onUpdateSettings,
}: WidgetRendererProps) {
  // Respect optional per-widget entity scope
  const targetEntities = useMemo(() => {
    if (widget.scopedEntities && widget.scopedEntities.length > 0) {
      const sub = filteredEntities.filter((e) =>
        widget.scopedEntities!.includes(e.id)
      );
      return sub.length > 0 ? sub : filteredEntities;
    }
    return filteredEntities;
  }, [filteredEntities, widget.scopedEntities]);

  const allowedWeeks = useMemo(() => {
    if (!seasonFilterValues || seasonFilterValues.length === 0 || seasonFilterValues.length >= 4) {
      return new Set(visibleHistWeeks);
    }
    const out = new Set<string>();
    visibleHistWeeks.forEach((wk) => {
      const ref = dataset.observationsByEntity[targetEntities[0]?.id]?.find(
        (o) => o.week === wk
      );
      if (!ref || seasonFilterValues.includes(ref.seasonEvent)) {
        out.add(wk);
      }
    });
    return out;
  }, [visibleHistWeeks, seasonFilterValues, dataset.observationsByEntity, targetEntities]);

  const isCurrency = widget.yMetric === 'price' || widget.yMetric === 'revenue';
  const isPct = widget.yMetric === 'discountPct';

  // Drag-to-resize right edge handle in Builder Mode
  const startSpanResize = (e: React.PointerEvent) => {
    if (!isBuilderMode || !onResizeSpan) return;
    e.stopPropagation();
    e.preventDefault();
    const cardEl = (e.currentTarget as HTMLElement).closest(
      '[data-widget-card]'
    ) as HTMLElement | null;
    const gridEl = cardEl?.parentElement?.parentElement as HTMLElement | null;
    if (!cardEl || !gridEl) return;

    const cardLeft = cardEl.getBoundingClientRect().left;
    const gridWidth = Math.max(300, gridEl.getBoundingClientRect().width);

    const onMove = (ev: PointerEvent) => {
      const rawCols = ((ev.clientX - cardLeft) / gridWidth) * 12;
      let nearest: GridSpan = SNAP_SPANS[0];
      let minDist = Infinity;
      for (const sp of SNAP_SPANS) {
        const d = Math.abs(sp - rawCols);
        if (d < minDist) {
          minDist = d;
          nearest = sp;
        }
      }
      onResizeSpan(nearest);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Wrapper Card Frame
  const wrapCard = (body: React.ReactNode, compactKpi = false) => (
    <div
      data-widget-card
      onClick={isBuilderMode ? onSelect : undefined}
      className={`group relative rounded-2xl border bg-surface transition-all ${
        isBuilderMode ? 'cursor-pointer' : ''
      } ${
        isSelected
          ? 'border-accent ring-2 ring-accent/25 shadow-card'
          : 'border-border shadow-panel hover:border-border-strong'
      }`}
    >
      {/* Header */}
      {!compactKpi && (
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-ink truncate">
              {widget.title}
            </h3>
            <div className="text-[11px] text-muted truncate">
              {AGG_LABELS[widget.aggregation]} of {METRIC_LABELS[widget.yMetric]} ·{' '}
              {targetEntities.length}{' '}
              {targetEntities.length === 1 ? 'series' : 'series'}
            </div>
          </div>

          {isBuilderMode && (
            <div className="flex items-center gap-1 shrink-0">
              <span className="rounded-md bg-subtle border border-border px-2 py-0.5 text-[11px] font-medium text-muted tabular-nums">
                {widget.span}/12
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect?.();
                }}
                className="rounded-md p-1.5 text-muted hover:bg-subtle hover:text-accent"
                title="Configure visualization"
              >
                <Settings2 className="w-3.5 h-3.5" />
              </button>
              {onDelete && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete();
                  }}
                  className="rounded-md p-1.5 text-muted hover:bg-semantic-danger-bg hover:text-semantic-danger"
                  title="Remove from view"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className={compactKpi ? 'p-4' : 'p-4'}>{body}</div>

      {/* Right-Edge Drag-to-Resize Handle (Builder Mode) */}
      {isBuilderMode && onResizeSpan && (
        <div
          onPointerDown={startSpanResize}
          title="Drag right edge to resize width (3, 4, 6, 8, 9, or 12 columns)"
          className="absolute top-2 bottom-2 -right-2 w-4 flex items-center justify-center cursor-ew-resize z-20 opacity-0 group-hover:opacity-100 transition-opacity"
        >
          <div className="h-10 w-3 rounded-full border border-border-strong bg-surface shadow-panel flex items-center justify-center text-muted hover:border-accent hover:text-accent">
            <GripVertical className="w-3 h-3" />
          </div>
        </div>
      )}
    </div>
  );

  // 1. KPI / STAT COUNTER CARD
  if (widget.vizType === 'kpi') {
    const values: number[] = [];

    if (widget.includeForecast) {
      const primaryModel = selectedModels[0] ?? 'arimax';
      for (let h = 0; h < horizonWeeks; h++) {
        const wkVals = targetEntities.map((ent) => {
          const b = forecastBundles[ent.id];
          const chosen =
            settings.selectedModelByEntity[ent.id] ??
            b?.recommendedMethodId ??
            primaryModel;
          const u = b?.models[chosen]?.forecast52[h] ?? 0;
          const p = b?.assumedFuturePrices52[h] ?? 25;
          if (widget.yMetric === 'revenue') return u * p;
          if (widget.yMetric === 'price') return p;
          return u;
        });
        values.push(
          widget.yMetric === 'price'
            ? applyAggregation(wkVals, 'avg')
            : applyAggregation(wkVals, 'sum')
        );
      }
    } else {
      visibleHistWeeks
        .filter((wk) => allowedWeeks.has(wk))
        .forEach((wk) => {
          const wkVals: number[] = [];
          targetEntities.forEach((ent) => {
            const obs = dataset.observationsByEntity[ent.id]?.find(
              (o) => o.week === wk
            );
            if (obs) wkVals.push(getObservationMetricValue(obs, widget.yMetric));
          });
          if (wkVals.length > 0) {
            if (widget.aggregation === 'count') {
              values.push(...wkVals);
            } else {
              values.push(
                widget.yMetric === 'price' || widget.yMetric === 'discountPct'
                  ? applyAggregation(wkVals, 'avg')
                  : applyAggregation(wkVals, 'sum')
              );
            }
          }
        });
    }

    const resultVal = applyAggregation(values, widget.aggregation);

    return wrapCard(
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted truncate">
            {widget.title}
          </span>
          {isBuilderMode && (
            <span className="text-[10px] text-muted tabular-nums">
              {widget.span}/12
            </span>
          )}
        </div>
        <div className="text-2xl font-bold text-ink tabular-nums tracking-tight">
          {fmtVal(
            resultVal,
            widget.aggregation === 'count' ? false : isCurrency,
            widget.aggregation === 'count' ? false : isPct
          )}
        </div>
        <div className="text-xs text-muted tabular-nums">
          {AGG_LABELS[widget.aggregation]} ·{' '}
          {widget.includeForecast
            ? `Next ${horizonWeeks}W forecast`
            : `${allowedWeeks.size}W history`}
        </div>
      </div>,
      true
    );
  }

  // 2. HISTOGRAM
  if (widget.vizType === 'histogram') {
    const rawValues: number[] = [];
    targetEntities.forEach((ent) => {
      (dataset.observationsByEntity[ent.id] ?? []).forEach((obs) => {
        if (allowedWeeks.has(obs.week)) {
          const v = getObservationMetricValue(obs, widget.yMetric);
          if (v > 0 || widget.yMetric === 'discountPct') rawValues.push(v);
        }
      });
    });

    return wrapCard(
      <UniversalHistogramChart
        values={rawValues}
        binsCount={widget.histogramBins ?? 12}
        svgHeight={(widget.height ?? 320) - 72}
        isCurrency={isCurrency}
      />
    );
  }

  // 3. PIE / DONUT CHART
  if (widget.vizType === 'pie') {
    const groupField = widget.xAxis === 'week' ? 'product' : widget.xAxis;
    const buckets = new Map<string, number[]>();

    targetEntities.forEach((ent) => {
      (dataset.observationsByEntity[ent.id] ?? []).forEach((obs) => {
        if (!allowedWeeks.has(obs.week)) return;
        const key =
          groupField === 'region'
            ? ent.region
            : groupField === 'entity'
            ? ent.id
            : groupField === 'seasonEvent'
            ? obs.seasonEvent
            : groupField === 'promoStatus'
            ? obs.isPromo
              ? 'Discounted'
              : 'Regular Price'
            : ent.product;
        const list = buckets.get(key) ?? [];
        list.push(getObservationMetricValue(obs, widget.yMetric));
        buckets.set(key, list);
      });
    });

    const slices = Array.from(buckets.entries())
      .map(([label, arr]) => ({
        label,
        value: applyAggregation(arr, widget.aggregation),
      }))
      .sort((a, b) => b.value - a.value);

    return wrapCard(
      <UniversalPieDonutChart
        slices={slices}
        svgHeight={(widget.height ?? 320) - 72}
        isCurrency={widget.aggregation === 'count' ? false : isCurrency}
      />
    );
  }

  // 4. SCATTER PLOT
  if (widget.vizType === 'scatter') {
    const pts: { x: number; y: number; label: string }[] = [];
    targetEntities.forEach((ent) => {
      (dataset.observationsByEntity[ent.id] ?? []).forEach((obs) => {
        if (!allowedWeeks.has(obs.week) || obs.cleanSales <= 0) return;
        const xVal =
          widget.xAxis === 'price'
            ? obs.imputedPrice
            : widget.xAxis === 'promoStatus'
            ? obs.discountPct
            : obs.weekIndex + 1;
        const yVal = getObservationMetricValue(obs, widget.yMetric);
        pts.push({
          x: xVal,
          y: yVal,
          label: `${ent.id} · ${obs.week}`,
        });
      });
    });

    return wrapCard(
      <UniversalScatterChart
        points={pts}
        xLabel={widget.xAxis === 'price' ? 'Price (€)' : 'Index'}
        yLabel={METRIC_LABELS[widget.yMetric]}
        svgHeight={(widget.height ?? 320) - 72}
      />
    );
  }

  // 5. FORECASTING MODELS COMPARISON TABLE (All 10 Models!)
  if (widget.vizType === 'forecast_table') {
    const activeModelList = MODEL_CATALOG.filter((m) =>
      selectedModels.includes(m.id)
    );
    const rows = activeModelList.map((m) => {
      let mapeSum = 0;
      let biasSum = 0;
      let totalFc = 0;
      let sampleSummary = '';

      targetEntities.forEach((ent, idx) => {
        const b = forecastBundles[ent.id];
        const ev = b?.models[m.id];
        if (ev) {
          mapeSum += ev.mape;
          biasSum += ev.biasMpe;
          for (let h = 0; h < horizonWeeks; h++) {
            totalFc += ev.forecast52[h] ?? 0;
          }
          if (idx === 0) sampleSummary = ev.parameterSummary;
        }
      });

      const n = Math.max(1, targetEntities.length);
      const mape = mapeSum / n;
      const bias = biasSum / n;
      return {
        ...m,
        mape,
        accuracy: Math.max(0, 100 - mape),
        bias,
        totalFc,
        params: n === 1 ? sampleSummary : `${n} series avg`,
      };
    });

    const bestId = [...rows].sort((a, b) => a.mape - b.mape)[0]?.id;

    return wrapCard(
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-border bg-subtle text-muted">
              <th className="py-2.5 px-3 font-semibold">Forecasting Model</th>
              <th className="py-2.5 px-3 font-semibold">Details</th>
              <th className="py-2.5 px-3 font-semibold text-right">Holdout MAPE</th>
              <th className="py-2.5 px-3 font-semibold text-right">Accuracy</th>
              <th className="py-2.5 px-3 font-semibold text-right">Bias</th>
              <th className="py-2.5 px-3 font-semibold text-right">
                {horizonWeeks}W Forecast
              </th>
              {onUpdateSettings && (
                <th className="py-2.5 px-3 font-semibold text-right">Action</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-subtle/60">
                <td className="py-2.5 px-3 font-semibold text-ink">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: r.color }}
                    />
                    <span>{r.name}</span>
                    {r.id === bestId && (
                      <span className="rounded-full bg-semantic-success-bg px-2 py-0.5 text-[10px] font-semibold text-semantic-success">
                        Best Fit
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-2.5 px-3 text-muted">{r.params}</td>
                <td className="py-2.5 px-3 text-right font-semibold text-ink tabular-nums">
                  {r.mape.toFixed(1)}%
                </td>
                <td className="py-2.5 px-3 text-right text-muted tabular-nums">
                  {r.accuracy.toFixed(1)}%
                </td>
                <td className="py-2.5 px-3 text-right text-muted tabular-nums">
                  {r.bias >= 0 ? '+' : ''}
                  {r.bias.toFixed(1)}%
                </td>
                <td className="py-2.5 px-3 text-right font-semibold text-ink tabular-nums">
                  {Math.round(r.totalFc).toLocaleString()}
                </td>
                {onUpdateSettings && (
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = { ...settings.selectedModelByEntity };
                        targetEntities.forEach((ent) => {
                          next[ent.id] = r.id;
                        });
                        onUpdateSettings({ selectedModelByEntity: next });
                      }}
                      className="rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:border-accent hover:text-accent cursor-pointer"
                    >
                      Select
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // 6. DATA / SUMMARY & INTERACTIVE SCHEDULE TABLE
  if (widget.vizType === 'data_table') {
    return wrapCard(
      <div className="space-y-2.5">
        {onUpdateSettings && (
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const next = { ...settings.selectedModelByEntity };
                targetEntities.forEach((ent) => {
                  next[ent.id] =
                    forecastBundles[ent.id]?.recommendedMethodId ?? 'arimax';
                });
                onUpdateSettings({ selectedModelByEntity: next });
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-subtle px-2.5 py-1 text-xs font-medium text-ink hover:border-accent cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-accent" />
              Auto-Assign Best Model per Series
            </button>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-subtle text-muted">
                <th className="py-2.5 px-3 font-semibold">Series</th>
                <th className="py-2.5 px-3 font-semibold">Region</th>
                <th className="py-2.5 px-3 font-semibold">Product</th>
                <th className="py-2.5 px-3 font-semibold text-right">
                  Hist {AGG_LABELS[widget.aggregation]}
                </th>
                <th className="py-2.5 px-3 font-semibold">Selected Model</th>
                <th className="py-2.5 px-3 font-semibold text-right">MAPE</th>
                <th className="py-2.5 px-3 font-semibold text-right">
                  Planned Price (€)
                </th>
                <th className="py-2.5 px-3 font-semibold text-right">
                  {horizonWeeks}W Forecast
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {targetEntities.map((ent) => {
                const obs = (dataset.observationsByEntity[ent.id] ?? []).filter(
                  (o) => allowedWeeks.has(o.week)
                );
                const histStat = applyAggregation(
                  obs.map((o) => getObservationMetricValue(o, widget.yMetric)),
                  widget.aggregation
                );
                const b = forecastBundles[ent.id];
                const chosen =
                  settings.selectedModelByEntity[ent.id] ??
                  b?.recommendedMethodId ??
                  'arimax';
                const ev = b?.models[chosen];
                const fcTotal = (ev?.forecast52 ?? [])
                  .slice(0, horizonWeeks)
                  .reduce((a, v) => a + v, 0);
                const plannedP = b?.assumedFuturePrices52[0] ?? 25;

                return (
                  <tr key={ent.id} className="hover:bg-subtle/60">
                    <td className="py-2 px-3 font-semibold text-ink">{ent.id}</td>
                    <td className="py-2 px-3 text-muted">{ent.region}</td>
                    <td className="py-2 px-3 text-muted">{ent.product}</td>
                    <td className="py-2 px-3 text-right font-medium text-ink tabular-nums">
                      {fmtVal(
                        histStat,
                        widget.aggregation === 'count' ? false : isCurrency,
                        isPct
                      )}
                    </td>
                    <td className="py-2 px-3">
                      {onUpdateSettings ? (
                        <select
                          value={chosen}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            onUpdateSettings({
                              selectedModelByEntity: {
                                ...settings.selectedModelByEntity,
                                [ent.id]: e.target.value as ForecastMethodId,
                              },
                            })
                          }
                          className="rounded-md border border-border bg-subtle px-2 py-1 text-xs font-medium text-ink focus:border-accent focus:outline-none"
                        >
                          {MODEL_CATALOG.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.shortLabel}
                              {m.id === b?.recommendedMethodId ? ' (Best)' : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span>{ev?.shortLabel}</span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right text-muted tabular-nums">
                      {(ev?.mape ?? 0).toFixed(1)}%
                    </td>
                    <td className="py-2 px-3 text-right">
                      {onUpdateSettings ? (
                        <input
                          type="number"
                          step="0.5"
                          min="1"
                          value={plannedP}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            if (!Number.isFinite(num) || num <= 0) return;
                            const overridesForAllWeeks: Record<number, number> = {};
                            for (let h = 0; h < 52; h++) {
                              overridesForAllWeeks[h] = num;
                            }
                            onUpdateSettings({
                              weeklyPriceOverridesByEntity: {
                                ...settings.weeklyPriceOverridesByEntity,
                                [ent.id]: overridesForAllWeeks,
                              },
                            });
                          }}
                          className="w-20 rounded-md border border-border bg-surface px-2 py-1 text-right text-xs font-medium text-ink tabular-nums focus:border-accent focus:outline-none"
                        />
                      ) : (
                        <span>€{plannedP.toFixed(2)}</span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right font-semibold text-ink tabular-nums">
                      {Math.round(fcTotal).toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 7. LINE / BAR / AREA CHART (Supports both Timeline X-Axis with Multi-Model Forecast AND Categorical X-Axis!)
  const mode: 'line' | 'bar' | 'area' =
    widget.vizType === 'bar'
      ? 'bar'
      : widget.vizType === 'area'
      ? 'area'
      : 'line';

  if (widget.xAxis === 'week') {
    const histFiltered = visibleHistWeeks.filter((w) => allowedWeeks.has(w));
    const points: CartesianPoint[] = histFiltered.map((wk, idx, arr) => {
      const wkVals: number[] = [];
      targetEntities.forEach((ent) => {
        const obs = dataset.observationsByEntity[ent.id]?.find(
          (o) => o.week === wk
        );
        if (obs) wkVals.push(getObservationMetricValue(obs, widget.yMetric));
      });
      const actualAgg = applyAggregation(wkVals, widget.aggregation);
      const valuesMap: Record<string, number | null> = {
        actual: actualAgg,
      };

      // Seamlessly connect last historical week to forecast lines
      if (
        widget.includeForecast &&
        idx === arr.length - 1 &&
        (widget.yMetric === 'units' || widget.yMetric === 'revenue')
      ) {
        selectedModels.forEach((mId) => {
          valuesMap[`fc_${mId}`] = actualAgg;
        });
      }

      return {
        xLabel: wk.slice(2),
        fullLabel: wk,
        isForecast: false,
        values: valuesMap,
      };
    });

    if (
      widget.includeForecast &&
      (widget.yMetric === 'units' || widget.yMetric === 'revenue')
    ) {
      const futureSlice = dataset.extended52Weeks.slice(0, horizonWeeks);
      const primaryModel = selectedModels[0] ?? 'arimax';

      futureSlice.forEach((wk, hIdx) => {
        const valuesMap: Record<string, number | null> = {};
        selectedModels.forEach((mId) => {
          const perEntVals = targetEntities.map((ent) => {
            const b = forecastBundles[ent.id];
            const u = b?.models[mId]?.forecast52[hIdx] ?? 0;
            const p = b?.assumedFuturePrices52[hIdx] ?? 25;
            return widget.yMetric === 'revenue' ? u * p : u;
          });
          valuesMap[`fc_${mId}`] = applyAggregation(
            perEntVals,
            widget.aggregation === 'count' ? 'sum' : widget.aggregation
          );
        });

        const ciLows = targetEntities.map(
          (ent) => forecastBundles[ent.id]?.models[primaryModel]?.ciLow52[hIdx] ?? 0
        );
        const ciHighs = targetEntities.map(
          (ent) => forecastBundles[ent.id]?.models[primaryModel]?.ciHigh52[hIdx] ?? 0
        );

        points.push({
          xLabel: wk.slice(2),
          fullLabel: wk,
          isForecast: true,
          ciLow: applyAggregation(
            ciLows,
            widget.aggregation === 'count' ? 'sum' : widget.aggregation
          ),
          ciHigh: applyAggregation(
            ciHighs,
            widget.aggregation === 'count' ? 'sum' : widget.aggregation
          ),
          values: valuesMap,
        });
      });
    }

    const seriesSpecs: CartesianSeries[] = [
      { key: 'actual', label: METRIC_LABELS[widget.yMetric], color: '#111827' },
      ...(widget.includeForecast &&
      (widget.yMetric === 'units' || widget.yMetric === 'revenue')
        ? selectedModels.map((mId) => {
            const cat = MODEL_CATALOG.find((m) => m.id === mId)!;
            return {
              key: `fc_${mId}`,
              label: cat.shortLabel,
              color: cat.color,
            };
          })
        : []),
    ];

    return wrapCard(
      <UniversalCartesianChart
        data={points}
        series={seriesSpecs}
        mode={mode}
        svgHeight={(widget.height ?? 320) - 72}
        showConfidence={widget.includeForecast && widget.showConfidence}
        forecastStartIndex={
          widget.includeForecast ? histFiltered.length - 1 : undefined
        }
        isCurrency={widget.aggregation === 'count' ? false : isCurrency}
        isPct={isPct}
      />
    );
  }

  // Categorical X-Axis (Product, Region, Entity, Season, Promo Status)
  const groupBuckets = new Map<string, number[]>();
  targetEntities.forEach((ent) => {
    (dataset.observationsByEntity[ent.id] ?? []).forEach((obs) => {
      if (!allowedWeeks.has(obs.week)) return;
      const gKey =
        widget.xAxis === 'region'
          ? ent.region
          : widget.xAxis === 'entity'
          ? ent.id
          : widget.xAxis === 'seasonEvent'
          ? obs.seasonEvent
          : widget.xAxis === 'promoStatus'
          ? obs.isPromo
            ? 'Discounted'
            : 'Regular Price'
          : ent.product;
      const arr = groupBuckets.get(gKey) ?? [];
      arr.push(getObservationMetricValue(obs, widget.yMetric));
      groupBuckets.set(gKey, arr);
    });
  });

  const catPoints: CartesianPoint[] = Array.from(groupBuckets.entries()).map(
    ([gKey, vals]) => ({
      xLabel: gKey,
      fullLabel: gKey,
      values: { val: applyAggregation(vals, widget.aggregation) },
    })
  );

  return wrapCard(
    <UniversalCartesianChart
      data={catPoints}
      series={[
        {
          key: 'val',
          label: `${AGG_LABELS[widget.aggregation]} ${METRIC_LABELS[widget.yMetric]}`,
          color: '#1b64be',
        },
      ]}
      mode={mode}
      svgHeight={(widget.height ?? 320) - 72}
      isCurrency={widget.aggregation === 'count' ? false : isCurrency}
      isPct={isPct}
    />
  );
}
