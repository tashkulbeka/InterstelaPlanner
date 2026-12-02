'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Database,
  Download,
  GitBranch,
  Layers,
  LayoutGrid,
  PenSquare,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  DEFAULT_FILTER_DEFINITIONS,
  DEFAULT_PLANNER_SETTINGS,
  DEFAULT_SAVED_VIEWS,
  DEFAULT_SPREADSHEET_ID,
} from '@/data/hafenHomeDefault';
import {
  evaluateEntityForecasts,
  evaluateEntityPromotions,
  exportForecastCsvString,
  getFullModelCatalog,
} from '@/lib/analyticsEngine';
import {
  buildDefaultDataset,
  parseUploadedDatasetBuffer,
} from '@/lib/datasetEngine';
import {
  CARD_INSET_PX,
  GRID_COLS,
  ROW_PITCH_PX,
  normalizeWidgetsGrid,
} from '@/lib/gridLayout';
import { AdminDataQualityPage } from '@/components/AdminDataQualityPage';
import { AdminDatasetsPage } from '@/components/AdminDatasetsPage';
import { AdminFilterMapPage } from '@/components/AdminFilterMapPage';
import { AdminForecastModelsPage } from '@/components/AdminForecastModelsPage';
import { DateHorizonControl } from '@/components/DateHorizonControl';
import { FaqGuidePage } from '@/components/FaqGuidePage';
import { MultiCheckboxDropdown } from '@/components/MultiCheckboxDropdown';
import { ViewBuilderPage } from '@/components/ViewBuilderPage';
import { WidgetRenderer } from '@/components/WidgetRenderer';
import type {
  BackendStatePayload,
  BuiltInForecastMethodId,
  CanonicalDataset,
  CustomForecastModelDef,
  EntityForecastBundle,
  EntityPromoEvaluation,
  FilterDefinition,
  ForecastMethodId,
  PlannerRuntimeSettings,
  SavedView,
} from '@/types/studio';

const LOCAL_CACHE_KEY = 'hh_view_studio_state_v8';

type RouteKey =
  | 'view'
  | 'builder'
  | 'datasets'
  | 'filter_map'
  | 'data_quality'
  | 'forecast_models'
  | 'faq';

export function StudioWorkspace() {
  const [settings, setSettings] = useState<PlannerRuntimeSettings>(
    DEFAULT_PLANNER_SETTINGS
  );
  const [filterDefinitions, setFilterDefinitions] = useState<FilterDefinition[]>(
    DEFAULT_FILTER_DEFINITIONS
  );
  const [customRawFiles, setCustomRawFiles] = useState<
    { id: string; fileName: string; buffer: ArrayBuffer }[]
  >([]);
  const [fallbackCustomDatasets, setFallbackCustomDatasets] = useState<
    CanonicalDataset[]
  >([]);
  const [activeDatasetId, setActiveDatasetId] = useState<string>(
    'hafen-home-default'
  );
  const [views, setViews] = useState<SavedView[]>(DEFAULT_SAVED_VIEWS);
  const [activeViewId, setActiveViewId] = useState<string>(
    DEFAULT_SAVED_VIEWS[0].id
  );
  const [route, setRoute] = useState<RouteKey>('view');
  const [builderDraft, setBuilderDraft] = useState<SavedView | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2400);
  };

  // Recompute default dataset reactively whenever missing-data cleaning strategy changes
  const defaultDataset = useMemo(
    () =>
      buildDefaultDataset(
        settings.missingDataHandling,
        settings.referencePriceRule,
        settings.promoThresholdPct,
        filterDefinitions.filter((f) => f.datasetId === 'hafen-home-default'),
        settings.missingDataHandlingByColumn,
        settings.missingSalesHandlingByColumn,
        settings.missingPriceHandlingByColumn
      ),
    [
      settings.missingDataHandling,
      settings.missingDataHandlingByColumn,
      settings.missingSalesHandlingByColumn,
      settings.missingPriceHandlingByColumn,
      settings.referencePriceRule,
      settings.promoThresholdPct,
      filterDefinitions,
    ]
  );

  const customDatasets = useMemo(() => {
    const fromBuffers = customRawFiles.map((item) =>
      parseUploadedDatasetBuffer(
        item.buffer,
        item.fileName,
        settings.missingDataHandling,
        settings.referencePriceRule,
        settings.promoThresholdPct,
        item.id,
        filterDefinitions.filter((f) => f.datasetId === item.id),
        settings.missingDataHandlingByColumn,
        settings.missingSalesHandlingByColumn,
        settings.missingPriceHandlingByColumn
      )
    );
    return [...fromBuffers, ...fallbackCustomDatasets];
  }, [
    customRawFiles,
    fallbackCustomDatasets,
    settings.missingDataHandling,
    settings.missingDataHandlingByColumn,
    settings.missingSalesHandlingByColumn,
    settings.missingPriceHandlingByColumn,
    settings.referencePriceRule,
    settings.promoThresholdPct,
    filterDefinitions,
  ]);

  const allDatasets = useMemo(
    () => [defaultDataset, ...customDatasets],
    [defaultDataset, customDatasets]
  );

  const activeView = useMemo(
    () => views.find((v) => v.id === activeViewId) ?? views[0],
    [views, activeViewId]
  );

  const currentScopedView = route === 'builder' && builderDraft ? builderDraft : activeView;

  const activeDataset = useMemo(() => {
    return allDatasets.find((d) => d.id === activeDatasetId) ?? defaultDataset;
  }, [activeDatasetId, allDatasets, defaultDataset]);

const DEFAULT_VIEWS_SIGNATURE = DEFAULT_SAVED_VIEWS.map(
  (v) => `${v.id}:${v.widgets.map((w) => w.id).join(',')}`
).join('|');

function mergeWithNewDefaultWidgets(savedViews: SavedView[]): SavedView[] {
  const defaultById = new Map(DEFAULT_SAVED_VIEWS.map((v) => [v.id, v]));
  const merged = savedViews.map((v) => {
    const def = defaultById.get(v.id);
    if (!def) return v;
    const existingIds = new Set(v.widgets.map((w) => w.id));
    const missingWidgets = def.widgets.filter((w) => !existingIds.has(w.id));
    if (missingWidgets.length === 0) return v;
    return {
      ...v,
      widgets: [...v.widgets, ...missingWidgets],
    };
  });
  const savedIds = new Set(merged.map((v) => v.id));
  for (const def of DEFAULT_SAVED_VIEWS) {
    if (!savedIds.has(def.id)) merged.push(def);
  }
  return merged;
}

  // Hydrate state cleanly & auto-merge any newly shipped default views/widgets
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const cachedRaw = localStorage.getItem(LOCAL_CACHE_KEY);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw);
          if (Array.isArray(cached.views) && cached.views.length > 0 && cached.views[0]?.widgets?.[0]?.vizType) {
            const hydrated =
              cached.defaultSignature === DEFAULT_VIEWS_SIGNATURE
                ? cached.views
                : mergeWithNewDefaultWidgets(cached.views);
            setViews(hydrated);
            setActiveViewId(hydrated[0].id);
          }
          if (Array.isArray(cached.filterDefinitions) && cached.filterDefinitions.length > 0) {
            setFilterDefinitions(cached.filterDefinitions);
          }
          if (cached.plannerSettings) {
            setSettings((prev) => ({ ...prev, ...cached.plannerSettings }));
          }
          return;
        }

        const resp = await fetch('/api/backend');
        if (resp.ok && !cancelled) {
          const data: BackendStatePayload = await resp.json();
          if (data.views?.length > 0 && data.views[0]?.widgets?.[0]?.vizType) {
            const hydrated = mergeWithNewDefaultWidgets(data.views);
            setViews(hydrated);
            setActiveViewId(hydrated[0].id);
          }
        }
      } catch {
        // keep clean defaults
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistBackend = useCallback(
    async (
      nextViews: SavedView[],
      nextFilters: FilterDefinition[],
      nextSettings: PlannerRuntimeSettings,
      toastMessage?: string
    ) => {
      try {
        localStorage.setItem(
          LOCAL_CACHE_KEY,
          JSON.stringify({
            defaultSignature: DEFAULT_VIEWS_SIGNATURE,
            views: nextViews,
            filterDefinitions: nextFilters,
            plannerSettings: nextSettings,
          })
        );
      } catch {
        // ignore quota
      }

      try {
        await fetch('/api/backend', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            spreadsheetId: DEFAULT_SPREADSHEET_ID,
            views: nextViews,
            filterDefinitions: nextFilters,
            plannerSettings: nextSettings,
          }),
        });
      } catch {
        // offline fallback preserved in localStorage
      }

      if (toastMessage) showToast(toastMessage);
    },
    []
  );

  const fullModelCatalog = useMemo(
    () =>
      getFullModelCatalog(settings.customModels, settings.hiddenBuiltInModels),
    [settings.customModels, settings.hiddenBuiltInModels]
  );

  // Evaluate all Built-in + Custom Forecasting Models per series
  const forecastBundles = useMemo(() => {
    const map: Record<string, EntityForecastBundle> = {};
    activeDataset.entities.forEach((ent) => {
      map[ent.id] = evaluateEntityForecasts(activeDataset, ent.id, settings);
    });
    return map;
  }, [activeDataset, settings]);

  // Evaluate Demand vs. Expectation & Promotion Break-Even per series (Task 2)
  const promoEvaluations = useMemo(() => {
    const map: Record<string, EntityPromoEvaluation> = {};
    activeDataset.entities.forEach((ent) => {
      map[ent.id] = evaluateEntityPromotions(activeDataset, ent.id, settings);
    });
    return map;
  }, [activeDataset, settings]);

  const readCanvasRef = useRef<HTMLDivElement>(null);
  const [readCanvasWidth, setReadCanvasWidth] = useState(1180);

  useEffect(() => {
    const el = readCanvasRef.current;
    if (!el) return;
    const syncW = () => {
      if (el.clientWidth > 0) setReadCanvasWidth(el.clientWidth);
    };
    syncW();
    const ro = new ResizeObserver(syncW);
    ro.observe(el);
    return () => ro.disconnect();
  }, [route, activeViewId]);

  const normalizedReadWidgets = useMemo(
    () => (activeView ? normalizeWidgetsGrid(activeView.widgets) : []),
    [activeView]
  );

  const readCanvasHeightPx = useMemo(() => {
    const maxRow = normalizedReadWidgets.reduce(
      (acc, w) => Math.max(acc, (w.gridY ?? 0) + (w.gridH ?? 8)),
      10
    );
    return maxRow * ROW_PITCH_PX + 24;
  }, [normalizedReadWidgets]);

  const datasetFilters = useMemo(
    () =>
      filterDefinitions.filter(
        (f) => f.datasetId === activeDataset.id && f.enabled
      ),
    [filterDefinitions, activeDataset.id]
  );

  const filteredEntities = useMemo(() => {
    if (!currentScopedView) return activeDataset.entities;
    const sels = currentScopedView.filterSelections ?? {};

    const matched = activeDataset.entities.filter((ent) => {
      for (const f of datasetFilters) {
        if (f.fieldKey === 'seasonEvent' || f.fieldKey === 'peakHighlights') {
          continue;
        }
        const chosenVals = sels[f.fieldKey];
        if (!chosenVals || chosenVals.length === 0 || chosenVals.length >= f.options.length) {
          continue;
        }
        const entVal =
          f.fieldKey === 'region'
            ? ent.region
            : f.fieldKey === 'product'
            ? ent.product
            : f.fieldKey === 'entity'
            ? ent.id
            : ent.attributes[f.fieldKey];

        if (entVal && !chosenVals.includes(entVal)) {
          // Also check if header wire mapping matches entity id
          if (f.sourceHeaders?.includes(ent.id) && chosenVals.includes(ent.id)) {
            continue;
          }
          return false;
        }
      }
      return true;
    });

    return matched.length > 0 ? matched : activeDataset.entities;
  }, [currentScopedView, activeDataset.entities, datasetFilters]);

  const visibleHistWeeks = useMemo(() => {
    const allW = activeDataset.historicalWeeks;
    if (!currentScopedView || currentScopedView.useFullHistory) return allW;
    const byDate = allW.filter(
      (w) => w >= currentScopedView.dateFrom && w <= currentScopedView.dateTo
    );
    if (byDate.length > 0) return byDate;
    return allW.slice(-Math.max(1, currentScopedView.lookbackWeeks));
  }, [activeDataset.historicalWeeks, currentScopedView]);

  const updateActiveView = (patch: Partial<SavedView>) => {
    if (!activeView) return;
    const updated: SavedView = {
      ...activeView,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    const nextViews = views.map((v) => (v.id === activeView.id ? updated : v));
    setViews(nextViews);
    persistBackend(nextViews, filterDefinitions, settings);
  };

  const openNewViewBuilder = () => {
    const minW = activeDataset.historicalWeeks[0] ?? '2020-07-06';
    const maxW =
      activeDataset.historicalWeeks[activeDataset.historicalWeeks.length - 1] ??
      '2022-04-04';
    const start52 =
      activeDataset.historicalWeeks[
        Math.max(0, activeDataset.historicalWeeks.length - 52)
      ] ?? minW;

    const fresh: SavedView = {
      id: `view-${Date.now().toString(36)}`,
      name: `Custom View ${views.length + 1}`,
      category: 'Custom',
      datasetId: activeDataset.id,
      attachedFilterKeys: ['date_range', 'forecast_models', ...datasetFilters.slice(0, 2).map((f) => f.fieldKey)],
      filterSelections: {},
      selectedModels: ['arimax', 'ensemble', 'holt_winters'],
      horizonWeeks: 13,
      lookbackWeeks: 52,
      useFullHistory: false,
      dateFrom: start52,
      dateTo: maxW,
      futureDateTo: activeDataset.extended52Weeks[12] ?? '2022-07-04',
      widgets: [
        {
          id: `w-${Date.now().toString(36)}-1`,
          title: 'Demand & Forecast Overview',
          vizType: 'line',
          span: 8,
          height: 320,
          xAxis: 'week',
          yMetric: 'units',
          aggregation: 'sum',
          includeForecast: true,
          showConfidence: true,
          showBaseline: false,
        },
        {
          id: `w-${Date.now().toString(36)}-2`,
          title: 'Volume by Product',
          vizType: 'pie',
          span: 4,
          height: 320,
          xAxis: 'product',
          yMetric: 'units',
          aggregation: 'sum',
          includeForecast: false,
          showConfidence: false,
          showBaseline: false,
        },
      ],
      updatedAt: new Date().toISOString(),
    };
    setBuilderDraft(fresh);
    setRoute('builder');
  };

  const openEditViewBuilder = (target: SavedView) => {
    setBuilderDraft(JSON.parse(JSON.stringify(target)));
    setRoute('builder');
  };

  const handleSaveBuilderView = (finalView: SavedView) => {
    const exists = views.some((v) => v.id === finalView.id);
    const nextViews = exists
      ? views.map((v) => (v.id === finalView.id ? finalView : v))
      : [...views, finalView];
    setViews(nextViews);
    setActiveViewId(finalView.id);
    setBuilderDraft(null);
    setRoute('view');
    persistBackend(nextViews, filterDefinitions, settings, `Saved "${finalView.name}"`);
  };

  const handleDownloadCsv = () => {
    const horizon = activeView?.horizonWeeks ?? 13;
    const viewModels = activeView?.selectedModels ?? [];
    const csv = exportForecastCsvString(
      activeDataset,
      forecastBundles,
      settings.selectedModelByEntity,
      horizon,
      filteredEntities.length < activeDataset.entities.length
        ? filteredEntities.map((e) => e.id)
        : undefined,
      viewModels
    );
    const modelSuffix =
      viewModels.length === 1
        ? `_${viewModels[0].replace(/[^a-z0-9_-]+/gi, '')}`
        : '';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `forecast_${horizon}w${modelSuffix}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 250);
  };

  // Dedicated Full-Screen View Builder Route (Req #7)
  if (route === 'builder' && builderDraft) {
    return (
      <ViewBuilderPage
        draftView={builderDraft}
        dataset={activeDataset}
        filteredEntities={filteredEntities}
        visibleHistWeeks={visibleHistWeeks}
        filterDefinitions={filterDefinitions}
        forecastBundles={forecastBundles}
        promoEvaluations={promoEvaluations}
        settings={settings}
        onChangeDraft={setBuilderDraft}
        onUpdateSettings={(patch) =>
          setSettings((prev) => ({ ...prev, ...patch }))
        }
        onSaveAndExit={handleSaveBuilderView}
        onCancel={() => {
          setBuilderDraft(null);
          setRoute('view');
        }}
      />
    );
  }

  const hasFilterSubset = Object.values(activeView?.filterSelections ?? {}).some(
    (arr) => Array.isArray(arr) && arr.length > 0
  );

  return (
    <div className="min-h-screen flex bg-canvas text-ink">
      {/* Static Sticky Left Sidebar */}
      <aside className="sticky top-0 h-screen w-64 shrink-0 border-r border-border bg-surface flex flex-col select-none">
        <div className="p-5 space-y-6 overflow-y-auto flex-1">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-white shadow-panel">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-ink truncate">
                InterstelaPlanner
              </div>
              <div className="text-xs text-muted truncate">Analytics Studio</div>
            </div>
          </div>

          {/* Primary Create View Action -> Dedicated View Builder Page */}
          <button
            type="button"
            onClick={openNewViewBuilder}
            className="ui-btn ui-btn-primary w-full py-2.5"
          >
            <Plus className="w-4 h-4" />
            Build a View
          </button>

          {/* Saved Views */}
          <div className="space-y-1.5">
            <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
              Dashboards & Views
            </div>
            {views.map((v) => {
              const active = route === 'view' && v.id === activeView?.id;
              return (
                <div
                  key={v.id}
                  onClick={() => {
                    setActiveViewId(v.id);
                    setRoute('view');
                  }}
                  className={`group flex items-center justify-between rounded-xl px-3 py-2 text-[13px] cursor-pointer transition-all ${
                    active
                      ? 'bg-accent-soft text-accent font-semibold'
                      : 'text-ink hover:bg-subtle font-medium'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <LayoutGrid
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-accent' : 'text-muted'
                      }`}
                    />
                    <span className="truncate">{v.name}</span>
                  </div>

                  <div
                    className="hidden group-hover:flex items-center gap-1 shrink-0 ml-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => openEditViewBuilder(v)}
                      className="rounded p-1 text-muted hover:text-ink"
                      title="Edit in View Builder"
                    >
                      <PenSquare className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const dup: SavedView = {
                          ...JSON.parse(JSON.stringify(v)),
                          id: `view-${Date.now().toString(36)}`,
                          name: `${v.name} (Copy)`,
                        };
                        const next = [...views, dup];
                        setViews(next);
                        setActiveViewId(dup.id);
                        persistBackend(next, filterDefinitions, settings, 'Duplicated view');
                      }}
                      className="rounded p-1 text-muted hover:text-ink"
                      title="Duplicate"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {views.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = views.filter((x) => x.id !== v.id);
                          setViews(next);
                          if (activeViewId === v.id) setActiveViewId(next[0].id);
                          persistBackend(next, filterDefinitions, settings, 'Deleted view');
                        }}
                        className="rounded p-1 text-muted hover:text-semantic-danger"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Admin Navigation (3 Calm, Dedicated Tabs) */}
          <div className="space-y-1.5 pt-2 border-t border-border">
            <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
              Admin & Data
            </div>

            <button
              type="button"
              onClick={() => setRoute('datasets')}
              className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] cursor-pointer transition-all ${
                route === 'datasets'
                  ? 'bg-accent-soft text-accent font-semibold'
                  : 'text-ink hover:bg-subtle font-medium'
              }`}
            >
              <Database
                className={`w-4 h-4 ${
                  route === 'datasets' ? 'text-accent' : 'text-muted'
                }`}
              />
              <span>Datasets & Sync</span>
            </button>

            <button
              type="button"
              onClick={() => setRoute('filter_map')}
              className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] cursor-pointer transition-all ${
                route === 'filter_map'
                  ? 'bg-accent-soft text-accent font-semibold'
                  : 'text-ink hover:bg-subtle font-medium'
              }`}
            >
              <GitBranch
                className={`w-4 h-4 ${
                  route === 'filter_map' ? 'text-accent' : 'text-muted'
                }`}
              />
              <span>Filter Map</span>
            </button>

            <button
              type="button"
              onClick={() => setRoute('data_quality')}
              className={`w-full flex items-center justify-between rounded-xl px-3 py-2 text-[13px] cursor-pointer transition-all ${
                route === 'data_quality'
                  ? 'bg-accent-soft text-accent font-semibold'
                  : 'text-ink hover:bg-subtle font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <ShieldCheck
                  className={`w-4 h-4 ${
                    route === 'data_quality' ? 'text-accent' : 'text-muted'
                  }`}
                />
                <span>Data Quality</span>
              </span>
              {activeDataset.totalEmptyCells > 0 && (
                <span className="rounded-full bg-semantic-warn-bg px-2 py-0.5 text-[11px] font-semibold text-semantic-warn tabular-nums">
                  {activeDataset.totalEmptyCells}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setRoute('forecast_models')}
              className={`w-full flex items-center justify-between rounded-xl px-3 py-2 text-[13px] cursor-pointer transition-all ${
                route === 'forecast_models'
                  ? 'bg-accent-soft text-accent font-semibold'
                  : 'text-ink hover:bg-subtle font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <TrendingUp
                  className={`w-4 h-4 ${
                    route === 'forecast_models' ? 'text-accent' : 'text-muted'
                  }`}
                />
                <span>Forecasting Models</span>
              </span>
              <span className="rounded-full bg-subtle px-2 py-0.5 text-[11px] font-semibold text-muted tabular-nums">
                {fullModelCatalog.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setRoute('faq')}
              className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] cursor-pointer transition-all ${
                route === 'faq'
                  ? 'bg-accent-soft text-accent font-semibold'
                  : 'text-ink hover:bg-subtle font-medium'
              }`}
            >
              <BookOpen
                className={`w-4 h-4 ${
                  route === 'faq' ? 'text-accent' : 'text-muted'
                }`}
              />
              <span>Help & FAQ</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {route === 'datasets' && (
          <main className="flex-1 p-8">
            <AdminDatasetsPage
              activeDataset={activeDataset}
              datasets={allDatasets}
              settings={settings}
              onSelectDataset={setActiveDatasetId}
              onRegisterDataset={(newDs, rawFile) => {
                if (rawFile) {
                  setCustomRawFiles((prev) => [
                    { id: newDs.id, fileName: rawFile.fileName, buffer: rawFile.buffer },
                    ...prev.filter((d) => d.id !== newDs.id),
                  ]);
                } else {
                  setFallbackCustomDatasets((prev) => [
                    newDs,
                    ...prev.filter((d) => d.id !== newDs.id),
                  ]);
                }
                setActiveDatasetId(newDs.id);
                const nextFilters = [
                  ...filterDefinitions.filter((f) => f.datasetId !== newDs.id),
                  ...newDs.filterDefinitions,
                ];
                setFilterDefinitions(nextFilters);
                persistBackend(views, nextFilters, settings, `Loaded "${newDs.name}"`);
              }}
              onSync={() =>
                persistBackend(views, filterDefinitions, settings, 'Synced successfully')
              }
              onImportConfiguration={async (file) => {
                const buf = await file.arrayBuffer();
                const resp = await fetch('/api/backend/xlsx', {
                  method: 'POST',
                  body: buf,
                });
                if (resp.ok) {
                  const data: BackendStatePayload = await resp.json();
                  if (data.views?.length > 0) {
                    setViews(data.views);
                    setActiveViewId(data.views[0].id);
                  }
                  if (data.filterDefinitions?.length > 0) {
                    setFilterDefinitions(data.filterDefinitions);
                  }
                  showToast('Imported configuration');
                }
              }}
            />
          </main>
        )}

        {route === 'filter_map' && (
          <main className="flex-1 p-8">
            <AdminFilterMapPage
              dataset={activeDataset}
              filterDefinitions={filterDefinitions}
              onUpdateFilters={(next) => {
                setFilterDefinitions(next);
                persistBackend(views, next, settings);
              }}
            />
          </main>
        )}

        {route === 'data_quality' && (
          <main className="flex-1 p-8">
            <AdminDataQualityPage
              dataset={activeDataset}
              missingDataHandling={settings.missingDataHandling}
              missingSalesHandlingByColumn={
                settings.missingSalesHandlingByColumn ?? {}
              }
              missingPriceHandlingByColumn={
                settings.missingPriceHandlingByColumn ?? {}
              }
              onChangeHandling={(method) => {
                const nextS = { ...settings, missingDataHandling: method };
                setSettings(nextS);
                persistBackend(
                  views,
                  filterDefinitions,
                  nextS,
                  `Applied ${method.replace(/_/g, ' ')}`
                );
              }}
              onChangeColumnHandling={(colKey, target, method) => {
                const fieldKey =
                  target === 'sales'
                    ? 'missingSalesHandlingByColumn'
                    : 'missingPriceHandlingByColumn';
                const nextMap = { ...(settings[fieldKey] ?? {}) };
                if (method === null) {
                  delete nextMap[colKey];
                } else {
                  nextMap[colKey] = method;
                }
                const nextS = {
                  ...settings,
                  [fieldKey]: nextMap,
                };
                setSettings(nextS);
                persistBackend(
                  views,
                  filterDefinitions,
                  nextS,
                  method
                    ? `${colKey} (${target}): ${method.replace(/_/g, ' ')}`
                    : `${colKey} (${target}): reset to default`
                );
              }}
              onResetColumnOverrides={() => {
                const nextS = {
                  ...settings,
                  missingDataHandlingByColumn: {},
                  missingSalesHandlingByColumn: {},
                  missingPriceHandlingByColumn: {},
                };
                setSettings(nextS);
                persistBackend(
                  views,
                  filterDefinitions,
                  nextS,
                  'Reset per-column missing-data rules'
                );
              }}
            />
          </main>
        )}

        {route === 'forecast_models' && (
          <main className="flex-1 p-8">
            <AdminForecastModelsPage
              dataset={activeDataset}
              customModels={settings.customModels ?? []}
              hiddenBuiltInModels={settings.hiddenBuiltInModels ?? []}
              forecastBundles={forecastBundles}
              holdoutWeeks={settings.holdoutWeeks}
              onSaveCustomModels={(
                nextCustom: CustomForecastModelDef[],
                newlyCreatedId?: string
              ) => {
                const validCustomIds = new Set(nextCustom.map((c) => c.id));
                const nextS: PlannerRuntimeSettings = {
                  ...settings,
                  customModels: nextCustom,
                };
                // Automatically attach newly created model to active views so it renders right away
                const nextViews = views.map((v) => {
                  const cleaned = v.selectedModels.filter(
                    (mId) =>
                      !String(mId).startsWith('custom_') ||
                      validCustomIds.has(mId)
                  );
                  if (newlyCreatedId && !cleaned.includes(newlyCreatedId)) {
                    cleaned.push(newlyCreatedId);
                  }
                  return { ...v, selectedModels: cleaned };
                });
                setSettings(nextS);
                setViews(nextViews);
                persistBackend(
                  nextViews,
                  filterDefinitions,
                  nextS,
                  newlyCreatedId
                    ? 'Added custom forecasting model'
                    : 'Updated forecasting models'
                );
              }}
              onUpdateHiddenBuiltIns={(nextHidden: BuiltInForecastMethodId[]) => {
                const hiddenSet = new Set<string>(nextHidden);
                const nextCatalog = getFullModelCatalog(
                  settings.customModels,
                  nextHidden
                );
                const fallbackId = nextCatalog[0]?.id ?? 'arimax';
                const nextS: PlannerRuntimeSettings = {
                  ...settings,
                  hiddenBuiltInModels: nextHidden,
                };
                const nextViews = views.map((v) => {
                  const kept = v.selectedModels.filter((mId) => !hiddenSet.has(mId));
                  return {
                    ...v,
                    selectedModels: kept.length > 0 ? kept : [fallbackId],
                  };
                });
                setSettings(nextS);
                setViews(nextViews);
                persistBackend(
                  nextViews,
                  filterDefinitions,
                  nextS,
                  nextHidden.length === 0
                    ? 'Restored all included forecasting models'
                    : 'Removed forecasting model'
                );
              }}
            />
          </main>
        )}

        {route === 'faq' && (
          <main className="flex-1 p-8">
            <FaqGuidePage />
          </main>
        )}

        {route === 'view' && activeView && (
          <>
            {/* Spacious, Readable Top Bar */}
            <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-sm">
              <div className="max-w-[1440px] mx-auto px-7 py-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <h1 className="text-xl font-semibold text-ink tracking-tight">
                      {activeView.name}
                    </h1>
                    {toast && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-semantic-success-bg px-3 py-0.5 text-xs font-medium text-semantic-success">
                        <Check className="w-3.5 h-3.5" />
                        {toast}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditViewBuilder(activeView)}
                      className="ui-btn ui-btn-secondary"
                    >
                      <PenSquare className="w-3.5 h-3.5 text-accent" />
                      Edit Layout & Charts
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadCsv}
                      className="ui-btn ui-btn-primary"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export {activeView.horizonWeeks}W CSV
                    </button>
                  </div>
                </div>

                {/* Clean Attached Filters Row */}
                <div className="flex flex-wrap items-center gap-2.5">
                  {activeView.attachedFilterKeys.includes('date_range') && (
                    <DateHorizonControl
                      historicalWeeks={activeDataset.historicalWeeks}
                      extended52Weeks={activeDataset.extended52Weeks}
                      horizonWeeks={activeView.horizonWeeks}
                      lookbackWeeks={activeView.lookbackWeeks}
                      useFullHistory={activeView.useFullHistory}
                      dateFrom={activeView.dateFrom}
                      dateTo={activeView.dateTo}
                      onChange={(p) => updateActiveView(p)}
                    />
                  )}

                  {activeView.attachedFilterKeys.includes('forecast_models') && (
                    <MultiCheckboxDropdown
                      label="Models"
                      placeholderAll={`All (${fullModelCatalog.length})`}
                      options={fullModelCatalog.map((m) => ({
                        value: m.id,
                        label: m.shortLabel,
                        colorDot: m.color,
                      }))}
                      selected={activeView.selectedModels}
                      onChange={(next) =>
                        updateActiveView({
                          selectedModels: next as ForecastMethodId[],
                        })
                      }
                    />
                  )}

                  {datasetFilters
                    .filter(
                      (f) =>
                        activeView.datasetId !== activeDataset.id ||
                        activeView.attachedFilterKeys.includes(f.fieldKey)
                    )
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
                          selected={activeView.filterSelections[flt.fieldKey] ?? []}
                          onChange={(nextVals) => {
                            const isAll = nextVals.length === flt.options.length;
                            updateActiveView({
                              filterSelections: {
                                ...activeView.filterSelections,
                                [flt.fieldKey]: isAll ? [] : nextVals,
                              },
                            });
                          }}
                        />
                      );
                    })}

                  {hasFilterSubset && (
                    <button
                      type="button"
                      onClick={() => updateActiveView({ filterSelections: {} })}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted hover:text-ink cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset
                    </button>
                  )}
                </div>
              </div>
            </header>

            {/* View Dashboard Grid (Exact 2D Magnetic Coordinates on Desktop, Stacked on Mobile) */}
            <main className="flex-1 max-w-[1440px] w-full mx-auto p-7">
              <div
                ref={readCanvasRef}
                className="relative w-full"
                style={
                  readCanvasWidth >= 640
                    ? { height: readCanvasHeightPx }
                    : undefined
                }
              >
                {readCanvasWidth >= 640 ? (
                  normalizedReadWidgets.map((w) => {
                    const colPitch = readCanvasWidth / GRID_COLS;
                    const leftPx = (w.gridX ?? 0) * colPitch + CARD_INSET_PX;
                    const topPx = (w.gridY ?? 0) * ROW_PITCH_PX + CARD_INSET_PX;
                    const widthPx = Math.max(
                      160,
                      (w.gridW ?? w.span) * colPitch - CARD_INSET_PX * 2
                    );
                    const heightPx = Math.max(
                      110,
                      (w.gridH ?? 8) * ROW_PITCH_PX - CARD_INSET_PX * 2
                    );
                    return (
                      <div
                        key={w.id}
                        style={{
                          position: 'absolute',
                          left: 0,
                          top: 0,
                          width: widthPx,
                          height: heightPx,
                          transform: `translate3d(${Math.round(leftPx)}px, ${Math.round(topPx)}px, 0)`,
                        }}
                      >
                        <WidgetRenderer
                          widget={w}
                          dataset={activeDataset}
                          filteredEntities={filteredEntities}
                          visibleHistWeeks={visibleHistWeeks}
                          horizonWeeks={activeView.horizonWeeks}
                          selectedModels={activeView.selectedModels}
                          forecastBundles={forecastBundles}
                          promoEvaluations={promoEvaluations}
                          settings={settings}
                          seasonFilterValues={
                            activeView.filterSelections['seasonEvent'] ?? []
                          }
                          peakHighlightValues={
                            activeView.filterSelections['peakHighlights'] ?? []
                          }
                          explicitHeightPx={heightPx}
                          onUpdateSettings={(patch) => {
                            const nextS = { ...settings, ...patch };
                            setSettings(nextS);
                            persistBackend(views, filterDefinitions, nextS);
                          }}
                        />
                      </div>
                    );
                  })
                ) : (
                  <div className="space-y-4">
                    {normalizedReadWidgets.map((w) => (
                      <div key={w.id}>
                        <WidgetRenderer
                          widget={w}
                          dataset={activeDataset}
                          filteredEntities={filteredEntities}
                          visibleHistWeeks={visibleHistWeeks}
                          horizonWeeks={activeView.horizonWeeks}
                          selectedModels={activeView.selectedModels}
                          forecastBundles={forecastBundles}
                          promoEvaluations={promoEvaluations}
                          settings={settings}
                          seasonFilterValues={
                            activeView.filterSelections['seasonEvent'] ?? []
                          }
                          peakHighlightValues={
                            activeView.filterSelections['peakHighlights'] ?? []
                          }
                          onUpdateSettings={(patch) => {
                            const nextS = { ...settings, ...patch };
                            setSettings(nextS);
                            persistBackend(views, filterDefinitions, nextS);
                          }}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </main>
          </>
        )}
      </div>
    </div>
  );
}
