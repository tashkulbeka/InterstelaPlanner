'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Database,
  Download,
  FolderKanban,
  Layers,
  LayoutGrid,
  Plus,
  RotateCcw,
  Save,
  Settings2,
  Sliders,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_FILTER_DEFINITIONS,
  DEFAULT_PLANNER_SETTINGS,
  DEFAULT_SAVED_VIEWS,
  DEFAULT_SPREADSHEET_ID,
} from '@/data/hafenHomeDefault';
import {
  MODEL_CATALOG,
  analyzeEntityPromotions,
  evaluateEntityForecasts,
  exportForecastCsvString,
} from '@/lib/analyticsEngine';
import { buildDefaultDataset } from '@/lib/datasetEngine';
import { AdminDashboard } from '@/components/AdminDashboard';
import { DateHorizonControl } from '@/components/DateHorizonControl';
import { FormulaReferenceModal } from '@/components/FormulaReferenceModal';
import { MultiCheckboxDropdown } from '@/components/MultiCheckboxDropdown';
import { ViewConstructorModal } from '@/components/ViewConstructorModal';
import { WidgetRenderer } from '@/components/WidgetRenderer';
import type {
  BackendStatePayload,
  CanonicalDataset,
  EntityForecastBundle,
  EntityPromoSummary,
  FilterDefinition,
  ForecastMethodId,
  PlannerRuntimeSettings,
  SavedView,
  WidgetConfig,
} from '@/types/studio';

const LOCAL_CACHE_KEY = 'hh_view_studio_state_v2';

export function StudioWorkspace() {
  const [settings, setSettings] = useState<PlannerRuntimeSettings>(
    DEFAULT_PLANNER_SETTINGS
  );
  const [filterDefinitions, setFilterDefinitions] = useState<FilterDefinition[]>(
    DEFAULT_FILTER_DEFINITIONS
  );
  const [customDatasets, setCustomDatasets] = useState<CanonicalDataset[]>([]);
  const [activeDatasetId, setActiveDatasetId] = useState<string>(
    'hafen-home-default'
  );
  const [views, setViews] = useState<SavedView[]>(DEFAULT_SAVED_VIEWS);
  const [activeViewId, setActiveViewId] = useState<string>(
    DEFAULT_SAVED_VIEWS[0].id
  );
  const [activeRoute, setActiveRoute] = useState<'view' | 'admin'>('view');

  const [constructorOpen, setConstructorOpen] = useState(false);
  const [editingView, setEditingView] = useState<SavedView | null>(null);
  const [formulaOpen, setFormulaOpen] = useState(false);

  const [spreadsheetId, setSpreadsheetId] = useState(DEFAULT_SPREADSHEET_ID);
  const [syncMode, setSyncMode] = useState<string>('local_xlsx_mirror');
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [webhookUrl, setWebhookUrl] = useState<string>('');
  const [saveToast, setSaveToast] = useState<string | null>(null);

  // Build reactive default dataset whenever imputation/reference-price/promo-threshold changes
  const defaultDataset = useMemo(
    () =>
      buildDefaultDataset(
        settings.imputationMethod,
        settings.referencePriceRule,
        settings.promoThresholdPct,
        filterDefinitions.filter((f) => f.datasetId === 'hafen-home-default')
      ),
    [
      settings.imputationMethod,
      settings.referencePriceRule,
      settings.promoThresholdPct,
      filterDefinitions,
    ]
  );

  const allDatasets = useMemo(
    () => [defaultDataset, ...customDatasets],
    [defaultDataset, customDatasets]
  );

  const activeView = useMemo(
    () => views.find((v) => v.id === activeViewId) ?? views[0],
    [views, activeViewId]
  );

  const activeDataset = useMemo(() => {
    const targetId =
      activeRoute === 'view' ? activeView?.datasetId : activeDatasetId;
    return allDatasets.find((d) => d.id === targetId) ?? defaultDataset;
  }, [activeRoute, activeView?.datasetId, activeDatasetId, allDatasets, defaultDataset]);

  // Hydrate from Backend API + Local Cache on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const cachedRaw = localStorage.getItem(LOCAL_CACHE_KEY);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw);
          if (Array.isArray(cached.views) && cached.views.length > 0) {
            setViews(cached.views);
            setActiveViewId(cached.views[0].id);
          }
          if (Array.isArray(cached.filterDefinitions) && cached.filterDefinitions.length > 0) {
            setFilterDefinitions(cached.filterDefinitions);
          }
          if (cached.plannerSettings) {
            setSettings((prev) => ({ ...prev, ...cached.plannerSettings }));
          }
          if (cached.webhookUrl) setWebhookUrl(cached.webhookUrl);
        }

        const resp = await fetch('/api/backend');
        if (resp.ok && !cancelled) {
          const data: BackendStatePayload = await resp.json();
          setSpreadsheetId(data.spreadsheetId || DEFAULT_SPREADSHEET_ID);
          setSyncMode(data.syncMode);
          setLastSyncedAt(data.lastSyncedAt);
          if (!cachedRaw && data.views?.length > 0) {
            setViews(data.views);
            setActiveViewId(data.views[0].id);
          }
        }
      } catch {
        // keep defaults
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
      toastMsg?: string
    ) => {
      try {
        localStorage.setItem(
          LOCAL_CACHE_KEY,
          JSON.stringify({
            views: nextViews,
            filterDefinitions: nextFilters,
            plannerSettings: nextSettings,
            webhookUrl,
          })
        );
      } catch {
        // ignore quota errors
      }

      try {
        const resp = await fetch('/api/backend', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            spreadsheetId,
            views: nextViews,
            filterDefinitions: nextFilters,
            plannerSettings: nextSettings,
            webhookUrl,
          }),
        });
        if (resp.ok) {
          const saved: BackendStatePayload = await resp.json();
          setSyncMode(saved.syncMode);
          setLastSyncedAt(saved.lastSyncedAt);
        }
      } catch {
        // offline fallback preserved in localStorage
      }

      if (toastMsg) {
        setSaveToast(toastMsg);
        setTimeout(() => setSaveToast(null), 2400);
      }
    },
    [spreadsheetId, webhookUrl]
  );

  // Evaluate Forecasts & Promotion Audits for all entities in active dataset
  const forecastBundles = useMemo(() => {
    const map: Record<string, EntityForecastBundle> = {};
    activeDataset.entities.forEach((ent) => {
      map[ent.id] = evaluateEntityForecasts(activeDataset, ent.id, settings);
    });
    return map;
  }, [activeDataset, settings]);

  const promoSummaries = useMemo(() => {
    const map: Record<string, EntityPromoSummary> = {};
    activeDataset.entities.forEach((ent) => {
      map[ent.id] = analyzeEntityPromotions(activeDataset, ent.id, settings);
    });
    return map;
  }, [activeDataset, settings]);

  // Filter Entities according to Active View's multi-checkbox selections
  const activeDatasetFilters = useMemo(
    () =>
      filterDefinitions.filter(
        (f) => f.datasetId === activeDataset.id && f.enabled
      ),
    [filterDefinitions, activeDataset.id]
  );

  const attachedFiltersForView = useMemo(() => {
    if (!activeView) return activeDatasetFilters;
    return activeDatasetFilters.filter(
      (f) =>
        activeView.attachedFilterKeys.includes(f.fieldKey) ||
        f.role === 'dimension' ||
        f.role === 'entity'
    );
  }, [activeView, activeDatasetFilters]);

  const filteredEntities = useMemo(() => {
    if (!activeView) return activeDataset.entities;
    const sels = activeView.filterSelections ?? {};

    const matched = activeDataset.entities.filter((ent) => {
      for (const f of attachedFiltersForView) {
        if (f.fieldKey === 'promoStatus' || f.fieldKey === 'seasonEvent') {
          continue; // week-level filters handled inside WidgetRenderer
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
            : f.fieldKey === 'demandClass'
            ? ent.demandClass
            : ent.attributes[f.fieldKey];
        if (entVal && !chosenVals.includes(entVal)) {
          return false;
        }
      }
      return true;
    });

    return matched.length > 0 ? matched : activeDataset.entities;
  }, [activeView, activeDataset.entities, attachedFiltersForView]);

  // Visible Historical Weeks based on View's 1-52W slider & Calendar From/To
  const visibleHistWeeks = useMemo(() => {
    const allW = activeDataset.historicalWeeks;
    if (!activeView || activeView.useFullHistory) return allW;
    const byDate = allW.filter(
      (w) => w >= activeView.dateFrom && w <= activeView.dateTo
    );
    if (byDate.length > 0) return byDate;
    return allW.slice(-Math.max(1, activeView.lookbackWeeks));
  }, [activeDataset.historicalWeeks, activeView]);

  const updateActiveView = (patch: Partial<SavedView>) => {
    if (!activeView) return;
    const updated: SavedView = {
      ...activeView,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    const nextViews = views.map((v) => (v.id === activeView.id ? updated : v));
    setViews(nextViews);
  };

  const updateWidgetInActiveView = (idx: number, patch: Partial<WidgetConfig>) => {
    if (!activeView) return;
    const nextWidgets = activeView.widgets.map((w, i) =>
      i === idx ? { ...w, ...patch } : w
    );
    updateActiveView({ widgets: nextWidgets });
  };

  const moveWidgetInActiveView = (idx: number, dir: -1 | 1) => {
    if (!activeView) return;
    const target = idx + dir;
    if (target < 0 || target >= activeView.widgets.length) return;
    const copy = [...activeView.widgets];
    const tmp = copy[idx];
    copy[idx] = copy[target];
    copy[target] = tmp;
    updateActiveView({ widgets: copy });
  };

  const deleteWidgetInActiveView = (idx: number) => {
    if (!activeView || activeView.widgets.length <= 1) return;
    updateActiveView({
      widgets: activeView.widgets.filter((_, i) => i !== idx),
    });
  };

  const handleSaveConstructedView = (savedView: SavedView) => {
    const exists = views.some((v) => v.id === savedView.id);
    const nextViews = exists
      ? views.map((v) => (v.id === savedView.id ? savedView : v))
      : [...views, savedView];
    setViews(nextViews);
    setActiveViewId(savedView.id);
    setActiveRoute('view');
    setConstructorOpen(false);
    setEditingView(null);
    persistBackend(nextViews, filterDefinitions, settings, `Saved "${savedView.name}"`);
  };

  const duplicateView = (v: SavedView) => {
    const copy: SavedView = {
      ...v,
      id: `view-${Date.now().toString(36)}`,
      name: `${v.name} (Copy)`,
      updatedAt: new Date().toISOString(),
    };
    const nextViews = [...views, copy];
    setViews(nextViews);
    setActiveViewId(copy.id);
    persistBackend(nextViews, filterDefinitions, settings, 'Duplicated view');
  };

  const deleteView = (id: string) => {
    if (views.length <= 1) return;
    const nextViews = views.filter((v) => v.id !== id);
    setViews(nextViews);
    if (activeViewId === id) setActiveViewId(nextViews[0].id);
    persistBackend(nextViews, filterDefinitions, settings, 'Deleted view');
  };

  const handleDownloadForecastCsv = () => {
    const horizon = activeView?.horizonWeeks ?? 13;
    const csv = exportForecastCsvString(
      activeDataset,
      forecastBundles,
      settings.selectedModelByEntity,
      horizon,
      filteredEntities.length < activeDataset.entities.length
        ? filteredEntities.map((e) => e.id)
        : undefined
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `demand_forecast_${horizon}w.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const groupedRegions = useMemo(() => {
    const m = new Map<string, typeof activeDataset.entities>();
    activeDataset.entities.forEach((e) => {
      const list = m.get(e.region) ?? [];
      list.push(e);
      m.set(e.region, list);
    });
    return Array.from(m.entries());
  }, [activeDataset.entities]);

  const hasActiveFilterSubset = useMemo(() => {
    if (!activeView) return false;
    return Object.values(activeView.filterSelections ?? {}).some(
      (arr) => Array.isArray(arr) && arr.length > 0
    );
  }, [activeView]);

  return (
    <div className="min-h-screen flex bg-canvas text-ink">
      {/* Left Sidebar (Hafen & Home Streamlit Light × EasyPost Navigation) */}
      <aside className="w-64 shrink-0 border-r border-border bg-surface flex flex-col justify-between select-none">
        <div className="p-4 space-y-5 overflow-y-auto">
          {/* Brand Header */}
          <div className="flex items-center gap-2.5 px-1">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-white shadow-panel">
              <Layers className="w-4 h-4" strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-ink leading-tight truncate">
                Hafen & Home
              </div>
              <div className="text-[11px] font-medium text-muted truncate">
                SC Analytics View Studio
              </div>
            </div>
          </div>

          {/* Primary Create View Button -> Opens Pop-up Constructor */}
          <button
            type="button"
            onClick={() => {
              setEditingView(null);
              setConstructorOpen(true);
            }}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover shadow-panel transition-colors"
          >
            <Plus className="w-4 h-4" strokeWidth={2} />
            Create View
          </button>

          {/* Saved Views List */}
          <div>
            <div className="flex items-center justify-between px-1.5 mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Saved Views ({views.length})
              </span>
            </div>
            <div className="space-y-1">
              {views.map((v) => {
                const isActive = activeRoute === 'view' && v.id === activeView?.id;
                return (
                  <div
                    key={v.id}
                    className={`group flex items-center justify-between rounded-md px-2.5 py-2 text-xs transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-accent-soft text-accent font-semibold'
                        : 'text-ink hover:bg-subtle font-medium'
                    }`}
                    onClick={() => {
                      setActiveViewId(v.id);
                      setActiveRoute('view');
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <LayoutGrid
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isActive ? 'text-accent' : 'text-muted'
                        }`}
                        strokeWidth={1.8}
                      />
                      <span className="truncate">{v.name}</span>
                    </div>
                    <div
                      className="hidden group-hover:flex items-center gap-1 shrink-0 ml-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setEditingView(v);
                          setConstructorOpen(true);
                        }}
                        className="p-0.5 text-muted hover:text-ink"
                        title="Edit view in Constructor"
                      >
                        <Settings2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateView(v)}
                        className="p-0.5 text-muted hover:text-ink"
                        title="Duplicate view"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      {views.length > 1 && (
                        <button
                          type="button"
                          onClick={() => deleteView(v.id)}
                          className="p-0.5 text-muted hover:text-semantic-danger"
                          title="Delete view"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Administration & Reference */}
          <div>
            <div className="px-1.5 mb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
              Administration
            </div>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setActiveRoute('admin')}
                className={`w-full flex items-center gap-2 rounded-md px-2.5 py-2 text-xs transition-colors ${
                  activeRoute === 'admin'
                    ? 'bg-accent-soft text-accent font-semibold'
                    : 'text-ink hover:bg-subtle font-medium'
                }`}
              >
                <Database
                  className={`w-3.5 h-3.5 ${
                    activeRoute === 'admin' ? 'text-accent' : 'text-muted'
                  }`}
                  strokeWidth={1.8}
                />
                <span>Admin · Datasets & Filters</span>
              </button>

              <button
                type="button"
                onClick={() => setFormulaOpen(true)}
                className="w-full flex items-center gap-2 rounded-md px-2.5 py-2 text-xs font-medium text-ink hover:bg-subtle transition-colors"
              >
                <BookOpen className="w-3.5 h-3.5 text-muted" strokeWidth={1.8} />
                <span>Methods & Formulas</span>
              </button>
            </div>
          </div>

          {/* Locations & Entities Accuracy Quick-Scope Tree */}
          <div className="border-t border-border pt-3.5">
            <div className="flex items-center justify-between px-1.5 mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Entities · Accuracy
              </span>
              {hasActiveFilterSubset && activeRoute === 'view' && (
                <button
                  type="button"
                  onClick={() => updateActiveView({ filterSelections: {} })}
                  className="text-[10px] font-semibold text-accent hover:underline"
                >
                  All
                </button>
              )}
            </div>

            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {groupedRegions.map(([region, ents]) => (
                <div key={region}>
                  <div className="px-1.5 text-[11px] font-semibold text-ink mb-1">
                    {region}
                  </div>
                  <div className="space-y-0.5">
                    {ents.map((ent) => {
                      const b = forecastBundles[ent.id];
                      const chosen =
                        settings.selectedModelByEntity[ent.id] ??
                        b?.recommendedMethodId ??
                        'arimax';
                      const acc = Math.round(
                        b?.models[chosen]?.accuracyPct ?? 0
                      );
                      const isFocused =
                        activeRoute === 'view' &&
                        filteredEntities.length === 1 &&
                        filteredEntities[0].id === ent.id;
                      return (
                        <button
                          key={ent.id}
                          type="button"
                          onClick={() => {
                            setActiveRoute('view');
                            updateActiveView({
                              filterSelections: {
                                entity: [ent.id],
                              },
                            });
                          }}
                          className={`w-full flex items-center justify-between rounded px-2 py-1 text-xs transition-colors ${
                            isFocused
                              ? 'bg-accent-soft text-accent font-semibold'
                              : 'text-muted hover:bg-subtle hover:text-ink'
                          }`}
                        >
                          <span className="truncate">{ent.product}</span>
                          <span className="font-mono text-[11px] tabular-nums">
                            {acc}%
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Active Dataset Footer Box (Streamlit Workspace Box Style) */}
        <div className="border-t border-border bg-subtle/60 p-3.5 text-xs space-y-1.5">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
            <FolderKanban className="w-3 h-3" />
            Active Dataset
          </div>
          <div className="font-bold text-ink truncate">{activeDataset.name}</div>
          <div className="text-[11px] text-muted tabular-nums">
            {activeDataset.historicalWeeks.length} weeks ·{' '}
            {activeDataset.entities.length} series
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {activeRoute === 'admin' ? (
          <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
            <AdminDashboard
              activeDataset={activeDataset}
              datasets={allDatasets}
              filterDefinitions={filterDefinitions}
              settings={settings}
              spreadsheetId={spreadsheetId}
              syncMode={syncMode}
              lastSyncedAt={lastSyncedAt}
              webhookUrl={webhookUrl}
              onChangeWebhookUrl={setWebhookUrl}
              onSelectDataset={(id) => setActiveDatasetId(id)}
              onRegisterDataset={(newDs) => {
                setCustomDatasets((prev) => [
                  newDs,
                  ...prev.filter((d) => d.id !== newDs.id),
                ]);
                setActiveDatasetId(newDs.id);
                const mergedFilters = [
                  ...filterDefinitions.filter((f) => f.datasetId !== newDs.id),
                  ...newDs.filterDefinitions,
                ];
                setFilterDefinitions(mergedFilters);
                persistBackend(
                  views,
                  mergedFilters,
                  settings,
                  `Loaded "${newDs.name}" & registered ${newDs.filterDefinitions.length} filters`
                );
              }}
              onUpdateFilters={(nextFilters) => {
                setFilterDefinitions(nextFilters);
                persistBackend(views, nextFilters, settings, 'Updated filter schema');
              }}
              onSyncBackendNow={async () => {
                await persistBackend(
                  views,
                  filterDefinitions,
                  settings,
                  'Synced to Google Sheets / Excel backend'
                );
              }}
              onImportBackendXlsx={async (file) => {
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
                  setSaveToast('Restored views & filters from .xlsx');
                  setTimeout(() => setSaveToast(null), 2500);
                }
              }}
            />
          </main>
        ) : (
          <>
            {/* Top Sticky View Header + Multi-Checkbox Filter Bar */}
            <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-sm">
              <div className="max-w-[1460px] mx-auto px-6 py-3 space-y-2.5">
                {/* Row 1: View Title & Operational Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <h1 className="text-lg font-bold text-ink tracking-tight">
                      {activeView?.name ?? 'Planning View'}
                    </h1>
                    <span className="rounded-full bg-subtle border border-border px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                      {activeView?.category ?? 'View'}
                    </span>
                    {saveToast && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-semantic-success-bg px-2.5 py-0.5 text-[11px] font-semibold text-semantic-success">
                        <Check className="w-3 h-3" strokeWidth={2.2} />
                        {saveToast}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingView(activeView ?? null);
                        setConstructorOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-border-strong hover:bg-subtle"
                    >
                      <Sliders className="w-3.5 h-3.5 text-accent" strokeWidth={1.8} />
                      Customize View
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        persistBackend(
                          views,
                          filterDefinitions,
                          settings,
                          'Saved view configuration'
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-border-strong hover:bg-subtle"
                    >
                      <Save className="w-3.5 h-3.5 text-muted" strokeWidth={1.8} />
                      Save View
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadForecastCsv}
                      className="inline-flex items-center gap-1.5 rounded-md border border-accent bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent hover:text-white transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" strokeWidth={1.8} />
                      Export {activeView?.horizonWeeks ?? 13}W CSV
                    </button>
                  </div>
                </div>

                {/* Row 2: 1-52W Slider + Calendar Date Picker + Multi-Checkboxes for Models & All Filters */}
                {activeView && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {/* 1-52W Slider + Calendar Date Choosing Control */}
                    <DateHorizonControl
                      historicalWeeks={activeDataset.historicalWeeks}
                      extended52Weeks={activeDataset.extended52Weeks}
                      horizonWeeks={activeView.horizonWeeks}
                      lookbackWeeks={activeView.lookbackWeeks}
                      useFullHistory={activeView.useFullHistory}
                      dateFrom={activeView.dateFrom}
                      dateTo={activeView.dateTo}
                      onChange={(patch) => updateActiveView(patch)}
                    />

                    {/* Multi-Checkbox for Forecasting Models */}
                    <MultiCheckboxDropdown
                      label="Models"
                      placeholderAll="All 5 Models"
                      options={MODEL_CATALOG.map((m) => ({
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

                    {/* Multi-Checkboxes for Every Attached Admin-Defined Filter */}
                    {attachedFiltersForView.map((flt) => {
                      const sel = activeView.filterSelections[flt.fieldKey] ?? [];
                      return (
                        <MultiCheckboxDropdown
                          key={flt.id}
                          label={flt.label}
                          placeholderAll={`All (${flt.options.length})`}
                          options={flt.options.map((o) => ({ value: o, label: o }))}
                          selected={sel}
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

                    {hasActiveFilterSubset && (
                      <button
                        type="button"
                        onClick={() => updateActiveView({ filterSelections: {} })}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold text-muted hover:text-ink"
                      >
                        <RotateCcw className="w-3 h-3" strokeWidth={1.8} />
                        Reset
                      </button>
                    )}
                  </div>
                )}
              </div>
            </header>

            {/* View Widget Grid Canvas */}
            <main className="flex-1 max-w-[1460px] w-full mx-auto p-6">
              {activeView && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {activeView.widgets.map((w, idx) => {
                    const spanClass =
                      w.span === 4
                        ? 'lg:col-span-4 col-span-1'
                        : w.span === 5
                        ? 'lg:col-span-5 col-span-1'
                        : w.span === 6
                        ? 'lg:col-span-6 col-span-1'
                        : w.span === 7
                        ? 'lg:col-span-7 col-span-1'
                        : w.span === 8
                        ? 'lg:col-span-8 col-span-1'
                        : 'lg:col-span-12 col-span-1';
                    return (
                    <div
                      key={w.id}
                      className={spanClass}
                    >
                      <WidgetRenderer
                        widget={w}
                        dataset={activeDataset}
                        filteredEntities={filteredEntities}
                        visibleHistWeeks={visibleHistWeeks}
                        horizonWeeks={activeView.horizonWeeks}
                        selectedModels={activeView.selectedModels}
                        forecastBundles={forecastBundles}
                        promoSummaries={promoSummaries}
                        settings={settings}
                        promoFilterValues={
                          activeView.filterSelections['promoStatus'] ?? []
                        }
                        seasonFilterValues={
                          activeView.filterSelections['seasonEvent'] ?? []
                        }
                        onUpdateWidget={(patch) =>
                          updateWidgetInActiveView(idx, patch)
                        }
                        onMoveWidget={(dir) => moveWidgetInActiveView(idx, dir)}
                        onDeleteWidget={() => deleteWidgetInActiveView(idx)}
                        onUpdateSettings={(patch) => {
                          const nextS = { ...settings, ...patch };
                          setSettings(nextS);
                        }}
                        onExportCsv={handleDownloadForecastCsv}
                      />
                    </div>
                    );
                  })}
                </div>
              )}
            </main>
          </>
        )}
      </div>

      {/* Pop-up View Constructor Modal */}
      {constructorOpen && (
        <ViewConstructorModal
          key={editingView?.id ?? 'new-view'}
          open={constructorOpen}
          initialView={editingView}
          datasets={allDatasets}
          activeDataset={activeDataset}
          filterDefinitions={filterDefinitions}
          onClose={() => {
            setConstructorOpen(false);
            setEditingView(null);
          }}
          onSaveView={handleSaveConstructedView}
        />
      )}

      {/* Formula & Model Reference Modal */}
      <FormulaReferenceModal
        open={formulaOpen}
        onClose={() => setFormulaOpen(false)}
      />
    </div>
  );
}
