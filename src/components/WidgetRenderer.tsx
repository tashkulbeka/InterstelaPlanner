'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Maximize2,
  Minimize2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { MODEL_CATALOG } from '@/lib/analyticsEngine';
import { collectDatasetExceptions } from '@/lib/datasetEngine';
import {
  ElasticitySvgScatter,
  PromoUpliftSvgChart,
  SeriesTimeChart,
  SvgSeriesSpec,
  TimeChartPoint,
} from '@/components/InteractiveSvgCharts';
import { MultiCheckboxDropdown } from '@/components/MultiCheckboxDropdown';
import { TABLE_COLUMNS_BY_TYPE } from '@/components/ViewConstructorModal';
import type {
  CanonicalDataset,
  CanonicalEntity,
  ChartStyleType,
  EntityForecastBundle,
  EntityPromoSummary,
  ForecastMethodId,
  FuturePriceStrategy,
  ImputationMethod,
  PlannerRuntimeSettings,
  ReferencePriceRule,
  WidgetConfig,
} from '@/types/studio';

const ENTITY_PALETTE = [
  '#1b64be',
  '#f47230',
  '#008a6e',
  '#b87400',
  '#14213d',
  '#0284c7',
  '#c2410c',
  '#475569',
];

interface WidgetRendererProps {
  widget: WidgetConfig;
  dataset: CanonicalDataset;
  filteredEntities: CanonicalEntity[];
  visibleHistWeeks: string[];
  horizonWeeks: number;
  selectedModels: ForecastMethodId[];
  forecastBundles: Record<string, EntityForecastBundle>;
  promoSummaries: Record<string, EntityPromoSummary>;
  settings: PlannerRuntimeSettings;
  promoFilterValues: string[];
  seasonFilterValues: string[];
  onUpdateWidget: (patch: Partial<WidgetConfig>) => void;
  onMoveWidget: (dir: -1 | 1) => void;
  onDeleteWidget: () => void;
  onUpdateSettings: (patch: Partial<PlannerRuntimeSettings>) => void;
  onExportCsv: () => void;
}

function fmtInt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

function fmtCompactEur(n: number): string {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${sign}€${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}€${(abs / 1_000).toFixed(1)}k`;
  return `${sign}€${Math.round(abs)}`;
}

export function WidgetRenderer({
  widget,
  dataset,
  filteredEntities,
  visibleHistWeeks,
  horizonWeeks,
  selectedModels,
  forecastBundles,
  promoSummaries,
  settings,
  promoFilterValues,
  seasonFilterValues,
  onUpdateWidget,
  onMoveWidget,
  onDeleteWidget,
  onUpdateSettings,
  onExportCsv,
}: WidgetRendererProps) {
  const [dqFilterType, setDqFilterType] = useState<string>('All');
  const [sortCol, setSortCol] = useState<string>(widget.sortBy ?? 'total');
  const [sortAsc, setSortAsc] = useState<boolean>(widget.sortDir === 'asc');

  const futureWeeksSlice = useMemo(
    () => dataset.extended52Weeks.slice(0, horizonWeeks),
    [dataset.extended52Weeks, horizonWeeks]
  );

  // Filter historical weeks further by season/promo multi-checkboxes when subsetted
  const allowedHistWeekSet = useMemo(() => {
    const baseSet = new Set(visibleHistWeeks);
    if (
      (promoFilterValues.length === 0 || promoFilterValues.length >= 2) &&
      (seasonFilterValues.length === 0 || seasonFilterValues.length >= 4)
    ) {
      return baseSet;
    }

    const filtered = new Set<string>();
    visibleHistWeeks.forEach((wk) => {
      let promoMatch = true;
      if (promoFilterValues.length === 1) {
        const wantPromo = promoFilterValues[0] === 'Discounted Week';
        const anyPromo = filteredEntities.some((ent) => {
          const o = dataset.observationsByEntity[ent.id]?.find((x) => x.week === wk);
          return Boolean(o?.isPromo);
        });
        promoMatch = wantPromo ? anyPromo : !anyPromo;
      }

      let seasonMatch = true;
      if (seasonFilterValues.length > 0 && seasonFilterValues.length < 4) {
        const refObs = dataset.observationsByEntity[filteredEntities[0]?.id]?.find(
          (x) => x.week === wk
        );
        seasonMatch = refObs ? seasonFilterValues.includes(refObs.seasonEvent) : true;
      }

      if (promoMatch && seasonMatch) filtered.add(wk);
    });
    return filtered;
  }, [
    visibleHistWeeks,
    promoFilterValues,
    seasonFilterValues,
    filteredEntities,
    dataset.observationsByEntity,
  ]);

  // Aggregate KPIs for current scope
  const scopeStats = useMemo(() => {
    let histUnits = 0;
    let forecastUnits = 0;
    let forecastRev = 0;
    let mapeSum = 0;
    let mapeCnt = 0;
    let promoNetRev = 0;
    let promoWeeks = 0;
    let promoProfitable = 0;

    filteredEntities.forEach((ent) => {
      const obs = dataset.observationsByEntity[ent.id] ?? [];
      obs.forEach((o) => {
        if (allowedHistWeekSet.has(o.week)) {
          histUnits += o.rawSales ?? 0;
        }
      });

      const bundle = forecastBundles[ent.id];
      if (bundle) {
        const chosen =
          settings.selectedModelByEntity[ent.id] ?? bundle.recommendedMethodId;
        const mEval = bundle.models[chosen];
        if (mEval) {
          mapeSum += mEval.mape;
          mapeCnt++;
          for (let h = 0; h < horizonWeeks; h++) {
            const u = mEval.forecast52[h] ?? 0;
            const p = bundle.assumedFuturePrices52[h] ?? 25;
            forecastUnits += u;
            forecastRev += u * p;
          }
        }
      }

      const ps = promoSummaries[ent.id];
      if (ps) {
        promoNetRev += ps.netRevenueImpact;
        promoWeeks += ps.promoWeeksCount;
        promoProfitable += ps.profitableRevCount;
      }
    });

    const avgMape = mapeCnt > 0 ? mapeSum / mapeCnt : 0;
    return {
      histUnits,
      forecastUnits,
      forecastRev,
      avgMape,
      promoNetRev,
      promoWeeks,
      promoProfitable,
    };
  }, [
    filteredEntities,
    dataset.observationsByEntity,
    allowedHistWeekSet,
    forecastBundles,
    settings.selectedModelByEntity,
    horizonWeeks,
    promoSummaries,
  ]);

  // Card Shell Header with Live Manipulation Toolbar
  const colDefs = TABLE_COLUMNS_BY_TYPE[widget.type];
  const activeCols =
    widget.visibleColumns ?? (colDefs ? colDefs.map((c) => c.key) : []);

  const renderCardHeader = (extraControls?: React.ReactNode) => (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5 bg-subtle/50">
      <div className="flex items-center gap-2 min-w-0">
        <h3 className="text-[13px] font-bold text-ink truncate">{widget.title}</h3>
        <span className="shrink-0 whitespace-nowrap rounded bg-surface border border-border px-1.5 py-0.5 text-[10px] font-semibold text-muted tabular-nums">
          {filteredEntities.length}{' '}
          {filteredEntities.length === 1 ? 'SKU' : 'SKUs'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {extraControls}

        {colDefs && (
          <MultiCheckboxDropdown
            label="Cols"
            compact
            placeholderAll="All Cols"
            options={colDefs.map((c) => ({ value: c.key, label: c.label }))}
            selected={activeCols}
            onChange={(next) => onUpdateWidget({ visibleColumns: next })}
          />
        )}

        <button
          type="button"
          onClick={() =>
            onUpdateWidget({ span: widget.span === 12 ? 6 : 12 })
          }
          className="rounded border border-border bg-surface p-1 text-muted hover:text-ink"
          title={widget.span === 12 ? 'Half width (6/12)' : 'Full width (12/12)'}
        >
          {widget.span === 12 ? (
            <Minimize2 className="w-3.5 h-3.5" strokeWidth={1.7} />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.7} />
          )}
        </button>
        <button
          type="button"
          onClick={() => onMoveWidget(-1)}
          className="rounded border border-border bg-surface p-1 text-muted hover:text-ink"
          title="Move block up"
        >
          <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.7} />
        </button>
        <button
          type="button"
          onClick={() => onMoveWidget(1)}
          className="rounded border border-border bg-surface p-1 text-muted hover:text-ink"
          title="Move block down"
        >
          <ArrowDown className="w-3.5 h-3.5" strokeWidth={1.7} />
        </button>
        <button
          type="button"
          onClick={onDeleteWidget}
          className="rounded border border-border bg-surface p-1 text-muted hover:text-semantic-danger"
          title="Remove block from view"
        >
          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.7} />
        </button>
      </div>
    </div>
  );

  // 1. KPI STRIP
  if (widget.type === 'kpi_strip') {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-lg border border-border bg-surface px-4 py-3.5 shadow-panel">
          <div className="text-xs font-semibold text-muted">
            Historical Volume ({allowedHistWeekSet.size}W)
          </div>
          <div className="mt-1 text-2xl font-bold text-ink tabular-nums">
            {fmtInt(scopeStats.histUnits)}
          </div>
          <div className="mt-1 text-[11px] text-muted tabular-nums">
            Avg{' '}
            {fmtInt(
              scopeStats.histUnits / Math.max(1, allowedHistWeekSet.size)
            )}{' '}
            u / week
          </div>
        </div>

        <div className="rounded-lg border border-border bg-surface px-4 py-3.5 shadow-panel">
          <div className="text-xs font-semibold text-muted">
            Forecast Volume ({horizonWeeks}W)
          </div>
          <div className="mt-1 text-2xl font-bold text-ink tabular-nums">
            {fmtInt(scopeStats.forecastUnits)}
          </div>
          <div className="mt-1 text-[11px] font-medium text-accent tabular-nums">
            {fmtInt(scopeStats.forecastUnits / Math.max(1, horizonWeeks))} u /
            wk projected
          </div>
        </div>

        <div className="rounded-lg border border-border bg-surface px-4 py-3.5 shadow-panel">
          <div className="text-xs font-semibold text-muted">
            Projected Revenue ({horizonWeeks}W)
          </div>
          <div className="mt-1 text-2xl font-bold text-ink tabular-nums">
            {fmtCompactEur(scopeStats.forecastRev)}
          </div>
          <div className="mt-1 text-[11px] text-muted tabular-nums">
            Strategy: {settings.futurePriceStrategy.replace(/_/g, ' ')}
          </div>
        </div>

        <div className="rounded-lg border border-border bg-surface px-4 py-3.5 shadow-panel">
          <div className="text-xs font-semibold text-muted">
            Holdout MAPE · Promo Net Δ
          </div>
          <div className="mt-1 flex items-baseline gap-2.5">
            <span className="text-2xl font-bold text-ink tabular-nums">
              {scopeStats.avgMape.toFixed(1)}%
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums ${
                scopeStats.promoNetRev >= 0
                  ? 'bg-semantic-success-bg text-semantic-success'
                  : 'bg-semantic-danger-bg text-semantic-danger'
              }`}
            >
              {scopeStats.promoNetRev >= 0 ? '+' : ''}
              {fmtCompactEur(scopeStats.promoNetRev)}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-muted tabular-nums">
            {scopeStats.promoProfitable}/{scopeStats.promoWeeks} promo wks
            revenue-positive
          </div>
        </div>
      </div>
    );
  }

  // 2. DEMAND & MULTI-MODEL FORECAST GRAPH
  if (widget.type === 'demand_chart') {
    const aggMode = widget.aggregation ?? 'sum';
    const denom = aggMode === 'mean' ? Math.max(1, filteredEntities.length) : 1;
    const style = widget.chartStyle ?? 'line';

    const histFiltered = visibleHistWeeks.filter((wk) =>
      allowedHistWeekSet.has(wk)
    );

    const chartPoints: TimeChartPoint[] = [
      ...histFiltered.map((wk, idx, arr) => {
        let actualSum = 0;
        let baseSum = 0;
        let promoCount = 0;
        const vals: Record<string, number | null> = {};

        filteredEntities.forEach((ent) => {
          const obs = dataset.observationsByEntity[ent.id]?.find(
            (o) => o.week === wk
          );
          const u = obs?.rawSales ?? 0;
          actualSum += u;
          baseSum += promoSummaries[ent.id]?.baselineByWeek[wk] ?? u;
          if (obs?.isPromo) promoCount++;
          vals[ent.id] = u;
          vals[ent.region] = (vals[ent.region] ?? 0) + u;
        });

        vals.actual = Math.round(actualSum / denom);
        vals.baseline = Math.round(baseSum / denom);

        if (idx === arr.length - 1) {
          selectedModels.forEach((mId) => {
            vals[`fc_${mId}`] = Math.round(actualSum / denom);
          });
        }

        return {
          week: wk.slice(2),
          fullWeek: wk,
          isForecast: false,
          isPromo: promoCount > 0,
          values: vals,
        };
      }),
      ...futureWeeksSlice.map((wk, hIdx) => {
        const vals: Record<string, number | null> = {};
        let ciLowSum = 0;
        let ciHighSum = 0;
        const primaryModel = selectedModels[0] ?? 'arimax';

        selectedModels.forEach((mId) => {
          let sumM = 0;
          filteredEntities.forEach((ent) => {
            const b = forecastBundles[ent.id];
            sumM += b?.models[mId]?.forecast52[hIdx] ?? 0;
          });
          vals[`fc_${mId}`] = Math.round(sumM / denom);
        });

        filteredEntities.forEach((ent) => {
          const b = forecastBundles[ent.id];
          const chosen =
            settings.selectedModelByEntity[ent.id] ??
            b?.recommendedMethodId ??
            primaryModel;
          const fcVal = b?.models[chosen]?.forecast52[hIdx] ?? 0;
          vals[ent.id] = Math.round(fcVal);
          vals[ent.region] = (vals[ent.region] ?? 0) + Math.round(fcVal);
          ciLowSum += b?.models[primaryModel]?.ciLow52[hIdx] ?? fcVal * 0.8;
          ciHighSum += b?.models[primaryModel]?.ciHigh52[hIdx] ?? fcVal * 1.2;
        });

        return {
          week: wk.slice(2),
          fullWeek: wk,
          isForecast: true,
          ciLow: Math.round(ciLowSum / denom),
          ciHigh: Math.round(ciHighSum / denom),
          values: vals,
        };
      }),
    ];

    const uniqueRegions = Array.from(
      new Set(filteredEntities.map((e) => e.region))
    );

    const seriesSpecs: SvgSeriesSpec[] =
      aggMode === 'by_entity'
        ? filteredEntities.slice(0, 8).map((ent, idx) => ({
            key: ent.id,
            label: ent.id,
            color: ENTITY_PALETTE[idx % ENTITY_PALETTE.length],
          }))
        : aggMode === 'by_region'
        ? uniqueRegions.map((reg, idx) => ({
            key: reg,
            label: reg,
            color: ENTITY_PALETTE[idx % ENTITY_PALETTE.length],
          }))
        : [
            ...(widget.showActuals !== false
              ? [
                  {
                    key: 'actual',
                    label: 'Actual Units',
                    color: '#14213d',
                    asBar: style === 'composed',
                  },
                ]
              : []),
            ...(widget.showBaseline !== false
              ? [
                  {
                    key: 'baseline',
                    label: 'Regular Baseline',
                    color: '#94a3b8',
                    dashed: true,
                  },
                ]
              : []),
            ...(widget.showForecasts !== false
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

    return (
      <div className="rounded-lg border border-border bg-surface shadow-panel overflow-hidden">
        {renderCardHeader(
          <>
            <select
              value={style}
              onChange={(e) =>
                onUpdateWidget({ chartStyle: e.target.value as ChartStyleType })
              }
              className="rounded border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-ink"
            >
              <option value="line">Line</option>
              <option value="area">Area</option>
              <option value="bar">Bar</option>
              <option value="composed">Bar + Line</option>
            </select>
            <select
              value={aggMode}
              onChange={(e) =>
                onUpdateWidget({
                  aggregation: e.target.value as WidgetConfig['aggregation'],
                })
              }
              className="rounded border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-ink"
            >
              <option value="sum">Sum</option>
              <option value="mean">Mean</option>
              <option value="by_entity">By Entity</option>
              <option value="by_region">By Region</option>
            </select>
            <label className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-1 text-[11px] font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={widget.showBaseline !== false}
                onChange={(e) =>
                  onUpdateWidget({ showBaseline: e.target.checked })
                }
                className="h-3 w-3 accent-[#1b64be]"
              />
              Baseline
            </label>
            <label className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-1 text-[11px] font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={widget.showConfidence !== false}
                onChange={(e) =>
                  onUpdateWidget({ showConfidence: e.target.checked })
                }
                className="h-3 w-3 accent-[#1b64be]"
              />
              80% CI
            </label>
          </>
        )}

        <div className="p-3" style={{ height: widget.height ?? 340 }}>
          <SeriesTimeChart
            data={chartPoints}
            series={seriesSpecs}
            height={(widget.height ?? 340) - 44}
            chartStyle={style}
            showConfidence={aggMode !== 'by_entity' && aggMode !== 'by_region' && widget.showConfidence !== false}
            showPromoBands={widget.showPromoBands !== false}
            forecastStartIndex={histFiltered.length}
          />
        </div>
      </div>
    );
  }

  // 3. HISTORICAL & PLANNED UNIT PRICE GRAPH
  if (widget.type === 'price_chart') {
    const style = widget.chartStyle ?? 'line';
    const histFiltered = visibleHistWeeks.filter((wk) =>
      allowedHistWeekSet.has(wk)
    );

    const pricePoints: TimeChartPoint[] = [
      ...histFiltered.map((wk, idx, arr) => {
        let pSum = 0;
        let regSum = 0;
        let cnt = 0;
        let anyImputed = false;
        filteredEntities.forEach((ent) => {
          const o = dataset.observationsByEntity[ent.id]?.find(
            (x) => x.week === wk
          );
          if (o?.imputedPrice) {
            pSum += o.imputedPrice;
            regSum += o.regularPrice;
            cnt++;
            if (o.isPriceImputed) anyImputed = true;
          }
        });
        const avgP = cnt > 0 ? Number((pSum / cnt).toFixed(2)) : null;
        const avgReg = cnt > 0 ? Number((regSum / cnt).toFixed(2)) : null;
        return {
          week: wk.slice(2),
          fullWeek: wk,
          isForecast: false,
          isImputed: anyImputed,
          values: {
            actualPrice: avgP,
            refPrice: avgReg,
            plannedPrice: idx === arr.length - 1 ? avgP : null,
          },
        };
      }),
      ...futureWeeksSlice.map((wk, hIdx) => {
        let fSum = 0;
        filteredEntities.forEach((ent) => {
          fSum += forecastBundles[ent.id]?.assumedFuturePrices52[hIdx] ?? 25;
        });
        const avgF = Number(
          (fSum / Math.max(1, filteredEntities.length)).toFixed(2)
        );
        return {
          week: wk.slice(2),
          fullWeek: wk,
          isForecast: true,
          values: {
            actualPrice: null,
            refPrice: null,
            plannedPrice: avgF,
          },
        };
      }),
    ];

    return (
      <div className="rounded-lg border border-border bg-surface shadow-panel overflow-hidden">
        {renderCardHeader(
          <select
            value={style}
            onChange={(e) =>
              onUpdateWidget({ chartStyle: e.target.value as ChartStyleType })
            }
            className="rounded border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-ink"
          >
            <option value="line">Line</option>
            <option value="area">Area</option>
            <option value="bar">Bar</option>
          </select>
        )}
        <div className="p-3" style={{ height: widget.height ?? 340 }}>
          <SeriesTimeChart
            data={pricePoints}
            series={[
              { key: 'actualPrice', label: 'Observed EUR', color: '#1b64be' },
              {
                key: 'refPrice',
                label: 'Ref Price',
                color: '#94a3b8',
                dashed: true,
              },
              { key: 'plannedPrice', label: 'Planned EUR', color: '#f47230' },
            ]}
            height={(widget.height ?? 340) - 44}
            chartStyle={style}
            showImputedDots={widget.showImputedDots !== false}
            imputedSeriesKey="actualPrice"
            yPrefix="€"
            forecastStartIndex={histFiltered.length}
          />
        </div>
      </div>
    );
  }

  // 4. PROMO UPLIFT VS BASELINE GRAPH
  if (widget.type === 'promo_uplift_chart') {
    const allEvents = filteredEntities
      .flatMap((ent) => promoSummaries[ent.id]?.events ?? [])
      .filter((ev) => allowedHistWeekSet.has(ev.week))
      .sort((a, b) => a.week.localeCompare(b.week))
      .slice(-36);

    const chartRows = allEvents.map((ev) => ({
      label: ev.week.slice(5),
      fullWeek: ev.week,
      entityId: ev.entityId,
      actual: Math.round(ev.actualUnits),
      baseline: Math.round(ev.baselineUnits),
      netRev: Math.round(ev.netRevenueDelta),
      paysOff: ev.paysOffRevenue,
    }));

    return (
      <div className="rounded-lg border border-border bg-surface shadow-panel overflow-hidden">
        {renderCardHeader()}
        <div className="p-3" style={{ height: widget.height ?? 340 }}>
          <PromoUpliftSvgChart
            rows={chartRows}
            height={(widget.height ?? 340) - 44}
          />
        </div>
      </div>
    );
  }

  // 5. ELASTICITY SCATTER
  if (widget.type === 'elasticity_scatter') {
    const pts = filteredEntities.flatMap((ent) =>
      (promoSummaries[ent.id]?.scatterPoints ?? []).map((p) => ({
        ...p,
        entity: ent.id,
      }))
    );
    const avgBeta =
      filteredEntities.reduce(
        (s, e) => s + (promoSummaries[e.id]?.elasticityBeta ?? 0),
        0
      ) / Math.max(1, filteredEntities.length);
    const avg10Cut =
      filteredEntities.reduce(
        (s, e) => s + (promoSummaries[e.id]?.upliftPer10PctCut ?? 0),
        0
      ) / Math.max(1, filteredEntities.length);

    return (
      <div className="rounded-lg border border-border bg-surface shadow-panel overflow-hidden">
        {renderCardHeader(
          <span className="shrink-0 whitespace-nowrap rounded bg-accent-soft px-2 py-0.5 text-[11px] font-mono font-semibold text-accent tabular-nums">
            β = {avgBeta.toFixed(2)} · 10% Cut: {avg10Cut >= 0 ? '+' : ''}
            {avg10Cut.toFixed(1)}% u
          </span>
        )}
        <div className="p-3" style={{ height: widget.height ?? 340 }}>
          <ElasticitySvgScatter
            points={pts}
            slopeBeta={avgBeta}
            height={(widget.height ?? 340) - 44}
          />
        </div>
      </div>
    );
  }

  // 6. WEEKLY PRICE SIMULATOR & MODEL SCHEDULE TABLE
  if (widget.type === 'price_simulator_table') {
    const targetEntity = filteredEntities[0] ?? dataset.entities[0];
    const bundle = forecastBundles[targetEntity.id];
    const overrides =
      settings.weeklyPriceOverridesByEntity[targetEntity.id] ?? {};
    const displayWeeks = futureWeeksSlice.slice(0, Math.min(26, horizonWeeks));

    const updateSingleWeekPrice = (hIdx: number, val: string) => {
      const num = Number(val);
      const nextMap = { ...overrides };
      if (!val || Number.isNaN(num) || num <= 0) {
        delete nextMap[hIdx];
      } else {
        nextMap[hIdx] = num;
      }
      onUpdateSettings({
        weeklyPriceOverridesByEntity: {
          ...settings.weeklyPriceOverridesByEntity,
          [targetEntity.id]: nextMap,
        },
      });
    };

    return (
      <div className="rounded-lg border border-border bg-surface shadow-panel overflow-hidden">
        {renderCardHeader(
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[11px] font-medium text-muted">
              Editing Price for <strong className="text-ink">{targetEntity.id}</strong>:
            </span>
            <select
              value={settings.futurePriceStrategy}
              onChange={(e) =>
                onUpdateSettings({
                  futurePriceStrategy: e.target.value as FuturePriceStrategy,
                })
              }
              className="rounded border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-ink"
            >
              <option value="last_regular">Recent Regular Price</option>
              <option value="last_observed">Last Observed Price</option>
              <option value="seasonal_prior_year">Prior-Year Seasonal</option>
              <option value="custom_adjustment">Global Adjustment Δ%</option>
            </select>
            {settings.futurePriceStrategy === 'custom_adjustment' && (
              <div className="inline-flex items-center gap-1">
                <span className="text-[11px] text-muted">Δ%:</span>
                <input
                  type="number"
                  step={5}
                  min={-60}
                  max={60}
                  value={settings.globalPriceDeltaPct}
                  onChange={(e) =>
                    onUpdateSettings({
                      globalPriceDeltaPct: Number(e.target.value) || 0,
                    })
                  }
                  className="w-16 rounded border border-border bg-surface px-1.5 py-0.5 text-xs font-semibold text-ink tabular-nums"
                />
              </div>
            )}
            {Object.keys(overrides).length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    weeklyPriceOverridesByEntity: {
                      ...settings.weeklyPriceOverridesByEntity,
                      [targetEntity.id]: {},
                    },
                  })
                }
                className="rounded border border-border bg-subtle px-2 py-0.5 text-[11px] font-semibold text-accent"
              >
                Reset Cells
              </button>
            )}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-subtle text-muted">
                <th className="py-2 px-3 font-semibold sticky left-0 bg-subtle z-10 min-w-[165px]">
                  Series / Model ({targetEntity.id})
                </th>
                <th className="py-2 px-3 font-semibold text-right min-w-[85px]">
                  {displayWeeks.length}W Sum
                </th>
                {displayWeeks.map((wk, i) => (
                  <th
                    key={wk}
                    className="py-2 px-2 font-mono text-[11px] font-semibold text-right min-w-[74px]"
                  >
                    W{i + 1}
                    <div className="text-[10px] font-normal text-muted">
                      {wk.slice(5)}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {/* Editable Planned Price Row */}
              <tr className="bg-accent-soft/35">
                <td className="py-2 px-3 font-bold text-ink sticky left-0 bg-[#f4f8fe] z-10">
                  Planned Price (EUR)
                </td>
                <td className="py-2 px-3 text-right font-mono font-semibold text-muted tabular-nums">
                  €
                  {(
                    displayWeeks.reduce(
                      (s, _, i) => s + (bundle?.assumedFuturePrices52[i] ?? 0),
                      0
                    ) / Math.max(1, displayWeeks.length)
                  ).toFixed(2)}
                </td>
                {displayWeeks.map((wk, hIdx) => {
                  const val = bundle?.assumedFuturePrices52[hIdx] ?? 25;
                  const isEdited = overrides[hIdx] !== undefined;
                  return (
                    <td key={wk} className="py-1.5 px-1.5 text-right">
                      <input
                        type="number"
                        step="0.5"
                        min="1"
                        value={val}
                        onChange={(e) => updateSingleWeekPrice(hIdx, e.target.value)}
                        className={`w-16 rounded border px-1.5 py-1 text-right font-mono text-xs tabular-nums focus:border-accent focus:outline-none ${
                          isEdited
                            ? 'border-accent bg-accent-soft font-bold text-accent'
                            : 'border-border bg-surface text-ink'
                        }`}
                      />
                    </td>
                  );
                })}
              </tr>

              {/* Selected Models Forecast Rows */}
              {selectedModels.map((mId) => {
                const mEval = bundle?.models[mId];
                if (!mEval) return null;
                const rowVals = displayWeeks.map(
                  (_, i) => Math.round(mEval.forecast52[i] ?? 0)
                );
                const total = rowVals.reduce((a, b) => a + b, 0);
                return (
                  <tr key={mId} className="hover:bg-subtle/60">
                    <td className="py-2 px-3 font-semibold text-ink sticky left-0 bg-surface z-10">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: mEval.color }}
                        />
                        <span>{mEval.shortLabel}</span>
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-ink tabular-nums">
                      {fmtInt(total)}
                    </td>
                    {rowVals.map((v, idx) => (
                      <td
                        key={idx}
                        className="py-2 px-2 text-right text-ink tabular-nums"
                      >
                        {fmtInt(v)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 7. MODEL ACCURACY & BIAS COMPARISON TABLE
  if (widget.type === 'model_table') {
    const modelRows = MODEL_CATALOG.filter((m) =>
      selectedModels.includes(m.id)
    ).map((m) => {
      let mapeSum = 0;
      let biasSum = 0;
      let totalUnits = 0;
      let paramSample = '';

      filteredEntities.forEach((ent, idx) => {
        const b = forecastBundles[ent.id];
        const ev = b?.models[m.id];
        if (ev) {
          mapeSum += ev.mape;
          biasSum += ev.biasMpe;
          for (let h = 0; h < horizonWeeks; h++) {
            totalUnits += ev.forecast52[h] ?? 0;
          }
          if (idx === 0) paramSample = ev.parameterSummary;
        }
      });

      const n = Math.max(1, filteredEntities.length);
      const avgMape = mapeSum / n;
      const avgBias = biasSum / n;
      const acc = Math.max(0, 100 - avgMape);
      const tendency =
        avgBias > 4
          ? 'Over-forecasts'
          : avgBias < -4
          ? 'Under-forecasts'
          : 'Balanced';

      return {
        id: m.id,
        name: m.name,
        shortLabel: m.shortLabel,
        color: m.color,
        params: filteredEntities.length === 1 ? paramSample : `${n} SKUs aggregated`,
        mape: avgMape,
        accuracy: acc,
        bias: avgBias,
        tendency,
        total: totalUnits,
      };
    });

    const bestModelId = [...modelRows].sort((a, b) => a.mape - b.mape)[0]?.id;

    return (
      <div className="rounded-lg border border-border bg-surface shadow-panel overflow-hidden">
        {renderCardHeader(
          <select
            value={settings.holdoutWeeks}
            onChange={(e) =>
              onUpdateSettings({
                holdoutWeeks: Number(e.target.value) as 8 | 13 | 20,
              })
            }
            className="rounded border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-ink"
          >
            <option value={8}>8W Holdout</option>
            <option value={13}>13W Holdout</option>
            <option value={20}>20W Holdout</option>
          </select>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-subtle text-muted">
                {activeCols.includes('model') && (
                  <th className="py-2 px-3 font-semibold">Forecasting Model</th>
                )}
                {activeCols.includes('params') && (
                  <th className="py-2 px-3 font-semibold">Parameters</th>
                )}
                {activeCols.includes('mape') && (
                  <th className="py-2 px-3 font-semibold text-right">MAPE</th>
                )}
                {activeCols.includes('accuracy') && (
                  <th className="py-2 px-3 font-semibold text-right">Accuracy</th>
                )}
                {activeCols.includes('bias') && (
                  <th className="py-2 px-3 font-semibold text-right">Bias</th>
                )}
                {activeCols.includes('tendency') && (
                  <th className="py-2 px-3 font-semibold">Tendency</th>
                )}
                {activeCols.includes('total') && (
                  <th className="py-2 px-3 font-semibold text-right">
                    {horizonWeeks}W Units
                  </th>
                )}
                {activeCols.includes('action') && (
                  <th className="py-2 px-3 font-semibold text-right">Apply</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {modelRows.map((r) => {
                const isBest = r.id === bestModelId;
                return (
                  <tr key={r.id} className="hover:bg-subtle/60">
                    {activeCols.includes('model') && (
                      <td className="py-2 px-3 font-semibold text-ink">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: r.color }}
                          />
                          <span>{r.shortLabel}</span>
                          {isBest && (
                            <span className="rounded bg-semantic-success-bg px-1.5 py-0.5 text-[10px] font-semibold text-semantic-success">
                              Lowest Error
                            </span>
                          )}
                        </div>
                      </td>
                    )}
                    {activeCols.includes('params') && (
                      <td className="py-2 px-3 font-mono text-[11px] text-muted">
                        {r.params}
                      </td>
                    )}
                    {activeCols.includes('mape') && (
                      <td className="py-2 px-3 text-right font-bold text-ink tabular-nums">
                        {r.mape.toFixed(1)}%
                      </td>
                    )}
                    {activeCols.includes('accuracy') && (
                      <td className="py-2 px-3 text-right text-muted tabular-nums">
                        {r.accuracy.toFixed(1)}%
                      </td>
                    )}
                    {activeCols.includes('bias') && (
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-ink">
                        {r.bias >= 0 ? '+' : ''}
                        {r.bias.toFixed(1)}%
                      </td>
                    )}
                    {activeCols.includes('tendency') && (
                      <td className="py-2 px-3 text-muted">{r.tendency}</td>
                    )}
                    {activeCols.includes('total') && (
                      <td className="py-2 px-3 text-right font-semibold text-ink tabular-nums">
                        {fmtInt(r.total)}
                      </td>
                    )}
                    {activeCols.includes('action') && (
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            const nextMap = { ...settings.selectedModelByEntity };
                            filteredEntities.forEach((ent) => {
                              nextMap[ent.id] = r.id;
                            });
                            onUpdateSettings({ selectedModelByEntity: nextMap });
                          }}
                          className="rounded border border-border bg-subtle px-2 py-0.5 text-[11px] font-semibold text-ink hover:border-accent hover:text-accent"
                        >
                          Use
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 8. CONSENSUS MULTI-SKU ORDER SCHEDULE TABLE
  if (widget.type === 'consensus_table') {
    const previewWeekCols = futureWeeksSlice.slice(0, Math.min(13, horizonWeeks));

    const rows = filteredEntities
      .map((ent) => {
        const b = forecastBundles[ent.id];
        const chosen =
          settings.selectedModelByEntity[ent.id] ??
          b?.recommendedMethodId ??
          'arimax';
        const mEval = b?.models[chosen];
        const horizonSlice = (mEval?.forecast52 ?? []).slice(0, horizonWeeks);
        const total = horizonSlice.reduce((a, v) => a + v, 0);
        const avgPrice =
          (b?.assumedFuturePrices52 ?? [])
            .slice(0, horizonWeeks)
            .reduce((a, v) => a + v, 0) / Math.max(1, horizonWeeks);

        return {
          ent,
          chosen,
          recommended: b?.recommendedMethodId ?? 'arimax',
          mape: mEval?.mape ?? 0,
          bias: mEval?.biasMpe ?? 0,
          avgPrice,
          total,
          weekly: previewWeekCols.map((_, i) => Math.round(mEval?.forecast52[i] ?? 0)),
        };
      })
      .sort((a, b) => {
        const dir = sortAsc ? 1 : -1;
        if (sortCol === 'mape') return (a.mape - b.mape) * dir;
        if (sortCol === 'entity') return a.ent.id.localeCompare(b.ent.id) * dir;
        return (a.total - b.total) * dir;
      });

    return (
      <div className="rounded-lg border border-border bg-surface shadow-panel overflow-hidden">
        {renderCardHeader(
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const next = { ...settings.selectedModelByEntity };
                filteredEntities.forEach((ent) => {
                  next[ent.id] =
                    forecastBundles[ent.id]?.recommendedMethodId ?? 'arimax';
                });
                onUpdateSettings({ selectedModelByEntity: next });
              }}
              className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-accent"
            >
              <Sparkles className="w-3 h-3 text-accent" strokeWidth={1.8} />
              Auto Best-Fit
            </button>
            <button
              type="button"
              onClick={onExportCsv}
              className="inline-flex items-center gap-1 rounded border border-accent bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent hover:bg-accent hover:text-white transition-colors"
            >
              <Download className="w-3 h-3" strokeWidth={1.8} />
              Export {horizonWeeks}W CSV
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-subtle text-muted">
                {activeCols.includes('entity') && (
                  <th
                    onClick={() => {
                      setSortCol('entity');
                      setSortAsc((v) => !v);
                    }}
                    className="py-2 px-3 font-semibold cursor-pointer hover:text-ink sticky left-0 bg-subtle z-10"
                  >
                    SKU / Entity
                  </th>
                )}
                {activeCols.includes('region') && (
                  <th className="py-2 px-2.5 font-semibold">Region</th>
                )}
                {activeCols.includes('product') && (
                  <th className="py-2 px-2.5 font-semibold">Product</th>
                )}
                {activeCols.includes('model') && (
                  <th className="py-2 px-2.5 font-semibold">Selected Model</th>
                )}
                {activeCols.includes('mape') && (
                  <th
                    onClick={() => {
                      setSortCol('mape');
                      setSortAsc((v) => !v);
                    }}
                    className="py-2 px-2.5 font-semibold text-right cursor-pointer hover:text-ink"
                  >
                    MAPE
                  </th>
                )}
                {activeCols.includes('bias') && (
                  <th className="py-2 px-2.5 font-semibold text-right">Bias</th>
                )}
                {activeCols.includes('avgPrice') && (
                  <th className="py-2 px-2.5 font-semibold text-right">Assumed €</th>
                )}
                {activeCols.includes('total') && (
                  <th
                    onClick={() => {
                      setSortCol('total');
                      setSortAsc((v) => !v);
                    }}
                    className="py-2 px-3 font-semibold text-right cursor-pointer hover:text-ink"
                  >
                    {horizonWeeks}W Total
                  </th>
                )}
                {activeCols.includes('weekly') &&
                  previewWeekCols.map((wk, idx) => (
                    <th
                      key={wk}
                      className="py-2 px-2 font-mono text-[11px] font-semibold text-right"
                    >
                      W{idx + 1}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.ent.id} className="hover:bg-subtle/60">
                  {activeCols.includes('entity') && (
                    <td className="py-2 px-3 font-bold text-ink sticky left-0 bg-surface z-10">
                      {r.ent.id}
                    </td>
                  )}
                  {activeCols.includes('region') && (
                    <td className="py-2 px-2.5 text-muted">{r.ent.region}</td>
                  )}
                  {activeCols.includes('product') && (
                    <td className="py-2 px-2.5 text-muted">{r.ent.product}</td>
                  )}
                  {activeCols.includes('model') && (
                    <td className="py-2 px-2.5">
                      <select
                        value={r.chosen}
                        onChange={(e) =>
                          onUpdateSettings({
                            selectedModelByEntity: {
                              ...settings.selectedModelByEntity,
                              [r.ent.id]: e.target.value as ForecastMethodId,
                            },
                          })
                        }
                        className="rounded border border-border bg-subtle px-2 py-1 text-[11px] font-semibold text-ink focus:border-accent focus:outline-none"
                      >
                        {MODEL_CATALOG.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.shortLabel}
                            {m.id === r.recommended ? ' (Best)' : ''}
                          </option>
                        ))}
                      </select>
                    </td>
                  )}
                  {activeCols.includes('mape') && (
                    <td className="py-2 px-2.5 text-right font-semibold text-ink tabular-nums">
                      {r.mape.toFixed(1)}%
                    </td>
                  )}
                  {activeCols.includes('bias') && (
                    <td className="py-2 px-2.5 text-right font-mono text-muted tabular-nums">
                      {r.bias >= 0 ? '+' : ''}
                      {r.bias.toFixed(1)}%
                    </td>
                  )}
                  {activeCols.includes('avgPrice') && (
                    <td className="py-2 px-2.5 text-right font-mono text-muted tabular-nums">
                      €{r.avgPrice.toFixed(2)}
                    </td>
                  )}
                  {activeCols.includes('total') && (
                    <td className="py-2 px-3 text-right font-bold text-ink tabular-nums">
                      {fmtInt(r.total)}
                    </td>
                  )}
                  {activeCols.includes('weekly') &&
                    r.weekly.map((v, i) => (
                      <td
                        key={i}
                        className="py-2 px-2 text-right text-muted tabular-nums"
                      >
                        {fmtInt(v)}
                      </td>
                    ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 9. PROMOTION BREAK-EVEN AUDIT TABLE
  if (widget.type === 'promo_audit_table') {
    const auditRows = filteredEntities
      .flatMap((ent) => promoSummaries[ent.id]?.events ?? [])
      .filter((ev) => allowedHistWeekSet.has(ev.week))
      .sort((a, b) => b.week.localeCompare(a.week));

    return (
      <div className="rounded-lg border border-border bg-surface shadow-panel overflow-hidden">
        {renderCardHeader(
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <select
              value={settings.referencePriceRule}
              onChange={(e) =>
                onUpdateSettings({
                  referencePriceRule: e.target.value as ReferencePriceRule,
                })
              }
              className="rounded border border-border bg-surface px-2 py-1 font-semibold text-ink"
            >
              <option value="rolling_75th_13w">Ref: 13W 75th %</option>
              <option value="rolling_median_13w">Ref: 13W Median</option>
              <option value="full_history_median">Ref: Full Median</option>
            </select>

            <select
              value={settings.promoThresholdPct}
              onChange={(e) =>
                onUpdateSettings({ promoThresholdPct: Number(e.target.value) })
              }
              className="rounded border border-border bg-surface px-2 py-1 font-semibold text-ink"
            >
              {[10, 15, 20, 25].map((pct) => (
                <option key={pct} value={pct}>
                  Cut ≥{pct}%
                </option>
              ))}
            </select>

            <div className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-0.5">
              <span className="text-muted">Margin:</span>
              <input
                type="number"
                min={15}
                max={85}
                step={5}
                value={settings.grossMarginPct}
                onChange={(e) =>
                  onUpdateSettings({
                    grossMarginPct: Number(e.target.value) || 45,
                  })
                }
                className="w-11 text-right font-semibold text-ink tabular-nums focus:outline-none"
              />
              <span className="text-muted">%</span>
            </div>
          </div>
        )}

        <div className="max-h-96 overflow-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-subtle z-10">
              <tr className="border-b border-border text-muted">
                {activeCols.includes('entity') && (
                  <th className="py-2 px-3 font-semibold">Entity</th>
                )}
                {activeCols.includes('week') && (
                  <th className="py-2 px-2.5 font-semibold">Week</th>
                )}
                {activeCols.includes('promoPrice') && (
                  <th className="py-2 px-2.5 font-semibold text-right">Promo €</th>
                )}
                {activeCols.includes('refPrice') && (
                  <th className="py-2 px-2.5 font-semibold text-right">Ref €</th>
                )}
                {activeCols.includes('cutPct') && (
                  <th className="py-2 px-2.5 font-semibold text-right">Cut</th>
                )}
                {activeCols.includes('seasonEvent') && (
                  <th className="py-2 px-2.5 font-semibold">Season</th>
                )}
                {activeCols.includes('baseline') && (
                  <th className="py-2 px-2.5 font-semibold text-right">Baseline u</th>
                )}
                {activeCols.includes('actual') && (
                  <th className="py-2 px-2.5 font-semibold text-right">Actual u</th>
                )}
                {activeCols.includes('upliftPct') && (
                  <th className="py-2 px-2.5 font-semibold text-right">Uplift</th>
                )}
                {activeCols.includes('beRevPct') && (
                  <th className="py-2 px-2.5 font-semibold text-right">Rev BE</th>
                )}
                {activeCols.includes('beMarginPct') && (
                  <th className="py-2 px-2.5 font-semibold text-right">Margin BE</th>
                )}
                {activeCols.includes('netRev') && (
                  <th className="py-2 px-2.5 font-semibold text-right">Net Rev Δ</th>
                )}
                {activeCols.includes('netMargin') && (
                  <th className="py-2 px-3 font-semibold text-right">Net Margin Δ</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {auditRows.map((ev, idx) => (
                <tr key={`${ev.entityId}-${ev.week}-${idx}`} className="hover:bg-subtle/60">
                  {activeCols.includes('entity') && (
                    <td className="py-2 px-3 font-bold text-ink">{ev.entityId}</td>
                  )}
                  {activeCols.includes('week') && (
                    <td className="py-2 px-2.5 font-mono text-muted tabular-nums">
                      {ev.week}
                    </td>
                  )}
                  {activeCols.includes('promoPrice') && (
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums text-ink">
                      €{ev.actualPrice.toFixed(2)}
                    </td>
                  )}
                  {activeCols.includes('refPrice') && (
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums text-muted">
                      €{ev.referencePrice.toFixed(2)}
                    </td>
                  )}
                  {activeCols.includes('cutPct') && (
                    <td className="py-2 px-2.5 text-right font-semibold text-accent tabular-nums">
                      -{ev.discountPct.toFixed(1)}%
                    </td>
                  )}
                  {activeCols.includes('seasonEvent') && (
                    <td className="py-2 px-2.5 text-muted">{ev.seasonEvent}</td>
                  )}
                  {activeCols.includes('baseline') && (
                    <td className="py-2 px-2.5 text-right text-muted tabular-nums">
                      {fmtInt(ev.baselineUnits)}
                    </td>
                  )}
                  {activeCols.includes('actual') && (
                    <td className="py-2 px-2.5 text-right font-semibold text-ink tabular-nums">
                      {fmtInt(ev.actualUnits)}
                    </td>
                  )}
                  {activeCols.includes('upliftPct') && (
                    <td className="py-2 px-2.5 text-right font-semibold tabular-nums text-ink">
                      {ev.actualUpliftPct >= 0 ? '+' : ''}
                      {ev.actualUpliftPct.toFixed(0)}%
                    </td>
                  )}
                  {activeCols.includes('beRevPct') && (
                    <td className="py-2 px-2.5 text-right text-muted tabular-nums">
                      +{ev.breakevenRevUpliftPct.toFixed(0)}%
                    </td>
                  )}
                  {activeCols.includes('beMarginPct') && (
                    <td className="py-2 px-2.5 text-right text-muted tabular-nums">
                      {ev.breakevenMarginUpliftPct !== null
                        ? `+${ev.breakevenMarginUpliftPct.toFixed(0)}%`
                        : 'Unreachable'}
                    </td>
                  )}
                  {activeCols.includes('netRev') && (
                    <td className="py-2 px-2.5 text-right">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono font-semibold tabular-nums ${
                          ev.paysOffRevenue
                            ? 'bg-semantic-success-bg text-semantic-success'
                            : 'bg-semantic-danger-bg text-semantic-danger'
                        }`}
                      >
                        {ev.netRevenueDelta >= 0 ? '+' : ''}
                        {fmtCompactEur(ev.netRevenueDelta)}
                      </span>
                    </td>
                  )}
                  {activeCols.includes('netMargin') && (
                    <td className="py-2 px-3 text-right">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono font-semibold tabular-nums ${
                          ev.paysOffMargin
                            ? 'bg-semantic-success-bg text-semantic-success'
                            : 'bg-semantic-danger-bg text-semantic-danger'
                        }`}
                      >
                        {ev.netMarginDelta >= 0 ? '+' : ''}
                        {fmtCompactEur(ev.netMarginDelta)}
                      </span>
                    </td>
                  )}
                </tr>
              ))}
              {auditRows.length === 0 && (
                <tr>
                  <td colSpan={13} className="py-6 text-center text-muted">
                    No discounted weeks match the current filter selection.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 10. DATA QUALITY & EXCEPTION LOG TABLE
  const allExceptions = collectDatasetExceptions(dataset).filter((ex) =>
    filteredEntities.some((e) => e.id === ex.entityId)
  );
  const shownExceptions =
    dqFilterType === 'All'
      ? allExceptions
      : allExceptions.filter((ex) => ex.type === dqFilterType);

  return (
    <div className="rounded-lg border border-border bg-surface shadow-panel overflow-hidden space-y-0">
      {renderCardHeader(
        <div className="flex items-center gap-1.5 text-[11px]">
          <span className="text-muted">Missing Price Rule:</span>
          <select
            value={settings.imputationMethod}
            onChange={(e) =>
              onUpdateSettings({
                imputationMethod: e.target.value as ImputationMethod,
              })
            }
            className="rounded border border-border bg-surface px-2 py-1 font-semibold text-ink"
          >
            <option value="linear">Linear Interpolation</option>
            <option value="locf">Carry Forward (LOCF)</option>
            <option value="median">Active Series Median</option>
          </select>
        </div>
      )}

      <div className="overflow-x-auto border-b border-border">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-border bg-subtle text-muted">
              {activeCols.includes('entity') && (
                <th className="py-2 px-3 font-semibold">Entity</th>
              )}
              {activeCols.includes('region') && (
                <th className="py-2 px-2.5 font-semibold">Region</th>
              )}
              {activeCols.includes('product') && (
                <th className="py-2 px-2.5 font-semibold">Product</th>
              )}
              {activeCols.includes('activeWeeks') && (
                <th className="py-2 px-2.5 font-semibold text-right">Active Wks</th>
              )}
              {activeCols.includes('missingPrices') && (
                <th className="py-2 px-2.5 font-semibold text-right">Missing Prices</th>
              )}
              {activeCols.includes('zeroWeeks') && (
                <th className="py-2 px-2.5 font-semibold text-right">Zero-Unit Wks</th>
              )}
              {activeCols.includes('cv') && (
                <th className="py-2 px-2.5 font-semibold text-right">CV</th>
              )}
              {activeCols.includes('demandClass') && (
                <th className="py-2 px-2.5 font-semibold">Demand Class</th>
              )}
              {activeCols.includes('regimeShift') && (
                <th className="py-2 px-3 font-semibold">Structural Regime</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filteredEntities.map((ent) => (
              <tr key={ent.id} className="hover:bg-subtle/60">
                {activeCols.includes('entity') && (
                  <td className="py-2 px-3 font-bold text-ink">{ent.id}</td>
                )}
                {activeCols.includes('region') && (
                  <td className="py-2 px-2.5 text-muted">{ent.region}</td>
                )}
                {activeCols.includes('product') && (
                  <td className="py-2 px-2.5 text-muted">{ent.product}</td>
                )}
                {activeCols.includes('activeWeeks') && (
                  <td className="py-2 px-2.5 text-right tabular-nums text-ink">
                    {ent.activeWeeks}/{dataset.historicalWeeks.length}
                  </td>
                )}
                {activeCols.includes('missingPrices') && (
                  <td className="py-2 px-2.5 text-right tabular-nums">
                    <span
                      className={
                        ent.missingPrices > 0
                          ? 'font-semibold text-semantic-warn'
                          : 'text-muted'
                      }
                    >
                      {ent.missingPrices}
                    </span>
                  </td>
                )}
                {activeCols.includes('zeroWeeks') && (
                  <td className="py-2 px-2.5 text-right tabular-nums text-muted">
                    {ent.zeroSalesWeeks}
                  </td>
                )}
                {activeCols.includes('cv') && (
                  <td className="py-2 px-2.5 text-right font-mono tabular-nums text-ink">
                    {ent.cv.toFixed(2)}
                  </td>
                )}
                {activeCols.includes('demandClass') && (
                  <td className="py-2 px-2.5">
                    <span className="rounded bg-subtle border border-border px-2 py-0.5 text-[11px] font-medium text-ink">
                      {ent.demandClass}
                    </span>
                  </td>
                )}
                {activeCols.includes('regimeShift') && (
                  <td className="py-2 px-3 text-muted tabular-nums">
                    {ent.hasRegimeShift
                      ? `Shift @ ${ent.regimeShiftWeek}`
                      : 'Stable'}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Compact Exception Filter Pills */}
      <div className="p-3 bg-subtle/40 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-ink">
            Detected Anomalies ({shownExceptions.length})
          </span>
          <div className="flex flex-wrap gap-1">
            {[
              'All',
              'Missing Price',
              'Pre-Launch Zero',
              'Interior Zero Gap',
              'Demand Spike',
              'Regime Shift',
            ].map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => setDqFilterType(tp)}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold border transition-colors ${
                  dqFilterType === tp
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface text-muted hover:text-ink'
                }`}
              >
                {tp}
              </button>
            ))}
          </div>
        </div>

        <div className="max-h-56 overflow-y-auto rounded border border-border bg-surface">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-subtle text-muted">
                <th className="py-1.5 px-2.5 font-semibold">Entity</th>
                <th className="py-1.5 px-2.5 font-semibold">Week</th>
                <th className="py-1.5 px-2.5 font-semibold">Type</th>
                <th className="py-1.5 px-2.5 font-semibold">Detail</th>
                <th className="py-1.5 px-2.5 font-semibold">Mitigation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shownExceptions.slice(0, 60).map((ex, i) => (
                <tr key={i}>
                  <td className="py-1.5 px-2.5 font-semibold text-ink">
                    {ex.entityId}
                  </td>
                  <td className="py-1.5 px-2.5 font-mono text-muted tabular-nums">
                    {ex.week}
                  </td>
                  <td className="py-1.5 px-2.5">
                    <span className="rounded bg-semantic-warn-bg px-1.5 py-0.5 text-[10px] font-semibold text-semantic-warn">
                      {ex.type}
                    </span>
                  </td>
                  <td className="py-1.5 px-2.5 text-ink">{ex.detail}</td>
                  <td className="py-1.5 px-2.5 text-muted">{ex.handling}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
