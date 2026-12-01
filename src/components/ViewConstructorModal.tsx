'use client';

import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Check,
  Copy,
  Layers,
  Plus,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { MODEL_CATALOG } from '@/lib/analyticsEngine';
import type {
  CanonicalDataset,
  ChartStyleType,
  FilterDefinition,
  ForecastMethodId,
  SavedView,
  WidgetConfig,
  WidgetType,
} from '@/types/studio';

interface ViewConstructorModalProps {
  open: boolean;
  initialView: SavedView | null;
  datasets: CanonicalDataset[];
  activeDataset: CanonicalDataset;
  filterDefinitions: FilterDefinition[];
  onClose: () => void;
  onSaveView: (view: SavedView) => void;
}

export const WIDGET_TEMPLATES: {
  type: WidgetType;
  label: string;
  kind: 'graph' | 'table' | 'kpi';
  defaultSpan: 6 | 12;
  defaultStyle?: ChartStyleType;
  defaultColumns?: string[];
}[] = [
  {
    type: 'kpi_strip',
    label: 'KPI Metrics Strip',
    kind: 'kpi',
    defaultSpan: 12,
  },
  {
    type: 'demand_chart',
    label: 'Demand & Multi-Model Forecast Graph',
    kind: 'graph',
    defaultSpan: 12,
    defaultStyle: 'line',
  },
  {
    type: 'price_chart',
    label: 'Historical & Planned Unit Price Graph',
    kind: 'graph',
    defaultSpan: 6,
    defaultStyle: 'line',
  },
  {
    type: 'promo_uplift_chart',
    label: 'Promo Uplift vs. Baseline Graph',
    kind: 'graph',
    defaultSpan: 6,
    defaultStyle: 'composed',
  },
  {
    type: 'elasticity_scatter',
    label: 'Log-Log Price Elasticity Scatter',
    kind: 'graph',
    defaultSpan: 6,
    defaultStyle: 'scatter',
  },
  {
    type: 'price_simulator_table',
    label: 'Weekly Price What-If Simulator Table',
    kind: 'table',
    defaultSpan: 12,
  },
  {
    type: 'consensus_table',
    label: 'Consensus Multi-SKU Order Schedule Table',
    kind: 'table',
    defaultSpan: 12,
    defaultColumns: [
      'entity',
      'region',
      'product',
      'model',
      'mape',
      'bias',
      'avgPrice',
      'total',
      'weekly',
    ],
  },
  {
    type: 'model_table',
    label: 'Model Accuracy & Bias Comparison Table',
    kind: 'table',
    defaultSpan: 6,
    defaultColumns: ['model', 'params', 'mape', 'accuracy', 'bias', 'tendency', 'total', 'action'],
  },
  {
    type: 'promo_audit_table',
    label: 'Promotion Break-Even Audit Table',
    kind: 'table',
    defaultSpan: 12,
    defaultColumns: [
      'entity',
      'week',
      'promoPrice',
      'refPrice',
      'cutPct',
      'seasonEvent',
      'baseline',
      'actual',
      'upliftPct',
      'beRevPct',
      'beMarginPct',
      'netRev',
      'netMargin',
    ],
  },
  {
    type: 'quality_table',
    label: 'Data Quality & Regime Check Table',
    kind: 'table',
    defaultSpan: 12,
    defaultColumns: [
      'entity',
      'region',
      'product',
      'activeWeeks',
      'missingPrices',
      'zeroWeeks',
      'cv',
      'demandClass',
      'regimeShift',
    ],
  },
];

export const TABLE_COLUMNS_BY_TYPE: Partial<
  Record<WidgetType, { key: string; label: string }[]>
> = {
  consensus_table: [
    { key: 'entity', label: 'SKU / Entity' },
    { key: 'region', label: 'Region' },
    { key: 'product', label: 'Product' },
    { key: 'model', label: 'Selected Model' },
    { key: 'mape', label: 'MAPE %' },
    { key: 'bias', label: 'Bias %' },
    { key: 'avgPrice', label: 'Assumed EUR' },
    { key: 'total', label: 'Horizon Total' },
    { key: 'weekly', label: 'Weekly Columns' },
  ],
  model_table: [
    { key: 'model', label: 'Model' },
    { key: 'params', label: 'Parameters' },
    { key: 'mape', label: 'Holdout MAPE' },
    { key: 'accuracy', label: 'Accuracy %' },
    { key: 'bias', label: 'Bias (MPE)' },
    { key: 'tendency', label: 'Tendency' },
    { key: 'total', label: 'Horizon Units' },
    { key: 'action', label: 'Select Action' },
  ],
  promo_audit_table: [
    { key: 'entity', label: 'Entity' },
    { key: 'week', label: 'Week' },
    { key: 'promoPrice', label: 'Promo €' },
    { key: 'refPrice', label: 'Ref €' },
    { key: 'cutPct', label: 'Cut %' },
    { key: 'seasonEvent', label: 'Season' },
    { key: 'baseline', label: 'Baseline u' },
    { key: 'actual', label: 'Actual u' },
    { key: 'upliftPct', label: 'Uplift %' },
    { key: 'beRevPct', label: 'Rev BE %' },
    { key: 'beMarginPct', label: 'Margin BE %' },
    { key: 'netRev', label: 'Net Rev €' },
    { key: 'netMargin', label: 'Net Margin €' },
  ],
  quality_table: [
    { key: 'entity', label: 'Entity' },
    { key: 'region', label: 'Region' },
    { key: 'product', label: 'Product' },
    { key: 'activeWeeks', label: 'Active Wks' },
    { key: 'missingPrices', label: 'Missing Prices' },
    { key: 'zeroWeeks', label: 'Zero-Unit Wks' },
    { key: 'cv', label: 'Volatility (CV)' },
    { key: 'demandClass', label: 'Demand Class' },
    { key: 'regimeShift', label: 'Regime Shift' },
  ],
};

export function ViewConstructorModal({
  open,
  initialView,
  datasets,
  activeDataset,
  filterDefinitions,
  onClose,
  onSaveView,
}: ViewConstructorModalProps) {
  const minHist = activeDataset.historicalWeeks[0] ?? '2020-07-06';
  const maxHist =
    activeDataset.historicalWeeks[activeDataset.historicalWeeks.length - 1] ??
    '2022-04-04';
  const defaultLookbackStart =
    activeDataset.historicalWeeks[
      Math.max(0, activeDataset.historicalWeeks.length - 52)
    ] ?? minHist;

  const [name, setName] = useState(initialView?.name ?? 'Custom Planning View');
  const [category, setCategory] = useState(initialView?.category ?? 'Custom');
  const [datasetId, setDatasetId] = useState(
    initialView?.datasetId ?? activeDataset.id
  );
  const [attachedFilterKeys, setAttachedFilterKeys] = useState<string[]>(
    initialView?.attachedFilterKeys ??
      filterDefinitions
        .filter((f) => f.datasetId === activeDataset.id && f.enabled)
        .map((f) => f.fieldKey)
  );
  const [filterSelections, setFilterSelections] = useState<Record<string, string[]>>(
    initialView?.filterSelections ?? {}
  );
  const [selectedModels, setSelectedModels] = useState<ForecastMethodId[]>(
    initialView?.selectedModels ?? ['arimax', 'trend', 'ses']
  );
  const [horizonWeeks, setHorizonWeeks] = useState<number>(
    initialView?.horizonWeeks ?? 13
  );
  const [lookbackWeeks, setLookbackWeeks] = useState<number>(
    initialView?.lookbackWeeks ?? 52
  );
  const [useFullHistory, setUseFullHistory] = useState<boolean>(
    initialView?.useFullHistory ?? false
  );
  const [dateFrom, setDateFrom] = useState<string>(
    initialView?.dateFrom ?? defaultLookbackStart
  );
  const [dateTo, setDateTo] = useState<string>(initialView?.dateTo ?? maxHist);
  const [widgets, setWidgets] = useState<WidgetConfig[]>(
    initialView?.widgets ?? [
      { id: 'w-init-kpi', type: 'kpi_strip', title: 'Selected Scope KPIs', span: 12 },
      {
        id: 'w-init-demand',
        type: 'demand_chart',
        title: 'Weekly Demand & Multi-Model Forecast',
        span: 12,
        height: 340,
        chartStyle: 'line',
        aggregation: 'sum',
        showActuals: true,
        showBaseline: true,
        showForecasts: true,
        showConfidence: true,
        showPromoBands: true,
      },
      {
        id: 'w-init-consensus',
        type: 'consensus_table',
        title: 'Multi-SKU Forecast & Order Schedule',
        span: 12,
        visibleColumns: [
          'entity',
          'region',
          'product',
          'model',
          'mape',
          'bias',
          'avgPrice',
          'total',
          'weekly',
        ],
      },
    ]
  );

  if (!open) return null;

  const dsObj = datasets.find((d) => d.id === datasetId) ?? activeDataset;
  const availableFilters = filterDefinitions.filter(
    (f) => f.datasetId === dsObj.id && f.enabled
  );

  const toggleAttachedFilter = (fieldKey: string) => {
    setAttachedFilterKeys((prev) =>
      prev.includes(fieldKey)
        ? prev.filter((k) => k !== fieldKey)
        : [...prev, fieldKey]
    );
  };

  const toggleFilterOptionValue = (
    fieldKey: string,
    val: string,
    allOpts: string[]
  ) => {
    const cur = filterSelections[fieldKey] ?? allOpts;
    const set = new Set(cur);
    if (set.has(val)) {
      if (set.size === 1) return;
      set.delete(val);
    } else {
      set.add(val);
    }
    const arr = Array.from(set);
    setFilterSelections({
      ...filterSelections,
      [fieldKey]: arr.length === allOpts.length ? [] : arr,
    });
  };

  const toggleModel = (id: ForecastMethodId) => {
    setSelectedModels((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((m) => m !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const addWidget = (tpl: (typeof WIDGET_TEMPLATES)[number]) => {
    const newW: WidgetConfig = {
      id: `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      type: tpl.type,
      title: tpl.label,
      span: tpl.defaultSpan,
      height: 340,
      chartStyle: tpl.defaultStyle ?? 'line',
      aggregation: 'sum',
      showActuals: true,
      showBaseline: true,
      showForecasts: true,
      showConfidence: true,
      showPromoBands: true,
      showImputedDots: true,
      visibleColumns: tpl.defaultColumns ? [...tpl.defaultColumns] : undefined,
    };
    setWidgets((prev) => [...prev, newW]);
  };

  const updateWidget = (idx: number, patch: Partial<WidgetConfig>) => {
    setWidgets((prev) => prev.map((w, i) => (i === idx ? { ...w, ...patch } : w)));
  };

  const moveWidget = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= widgets.length) return;
    const copy = [...widgets];
    const tmp = copy[idx];
    copy[idx] = copy[target];
    copy[target] = tmp;
    setWidgets(copy);
  };

  const duplicateWidget = (idx: number) => {
    const src = widgets[idx];
    const dup: WidgetConfig = {
      ...src,
      id: `w-${Date.now().toString(36)}`,
      title: `${src.title} (Copy)`,
    };
    const copy = [...widgets];
    copy.splice(idx + 1, 0, dup);
    setWidgets(copy);
  };

  const removeWidget = (idx: number) => {
    if (widgets.length <= 1) return;
    setWidgets((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = () => {
    const view: SavedView = {
      id: initialView?.id ?? `view-${Date.now().toString(36)}`,
      name: name.trim() || 'Untitled View',
      category,
      datasetId: dsObj.id,
      attachedFilterKeys,
      filterSelections,
      selectedModels,
      horizonWeeks,
      lookbackWeeks,
      useFullHistory,
      dateFrom,
      dateTo,
      futureDateTo:
        dsObj.extended52Weeks[Math.min(51, Math.max(0, horizonWeeks - 1))] ??
        dsObj.extended52Weeks[12],
      widgets,
      updatedAt: new Date().toISOString(),
    };
    onSaveView(view);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4">
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col rounded-xl border border-border bg-surface shadow-modal overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-accent text-white">
              <Layers className="w-4 h-4" strokeWidth={1.8} />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">
                {initialView ? 'Customize View & Layout' : 'View Constructor'}
              </h2>
              <p className="text-xs text-muted">
                Configure multi-checkbox filters, 1–52W sliders & calendar range, forecasting models, and graph/table blocks.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-muted hover:bg-border/50 hover:text-ink"
          >
            <X className="w-4 h-4" strokeWidth={1.8} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-border">
          {/* Left Column: Metadata, Multi-Checkbox Filters, 1-52W Slider + Calendar, Models */}
          <div className="lg:col-span-5 p-5 space-y-5 bg-subtle/35">
            {/* View Name, Category, Dataset */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  View Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Q2 Buying Meeting — North Promo SKU View"
                  className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium text-ink focus:border-accent focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink focus:border-accent focus:outline-none"
                  >
                    {['Portfolio', 'Forecasting', 'Promotions', 'Data Quality', 'Custom'].map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Source Dataset
                  </label>
                  <select
                    value={datasetId}
                    onChange={(e) => setDatasetId(e.target.value)}
                    className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink focus:border-accent focus:outline-none"
                  >
                    {datasets.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* 1-52W Sliders + Calendar Date Inputs */}
            <div className="rounded-lg border border-border bg-surface p-3.5 space-y-3">
              <div className="text-xs font-bold text-ink">
                Data Range: 1–52W Sliders & Calendar Dates
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-muted">Forecast Horizon Slider (1–52W)</span>
                  <span className="font-mono font-semibold text-accent tabular-nums">
                    {horizonWeeks}W
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={52}
                  value={horizonWeeks}
                  onChange={(e) => setHorizonWeeks(Number(e.target.value))}
                  className="studio-slider w-full"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-muted">Historical Lookback Slider (1–52W)</span>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useFullHistory}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setUseFullHistory(checked);
                        if (checked) {
                          setDateFrom(dsObj.historicalWeeks[0] ?? minHist);
                          setDateTo(maxHist);
                        }
                      }}
                      className="h-3.5 w-3.5 accent-[#1b64be]"
                    />
                    Full ({dsObj.historicalWeeks.length}W)
                  </label>
                </div>
                <input
                  type="range"
                  min={1}
                  max={52}
                  value={lookbackWeeks}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setLookbackWeeks(v);
                    setUseFullHistory(false);
                    const sIdx = Math.max(0, dsObj.historicalWeeks.length - v);
                    setDateFrom(dsObj.historicalWeeks[sIdx] ?? minHist);
                    setDateTo(maxHist);
                  }}
                  className="studio-slider w-full"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="block text-[11px] text-muted mb-1">
                    Calendar Start
                  </label>
                  <input
                    type="date"
                    min={dsObj.historicalWeeks[0]}
                    max={dateTo}
                    value={useFullHistory ? dsObj.historicalWeeks[0] : dateFrom}
                    onChange={(e) => {
                      setUseFullHistory(false);
                      setDateFrom(e.target.value);
                    }}
                    className="w-full rounded border border-border bg-subtle px-2 py-1 text-xs text-ink focus:border-accent focus:bg-surface focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-muted mb-1">
                    Calendar End
                  </label>
                  <input
                    type="date"
                    min={dateFrom}
                    max={maxHist}
                    value={dateTo}
                    onChange={(e) => {
                      setUseFullHistory(false);
                      setDateTo(e.target.value);
                    }}
                    className="w-full rounded border border-border bg-subtle px-2 py-1 text-xs text-ink focus:border-accent focus:bg-surface focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Forecasting Models Multi-Checkboxes */}
            <div className="rounded-lg border border-border bg-surface p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-ink">
                  Forecasting Models (Multi-Checkbox)
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedModels(MODEL_CATALOG.map((m) => m.id))}
                  className="text-[11px] font-semibold text-accent hover:underline"
                >
                  Select All 5
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {MODEL_CATALOG.map((m) => {
                  const checked = selectedModels.includes(m.id);
                  return (
                    <label
                      key={m.id}
                      onClick={(e) => {
                        e.preventDefault();
                        toggleModel(m.id);
                      }}
                      className={`flex items-center gap-2 rounded border px-2.5 py-1.5 text-xs cursor-pointer select-none transition-colors ${
                        checked
                          ? 'border-accent bg-accent-soft/60 font-semibold text-ink'
                          : 'border-border bg-subtle/40 text-muted hover:text-ink'
                      }`}
                    >
                      <span
                        className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                          checked
                            ? 'border-accent bg-accent text-white'
                            : 'border-border-strong bg-surface'
                        }`}
                      >
                        {checked && <Check className="w-2.5 h-2.5" strokeWidth={2.5} />}
                      </span>
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: m.color }}
                      />
                      <span className="truncate">{m.shortLabel}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Admin-Defined Multi-Checkbox Filters */}
            <div className="rounded-lg border border-border bg-surface p-3.5 space-y-3">
              <div className="text-xs font-bold text-ink">
                Attached Filters & Default Multi-Checkbox Scope
              </div>
              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {availableFilters.map((f) => {
                  const attached = attachedFilterKeys.includes(f.fieldKey);
                  const currentVals =
                    !filterSelections[f.fieldKey] ||
                    filterSelections[f.fieldKey].length === 0
                      ? f.options
                      : filterSelections[f.fieldKey];

                  return (
                    <div
                      key={f.id}
                      className="rounded border border-border bg-subtle/40 p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                          <input
                            type="checkbox"
                            checked={attached}
                            onChange={() => toggleAttachedFilter(f.fieldKey)}
                            className="h-3.5 w-3.5 accent-[#1b64be]"
                          />
                          {f.label}
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setFilterSelections({ ...filterSelections, [f.fieldKey]: [] })
                          }
                          className="text-[11px] font-medium text-accent hover:underline"
                        >
                          All ({f.options.length})
                        </button>
                      </div>

                      {attached && (
                        <div className="flex flex-wrap gap-1.5">
                          {f.options.slice(0, 24).map((opt) => {
                            const isChecked = currentVals.includes(opt);
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() =>
                                  toggleFilterOptionValue(f.fieldKey, opt, f.options)
                                }
                                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] border transition-colors ${
                                  isChecked
                                    ? 'border-accent bg-surface text-ink font-medium'
                                    : 'border-border bg-subtle text-muted'
                                }`}
                              >
                                <span
                                  className={`h-2.5 w-2.5 rounded-sm flex items-center justify-center border ${
                                    isChecked
                                      ? 'border-accent bg-accent text-white'
                                      : 'border-border-strong'
                                  }`}
                                >
                                  {isChecked && (
                                    <Check className="w-2 h-2" strokeWidth={2.5} />
                                  )}
                                </span>
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Graph & Table Composer & Manipulator */}
          <div className="lg:col-span-7 p-5 space-y-4">
            <div>
              <div className="text-xs font-bold text-ink mb-2">
                Add Graphs, Tables & KPI Blocks to View
              </div>
              <div className="flex flex-wrap gap-1.5">
                {WIDGET_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.type}
                    type="button"
                    onClick={() => addWidget(tpl)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-subtle px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-accent hover:bg-accent-soft/50 transition-colors"
                  >
                    <Plus className="w-3 h-3 text-accent" strokeWidth={2} />
                    {tpl.kind === 'graph' ? (
                      <BarChart3 className="w-3.5 h-3.5 text-muted" strokeWidth={1.7} />
                    ) : (
                      <Table2 className="w-3.5 h-3.5 text-muted" strokeWidth={1.7} />
                    )}
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-ink">
                  Configured View Blocks ({widgets.length})
                </span>
                <span className="text-[11px] text-muted">
                  Customize chart styles, layers, columns, and grid widths
                </span>
              </div>

              {widgets.map((w, idx) => {
                const colDefs = TABLE_COLUMNS_BY_TYPE[w.type];
                const isChart =
                  w.type === 'demand_chart' ||
                  w.type === 'price_chart' ||
                  w.type === 'promo_uplift_chart' ||
                  w.type === 'elasticity_scatter';

                return (
                  <div
                    key={w.id}
                    className="rounded-lg border border-border bg-surface p-3.5 shadow-panel space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                        <span className="rounded bg-subtle border border-border px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted tabular-nums">
                          #{idx + 1}
                        </span>
                        <input
                          type="text"
                          value={w.title}
                          onChange={(e) => updateWidget(idx, { title: e.target.value })}
                          className="flex-1 rounded border border-border bg-subtle/50 px-2.5 py-1 text-xs font-bold text-ink focus:border-accent focus:bg-surface focus:outline-none"
                        />
                      </div>

                      <div className="flex items-center gap-1">
                        <select
                          value={w.span}
                          onChange={(e) =>
                            updateWidget(idx, {
                              span: Number(e.target.value) as WidgetConfig['span'],
                            })
                          }
                          className="rounded border border-border bg-subtle px-2 py-1 text-[11px] font-semibold text-ink"
                        >
                          <option value={12}>Full (12/12)</option>
                          <option value={8}>Wide (8/12)</option>
                          <option value={7}>7/12 Split</option>
                          <option value={6}>Half (6/12)</option>
                          <option value={5}>5/12 Split</option>
                          <option value={4}>Compact (4/12)</option>
                        </select>

                        <button
                          type="button"
                          onClick={() => moveWidget(idx, -1)}
                          disabled={idx === 0}
                          className="rounded border border-border p-1 text-muted hover:text-ink disabled:opacity-35"
                          title="Move up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveWidget(idx, 1)}
                          disabled={idx === widgets.length - 1}
                          className="rounded border border-border p-1 text-muted hover:text-ink disabled:opacity-35"
                          title="Move down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateWidget(idx)}
                          className="rounded border border-border p-1 text-muted hover:text-ink"
                          title="Duplicate block"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeWidget(idx)}
                          disabled={widgets.length <= 1}
                          className="rounded border border-border p-1 text-muted hover:text-semantic-danger disabled:opacity-35"
                          title="Remove block"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Chart Manipulation Controls */}
                    {isChart && (
                      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-border text-xs">
                        {w.type !== 'elasticity_scatter' && (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-muted">Style:</span>
                            <select
                              value={w.chartStyle ?? 'line'}
                              onChange={(e) =>
                                updateWidget(idx, {
                                  chartStyle: e.target.value as ChartStyleType,
                                })
                              }
                              className="rounded border border-border bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink"
                            >
                              <option value="line">Line</option>
                              <option value="area">Shaded Area</option>
                              <option value="bar">Bar</option>
                              <option value="composed">Composed Bar + Line</option>
                            </select>
                          </div>
                        )}

                        {w.type === 'demand_chart' && (
                          <>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] text-muted">Mode:</span>
                              <select
                                value={w.aggregation ?? 'sum'}
                                onChange={(e) =>
                                  updateWidget(idx, {
                                    aggregation: e.target
                                      .value as WidgetConfig['aggregation'],
                                  })
                                }
                                className="rounded border border-border bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink"
                              >
                                <option value="sum">Portfolio Sum</option>
                                <option value="mean">Mean per SKU</option>
                                <option value="by_entity">Overlay Entities</option>
                                <option value="by_region">Split by Region</option>
                              </select>
                            </div>

                            {(
                              [
                                ['showActuals', 'Actuals'],
                                ['showBaseline', 'Ref Baseline'],
                                ['showForecasts', 'Forecasts'],
                                ['showConfidence', '80% Band'],
                                ['showPromoBands', 'Promo Marks'],
                              ] as const
                            ).map(([field, lbl]) => (
                              <label
                                key={field}
                                className="inline-flex items-center gap-1 text-[11px] text-ink cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={w[field] !== false}
                                  onChange={(e) =>
                                    updateWidget(idx, { [field]: e.target.checked })
                                  }
                                  className="h-3.5 w-3.5 accent-[#1b64be]"
                                />
                                {lbl}
                              </label>
                            ))}
                          </>
                        )}

                        <div className="flex items-center gap-1.5 ml-auto">
                          <span className="text-[11px] text-muted">Height:</span>
                          <select
                            value={w.height ?? 340}
                            onChange={(e) =>
                              updateWidget(idx, {
                                height: Number(e.target.value) as 260 | 340 | 420,
                              })
                            }
                            className="rounded border border-border bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink"
                          >
                            <option value={260}>Compact (260px)</option>
                            <option value={340}>Standard (340px)</option>
                            <option value={420}>Tall (420px)</option>
                          </select>
                        </div>
                      </div>
                    )}

                    {/* Table Column Multi-Checkbox Controls */}
                    {colDefs && (
                      <div className="pt-1.5 border-t border-border">
                        <div className="text-[11px] font-semibold text-muted mb-1">
                          Visible Table Columns (Multi-Checkbox):
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {colDefs.map((col) => {
                            const activeCols =
                              w.visibleColumns ?? colDefs.map((c) => c.key);
                            const isVis = activeCols.includes(col.key);
                            return (
                              <label
                                key={col.key}
                                className="inline-flex items-center gap-1 rounded border border-border bg-subtle px-2 py-0.5 text-[11px] text-ink cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={isVis}
                                  onChange={() => {
                                    const next = isVis
                                      ? activeCols.length > 2
                                        ? activeCols.filter((k) => k !== col.key)
                                        : activeCols
                                      : [...activeCols, col.key];
                                    updateWidget(idx, { visibleColumns: next });
                                  }}
                                  className="h-3 w-3 accent-[#1b64be]"
                                />
                                {col.label}
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border bg-subtle px-5 py-3">
          <div className="text-xs text-muted tabular-nums">
            {widgets.length} block(s) · {selectedModels.length} forecast model(s) ·{' '}
            {horizonWeeks}W forecast horizon
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-border bg-surface px-3.5 py-1.5 text-xs font-semibold text-muted hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-md bg-accent px-4 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover shadow-panel"
            >
              <Check className="w-3.5 h-3.5" strokeWidth={2} />
              Save View to Backend
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
