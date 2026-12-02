'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Check,
  GitCompare,
  Grid3x3,
  Hash,
  PieChart,
  Plus,
  Save,
  ScatterChart,
  Table2,
  Target,
  TrendingUp,
} from 'lucide-react';
import { getFullModelCatalog } from '@/lib/analyticsEngine';
import {
  CARD_INSET_PX,
  GRID_COLS,
  ROW_PITCH_PX,
  computeContiguousPack,
  computeLiveInsertionIndex,
  reorder1DList,
  strip2DCoordinates,
} from '@/lib/gridLayout';
import { DateHorizonControl } from '@/components/DateHorizonControl';
import { MultiCheckboxDropdown } from '@/components/MultiCheckboxDropdown';
import { WidgetRenderer } from '@/components/WidgetRenderer';
import type {
  AggregationMethod,
  CanonicalDataset,
  CanonicalEntity,
  EntityForecastBundle,
  EntityPromoEvaluation,
  FilterDefinition,
  ForecastMethodId,
  PlannerRuntimeSettings,
  SavedView,
  VizType,
  WidgetConfig,
  XAxisField,
  YMetricField,
} from '@/types/studio';

export const VIZ_PALETTE: {
  type: VizType;
  label: string;
  desc: string;
  defaultW: number;
  defaultH: number;
  defaultX: XAxisField;
  defaultY: YMetricField;
  defaultAgg: AggregationMethod;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    type: 'line',
    label: 'Line Graph',
    desc: 'Trends & forecasts',
    defaultW: 6,
    defaultH: 8,
    defaultX: 'week',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: TrendingUp,
  },
  {
    type: 'price_vs_demand',
    label: 'Price vs Demand',
    desc: 'Dual timeline + promos',
    defaultW: 12,
    defaultH: 10,
    defaultX: 'week',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: GitCompare,
  },
  {
    type: 'bar',
    label: 'Bar Chart',
    desc: 'Group comparisons',
    defaultW: 4,
    defaultH: 8,
    defaultX: 'product',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: BarChart3,
  },
  {
    type: 'area',
    label: 'Area Chart',
    desc: 'Filled volume curve',
    defaultW: 6,
    defaultH: 8,
    defaultX: 'week',
    defaultY: 'revenue',
    defaultAgg: 'sum',
    icon: Activity,
  },
  {
    type: 'histogram',
    label: 'Histogram',
    desc: 'Frequency bins',
    defaultW: 4,
    defaultH: 8,
    defaultX: 'week',
    defaultY: 'units',
    defaultAgg: 'count',
    icon: BarChart3,
  },
  {
    type: 'pie',
    label: 'Pie / Donut',
    desc: 'Share breakdown',
    defaultW: 4,
    defaultH: 8,
    defaultX: 'product',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: PieChart,
  },
  {
    type: 'scatter',
    label: 'Scatter Plot',
    desc: 'Price vs demand',
    defaultW: 4,
    defaultH: 8,
    defaultX: 'price',
    defaultY: 'units',
    defaultAgg: 'avg',
    icon: ScatterChart,
  },
  {
    type: 'demand_expectation',
    label: 'Demand vs Exp.',
    desc: 'Task 2 baseline check',
    defaultW: 6,
    defaultH: 8,
    defaultX: 'week',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: Target,
  },
  {
    type: 'sales_snapshot',
    label: 'Sales Snapshot',
    desc: 'Volume & holiday lifts',
    defaultW: 12,
    defaultH: 10,
    defaultX: 'product',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: BarChart3,
  },
  {
    type: 'residual_heatmap',
    label: 'Alignment Map',
    desc: 'Series-by-week z-scores',
    defaultW: 12,
    defaultH: 11,
    defaultX: 'week',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: Grid3x3,
  },
  {
    type: 'promo_payback',
    label: 'Promo Payback',
    desc: 'Task 2 break-even',
    defaultW: 6,
    defaultH: 8,
    defaultX: 'week',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: GitCompare,
  },
  {
    type: 'promo_payback_summary',
    label: 'Promo ROI Summary',
    desc: 'Sales vs. profit & depth',
    defaultW: 12,
    defaultH: 10,
    defaultX: 'product',
    defaultY: 'revenue',
    defaultAgg: 'sum',
    icon: BarChart3,
  },
  {
    type: 'holdout_backtest',
    label: 'Holdout Test',
    desc: 'Task 3 OOS validation',
    defaultW: 8,
    defaultH: 8,
    defaultX: 'week',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: TrendingUp,
  },
  {
    type: 'kpi',
    label: 'Stat Counter',
    desc: 'Single KPI metric',
    defaultW: 3,
    defaultH: 4,
    defaultX: 'week',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: Hash,
  },
  {
    type: 'forecast_table',
    label: 'MAPE Benchmark',
    desc: 'Task 3 10-model table',
    defaultW: 12,
    defaultH: 9,
    defaultX: 'week',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: Table2,
  },
  {
    type: 'promo_table',
    label: 'Promo Audit',
    desc: 'Task 2 payback table',
    defaultW: 12,
    defaultH: 9,
    defaultX: 'entity',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: Table2,
  },
  {
    type: 'data_table',
    label: 'Forecast Schedule',
    desc: 'Task 1/3 order table',
    defaultW: 12,
    defaultH: 9,
    defaultX: 'entity',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: Table2,
  },
];

interface ActiveInteraction {
  widgetId: string;
  mode: 'move' | 'resize-e' | 'resize-s' | 'resize-se';
  startClientX: number;
  startClientY: number;
  origLeftPx: number;
  origTopPx: number;
  origWidthPx: number;
  origHeightPx: number;
  curLeftPx: number;
  curTopPx: number;
  curWidthPx: number;
  curHeightPx: number;
  liveW: number;
  liveH: number;
  liveIndex: number;
}

interface ViewBuilderPageProps {
  draftView: SavedView;
  dataset: CanonicalDataset;
  filteredEntities: CanonicalEntity[];
  visibleHistWeeks: string[];
  filterDefinitions: FilterDefinition[];
  forecastBundles: Record<string, EntityForecastBundle>;
  promoEvaluations: Record<string, EntityPromoEvaluation>;
  settings: PlannerRuntimeSettings;
  onChangeDraft: (next: SavedView) => void;
  onUpdateSettings: (patch: Partial<PlannerRuntimeSettings>) => void;
  onSaveAndExit: (finalView: SavedView) => void;
  onCancel: () => void;
}

export function ViewBuilderPage({
  draftView,
  dataset,
  filteredEntities,
  visibleHistWeeks,
  filterDefinitions,
  forecastBundles,
  promoEvaluations,
  settings,
  onChangeDraft,
  onUpdateSettings,
  onSaveAndExit,
  onCancel,
}: ViewBuilderPageProps) {
  // Pure 1D -> 2D Contiguous Auto-Packing (with real-time live reflow during drag/resize)
  const basePack = useMemo(
    () => computeContiguousPack(draftView.widgets),
    [draftView.widgets]
  );

  const [selectedWidgetId, setSelectedWidgetId] = useState<string>(
    basePack.packedWidgets[0]?.id ?? ''
  );
  const [addFilterOpen, setAddFilterOpen] = useState(false);
  const [canvasDragOver, setCanvasDragOver] = useState(false);
  const [palettePreviewIdx, setPalettePreviewIdx] = useState<number | null>(null);
  const [interaction, setInteraction] = useState<ActiveInteraction | null>(null);

  // Live reflowed 1D array while dragging/resizing -> surrounding cards slide out of the way in real time!
  const livePack = useMemo(() => {
    if (!interaction) return basePack;
    const fromIdx = draftView.widgets.findIndex(
      (w) => w.id === interaction.widgetId
    );
    const reordered =
      interaction.mode === 'move' && fromIdx >= 0
        ? reorder1DList(draftView.widgets, fromIdx, interaction.liveIndex)
        : draftView.widgets;

    return computeContiguousPack(reordered, {
      [interaction.widgetId]: { w: interaction.liveW, h: interaction.liveH },
    });
  }, [basePack, draftView.widgets, interaction]);

  const normalizedWidgets = livePack.packedWidgets;

  const fullCatalog = useMemo(
    () =>
      getFullModelCatalog(settings.customModels, settings.hiddenBuiltInModels),
    [settings.customModels, settings.hiddenBuiltInModels]
  );

  const canvasInnerRef = useRef<HTMLDivElement>(null);
  const [canvasWidth, setCanvasWidth] = useState<number>(1040);

  useEffect(() => {
    const el = canvasInnerRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 240) setCanvasWidth(w);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const colPitch = canvasWidth / GRID_COLS;

  const datasetFilters = useMemo(
    () =>
      filterDefinitions.filter(
        (f) => f.datasetId === dataset.id && f.enabled
      ),
    [filterDefinitions, dataset.id]
  );

  const selectedWidget = useMemo(
    () =>
      normalizedWidgets.find((w) => w.id === selectedWidgetId) ??
      normalizedWidgets[0] ??
      null,
    [normalizedWidgets, selectedWidgetId]
  );

  const patchDraft = (patch: Partial<SavedView>) => {
    const nextPatch = patch.widgets
      ? { ...patch, widgets: strip2DCoordinates(patch.widgets) }
      : patch;
    onChangeDraft({
      ...draftView,
      ...nextPatch,
      updatedAt: new Date().toISOString(),
    });
  };

  // Global 60fps Pointer Move / Release for Apple Home Screen Live Reflow & Spring Snap
  useEffect(() => {
    if (!interaction) return;

    const handleMove = (e: PointerEvent) => {
      const dx = e.clientX - interaction.startClientX;
      const dy = e.clientY - interaction.startClientY;

      let nextLeft = interaction.origLeftPx;
      let nextTop = interaction.origTopPx;
      let nextWidth = interaction.origWidthPx;
      let nextHeight = interaction.origHeightPx;
      let nextLiveW = interaction.liveW;
      let nextLiveH = interaction.liveH;
      let nextLiveIndex = interaction.liveIndex;

      if (interaction.mode === 'move') {
        nextLeft = Math.max(
          -colPitch * 0.5,
          Math.min(
            canvasWidth - interaction.origWidthPx * 0.4,
            interaction.origLeftPx + dx
          )
        );
        nextTop = Math.max(-ROW_PITCH_PX * 0.5, interaction.origTopPx + dy);

        // Pointer position inside canvas determines the live 1D insertion index
        let ptrX = nextLeft + nextWidth * 0.5;
        let ptrY = nextTop + Math.min(72, nextHeight * 0.35);
        if (canvasInnerRef.current) {
          const rect = canvasInnerRef.current.getBoundingClientRect();
          ptrX = e.clientX - rect.left;
          ptrY = e.clientY - rect.top;
        }

        const candidateIdx = computeLiveInsertionIndex(
          livePack.orderedSlots,
          ptrX,
          ptrY,
          colPitch,
          false
        );
        nextLiveIndex = candidateIdx;
      } else {
        if (interaction.mode === 'resize-e' || interaction.mode === 'resize-se') {
          nextWidth = Math.max(
            colPitch * 2 - CARD_INSET_PX * 2,
            Math.min(
              canvasWidth - CARD_INSET_PX * 2,
              interaction.origWidthPx + dx
            )
          );
          nextLiveW = Math.max(
            2,
            Math.min(
              GRID_COLS,
              Math.round((nextWidth + CARD_INSET_PX * 2) / Math.max(1, colPitch))
            )
          );
        }
        if (interaction.mode === 'resize-s' || interaction.mode === 'resize-se') {
          nextHeight = Math.max(
            ROW_PITCH_PX * 3 - CARD_INSET_PX * 2,
            Math.min(ROW_PITCH_PX * 20, interaction.origHeightPx + dy)
          );
          nextLiveH = Math.max(
            3,
            Math.min(20, Math.round((nextHeight + CARD_INSET_PX * 2) / ROW_PITCH_PX))
          );
        }
      }

      setInteraction((prev) =>
        prev
          ? {
              ...prev,
              curLeftPx: nextLeft,
              curTopPx: nextTop,
              curWidthPx: nextWidth,
              curHeightPx: nextHeight,
              liveW: nextLiveW,
              liveH: nextLiveH,
              liveIndex: nextLiveIndex,
            }
          : null
      );
    };

    const handleUp = () => {
      // Commit the pure 1D array order & updated spans; clearing `interaction` triggers
      // the Apple spring transition from `(curLeftPx, curTopPx)` into the contiguous slot!
      const fromIdx = draftView.widgets.findIndex(
        (w) => w.id === interaction.widgetId
      );
      let nextList = draftView.widgets.map((w) =>
        w.id === interaction.widgetId
          ? {
              ...w,
              span: interaction.liveW,
              gridW: interaction.liveW,
              gridH: interaction.liveH,
              height: interaction.liveH * ROW_PITCH_PX,
            }
          : w
      );
      if (interaction.mode === 'move' && fromIdx >= 0) {
        nextList = reorder1DList(nextList, fromIdx, interaction.liveIndex);
      }
      patchDraft({ widgets: strip2DCoordinates(nextList) });
      setInteraction(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  });

  const beginCardPointer = (
    w: WidgetConfig,
    mode: ActiveInteraction['mode'],
    e: React.PointerEvent
  ) => {
    if (
      mode === 'move' &&
      (e.target as HTMLElement).closest('button, input, select, a')
    ) {
      return;
    }
    e.stopPropagation();
    e.preventDefault();

    setSelectedWidgetId(w.id);

    const slot = basePack.slotsById[w.id];
    const gx = slot?.x ?? 0;
    const gy = slot?.y ?? 0;
    const gw = slot?.w ?? w.gridW ?? w.span ?? 6;
    const gh = slot?.h ?? w.gridH ?? 8;
    const startIdx = slot?.index ?? 0;

    const leftPx = gx * colPitch + CARD_INSET_PX;
    const topPx = gy * ROW_PITCH_PX + CARD_INSET_PX;
    const widthPx = gw * colPitch - CARD_INSET_PX * 2;
    const heightPx = gh * ROW_PITCH_PX - CARD_INSET_PX * 2;

    setInteraction({
      widgetId: w.id,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origLeftPx: leftPx,
      origTopPx: topPx,
      origWidthPx: widthPx,
      origHeightPx: heightPx,
      curLeftPx: leftPx,
      curTopPx: topPx,
      curWidthPx: widthPx,
      curHeightPx: heightPx,
      liveW: gw,
      liveH: gh,
      liveIndex: startIdx,
    });
  };

  const addVizBlock = (
    tpl: (typeof VIZ_PALETTE)[number],
    dropPos?: { clientX: number; clientY: number }
  ) => {
    const id = `w-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 5)}`;

    const baseWidget: WidgetConfig = {
      id,
      title: tpl.label,
      vizType: tpl.type,
      span: tpl.defaultW,
      height: tpl.defaultH * ROW_PITCH_PX,
      gridW: tpl.defaultW,
      gridH: tpl.defaultH,
      xAxis: tpl.defaultX,
      yMetric: tpl.defaultY,
      aggregation: tpl.defaultAgg,
      includeForecast:
        tpl.type === 'line' ||
        tpl.type === 'forecast_table' ||
        tpl.type === 'holdout_backtest',
      showConfidence: true,
      showBaseline: tpl.type === 'demand_expectation',
      histogramBins: 12,
    };

    let insertIdx = draftView.widgets.length;
    if (dropPos && canvasInnerRef.current) {
      const rect = canvasInnerRef.current.getBoundingClientRect();
      insertIdx = computeLiveInsertionIndex(
        basePack.orderedSlots,
        dropPos.clientX - rect.left,
        dropPos.clientY - rect.top,
        colPitch,
        true
      );
    }

    const nextList = [...draftView.widgets];
    nextList.splice(insertIdx, 0, baseWidget);
    patchDraft({ widgets: strip2DCoordinates(nextList) });
    setSelectedWidgetId(id);
  };

  const updateSelectedWidget = (patch: Partial<WidgetConfig>) => {
    if (!selectedWidget) return;
    const nextList = draftView.widgets.map((w) => {
      if (w.id !== selectedWidget.id) return w;
      const merged = { ...w, ...patch };
      if (patch.gridW !== undefined) merged.span = patch.gridW;
      if (patch.gridH !== undefined) merged.height = patch.gridH * ROW_PITCH_PX;
      return merged;
    });
    patchDraft({ widgets: strip2DCoordinates(nextList) });
  };

  const removeWidgetById = (id: string) => {
    const next = draftView.widgets.filter((w) => w.id !== id);
    patchDraft({ widgets: strip2DCoordinates(next) });
    if (selectedWidgetId === id) {
      setSelectedWidgetId(next[0]?.id ?? '');
    }
  };

  const attachFilterKey = (key: string) => {
    if (!draftView.attachedFilterKeys.includes(key)) {
      patchDraft({
        attachedFilterKeys: [...draftView.attachedFilterKeys, key],
      });
    }
    setAddFilterOpen(false);
  };

  const detachFilterKey = (key: string) => {
    const nextSels = { ...draftView.filterSelections };
    delete nextSels[key];
    patchDraft({
      attachedFilterKeys: draftView.attachedFilterKeys.filter((k) => k !== key),
      filterSelections: nextSels,
    });
  };

  const addableFilterCatalog = useMemo(() => {
    const builtins = [
      { key: 'date_range', label: 'Date Range (1–52W & Calendar)' },
      { key: 'forecast_models', label: `Forecasting Models (${fullCatalog.length})` },
    ];
    const custom = datasetFilters.map((f) => ({
      key: f.fieldKey,
      label: f.label,
    }));
    return [...builtins, ...custom];
  }, [datasetFilters, fullCatalog.length]);

  const maxBottomRow = useMemo(() => {
    return Math.max(12, livePack.totalRows) + 7;
  }, [livePack.totalRows]);

  const activeSnapSlot = interaction
    ? livePack.slotsById[interaction.widgetId]
    : null;

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-canvas select-none">
      {/* Builder Top Header */}
      <header className="shrink-0 border-b border-border bg-surface px-5 py-3 flex flex-wrap items-center justify-between gap-3 z-30">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="ui-btn ui-btn-secondary px-2.5 py-1.5"
          >
            <ArrowLeft className="w-4 h-4 text-muted" />
            Back
          </button>

          <div className="h-5 w-px bg-border" />

          <input
            type="text"
            value={draftView.name}
            onChange={(e) => patchDraft({ name: e.target.value })}
            placeholder="Name your view..."
            className="rounded-lg border border-transparent hover:border-border focus:border-accent bg-transparent focus:bg-subtle px-2.5 py-1 text-base font-semibold text-ink focus:outline-none w-72"
          />
          <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent">
            Contiguous Auto-Packing Grid
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-muted hidden md:inline">
            Drag any block to live-reflow order · Drop in empty space to spring-snap into next contiguous slot
          </span>
          <button
            type="button"
            onClick={() =>
              onSaveAndExit({
                ...draftView,
                widgets: strip2DCoordinates(draftView.widgets),
              })
            }
            className="ui-btn ui-btn-primary"
          >
            <Save className="w-3.5 h-3.5" />
            Save View
          </button>
        </div>
      </header>

      {/* Main Split Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left/Center Canvas + Top Filter Menu */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Top Filter Menu Bar */}
          <div className="shrink-0 border-b border-border bg-surface/95 px-5 py-2.5 flex flex-wrap items-center gap-2 z-20">
            {draftView.attachedFilterKeys.includes('date_range') && (
              <DateHorizonControl
                historicalWeeks={dataset.historicalWeeks}
                extended52Weeks={dataset.extended52Weeks}
                horizonWeeks={draftView.horizonWeeks}
                lookbackWeeks={draftView.lookbackWeeks}
                useFullHistory={draftView.useFullHistory}
                dateFrom={draftView.dateFrom}
                dateTo={draftView.dateTo}
                onRemoveFromBar={() => detachFilterKey('date_range')}
                onChange={(p) => patchDraft(p)}
              />
            )}

            {draftView.attachedFilterKeys.includes('forecast_models') && (
              <MultiCheckboxDropdown
                label="Models"
                placeholderAll={`All (${fullCatalog.length})`}
                options={fullCatalog.map((m) => ({
                  value: m.id,
                  label: m.shortLabel,
                  colorDot: m.color,
                }))}
                selected={draftView.selectedModels}
                onRemoveFromBar={() => detachFilterKey('forecast_models')}
                onChange={(next) =>
                  patchDraft({ selectedModels: next as ForecastMethodId[] })
                }
              />
            )}

            {datasetFilters
              .filter((f) => draftView.attachedFilterKeys.includes(f.fieldKey))
              .map((flt) => {
                const isPeak = flt.fieldKey === 'peakHighlights';
                return (
                  <MultiCheckboxDropdown
                    key={flt.id}
                    label={flt.label}
                    placeholderAll={`All (${flt.options.length})`}
                    allowEmptySelection={isPeak}
                    emptyLabel="Off"
                    options={flt.options.map((o) => ({
                      value: o,
                      label: o,
                      colorDot:
                        o === 'Black Friday'
                          ? '#8b5cf6'
                          : o === 'Pre-Christmas'
                          ? '#f43f5e'
                          : o === 'Easter'
                          ? '#10b981'
                          : undefined,
                    }))}
                    selected={draftView.filterSelections[flt.fieldKey] ?? []}
                    onRemoveFromBar={() => detachFilterKey(flt.fieldKey)}
                    onChange={(nextVals) => {
                      const isAll = nextVals.length === flt.options.length;
                      patchDraft({
                        filterSelections: {
                          ...draftView.filterSelections,
                          [flt.fieldKey]: isAll ? [] : nextVals,
                        },
                      });
                    }}
                  />
                );
              })}

            {/* "+" Add Filter Button */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setAddFilterOpen((v) => !v)}
                className="ui-btn ui-btn-secondary px-2.5 py-1.5 text-xs border-dashed border-border-strong hover:border-accent hover:text-accent"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Filter
              </button>

              {addFilterOpen && (
                <div className="absolute left-0 top-full z-50 mt-2 w-60 rounded-xl border border-border bg-surface p-1.5 shadow-modal">
                  <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Available Filters
                  </div>
                  {addableFilterCatalog.map((item) => {
                    const active = draftView.attachedFilterKeys.includes(item.key);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() =>
                          active
                            ? detachFilterKey(item.key)
                            : attachFilterKey(item.key)
                        }
                        className="w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-ink hover:bg-subtle cursor-pointer"
                      >
                        <span>{item.label}</span>
                        {active && (
                          <Check className="w-3.5 h-3.5 text-accent" strokeWidth={2.5} />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Contiguous Auto-Packing + Live Reflow Stage */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setCanvasDragOver(true);
              if (canvasInnerRef.current) {
                const rect = canvasInnerRef.current.getBoundingClientRect();
                const idx = computeLiveInsertionIndex(
                  basePack.orderedSlots,
                  e.clientX - rect.left,
                  e.clientY - rect.top,
                  colPitch,
                  true
                );
                setPalettePreviewIdx(idx);
              }
            }}
            onDragLeave={() => {
              setCanvasDragOver(false);
              setPalettePreviewIdx(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setCanvasDragOver(false);
              setPalettePreviewIdx(null);
              const vizType = e.dataTransfer.getData('application/x-viz-type');
              if (vizType) {
                const tpl = VIZ_PALETTE.find((t) => t.type === vizType);
                if (tpl) addVizBlock(tpl, { clientX: e.clientX, clientY: e.clientY });
              }
            }}
            className="flex-1 overflow-y-auto bg-canvas p-6"
          >
            {/* Framed Contiguous Grid Zone */}
            <div
              className={`max-w-[1440px] mx-auto w-full rounded-2xl border-2 bg-surface p-3.5 shadow-card transition-all ${
                canvasDragOver || interaction
                  ? 'border-accent ring-4 ring-accent/10'
                  : 'border-border-strong'
              }`}
            >
              <div className="flex items-center justify-between px-2.5 pb-2.5 mb-2 border-b border-border/80 text-[11px] font-medium text-muted">
                <span>
                  Canvas Grid Zone · 12 Columns · Contiguous Auto-Packing (Zero Empty Gaps)
                </span>
                <span className="tabular-nums">
                  {palettePreviewIdx !== null
                    ? `Insert at slot #${palettePreviewIdx + 1}`
                    : interaction
                    ? `Live slot #${interaction.liveIndex + 1} of ${normalizedWidgets.length}`
                    : `${normalizedWidgets.length} ${
                        normalizedWidgets.length === 1 ? 'block' : 'blocks'
                      } packed sequentially`}
                </span>
              </div>

              <div
                ref={canvasInnerRef}
                className="relative w-full rounded-xl border border-dashed border-border-strong dotted-canvas overflow-hidden"
                style={{ height: maxBottomRow * ROW_PITCH_PX }}
              >
              {normalizedWidgets.length === 0 && (
                <div className="absolute inset-x-0 top-12 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border-strong bg-surface/75 p-12 text-center">
                  <div className="text-base font-semibold text-ink">
                    Drop visualizations into the contiguous grid
                  </div>
                  <p className="text-sm text-muted mt-1 max-w-md">
                    Blocks pack sequentially from top-left to bottom-right with zero empty gaps. Drag any block to shift neighbors in real time, or drop into empty space to spring-snap into the next slot.
                  </p>
                </div>
              )}

              {/* Contiguous Target Slot Silhouette (Shows exact sequential slot item will spring-snap into) */}
              {interaction && activeSnapSlot && (
                <div
                  className="pointer-events-none absolute z-10 rounded-2xl border-2 border-dashed border-accent bg-accent-soft/50 flex items-end justify-end p-2.5"
                  style={{
                    transform: `translate3d(${
                      activeSnapSlot.x * colPitch + CARD_INSET_PX
                    }px, ${
                      activeSnapSlot.y * ROW_PITCH_PX + CARD_INSET_PX
                    }px, 0)`,
                    width: activeSnapSlot.w * colPitch - CARD_INSET_PX * 2,
                    height: activeSnapSlot.h * ROW_PITCH_PX - CARD_INSET_PX * 2,
                    transition:
                      'transform 340ms cubic-bezier(0.22, 1.28, 0.36, 1), width 260ms cubic-bezier(0.22, 1, 0.36, 1), height 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                >
                  <span className="rounded-md bg-accent px-2 py-0.5 text-[11px] font-semibold text-white shadow-panel tabular-nums">
                    Slot #{activeSnapSlot.index + 1} · {activeSnapSlot.w} cols ×{' '}
                    {activeSnapSlot.h * ROW_PITCH_PX}px
                  </span>
                </div>
              )}

              {/* Render Cards in Stable DOM Key Order so Non-Dragged Siblings Slide Smoothly via CSS Spring */}
              {draftView.widgets.map((rawW) => {
                const slot = livePack.slotsById[rawW.id];
                const w =
                  normalizedWidgets.find((item) => item.id === rawW.id) ?? rawW;
                const isActive = interaction?.widgetId === w.id;
                const gx = slot?.x ?? 0;
                const gy = slot?.y ?? 0;
                const gw = slot?.w ?? w.gridW ?? w.span ?? 6;
                const gh = slot?.h ?? w.gridH ?? 8;

                const leftPx = isActive
                  ? interaction.curLeftPx
                  : gx * colPitch + CARD_INSET_PX;
                const topPx = isActive
                  ? interaction.curTopPx
                  : gy * ROW_PITCH_PX + CARD_INSET_PX;
                const widthPx = isActive
                  ? interaction.curWidthPx
                  : Math.max(120, gw * colPitch - CARD_INSET_PX * 2);
                const heightPx = isActive
                  ? interaction.curHeightPx
                  : Math.max(110, gh * ROW_PITCH_PX - CARD_INSET_PX * 2);

                return (
                  <div
                    key={w.id}
                    onPointerDown={(e) => {
                      if ((e.target as HTMLElement).closest('[data-drag-handle]')) {
                        beginCardPointer(w, 'move', e);
                      } else {
                        setSelectedWidgetId(w.id);
                      }
                    }}
                    style={{
                      transform: `translate3d(${Math.round(leftPx)}px, ${Math.round(
                        topPx
                      )}px, 0) scale(${
                        isActive && interaction.mode === 'move' ? 1.022 : 1
                      })`,
                      width: widthPx,
                      height: heightPx,
                      transition: isActive
                        ? 'box-shadow 180ms ease'
                        : 'transform 440ms cubic-bezier(0.22, 1.25, 0.36, 1), width 360ms cubic-bezier(0.22, 1.15, 0.36, 1), height 360ms cubic-bezier(0.22, 1.15, 0.36, 1), box-shadow 200ms ease',
                      willChange: 'transform, width, height',
                    }}
                    className={`group/box absolute top-0 left-0 ${
                      isActive
                        ? 'z-40 shadow-modal opacity-95 cursor-grabbing'
                        : 'z-20'
                    }`}
                  >
                    <WidgetRenderer
                      widget={w}
                      dataset={dataset}
                      filteredEntities={filteredEntities}
                      visibleHistWeeks={visibleHistWeeks}
                      horizonWeeks={draftView.horizonWeeks}
                      selectedModels={draftView.selectedModels}
                      forecastBundles={forecastBundles}
                      promoEvaluations={promoEvaluations}
                      settings={settings}
                      seasonFilterValues={
                        draftView.filterSelections['seasonEvent'] ?? []
                      }
                      peakHighlightValues={
                        draftView.filterSelections['peakHighlights'] ?? []
                      }
                      isBuilderMode
                      isSelected={selectedWidget?.id === w.id}
                      explicitHeightPx={heightPx}
                      onSelect={() => setSelectedWidgetId(w.id)}
                      onDelete={() => removeWidgetById(w.id)}
                      onUpdateSettings={onUpdateSettings}
                    />

                    {/* Right Edge Smooth Width Resize Handle */}
                    <div
                      onPointerDown={(e) => beginCardPointer(w, 'resize-e', e)}
                      title="Drag to adjust width freely"
                      className="absolute top-3 bottom-4 -right-2 w-4 cursor-ew-resize z-30 flex items-center justify-center opacity-0 group-hover/box:opacity-100 transition-opacity"
                    >
                      <div className="h-9 w-1.5 rounded-full bg-accent/75 shadow-sm" />
                    </div>

                    {/* Bottom Edge Smooth Length/Height Resize Handle */}
                    <div
                      onPointerDown={(e) => beginCardPointer(w, 'resize-s', e)}
                      title="Drag to adjust length/height freely"
                      className="absolute left-3 right-4 -bottom-2 h-4 cursor-ns-resize z-30 flex items-center justify-center opacity-0 group-hover/box:opacity-100 transition-opacity"
                    >
                      <div className="w-9 h-1.5 rounded-full bg-accent/75 shadow-sm" />
                    </div>

                    {/* Bottom-Right Corner 2D Free Resize Handle */}
                    <div
                      onPointerDown={(e) => beginCardPointer(w, 'resize-se', e)}
                      title="Drag corner to resize width & length together"
                      className="absolute -right-2 -bottom-2 h-5 w-5 cursor-nwse-resize z-40 flex items-center justify-center opacity-0 group-hover/box:opacity-100 transition-opacity"
                    >
                      <div className="h-3.5 w-3.5 rounded-full border-2 border-white bg-accent shadow" />
                    </div>
                  </div>
                );
              })}
              </div>
            </div>
          </div>
        </div>

        {/* Right Customization Tool Dock */}
        <aside className="w-[340px] shrink-0 border-l border-border bg-surface flex flex-col overflow-y-auto">
          <div className="p-4 border-b border-border space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Visualization Library
              </h2>
              <p className="text-xs text-muted">
                Drag onto the dot grid or click to insert
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {VIZ_PALETTE.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.type}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-viz-type', item.type);
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => addVizBlock(item)}
                    className="flex flex-col items-center justify-center rounded-xl border border-border bg-subtle/50 p-2 text-center cursor-grab active:cursor-grabbing hover:border-accent hover:bg-accent-soft/50 transition-all active:scale-95"
                  >
                    <Icon className="w-4 h-4 text-accent mb-1" />
                    <span className="text-[11px] font-semibold text-ink leading-tight">
                      {item.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Block Settings */}
          {selectedWidget ? (
            <div className="p-4 space-y-4 flex-1">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">
                  Selected Block Settings
                </h2>
                <span className="text-[11px] text-muted tabular-nums">
                  {selectedWidget.gridW ?? selectedWidget.span}w ×{' '}
                  {(selectedWidget.gridH ?? 8) * ROW_PITCH_PX}px
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-muted mb-1">
                  Title
                </label>
                <input
                  type="text"
                  value={selectedWidget.title}
                  onChange={(e) =>
                    updateSelectedWidget({ title: e.target.value })
                  }
                  className="w-full rounded-lg border border-border bg-subtle px-3 py-1.5 text-xs font-medium text-ink focus:border-accent focus:bg-surface focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-muted mb-1">
                  Visualization Type
                </label>
                <select
                  value={selectedWidget.vizType}
                  onChange={(e) =>
                    updateSelectedWidget({
                      vizType: e.target.value as VizType,
                    })
                  }
                  className="w-full rounded-lg border border-border bg-subtle px-3 py-1.5 text-xs font-medium text-ink focus:border-accent focus:bg-surface focus:outline-none"
                >
                  {VIZ_PALETTE.map((v) => (
                    <option key={v.type} value={v.type}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* X-Axis & Y-Axis */}
              {selectedWidget.vizType !== 'forecast_table' &&
                selectedWidget.vizType !== 'promo_table' &&
                selectedWidget.vizType !== 'holdout_backtest' &&
                selectedWidget.vizType !== 'promo_payback' &&
                selectedWidget.vizType !== 'promo_payback_summary' &&
                selectedWidget.vizType !== 'price_vs_demand' &&
                selectedWidget.vizType !== 'sales_snapshot' &&
                selectedWidget.vizType !== 'residual_heatmap' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    {selectedWidget.vizType !== 'histogram' &&
                      selectedWidget.vizType !== 'kpi' &&
                      selectedWidget.vizType !== 'demand_expectation' && (
                        <div>
                          <label className="block text-xs font-medium text-muted mb-1">
                            X-Axis / Group By
                          </label>
                          <select
                            value={selectedWidget.xAxis}
                            onChange={(e) =>
                              updateSelectedWidget({
                                xAxis: e.target.value as XAxisField,
                              })
                            }
                            className="w-full rounded-lg border border-border bg-subtle px-2.5 py-1.5 text-xs font-medium text-ink focus:border-accent focus:bg-surface focus:outline-none"
                          >
                            <option value="week">Week (Timeline)</option>
                            <option value="product">Product</option>
                            <option value="region">Region</option>
                            <option value="entity">Series / SKU</option>
                            <option value="seasonEvent">Calendar Period</option>
                            <option value="promoStatus">Discount Status</option>
                            {selectedWidget.vizType === 'scatter' && (
                              <option value="price">Unit Price (€)</option>
                            )}
                          </select>
                        </div>
                      )}

                    <div
                      className={
                        selectedWidget.vizType === 'histogram' ||
                        selectedWidget.vizType === 'kpi' ||
                        selectedWidget.vizType === 'demand_expectation'
                          ? 'col-span-2'
                          : ''
                      }
                    >
                      <label className="block text-xs font-medium text-muted mb-1">
                        Y-Axis / Value Data
                      </label>
                      <select
                        value={selectedWidget.yMetric}
                        onChange={(e) =>
                          updateSelectedWidget({
                            yMetric: e.target.value as YMetricField,
                          })
                        }
                        className="w-full rounded-lg border border-border bg-subtle px-2.5 py-1.5 text-xs font-medium text-ink focus:border-accent focus:bg-surface focus:outline-none"
                      >
                        <option value="units">Sales Units / Demand</option>
                        <option value="price">Unit Price (€)</option>
                        <option value="revenue">Revenue (Units × Price)</option>
                        <option value="discountPct">Discount %</option>
                        <option value="rowCount">Record Count</option>
                      </select>
                    </div>
                  </div>
                )}

              {/* Calculation Method */}
              {(selectedWidget.vizType === 'line' ||
                selectedWidget.vizType === 'bar' ||
                selectedWidget.vizType === 'area' ||
                selectedWidget.vizType === 'pie' ||
                selectedWidget.vizType === 'kpi' ||
                selectedWidget.vizType === 'demand_expectation' ||
                selectedWidget.vizType === 'data_table') && (
                <div>
                  <label className="block text-xs font-medium text-muted mb-1.5">
                    Calculation Method
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['sum', 'Sum'],
                        ['avg', 'Average'],
                        ['count', 'Count'],
                        ['min', 'Min'],
                        ['max', 'Max'],
                        ['median', 'Median'],
                      ] as const
                    ).map(([aggId, lbl]) => (
                      <button
                        key={aggId}
                        type="button"
                        onClick={() =>
                          updateSelectedWidget({ aggregation: aggId })
                        }
                        className={`rounded-lg border py-1.5 text-xs font-medium transition-all cursor-pointer active:scale-95 ${
                          selectedWidget.aggregation === aggId
                            ? 'border-accent bg-accent text-white'
                            : 'border-border bg-subtle text-ink hover:border-border-strong'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Smooth Width & Length Sliders (Synced with Edge/Corner Drag) */}
              <div className="rounded-xl border border-border bg-subtle/50 p-3 space-y-3">
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-muted">
                      Width (2–12 columns)
                    </span>
                    <span className="font-semibold text-accent tabular-nums">
                      {selectedWidget.gridW ?? selectedWidget.span} / 12
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={12}
                    value={selectedWidget.gridW ?? selectedWidget.span}
                    onChange={(e) =>
                      updateSelectedWidget({ gridW: Number(e.target.value) })
                    }
                    className="tactile-slider w-full"
                    style={{
                      background: `linear-gradient(to right, #1b64be 0%, #1b64be ${
                        (((selectedWidget.gridW ?? selectedWidget.span) - 2) /
                          10) *
                        100
                      }%, #e2e8f0 0%, #e2e8f0 100%)`,
                    }}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-muted">
                      Length / Height (120px – 800px)
                    </span>
                    <span className="font-semibold text-accent tabular-nums">
                      {(selectedWidget.gridH ?? 8) * ROW_PITCH_PX}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={3}
                    max={20}
                    value={selectedWidget.gridH ?? 8}
                    onChange={(e) =>
                      updateSelectedWidget({ gridH: Number(e.target.value) })
                    }
                    className="tactile-slider w-full"
                    style={{
                      background: `linear-gradient(to right, #1b64be 0%, #1b64be ${
                        (((selectedWidget.gridH ?? 8) - 3) / 17) * 100
                      }%, #e2e8f0 0%, #e2e8f0 100%)`,
                    }}
                  />
                </div>
              </div>

              {/* Forecast Overlay Toggle */}
              {(selectedWidget.vizType === 'line' ||
                selectedWidget.vizType === 'bar' ||
                selectedWidget.vizType === 'area' ||
                selectedWidget.vizType === 'kpi') &&
                selectedWidget.xAxis === 'week' && (
                  <div className="rounded-xl border border-border bg-subtle/60 p-3 space-y-2">
                    <label className="flex items-center justify-between text-xs font-medium text-ink cursor-pointer">
                      <span>Include Forecast Horizon</span>
                      <input
                        type="checkbox"
                        checked={selectedWidget.includeForecast}
                        onChange={(e) =>
                          updateSelectedWidget({
                            includeForecast: e.target.checked,
                          })
                        }
                        className="h-4 w-4 accent-[#1b64be]"
                      />
                    </label>
                    {selectedWidget.includeForecast &&
                      selectedWidget.vizType !== 'kpi' && (
                        <label className="flex items-center justify-between text-xs text-muted cursor-pointer">
                          <span>Show 80% Confidence Band</span>
                          <input
                            type="checkbox"
                            checked={selectedWidget.showConfidence}
                            onChange={(e) =>
                              updateSelectedWidget({
                                showConfidence: e.target.checked,
                              })
                            }
                            className="h-4 w-4 accent-[#1b64be]"
                          />
                        </label>
                      )}
                  </div>
                )}

              {/* Per-Card Series Scope */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-muted">
                    Series Included
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedWidget({ scopedEntities: undefined })
                    }
                    className="text-[11px] font-medium text-accent hover:underline cursor-pointer"
                  >
                    All Series
                  </button>
                </div>
                <div className="max-h-32 overflow-y-auto rounded-xl border border-border bg-subtle/40 p-2 flex flex-wrap gap-1.5">
                  {dataset.entities.map((ent) => {
                    const activeScope =
                      selectedWidget.scopedEntities ??
                      dataset.entities.map((e) => e.id);
                    const checked = activeScope.includes(ent.id);
                    return (
                      <button
                        key={ent.id}
                        type="button"
                        onClick={() => {
                          const set = new Set(activeScope);
                          if (set.has(ent.id)) {
                            if (set.size === 1) return;
                            set.delete(ent.id);
                          } else {
                            set.add(ent.id);
                          }
                          const arr = Array.from(set);
                          updateSelectedWidget({
                            scopedEntities:
                              arr.length === dataset.entities.length
                                ? undefined
                                : arr,
                          });
                        }}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] cursor-pointer transition-colors ${
                          checked
                            ? 'border-accent bg-surface font-medium text-ink'
                            : 'border-border bg-subtle text-muted'
                        }`}
                      >
                        {ent.id}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
