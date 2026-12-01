'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Check,
  GripVertical,
  Hash,
  PieChart,
  Plus,
  Save,
  ScatterChart,
  Table2,
  TrendingUp,
} from 'lucide-react';
import { MODEL_CATALOG } from '@/lib/analyticsEngine';
import { DateHorizonControl } from '@/components/DateHorizonControl';
import { MultiCheckboxDropdown } from '@/components/MultiCheckboxDropdown';
import { WidgetRenderer } from '@/components/WidgetRenderer';
import type {
  AggregationMethod,
  CanonicalDataset,
  CanonicalEntity,
  EntityForecastBundle,
  FilterDefinition,
  ForecastMethodId,
  GridSpan,
  PlannerRuntimeSettings,
  SavedView,
  VizType,
  WidgetConfig,
  XAxisField,
  YMetricField,
} from '@/types/studio';

const VIZ_PALETTE: {
  type: VizType;
  label: string;
  desc: string;
  defaultSpan: GridSpan;
  defaultX: XAxisField;
  defaultY: YMetricField;
  defaultAgg: AggregationMethod;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    type: 'line',
    label: 'Line Graph',
    desc: 'Trends & forecasts',
    defaultSpan: 6,
    defaultX: 'week',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: TrendingUp,
  },
  {
    type: 'bar',
    label: 'Bar Chart',
    desc: 'Category comparisons',
    defaultSpan: 4,
    defaultX: 'product',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: BarChart3,
  },
  {
    type: 'area',
    label: 'Area Chart',
    desc: 'Filled volume curve',
    defaultSpan: 6,
    defaultX: 'week',
    defaultY: 'revenue',
    defaultAgg: 'sum',
    icon: Activity,
  },
  {
    type: 'histogram',
    label: 'Histogram',
    desc: 'Frequency bins',
    defaultSpan: 4,
    defaultX: 'week',
    defaultY: 'units',
    defaultAgg: 'count',
    icon: BarChart3,
  },
  {
    type: 'pie',
    label: 'Pie / Donut',
    desc: 'Share breakdown',
    defaultSpan: 4,
    defaultX: 'product',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: PieChart,
  },
  {
    type: 'scatter',
    label: 'Scatter Plot',
    desc: 'X vs Y correlation',
    defaultSpan: 4,
    defaultX: 'price',
    defaultY: 'units',
    defaultAgg: 'avg',
    icon: ScatterChart,
  },
  {
    type: 'kpi',
    label: 'Stat Counter',
    desc: 'Single KPI metric',
    defaultSpan: 3,
    defaultX: 'week',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: Hash,
  },
  {
    type: 'forecast_table',
    label: 'Models Table',
    desc: '10-model accuracy',
    defaultSpan: 12,
    defaultX: 'week',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: Table2,
  },
  {
    type: 'data_table',
    label: 'Summary Table',
    desc: 'Series & prices',
    defaultSpan: 12,
    defaultX: 'entity',
    defaultY: 'units',
    defaultAgg: 'sum',
    icon: Table2,
  },
];

const SPAN_CLASS_MAP: Record<GridSpan, string> = {
  3: 'col-span-12 sm:col-span-6 lg:col-span-3',
  4: 'col-span-12 sm:col-span-6 lg:col-span-4',
  6: 'col-span-12 lg:col-span-6',
  8: 'col-span-12 lg:col-span-8',
  9: 'col-span-12 lg:col-span-9',
  12: 'col-span-12',
};

interface ViewBuilderPageProps {
  draftView: SavedView;
  dataset: CanonicalDataset;
  filteredEntities: CanonicalEntity[];
  visibleHistWeeks: string[];
  filterDefinitions: FilterDefinition[];
  forecastBundles: Record<string, EntityForecastBundle>;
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
  settings,
  onChangeDraft,
  onUpdateSettings,
  onSaveAndExit,
  onCancel,
}: ViewBuilderPageProps) {
  const [selectedWidgetId, setSelectedWidgetId] = useState<string>(
    draftView.widgets[0]?.id ?? ''
  );
  const [addFilterOpen, setAddFilterOpen] = useState(false);
  const [draggingCardIdx, setDraggingCardIdx] = useState<number | null>(null);
  const [canvasDragOver, setCanvasDragOver] = useState(false);

  const datasetFilters = useMemo(
    () =>
      filterDefinitions.filter(
        (f) => f.datasetId === dataset.id && f.enabled
      ),
    [filterDefinitions, dataset.id]
  );

  const selectedWidget = useMemo(
    () =>
      draftView.widgets.find((w) => w.id === selectedWidgetId) ??
      draftView.widgets[0] ??
      null,
    [draftView.widgets, selectedWidgetId]
  );

  const patchDraft = (patch: Partial<SavedView>) => {
    onChangeDraft({
      ...draftView,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  };

  const addVizBlock = (
    tpl: (typeof VIZ_PALETTE)[number],
    insertAtIndex?: number
  ) => {
    const created: WidgetConfig = {
      id: `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      title: tpl.label,
      vizType: tpl.type,
      span: tpl.defaultSpan,
      height: tpl.type === 'kpi' ? 260 : 320,
      xAxis: tpl.defaultX,
      yMetric: tpl.defaultY,
      aggregation: tpl.defaultAgg,
      includeForecast: tpl.type === 'line' || tpl.type === 'forecast_table',
      showConfidence: true,
      showBaseline: false,
      histogramBins: 12,
    };
    const next = [...draftView.widgets];
    if (insertAtIndex !== undefined && insertAtIndex >= 0) {
      next.splice(insertAtIndex, 0, created);
    } else {
      next.push(created);
    }
    patchDraft({ widgets: next });
    setSelectedWidgetId(created.id);
  };

  const updateSelectedWidget = (patch: Partial<WidgetConfig>) => {
    if (!selectedWidget) return;
    patchDraft({
      widgets: draftView.widgets.map((w) =>
        w.id === selectedWidget.id ? { ...w, ...patch } : w
      ),
    });
  };

  const updateWidgetById = (id: string, patch: Partial<WidgetConfig>) => {
    patchDraft({
      widgets: draftView.widgets.map((w) =>
        w.id === id ? { ...w, ...patch } : w
      ),
    });
  };

  const removeWidgetById = (id: string) => {
    const next = draftView.widgets.filter((w) => w.id !== id);
    patchDraft({ widgets: next });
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

  // Available filters that can be added via the "+" menu
  const addableFilterCatalog = useMemo(() => {
    const builtins = [
      { key: 'date_range', label: 'Date Range (1–52W & Calendar)' },
      { key: 'forecast_models', label: 'Forecasting Models (10)' },
    ];
    const custom = datasetFilters.map((f) => ({
      key: f.fieldKey,
      label: f.label,
    }));
    return [...builtins, ...custom];
  }, [datasetFilters]);

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-canvas">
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

          <div>
            <input
              type="text"
              value={draftView.name}
              onChange={(e) => patchDraft({ name: e.target.value })}
              placeholder="Name your view..."
              className="rounded-lg border border-transparent hover:border-border focus:border-accent bg-transparent focus:bg-subtle px-2.5 py-1 text-base font-semibold text-ink focus:outline-none w-72"
            />
          </div>
          <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent">
            Builder Mode
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-xs text-muted hidden sm:inline tabular-nums">
            {draftView.widgets.length} blocks · Drag right card edge to resize width
          </span>
          <button
            type="button"
            onClick={() => onSaveAndExit(draftView)}
            className="ui-btn ui-btn-primary"
          >
            <Save className="w-3.5 h-3.5" />
            Save View
          </button>
        </div>
      </header>

      {/* Main Split Body: Left/Center Dotted Canvas + Top Filter Bar | Right Customization Tool */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Center Workspace */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Top Configurable Filter Bar with "+" Add Filter Button */}
          <div className="shrink-0 border-b border-border bg-surface/90 px-5 py-2.5 flex flex-wrap items-center gap-2 z-20">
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
                placeholderAll="All 10"
                options={MODEL_CATALOG.map((m) => ({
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
              .map((flt) => (
                <MultiCheckboxDropdown
                  key={flt.id}
                  label={flt.label}
                  placeholderAll={`All (${flt.options.length})`}
                  options={flt.options.map((o) => ({ value: o, label: o }))}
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
              ))}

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

          {/* Dotted Layout Canvas */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setCanvasDragOver(true);
            }}
            onDragLeave={() => setCanvasDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setCanvasDragOver(false);
              const vizType = e.dataTransfer.getData('application/x-viz-type');
              if (vizType) {
                const tpl = VIZ_PALETTE.find((t) => t.type === vizType);
                if (tpl) addVizBlock(tpl);
              }
            }}
            className={`flex-1 overflow-y-auto dotted-canvas p-6 transition-colors ${
              canvasDragOver ? 'ring-2 ring-inset ring-accent/40' : ''
            }`}
          >
            {draftView.widgets.length === 0 ? (
              <div className="h-full min-h-[360px] flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border-strong bg-surface/65 p-10 text-center">
                <div className="text-base font-semibold text-ink">
                  Your dotted view canvas is empty
                </div>
                <p className="text-sm text-muted mt-1 max-w-md">
                  Drag any chart, histogram, pie chart, stat counter, or table from the right customization panel onto this canvas — or click one to insert it.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-12 gap-5 max-w-[1440px] mx-auto pb-16">
                {draftView.widgets.map((w, idx) => (
                  <div
                    key={w.id}
                    draggable
                    onDragStart={(e) => {
                      setDraggingCardIdx(idx);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.stopPropagation();
                      const newViz = e.dataTransfer.getData('application/x-viz-type');
                      if (newViz) {
                        const tpl = VIZ_PALETTE.find((t) => t.type === newViz);
                        if (tpl) addVizBlock(tpl, idx + 1);
                        setCanvasDragOver(false);
                        return;
                      }
                      if (draggingCardIdx !== null && draggingCardIdx !== idx) {
                        const copy = [...draftView.widgets];
                        const [moved] = copy.splice(draggingCardIdx, 1);
                        copy.splice(idx, 0, moved);
                        patchDraft({ widgets: copy });
                      }
                      setDraggingCardIdx(null);
                    }}
                    className={`${SPAN_CLASS_MAP[w.span]} transition-all`}
                  >
                    <WidgetRenderer
                      widget={w}
                      dataset={dataset}
                      filteredEntities={filteredEntities}
                      visibleHistWeeks={visibleHistWeeks}
                      horizonWeeks={draftView.horizonWeeks}
                      selectedModels={draftView.selectedModels}
                      forecastBundles={forecastBundles}
                      settings={settings}
                      seasonFilterValues={
                        draftView.filterSelections['seasonEvent'] ?? []
                      }
                      isBuilderMode
                      isSelected={selectedWidget?.id === w.id}
                      onSelect={() => setSelectedWidgetId(w.id)}
                      onDelete={() => removeWidgetById(w.id)}
                      onResizeSpan={(nextSpan) =>
                        updateWidgetById(w.id, { span: nextSpan })
                      }
                      onUpdateSettings={onUpdateSettings}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Customization Tool Dock */}
        <aside className="w-[340px] shrink-0 border-l border-border bg-surface flex flex-col overflow-y-auto">
          {/* Palette: Drag or Click Visualization Types */}
          <div className="p-4 border-b border-border space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Add Visualization
              </h2>
              <p className="text-xs text-muted">
                Drag onto the dotted canvas or click to add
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
                    className="group flex flex-col items-center justify-center rounded-xl border border-border bg-subtle/50 p-2.5 text-center cursor-grab active:cursor-grabbing hover:border-accent hover:bg-accent-soft/50 transition-all active:scale-95"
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

          {/* Inspector: Configure X, Y, Aggregation, Width Span & Data Scope */}
          {selectedWidget ? (
            <div className="p-4 space-y-4 flex-1">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">
                  Selected Block Settings
                </h2>
                <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                  <GripVertical className="w-3 h-3" />
                  Span {selectedWidget.span}/12
                </span>
              </div>

              {/* Title */}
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

              {/* Visualization Type Switcher */}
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
                      {v.label} — {v.desc}
                    </option>
                  ))}
                </select>
              </div>

              {/* X-Axis & Y-Axis Selectors */}
              {selectedWidget.vizType !== 'forecast_table' && (
                <div className="grid grid-cols-2 gap-2.5">
                  {selectedWidget.vizType !== 'histogram' &&
                    selectedWidget.vizType !== 'kpi' && (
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
                      selectedWidget.vizType === 'kpi'
                        ? 'col-span-2'
                        : ''
                    }
                  >
                    <label className="block text-xs font-medium text-muted mb-1">
                      {selectedWidget.vizType === 'histogram'
                        ? 'Distribution Field'
                        : 'Y-Axis / Value Data'}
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

              {/* Calculation / Aggregation Method */}
              {selectedWidget.vizType !== 'forecast_table' &&
                selectedWidget.vizType !== 'histogram' &&
                selectedWidget.vizType !== 'scatter' && (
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

              {/* Histogram Bins Slider */}
              {selectedWidget.vizType === 'histogram' && (
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-medium text-muted">Number of Bins</span>
                    <span className="font-semibold text-accent tabular-nums">
                      {selectedWidget.histogramBins ?? 12}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={24}
                    value={selectedWidget.histogramBins ?? 12}
                    onChange={(e) =>
                      updateSelectedWidget({
                        histogramBins: Number(e.target.value),
                      })
                    }
                    className="tactile-slider w-full"
                    style={{
                      background: `linear-gradient(to right, #1b64be 0%, #1b64be ${
                        (((selectedWidget.histogramBins ?? 12) - 5) / 19) * 100
                      }%, #e2e8f0 0%, #e2e8f0 100%)`,
                    }}
                  />
                </div>
              )}

              {/* Width Span Step Buttons (Synced with Drag Handle) */}
              <div>
                <label className="block text-xs font-medium text-muted mb-1.5">
                  Card Width (or drag right card edge)
                </label>
                <div className="grid grid-cols-6 gap-1">
                  {(
                    [
                      [3, '1/4'],
                      [4, '1/3'],
                      [6, '1/2'],
                      [8, '2/3'],
                      [9, '3/4'],
                      [12, 'Full'],
                    ] as const
                  ).map(([sp, label]) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => updateSelectedWidget({ span: sp })}
                      className={`rounded-lg border py-1.5 text-[11px] font-semibold transition-all cursor-pointer active:scale-95 ${
                        selectedWidget.span === sp
                          ? 'border-accent bg-accent text-white'
                          : 'border-border bg-subtle text-muted hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Card Height */}
              {selectedWidget.vizType !== 'kpi' && (
                <div>
                  <label className="block text-xs font-medium text-muted mb-1.5">
                    Card Height
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        [260, 'Compact'],
                        [320, 'Standard'],
                        [400, 'Tall'],
                      ] as const
                    ).map(([hVal, lbl]) => (
                      <button
                        key={hVal}
                        type="button"
                        onClick={() => updateSelectedWidget({ height: hVal })}
                        className={`rounded-lg border py-1 text-xs font-medium cursor-pointer ${
                          selectedWidget.height === hVal
                            ? 'border-accent bg-accent-soft text-accent'
                            : 'border-border bg-subtle text-muted hover:text-ink'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Forecast Overlay Options */}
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

              {/* Per-Card Included Data Scope */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-muted">
                    Series Included in Calculation
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedWidget({ scopedEntities: undefined })
                    }
                    className="text-[11px] font-medium text-accent hover:underline cursor-pointer"
                  >
                    Use All
                  </button>
                </div>
                <div className="max-h-36 overflow-y-auto rounded-xl border border-border bg-subtle/40 p-2 flex flex-wrap gap-1.5">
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
          ) : (
            <div className="p-6 text-center text-xs text-muted">
              Click any card on the canvas to configure its X/Y axes, calculation method, and size.
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
