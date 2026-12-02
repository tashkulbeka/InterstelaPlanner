'use client';

import React, { useMemo, useRef } from 'react';
import { ImageDown, Settings2, Sparkles, Trash2 } from 'lucide-react';
import {
  applyAggregation,
  getFullModelCatalog,
  getObservationMetricValue,
} from '@/lib/analyticsEngine';
import {
  CartesianPoint,
  CartesianSeries,
  PeakDayEvent,
  PriceDemandTimelinePoint,
  PriceVsDemandTimelineChart,
  PromoPaybackDepthBucket,
  PromoPaybackProductRow,
  PromoPaybackSummarySvgChart,
  PromoPaybackSvgChart,
  ResidualHeatmapCell,
  ResidualHeatmapRow,
  ResidualHeatmapSvgChart,
  SalesSnapshotHolidayLift,
  SalesSnapshotProductRow,
  SalesSnapshotRegionSummary,
  SalesSnapshotSvgChart,
  UniversalCartesianChart,
  UniversalHistogramChart,
  UniversalPieDonutChart,
  UniversalScatterChart,
  exportCardSvgAsPng,
  fmtSignedEur,
  fmtVal,
} from '@/components/InteractiveSvgCharts';
import type {
  CanonicalDataset,
  CanonicalEntity,
  EntityForecastBundle,
  EntityPromoEvaluation,
  ForecastMethodId,
  PlannerRuntimeSettings,
  WidgetConfig,
} from '@/types/studio';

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
  promoEvaluations: Record<string, EntityPromoEvaluation>;
  settings: PlannerRuntimeSettings;
  seasonFilterValues: string[];
  peakHighlightValues?: string[];
  isBuilderMode?: boolean;
  isSelected?: boolean;
  explicitHeightPx?: number;
  onSelect?: () => void;
  onDelete?: () => void;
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
  promoEvaluations,
  settings,
  seasonFilterValues,
  peakHighlightValues,
  isBuilderMode = false,
  isSelected = false,
  explicitHeightPx,
  onSelect,
  onDelete,
  onUpdateSettings,
}: WidgetRendererProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const fullCatalog = useMemo(
    () =>
      getFullModelCatalog(settings.customModels, settings.hiddenBuiltInModels),
    [settings.customModels, settings.hiddenBuiltInModels]
  );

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
    if (
      !seasonFilterValues ||
      seasonFilterValues.length === 0 ||
      seasonFilterValues.length >= 4
    ) {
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

  const cardHeight =
    explicitHeightPx ??
    (widget.gridH ? widget.gridH * 40 : widget.height || 320);

  const innerChartHeight = Math.max(120, cardHeight - 86);

  const isSvgChart =
    widget.vizType !== 'kpi' &&
    widget.vizType !== 'forecast_table' &&
    widget.vizType !== 'promo_table' &&
    widget.vizType !== 'data_table';

  const wrapCard = (
    body: React.ReactNode,
    compactKpi = false,
    subtitleOverride?: string
  ) => (
    <div
      ref={cardRef}
      data-widget-card
      style={{ height: cardHeight }}
      onClick={isBuilderMode ? onSelect : undefined}
      className={`group relative flex flex-col rounded-2xl border bg-surface overflow-hidden transition-shadow ${
        isBuilderMode ? 'cursor-pointer' : ''
      } ${
        isSelected
          ? 'border-accent ring-2 ring-accent/25 shadow-card'
          : 'border-border shadow-panel hover:border-border-strong'
      }`}
    >
      {!compactKpi && (
        <div
          data-drag-handle
          className={`shrink-0 flex items-center justify-between gap-2 border-b border-border px-4 py-2.5 bg-surface ${
            isBuilderMode ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-ink truncate">
              {widget.title}
            </h3>
            <div className="text-[11px] text-muted truncate">
              {subtitleOverride ??
                `${AGG_LABELS[widget.aggregation]} of ${
                  METRIC_LABELS[widget.yMetric]
                } · ${targetEntities.length} series`}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isSvgChart && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  exportCardSvgAsPng(cardRef.current, widget.title);
                }}
                className="rounded-md border border-border bg-subtle px-2 py-1 text-[11px] font-medium text-muted hover:border-accent hover:text-accent transition-colors inline-flex items-center gap-1 cursor-pointer"
                title="Download high-res PNG for PowerPoint report"
              >
                <ImageDown className="w-3.5 h-3.5" />
                PNG
              </button>
            )}

            {isBuilderMode && (
              <>
                <span className="rounded-md bg-subtle border border-border px-1.5 py-0.5 text-[10px] font-medium text-muted tabular-nums">
                  {widget.gridW ?? widget.span}×{widget.gridH ?? Math.round(cardHeight / 40)}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect?.();
                  }}
                  className="rounded-md p-1 text-muted hover:bg-subtle hover:text-accent"
                  title="Settings"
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
                    className="rounded-md p-1 text-muted hover:bg-semantic-danger-bg hover:text-semantic-danger"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <div
        data-drag-handle={compactKpi ? true : undefined}
        className={`flex-1 min-h-0 ${
          compactKpi
            ? `p-4 flex flex-col justify-between ${
                isBuilderMode ? 'cursor-grab active:cursor-grabbing' : ''
              }`
            : isSvgChart
            ? 'p-3.5 overflow-hidden'
            : 'p-3.5 overflow-auto'
        }`}
      >
        {body}
      </div>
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
            if (widget.aggregation === 'count') values.push(...wkVals);
            else {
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
      <>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted truncate">
            {widget.title}
          </span>
          {isBuilderMode && onDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-muted hover:text-semantic-danger"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <div className="text-2xl font-bold text-ink tabular-nums tracking-tight my-auto">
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
      </>,
      true
    );
  }

  // Resolve active Peak Days highlight selection (defaults to all 3 peak events when unset/empty)
  const resolvedPeakHighlights = useMemo(() => {
    if (!peakHighlightValues || peakHighlightValues.length === 0) {
      return ['Black Friday', 'Pre-Christmas', 'Easter'];
    }
    if (peakHighlightValues.includes('__NONE__')) return [];
    return peakHighlightValues;
  }, [peakHighlightValues]);

  const getWeekMeta = (wk: string): { isPromo: boolean; seasonEvent: PeakDayEvent } => {
    let promoCnt = 0;
    let seasonEvent: PeakDayEvent = 'Regular Week';
    targetEntities.forEach((ent, i) => {
      const obs = dataset.observationsByEntity[ent.id]?.find((o) => o.week === wk);
      if (obs) {
        if (i === 0) seasonEvent = obs.seasonEvent;
        if (obs.isPromo) promoCnt++;
      }
    });
    const isPromo =
      targetEntities.length === 1
        ? promoCnt >= 1
        : promoCnt >= Math.max(1, Math.ceil(targetEntities.length * 0.35));
    return { isPromo, seasonEvent };
  };

  // 1B. SYNCHRONIZED PRICE VS. DEMAND TIMELINE (Dual Subplot + Peak Day Shading + Promo Dots)
  if (widget.vizType === 'price_vs_demand') {
    const histFiltered = visibleHistWeeks.filter((w) => allowedWeeks.has(w));
    const MONTHS = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    const fmtMonthYear = (iso: string) => {
      const m = Number(iso.slice(5, 7));
      const y = iso.slice(0, 4);
      return m >= 1 && m <= 12 ? `${MONTHS[m - 1]} ${y}` : iso;
    };

    const timelinePts: PriceDemandTimelinePoint[] = histFiltered.map((wk) => {
      let sumUnits = 0;
      let weightedPriceNum = 0;
      let weightedRegNum = 0;
      let fallbackPriceSum = 0;
      let fallbackRegSum = 0;
      let obsCount = 0;
      let promoCnt = 0;
      let seasonEv: PeakDayEvent = 'Regular Week';

      targetEntities.forEach((ent) => {
        const obs = dataset.observationsByEntity[ent.id]?.find(
          (o) => o.week === wk
        );
        if (!obs) return;
        obsCount++;
        seasonEv = obs.seasonEvent;
        sumUnits += obs.cleanSales;
        weightedPriceNum += obs.cleanSales * obs.imputedPrice;
        weightedRegNum += obs.cleanSales * obs.regularPrice;
        fallbackPriceSum += obs.imputedPrice;
        fallbackRegSum += obs.regularPrice;
        if (obs.isPromo) promoCnt++;
      });

      const unitsVal =
        widget.aggregation === 'avg'
          ? sumUnits / Math.max(1, obsCount)
          : sumUnits;
      const avgObsPrice =
        sumUnits > 0
          ? weightedPriceNum / sumUnits
          : fallbackPriceSum / Math.max(1, obsCount);
      const avgRegPrice =
        sumUnits > 0
          ? weightedRegNum / sumUnits
          : fallbackRegSum / Math.max(1, obsCount);
      const discPct =
        avgRegPrice > 0
          ? Math.max(0, ((avgRegPrice - avgObsPrice) / avgRegPrice) * 100)
          : 0;
      const isPromoWeek =
        targetEntities.length === 1
          ? promoCnt >= 1
          : discPct >= settings.promoThresholdPct * 0.65 ||
            promoCnt >= Math.max(2, Math.ceil(targetEntities.length * 0.3));

      return {
        week: wk,
        xLabel: fmtMonthYear(wk),
        units: unitsVal,
        price: avgObsPrice,
        regularPrice: avgRegPrice,
        discountPct: discPct,
        isPromo: isPromoWeek,
        seasonEvent: seasonEv,
      };
    });

    const scopeRegs = Array.from(new Set(targetEntities.map((e) => e.region)));
    const unitsLabel =
      targetEntities.length === 1
        ? `${targetEntities[0].id} units`
        : scopeRegs.length === 1
        ? `${scopeRegs[0]} units`
        : 'Portfolio units';

    const refRuleLabel =
      settings.referencePriceRule === 'rolling_75th_13w'
        ? 'rolling 13-week 75th percentile'
        : settings.referencePriceRule === 'rolling_median_13w'
        ? 'rolling 13-week median'
        : 'full-history median';

    return wrapCard(
      <PriceVsDemandTimelineChart
        points={timelinePts}
        svgHeight={innerChartHeight}
        unitsLabel={unitsLabel}
        refRuleLabel={refRuleLabel}
        highlightedPeakEvents={resolvedPeakHighlights}
      />,
      false,
      `Synchronized weekly demand, promotion weeks (≥${settings.promoThresholdPct}% cut), and observed vs. regular price (${targetEntities.length} series)`
    );
  }

  // 1C. TASK 2: SALES & HOLIDAY SEASONALITY SNAPSHOT (Two-Panel Executive Overview)
  if (widget.vizType === 'sales_snapshot') {
    const REGION_PALETTE = [
      '#1b64be',
      '#93c5fd',
      '#0f766e',
      '#e85d04',
      '#64748b',
      '#14213d',
    ];
    const histWeeks = visibleHistWeeks;
    const histSet = new Set(histWeeks);

    // Discover unique products & regions dynamically in original dataset order
    const productOrder: string[] = [];
    const regionOrder: string[] = [];
    targetEntities.forEach((ent) => {
      if (!productOrder.includes(ent.product)) productOrder.push(ent.product);
      if (!regionOrder.includes(ent.region)) regionOrder.push(ent.region);
    });

    // Overlapping Year-over-Year window when >= 53 weeks exist, else 2nd half vs. 1st half
    const nWks = histWeeks.length;
    let recentSet = new Set<string>();
    let priorSet = new Set<string>();
    let growthPrefix = 'YoY';
    let comparisonWindowLabel = 'Overlapping YoY';
    if (nWks >= 53) {
      const win = Math.min(52, nWks - 52);
      recentSet = new Set(histWeeks.slice(nWks - win, nWks));
      priorSet = new Set(histWeeks.slice(nWks - 52 - win, nWks - 52));
      growthPrefix = 'YoY';
      comparisonWindowLabel = `Last ${win}W vs. prior year`;
    } else if (nWks >= 2) {
      const half = Math.floor(nWks / 2);
      recentSet = new Set(histWeeks.slice(nWks - half, nWks));
      priorSet = new Set(histWeeks.slice(0, half));
      growthPrefix = '2H vs 1H';
      comparisonWindowLabel = `Last ${half}W vs. prior ${half}W`;
    }

    // Build fast week->observation lookup per entity
    const obsMapByEntity = new Map<string, Map<string, (typeof dataset.observationsByEntity)[string][number]>>();
    targetEntities.forEach((ent) => {
      const m = new Map<string, (typeof dataset.observationsByEntity)[string][number]>();
      (dataset.observationsByEntity[ent.id] ?? []).forEach((o) => {
        if (histSet.has(o.week)) m.set(o.week, o);
      });
      obsMapByEntity.set(ent.id, m);
    });

    const regionTotalMap = new Map<string, number>();
    regionOrder.forEach((r) => regionTotalMap.set(r, 0));

    let grandTotalUnits = 0;
    const rawProductData = productOrder.map((prod) => {
      const prodEnts = targetEntities.filter((e) => e.product === prod);
      const regTotals = new Map<string, number>();
      regionOrder.forEach((r) => regTotals.set(r, 0));

      let prodTotal = 0;
      let recentSum = 0;
      let priorSum = 0;

      // Aggregate weekly totals & holiday stats across all entities of this product
      const weeklyAgg: {
        week: string;
        units: number;
        obsPriceNum: number;
        refPriceNum: number;
        seasonEvent: PeakDayEvent;
      }[] = [];

      histWeeks.forEach((wk) => {
        let wkUnits = 0;
        let wkObsP = 0;
        let wkRefP = 0;
        let seasonEv: PeakDayEvent = 'Regular Week';
        let sawObs = false;

        prodEnts.forEach((ent) => {
          const obs = obsMapByEntity.get(ent.id)?.get(wk);
          if (!obs) return;
          if (!sawObs) {
            seasonEv = obs.seasonEvent;
            sawObs = true;
          }
          wkUnits += obs.cleanSales;
          wkObsP += obs.cleanSales * obs.imputedPrice;
          wkRefP += obs.cleanSales * obs.regularPrice;
          regTotals.set(ent.region, (regTotals.get(ent.region) ?? 0) + obs.cleanSales);
          regionTotalMap.set(
            ent.region,
            (regionTotalMap.get(ent.region) ?? 0) + obs.cleanSales
          );
        });

        prodTotal += wkUnits;
        if (recentSet.has(wk)) recentSum += wkUnits;
        if (priorSet.has(wk)) priorSum += wkUnits;
        if (sawObs && wkUnits > 0) {
          weeklyAgg.push({
            week: wk,
            units: wkUnits,
            obsPriceNum: wkObsP,
            refPriceNum: wkRefP,
            seasonEvent: seasonEv,
          });
        }
      });

      grandTotalUnits += prodTotal;

      // Growth label & tone
      let growthPct: number | null = null;
      let growthLabel = 'No prior data';
      let growthTone: SalesSnapshotProductRow['growthTone'] = 'neutral';
      if (priorSum > 0) {
        growthPct = ((recentSum - priorSum) / priorSum) * 100;
        const rounded = Math.round(growthPct);
        const signed = `${rounded >= 0 ? '+' : ''}${rounded}%`;
        if (Math.abs(growthPct) < 5) {
          growthLabel = `Flat (${signed})`;
          growthTone = 'neutral';
        } else {
          growthLabel = `${growthPrefix} ${signed}`;
          growthTone = growthPct > 0 ? 'positive' : 'negative';
        }
      } else if (recentSum > 0) {
        growthLabel = 'New / Ramp-up';
        growthTone = 'positive';
      }

      // Holiday multiples vs. Regular Week average
      const regularWeeks = weeklyAgg.filter((w) => w.seasonEvent === 'Regular Week');
      const regularAvgUnits =
        regularWeeks.length > 0
          ? regularWeeks.reduce((s, w) => s + w.units, 0) / regularWeeks.length
          : 0;

      const HOLIDAYS: ('Black Friday' | 'Pre-Christmas' | 'Easter')[] = [
        'Black Friday',
        'Pre-Christmas',
        'Easter',
      ];
      const holidayLifts: SalesSnapshotHolidayLift[] = HOLIDAYS.map((hol) => {
        const matched = weeklyAgg.filter((w) => w.seasonEvent === hol);
        const holUnitsSum = matched.reduce((s, w) => s + w.units, 0);
        const holAvg = matched.length > 0 ? holUnitsSum / matched.length : 0;
        const liftMultiple =
          regularAvgUnits > 0 && matched.length > 0 ? holAvg / regularAvgUnits : null;
        const obsPNum = matched.reduce((s, w) => s + w.obsPriceNum, 0);
        const refPNum = matched.reduce((s, w) => s + w.refPriceNum, 0);
        const avgObsPrice = holUnitsSum > 0 ? obsPNum / holUnitsSum : 0;
        const avgRefPrice = holUnitsSum > 0 ? refPNum / holUnitsSum : 0;
        const priceDiffPct =
          avgRefPrice > 0 ? ((avgObsPrice - avgRefPrice) / avgRefPrice) * 100 : 0;
        const priceRelation: SalesSnapshotHolidayLift['priceRelation'] =
          priceDiffPct > 0.5
            ? 'above regular price'
            : priceDiffPct >= -1.5
            ? 'at regular price'
            : 'below regular price';

        return {
          holiday: hol,
          liftMultiple,
          holidayAvgUnits: holAvg,
          regularAvgUnits,
          holidayWeeksCount: matched.length,
          avgObsPrice,
          avgRefPrice,
          priceDiffPct,
          priceRelation,
        };
      });

      return {
        product: prod,
        totalUnits: prodTotal,
        regTotals,
        growthPct,
        growthLabel,
        growthTone,
        recentWindowUnits: recentSum,
        priorWindowUnits: priorSum,
        comparisonWindowLabel,
        holidayLifts,
      };
    });

    const productRows: SalesSnapshotProductRow[] = rawProductData.map((pd) => ({
      product: pd.product,
      totalUnits: pd.totalUnits,
      portfolioSharePct:
        grandTotalUnits > 0 ? (pd.totalUnits / grandTotalUnits) * 100 : 0,
      regionSlices: regionOrder.map((reg) => {
        const u = pd.regTotals.get(reg) ?? 0;
        return {
          region: reg,
          units: u,
          sharePct: pd.totalUnits > 0 ? (u / pd.totalUnits) * 100 : 0,
        };
      }),
      growthPct: pd.growthPct,
      growthLabel: pd.growthLabel,
      growthTone: pd.growthTone,
      recentWindowUnits: pd.recentWindowUnits,
      priorWindowUnits: pd.priorWindowUnits,
      comparisonWindowLabel: pd.comparisonWindowLabel,
      holidayLifts: pd.holidayLifts,
    }));

    const regionSummaries: SalesSnapshotRegionSummary[] = regionOrder.map(
      (reg, idx) => {
        const u = regionTotalMap.get(reg) ?? 0;
        return {
          region: reg,
          units: u,
          sharePct: grandTotalUnits > 0 ? (u / grandTotalUnits) * 100 : 0,
          color: REGION_PALETTE[idx % REGION_PALETTE.length],
        };
      }
    );

    return wrapCard(
      <SalesSnapshotSvgChart
        products={productRows}
        regionSummaries={regionSummaries}
        svgHeight={innerChartHeight}
      />,
      false,
      `${productRows.length} products across ${regionSummaries.length} ${
        regionSummaries.length === 1 ? 'region' : 'regions'
      } · ${histWeeks.length}W history · ${fmtVal(grandTotalUnits)} total units`
    );
  }

  // 1D. TASK 2: EXPECTATION ALIGNMENT MAP (Series-by-Week Residual Heatmap)
  if (widget.vizType === 'residual_heatmap') {
    const histFiltered = visibleHistWeeks.filter((w) => allowedWeeks.has(w));

    // Order entities by product with regions paired adjacent to each other
    const prodRank = new Map<string, number>();
    const regRank = new Map<string, number>();
    targetEntities.forEach((ent) => {
      if (!prodRank.has(ent.product)) prodRank.set(ent.product, prodRank.size);
      if (!regRank.has(ent.region)) regRank.set(ent.region, regRank.size);
    });
    const pairedEntities = [...targetEntities].sort((a, b) => {
      const pDiff = (prodRank.get(a.product) ?? 0) - (prodRank.get(b.product) ?? 0);
      if (pDiff !== 0) return pDiff;
      return (regRank.get(a.region) ?? 0) - (regRank.get(b.region) ?? 0);
    });

    let totalActiveCells = 0;
    let totalAlignedCells = 0;
    let r2Sum = 0;
    let r2Cnt = 0;

    const heatmapRows: ResidualHeatmapRow[] = pairedEntities.map((ent) => {
      const pe = promoEvaluations[ent.id];
      const obsByWeek = new Map(
        (dataset.observationsByEntity[ent.id] ?? []).map((o) => [o.week, o])
      );

      let rowActive = 0;
      let rowAnom = 0;

      const cells: ResidualHeatmapCell[] = histFiltered.map((wk) => {
        const obs = obsByWeek.get(wk);
        const ep = pe?.expectationTimeline[wk];
        if (!obs || obs.cleanSales <= 0 || !ep) {
          return {
            week: wk,
            actualUnits: obs?.cleanSales ?? 0,
            expectedUnits: ep?.expectedUnits ?? 0,
            zScore: null,
            deviationPct: 0,
            isAnomaly: false,
            driver: 'Inactive',
          };
        }
        rowActive++;
        totalActiveCells++;
        if (ep.isAnomaly) {
          rowAnom++;
        } else {
          totalAlignedCells++;
        }
        return {
          week: wk,
          actualUnits: ep.actualUnits,
          expectedUnits: ep.expectedUnits,
          zScore: ep.zScore,
          deviationPct: ep.deviationPct,
          isAnomaly: ep.isAnomaly,
          driver: ep.driver,
        };
      });

      const r2 = pe?.r2 ?? pe?.rSquared ?? 0;
      r2Sum += r2;
      r2Cnt++;

      const alignedPct =
        rowActive > 0 ? ((rowActive - rowAnom) / rowActive) * 100 : 100;

      return {
        entityId: ent.id,
        label: ent.label,
        product: ent.product,
        region: ent.region,
        r2,
        alignedPct,
        anomalyCount: rowAnom,
        activeWeeksCount: rowActive,
        cells,
      };
    });

    const overallAlignedPct =
      totalActiveCells > 0 ? (totalAlignedCells / totalActiveCells) * 100 : 100;
    const avgR2 = r2Cnt > 0 ? r2Sum / r2Cnt : 0;

    return wrapCard(
      <ResidualHeatmapSvgChart
        rows={heatmapRows}
        weeks={histFiltered}
        overallAlignedPct={overallAlignedPct}
        avgR2={avgR2}
        svgHeight={innerChartHeight}
      />,
      false,
      `Standardized log-residuals (z) across ${heatmapRows.length} series × ${histFiltered.length} weeks · Paired by product to reveal cross-regional symmetry`
    );
  }

  // 2. TASK 2: ACTUAL DEMAND VS EXPECTED BASELINE & HOLIDAY/PROMO DECOMPOSITION
  if (widget.vizType === 'demand_expectation') {
    const histFiltered = visibleHistWeeks.filter((w) => allowedWeeks.has(w));
    const pts: CartesianPoint[] = histFiltered.map((wk) => {
      let act = 0;
      let exp = 0;
      let regBase = 0;
      targetEntities.forEach((ent) => {
        const ep = promoEvaluations[ent.id]?.expectationTimeline[wk];
        if (ep) {
          act += ep.actualUnits;
          exp += ep.expectedUnits;
          regBase += ep.regularBaselineUnits;
        }
      });
      const denom = widget.aggregation === 'avg' ? Math.max(1, targetEntities.length) : 1;
      const meta = getWeekMeta(wk);
      return {
        xLabel: wk.slice(2),
        fullLabel: wk,
        isPromo: meta.isPromo,
        seasonEvent: meta.seasonEvent,
        values: {
          actual: act / denom,
          expected: exp / denom,
          regularBase: regBase / denom,
        },
      };
    });

    return wrapCard(
      <UniversalCartesianChart
        data={pts}
        series={[
          { key: 'actual', label: 'Actual Sales', color: '#111827' },
          {
            key: 'expected',
            label: 'Expected (Price + Seasonality)',
            color: '#1b64be',
          },
          {
            key: 'regularBase',
            label: 'Counterfactual at Regular Price',
            color: '#e85d04',
            dashed: true,
          },
        ]}
        mode="line"
        svgHeight={innerChartHeight - 24}
        highlightedPeakEvents={resolvedPeakHighlights}
        showPromoDots
      />,
      false,
      `Actual vs. Expected Demand & Counterfactual Regular-Price Baseline (${targetEntities.length} series)`
    );
  }

  // 3. TASK 2: PROMOTION PAYBACK & BREAK-EVEN JUSTIFICATION CHART
  if (widget.vizType === 'promo_payback') {
    const allEvs = targetEntities
      .flatMap((ent) => promoEvaluations[ent.id]?.promoEvents ?? [])
      .filter((ev) => allowedWeeks.has(ev.week))
      .sort((a, b) => a.week.localeCompare(b.week))
      .slice(-40)
      .map((ev) => ({
        label: ev.week.slice(5),
        fullLabel: `${ev.entityId} · ${ev.week} (-${ev.discountPct.toFixed(0)}%)`,
        actualUnits: ev.actualUnits,
        baselineUnits: ev.regularBaselineUnits,
        actualUpliftPct: ev.actualUpliftPct,
        breakevenRevPct: ev.breakevenRevUpliftPct,
        netRevDelta: ev.netRevenueDelta,
        justifiesRev: ev.justifiesRevenue,
      }));

    const justifiedCnt = allEvs.filter((e) => e.justifiesRev).length;

    return wrapCard(
      <PromoPaybackSvgChart
        events={allEvs}
        svgHeight={innerChartHeight - 26}
      />,
      false,
      `${justifiedCnt} of ${allEvs.length} discount weeks generated enough extra volume to preserve revenue`
    );
  }

  // 3B. TASK 2: DO PRICE CUTS PAY OFF? — SALES VS. PROFIT & DISCOUNT DEPTH SUMMARY
  if (widget.vizType === 'promo_payback_summary') {
    const productOrder: string[] = [];
    targetEntities.forEach((ent) => {
      if (!productOrder.includes(ent.product)) productOrder.push(ent.product);
    });

    const allPromoRows = targetEntities
      .flatMap((ent) => promoEvaluations[ent.id]?.promoEvents ?? [])
      .filter((ev) => allowedWeeks.has(ev.week));

    const totalPromoWeeks = allPromoRows.length;
    const totalNetRev = allPromoRows.reduce((s, ev) => s + ev.netRevenueDelta, 0);
    const totalNetMargin = allPromoRows.reduce((s, ev) => s + ev.netMarginDelta, 0);

    const productRows: PromoPaybackProductRow[] = productOrder.map((prod) => {
      const rows = allPromoRows.filter((ev) => ev.product === prod);
      const promoWeeks = rows.length;
      const netRevenueDelta = rows.reduce((s, ev) => s + ev.netRevenueDelta, 0);
      const netMarginDelta = rows.reduce((s, ev) => s + ev.netMarginDelta, 0);
      const revWinCount = rows.filter((ev) => ev.netRevenueDelta >= 0).length;
      const marginWinCount = rows.filter((ev) => ev.netMarginDelta >= 0).length;
      const avgDiscountPct =
        promoWeeks > 0
          ? rows.reduce((s, ev) => s + ev.discountPct, 0) / promoWeeks
          : 0;
      const extraUnits = rows.reduce((s, ev) => s + ev.extraUnits, 0);
      return {
        product: prod,
        promoWeeks,
        netRevenueDelta,
        netMarginDelta,
        revWinCount,
        marginWinCount,
        avgDiscountPct,
        extraUnits,
      };
    });

    const thr = Math.round(settings.promoThresholdPct);
    const bucketSpecs =
      thr < 25
        ? [
            {
              key: 'mod',
              rangeLabel: `${thr}–25% Off`,
              tierLabel: 'Moderate',
              match: (d: number) => d < 25,
            },
            {
              key: 'heavy',
              rangeLabel: '25–35% Off',
              tierLabel: 'Heavy',
              match: (d: number) => d >= 25 && d < 35,
            },
            {
              key: 'deep',
              rangeLabel: 'Over 35% Off',
              tierLabel: 'Deep Cut',
              match: (d: number) => d >= 35,
            },
          ]
        : [
            {
              key: 'heavy',
              rangeLabel: `${thr}–35% Off`,
              tierLabel: '',
              match: (d: number) => d < 35,
            },
            {
              key: 'deep',
              rangeLabel: '35–45% Off',
              tierLabel: '',
              match: (d: number) => d >= 35 && d < 45,
            },
            {
              key: 'extreme',
              rangeLabel: 'Over 45% Off',
              tierLabel: '',
              match: (d: number) => d >= 45,
            },
          ];

    const depthBuckets: PromoPaybackDepthBucket[] = bucketSpecs.map((spec) => {
      const matched = allPromoRows.filter((ev) => spec.match(ev.discountPct));
      const count = matched.length;
      const revWinCount = matched.filter((ev) => ev.netRevenueDelta >= 0).length;
      const marginWinCount = matched.filter((ev) => ev.netMarginDelta >= 0).length;
      return {
        key: spec.key,
        rangeLabel: spec.rangeLabel,
        tierLabel: spec.tierLabel,
        count,
        revWinCount,
        marginWinCount,
        salesWinRatePct: count > 0 ? (revWinCount / count) * 100 : 0,
        profitWinRatePct: count > 0 ? (marginWinCount / count) * 100 : 0,
        netRevenueDelta: matched.reduce((s, ev) => s + ev.netRevenueDelta, 0),
        netMarginDelta: matched.reduce((s, ev) => s + ev.netMarginDelta, 0),
      };
    });

    const deepOver25 = allPromoRows.filter((ev) => ev.discountPct >= 25);
    const deepOver25Count = deepOver25.length;
    const deepOver25ProfitWins = deepOver25.filter(
      (ev) => ev.netMarginDelta >= 0
    ).length;
    const deepOver25MarginDelta = deepOver25.reduce(
      (s, ev) => s + ev.netMarginDelta,
      0
    );

    const subtitle =
      totalPromoWeeks > 0
        ? `${totalPromoWeeks} Discount ${
            totalPromoWeeks === 1 ? 'Week' : 'Weeks'
          } Audited | ${fmtSignedEur(totalNetRev)} Sales, ${fmtSignedEur(
            totalNetMargin
          )} Profit (at ${settings.grossMarginPct}% margin)`
        : `0 Discount Weeks Audited (≥${thr}% off Ref Price · at ${settings.grossMarginPct}% margin)`;

    return wrapCard(
      <PromoPaybackSummarySvgChart
        productRows={productRows}
        depthBuckets={depthBuckets}
        totalPromoWeeks={totalPromoWeeks}
        promoThresholdPct={thr}
        grossMarginPct={settings.grossMarginPct}
        deepOver25Count={deepOver25Count}
        deepOver25ProfitWins={deepOver25ProfitWins}
        deepOver25MarginDelta={deepOver25MarginDelta}
        svgHeight={innerChartHeight}
      />,
      false,
      subtitle
    );
  }

  // 4. TASK 3: OUT-OF-SAMPLE HOLDOUT BACKTEST + FORWARD FORECAST GRAPH
  if (widget.vizType === 'holdout_backtest') {
    const refBundle = forecastBundles[targetEntities[0]?.id];
    const holdWeeks =
      refBundle?.models.arimax?.holdoutWeeksList ??
      visibleHistWeeks.slice(-settings.holdoutWeeks);
    const holdSet = new Set(holdWeeks);
    const preHoldWeeks = visibleHistWeeks
      .filter((w) => !holdSet.has(w))
      .slice(-26);

    const pts: CartesianPoint[] = [
      ...preHoldWeeks.map((wk) => {
        let sumU = 0;
        targetEntities.forEach((ent) => {
          const obs = dataset.observationsByEntity[ent.id]?.find(
            (o) => o.week === wk
          );
          sumU += obs?.cleanSales ?? 0;
        });
        return {
          xLabel: wk.slice(2),
          fullLabel: `${wk} (Train)`,
          values: { actual: sumU },
        };
      }),
      ...holdWeeks.map((wk, hIdx) => {
        let actSum = 0;
        const vals: Record<string, number | null> = {};
        targetEntities.forEach((ent) => {
          const b = forecastBundles[ent.id];
          actSum += b?.models.arimax?.holdoutActuals[hIdx] ?? 0;
        });
        vals.actual = actSum;
        selectedModels.forEach((mId) => {
          let predSum = 0;
          targetEntities.forEach((ent) => {
            predSum +=
              forecastBundles[ent.id]?.models[mId]?.holdoutPredicted[hIdx] ?? 0;
          });
          vals[`fc_${mId}`] = predSum;
        });
        return {
          xLabel: wk.slice(2),
          fullLabel: `${wk} (Held-Out Test)`,
          values: vals,
        };
      }),
      ...dataset.extended52Weeks.slice(0, horizonWeeks).map((wk, fIdx) => {
        const vals: Record<string, number | null> = {};
        selectedModels.forEach((mId) => {
          let fcSum = 0;
          targetEntities.forEach((ent) => {
            fcSum +=
              forecastBundles[ent.id]?.models[mId]?.forecast52[fIdx] ?? 0;
          });
          vals[`fc_${mId}`] = fcSum;
        });
        return {
          xLabel: wk.slice(2),
          fullLabel: `${wk} (Out-of-Sample Forecast)`,
          isForecast: true,
          values: vals,
        };
      }),
    ];

    const specs: CartesianSeries[] = [
      { key: 'actual', label: 'Actual Sales', color: '#111827' },
      ...selectedModels
        .map((mId) => fullCatalog.find((m) => m.id === mId))
        .filter((cat): cat is NonNullable<typeof cat> => Boolean(cat))
        .map((cat) => ({
          key: `fc_${cat.id}`,
          label: `${cat.shortLabel} (Holdout + Forecast)`,
          color: cat.color,
        })),
    ];

    return wrapCard(
      <UniversalCartesianChart
        data={pts}
        series={specs}
        mode="line"
        svgHeight={innerChartHeight - 24}
        forecastStartIndex={preHoldWeeks.length}
      />,
      false,
      `Held-out ${holdWeeks.length}W validation window + next ${horizonWeeks}W forecast`
    );
  }

  // 5. HISTOGRAM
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
        svgHeight={innerChartHeight}
        isCurrency={isCurrency}
      />
    );
  }

  // 6. PIE / DONUT CHART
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
        svgHeight={innerChartHeight}
        isCurrency={widget.aggregation === 'count' ? false : isCurrency}
      />
    );
  }

  // 7. SCATTER PLOT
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
        svgHeight={innerChartHeight}
      />
    );
  }

  // 8. TASK 2: PROMOTION PAYBACK & REGIONAL ELASTICITY AUDIT TABLE
  if (widget.vizType === 'promo_table') {
    return wrapCard(
      <div className="space-y-3">
        {onUpdateSettings && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-muted">Promo Cut Threshold:</span>
              <select
                value={settings.promoThresholdPct}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) =>
                  onUpdateSettings({
                    promoThresholdPct: Number(e.target.value),
                  })
                }
                className="rounded-md border border-border bg-subtle px-2 py-1 font-medium text-ink"
              >
                {[10, 15, 20, 25].map((p) => (
                  <option key={p} value={p}>
                    ≥{p}% off Ref Price
                  </option>
                ))}
              </select>

              <span className="text-muted ml-2">Regular Margin:</span>
              <input
                type="number"
                min={15}
                max={85}
                step={5}
                value={settings.grossMarginPct}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) =>
                  onUpdateSettings({
                    grossMarginPct: Number(e.target.value) || 45,
                  })
                }
                className="w-16 rounded-md border border-border bg-subtle px-2 py-1 text-right font-medium text-ink tabular-nums"
              />
              <span className="text-muted">%</span>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-subtle text-muted">
                <th className="py-2 px-3 font-semibold">Series</th>
                <th className="py-2 px-2.5 font-semibold">Region</th>
                <th className="py-2 px-2.5 font-semibold text-right">
                  Price Elasticity
                </th>
                <th className="py-2 px-2.5 font-semibold text-right">
                  10% Cut Effect
                </th>
                <th className="py-2 px-2.5 font-semibold text-right">
                  Promo Weeks
                </th>
                <th className="py-2 px-2.5 font-semibold text-right">
                  Rev-Justified
                </th>
                <th className="py-2 px-2.5 font-semibold text-right">
                  Net Revenue Δ
                </th>
                <th className="py-2 px-3 font-semibold text-right">
                  Net Margin Δ
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {targetEntities.map((ent) => {
                const pe = promoEvaluations[ent.id];
                if (!pe) return null;
                return (
                  <tr key={ent.id} className="hover:bg-subtle/60">
                    <td className="py-2 px-3 font-semibold text-ink">{ent.id}</td>
                    <td className="py-2 px-2.5 text-muted">{ent.region}</td>
                    <td className="py-2 px-2.5 text-right tabular-nums text-ink">
                      {pe.priceElasticity.toFixed(2)}
                    </td>
                    <td className="py-2 px-2.5 text-right font-medium tabular-nums text-ink">
                      {pe.upliftPer10PctCut >= 0 ? '+' : ''}
                      {pe.upliftPer10PctCut.toFixed(1)}%
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums text-muted">
                      {pe.promoWeeksCount}
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums text-ink">
                      {pe.justifiedRevCount}/{pe.promoWeeksCount}
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums">
                      <span
                        className={`rounded px-1.5 py-0.5 font-semibold ${
                          pe.netRevenueImpact >= 0
                            ? 'bg-semantic-success-bg text-semantic-success'
                            : 'bg-semantic-danger-bg text-semantic-danger'
                        }`}
                      >
                        {pe.netRevenueImpact >= 0 ? '+' : ''}
                        {fmtVal(pe.netRevenueImpact, true)}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      <span
                        className={`rounded px-1.5 py-0.5 font-semibold ${
                          pe.netMarginImpact >= 0
                            ? 'bg-semantic-success-bg text-semantic-success'
                            : 'bg-semantic-danger-bg text-semantic-danger'
                        }`}
                      >
                        {pe.netMarginImpact >= 0 ? '+' : ''}
                        {fmtVal(pe.netMarginImpact, true)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>,
      false,
      'Cross-region elasticity, break-even win rate, and net EUR revenue & gross-margin impact'
    );
  }

  // 9. FORECASTING MODELS COMPARISON TABLE (Task 3: Out-of-Sample MAPE & Bias)
  if (widget.vizType === 'forecast_table') {
    const activeModelList = fullCatalog.filter(
      (m) => selectedModels.includes(m.id) || m.isCustom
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
      <div className="space-y-2.5">
        {onUpdateSettings && (
          <div className="flex items-center justify-end gap-2 text-xs">
            <span className="text-muted">Held-out sample window:</span>
            <select
              value={settings.holdoutWeeks}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) =>
                onUpdateSettings({
                  holdoutWeeks: Number(e.target.value) as 8 | 13 | 20,
                })
              }
              className="rounded-md border border-border bg-subtle px-2 py-1 font-medium text-ink"
            >
              <option value={8}>Last 8 Weeks</option>
              <option value={13}>Last 13 Weeks (KLU Standard)</option>
              <option value={20}>Last 20 Weeks</option>
            </select>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-subtle text-muted">
                <th className="py-2 px-3 font-semibold">Forecasting Model</th>
                <th className="py-2 px-3 font-semibold">Specification</th>
                <th className="py-2 px-3 font-semibold text-right">
                  Out-of-Sample MAPE
                </th>
                <th className="py-2 px-3 font-semibold text-right">Accuracy</th>
                <th className="py-2 px-3 font-semibold text-right">Bias (MPE)</th>
                <th className="py-2 px-3 font-semibold text-right">
                  {horizonWeeks}W Forecast
                </th>
                {onUpdateSettings && (
                  <th className="py-2 px-3 font-semibold text-right">Apply</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-subtle/60">
                  <td className="py-2 px-3 font-semibold text-ink">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: r.color }}
                      />
                      <span>{r.name}</span>
                      {r.id === bestId && (
                        <span className="rounded-full bg-semantic-success-bg px-2 py-0.5 text-[10px] font-semibold text-semantic-success">
                          Lowest MAPE
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-2 px-3 text-muted">{r.params}</td>
                  <td className="py-2 px-3 text-right font-semibold text-ink tabular-nums">
                    {r.mape.toFixed(1)}%
                  </td>
                  <td className="py-2 px-3 text-right text-muted tabular-nums">
                    {r.accuracy.toFixed(1)}%
                  </td>
                  <td className="py-2 px-3 text-right text-muted tabular-nums">
                    {r.bias >= 0 ? '+' : ''}
                    {r.bias.toFixed(1)}%
                  </td>
                  <td className="py-2 px-3 text-right font-semibold text-ink tabular-nums">
                    {Math.round(r.totalFc).toLocaleString()}
                  </td>
                  {onUpdateSettings && (
                    <td className="py-2 px-3 text-right">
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
      </div>,
      false,
      `Evaluated on identical ${settings.holdoutWeeks}W held-out test sample (lower MAPE = higher accuracy)`
    );
  }

  // 10. DATA / SUMMARY & INTERACTIVE SCHEDULE TABLE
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
              Auto-Assign Lowest MAPE Model per Series
            </button>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-subtle text-muted">
                <th className="py-2 px-3 font-semibold">Series</th>
                <th className="py-2 px-3 font-semibold">Region</th>
                <th className="py-2 px-3 font-semibold">Product</th>
                <th className="py-2 px-3 font-semibold text-right">
                  Hist {AGG_LABELS[widget.aggregation]}
                </th>
                <th className="py-2 px-3 font-semibold">Selected Model</th>
                <th className="py-2 px-3 font-semibold text-right">MAPE</th>
                <th className="py-2 px-3 font-semibold text-right">
                  Assumed Price (€)
                </th>
                <th className="py-2 px-3 font-semibold text-right">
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
                          {fullCatalog.map((m) => (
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

  // 11. LINE / BAR / AREA CHART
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

      if (
        widget.includeForecast &&
        idx === arr.length - 1 &&
        (widget.yMetric === 'units' || widget.yMetric === 'revenue')
      ) {
        selectedModels.forEach((mId) => {
          valuesMap[`fc_${mId}`] = actualAgg;
        });
      }

      const meta = getWeekMeta(wk);
      return {
        xLabel: wk.slice(2),
        fullLabel: wk,
        isForecast: false,
        isPromo: meta.isPromo,
        seasonEvent: meta.seasonEvent,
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
        ? selectedModels
            .map((mId) => fullCatalog.find((m) => m.id === mId))
            .filter((cat): cat is NonNullable<typeof cat> => Boolean(cat))
            .map((cat) => ({
              key: `fc_${cat.id}`,
              label: cat.shortLabel,
              color: cat.color,
            }))
        : []),
    ];

    return wrapCard(
      <UniversalCartesianChart
        data={points}
        series={seriesSpecs}
        mode={mode}
        svgHeight={innerChartHeight - (seriesSpecs.length > 1 ? 24 : 0)}
        showConfidence={widget.includeForecast && widget.showConfidence}
        forecastStartIndex={
          widget.includeForecast ? histFiltered.length - 1 : undefined
        }
        isCurrency={widget.aggregation === 'count' ? false : isCurrency}
        isPct={isPct}
        highlightedPeakEvents={resolvedPeakHighlights}
        showPromoDots={widget.yMetric === 'units'}
      />
    );
  }

  // Categorical X-Axis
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
      svgHeight={innerChartHeight}
      isCurrency={widget.aggregation === 'count' ? false : isCurrency}
      isPct={isPct}
    />
  );
}
