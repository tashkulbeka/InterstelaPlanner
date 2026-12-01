'use client';

import React, { useRef, useState } from 'react';
import {
  Check,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Upload,
} from 'lucide-react';
import {
  AdminColumnMapping,
  RawUploadedSheetBundle,
  buildCanonicalFromAdminUpload,
  buildDefaultDataset,
  inspectUploadedBuffer,
} from '@/lib/datasetEngine';
import type {
  CanonicalDataset,
  FilterDefinition,
  HeaderRole,
  PlannerRuntimeSettings,
} from '@/types/studio';

interface AdminDashboardProps {
  activeDataset: CanonicalDataset;
  datasets: CanonicalDataset[];
  filterDefinitions: FilterDefinition[];
  settings: PlannerRuntimeSettings;
  spreadsheetId: string;
  syncMode: string;
  lastSyncedAt: string;
  webhookUrl: string;
  onChangeWebhookUrl: (url: string) => void;
  onSelectDataset: (datasetId: string) => void;
  onRegisterDataset: (ds: CanonicalDataset) => void;
  onUpdateFilters: (nextFilters: FilterDefinition[]) => void;
  onSyncBackendNow: () => Promise<void>;
  onImportBackendXlsx: (file: File) => Promise<void>;
}

const ROLE_OPTIONS: { value: HeaderRole; label: string }[] = [
  { value: 'time', label: 'Time / Week Date' },
  { value: 'entity', label: 'Entity / SKU Series' },
  { value: 'dimension', label: 'Filter Dimension (Category)' },
  { value: 'metric_volume', label: 'Volume / Sales Units' },
  { value: 'metric_price', label: 'Unit Price (EUR/USD)' },
  { value: 'metric_other', label: 'Auxiliary Metric' },
  { value: 'ignore', label: 'Ignore Column' },
];

export function AdminDashboard({
  activeDataset,
  datasets,
  filterDefinitions,
  settings,
  spreadsheetId,
  syncMode,
  lastSyncedAt,
  webhookUrl,
  onChangeWebhookUrl,
  onSelectDataset,
  onRegisterDataset,
  onUpdateFilters,
  onSyncBackendNow,
  onImportBackendXlsx,
}: AdminDashboardProps) {
  const [stagedBundle, setStagedBundle] = useState<RawUploadedSheetBundle | null>(null);
  const [newDatasetName, setNewDatasetName] = useState('');
  const [mappings, setMappings] = useState<AdminColumnMapping[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [showAppsScript, setShowAppsScript] = useState(false);
  const [customFilterLabel, setCustomFilterLabel] = useState('');
  const [customFilterValues, setCustomFilterValues] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const backendXlsxRef = useRef<HTMLInputElement>(null);

  const handleFilePicked = async (file: File) => {
    setUploadError(null);
    try {
      const buf = await file.arrayBuffer();
      const inspected = inspectUploadedBuffer(buf, file.name);
      if (inspected.extractedHeaders.length === 0) {
        setUploadError('No column headers detected in uploaded file.');
        return;
      }
      setStagedBundle(inspected);
      setNewDatasetName(file.name.replace(/\.(xlsx|xls|csv)$/i, ''));
      setMappings(
        inspected.extractedHeaders.map((h) => ({
          key: h.key,
          label: h.originalName,
          role: h.suggestedRole,
          enableAsFilter:
            h.suggestedRole === 'dimension' || h.suggestedRole === 'entity',
        }))
      );
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Could not parse dataset file.'
      );
    }
  };

  const commitStagedDataset = () => {
    if (!stagedBundle) return;
    const ds = buildCanonicalFromAdminUpload(
      stagedBundle,
      newDatasetName.trim() || stagedBundle.fileName,
      mappings,
      settings.imputationMethod,
      settings.referencePriceRule,
      settings.promoThresholdPct
    );
    onRegisterDataset(ds);
    setStagedBundle(null);
  };

  const toggleActiveFilterEnabled = (id: string) => {
    const next = filterDefinitions.map((f) =>
      f.id === id ? { ...f, enabled: !f.enabled, updatedAt: new Date().toISOString() } : f
    );
    onUpdateFilters(next);
  };

  const renameActiveFilter = (id: string, label: string) => {
    const next = filterDefinitions.map((f) =>
      f.id === id ? { ...f, label, updatedAt: new Date().toISOString() } : f
    );
    onUpdateFilters(next);
  };

  const addManualFilterDefinition = () => {
    const label = customFilterLabel.trim();
    const opts = customFilterValues
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!label || opts.length === 0) return;

    const fieldKey = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');

    const created: FilterDefinition = {
      id: `flt-custom-${Date.now().toString(36)}`,
      datasetId: activeDataset.id,
      fieldKey,
      label,
      role: 'dimension',
      controlType: 'multi_checkbox',
      enabled: true,
      options: opts,
      updatedAt: new Date().toISOString(),
    };
    onUpdateFilters([...filterDefinitions, created]);
    setCustomFilterLabel('');
    setCustomFilterValues('');
  };

  const activeFilters = filterDefinitions.filter(
    (f) => f.datasetId === activeDataset.id
  );

  const googleSheetUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-xl font-bold text-ink tracking-tight">
            Admin · Datasets, Filter Schema & Cloud Backend
          </h1>
          <p className="text-sm text-muted mt-0.5">
            Upload any CSV or Excel workbook, map extracted headers into multi-checkbox filters, and sync configurations to Google Sheets / Excel.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const resetDs = buildDefaultDataset(
                settings.imputationMethod,
                settings.referencePriceRule,
                settings.promoThresholdPct
              );
              onRegisterDataset(resetDs);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-subtle"
          >
            <RefreshCw className="w-3.5 h-3.5 text-muted" strokeWidth={1.7} />
            Reload Hafen & Home Default
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
          >
            <Upload className="w-3.5 h-3.5" strokeWidth={1.8} />
            Upload Dataset (.xlsx / .csv)
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFilePicked(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {uploadError && (
        <div className="rounded-md border border-semantic-danger/30 bg-semantic-danger-bg px-3.5 py-2.5 text-xs font-medium text-semantic-danger">
          {uploadError}
        </div>
      )}

      {/* Staged Dataset Header Extraction & Filter Mapper */}
      {stagedBundle && (
        <div className="rounded-lg border border-accent bg-surface shadow-panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-accent-soft/60 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="w-4 h-4 text-accent" strokeWidth={1.8} />
              <div>
                <div className="text-sm font-bold text-ink">
                  Extracted Schema: {stagedBundle.fileName}
                </div>
                <div className="text-xs text-muted">
                  {stagedBundle.sheetNames.length} sheet(s) ({stagedBundle.sheetNames.join(', ')}) ·{' '}
                  {stagedBundle.extractedHeaders.length} columns detected ·{' '}
                  {stagedBundle.isDualMatrixCandidate
                    ? 'Dual Sales + Price Matrix Mode'
                    : 'Tabular Header Mapping Mode'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newDatasetName}
                onChange={(e) => setNewDatasetName(e.target.value)}
                placeholder="Dataset name"
                className="rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-ink focus:border-accent focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setStagedBundle(null)}
                className="rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-muted hover:text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={commitStagedDataset}
                className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
              >
                <Check className="w-3.5 h-3.5" strokeWidth={2} />
                Save Dataset & Create Filters
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border bg-subtle text-muted">
                  <th className="py-2.5 px-3 font-semibold">Extracted Header</th>
                  <th className="py-2.5 px-3 font-semibold">Detected Type</th>
                  <th className="py-2.5 px-3 font-semibold">Unique</th>
                  <th className="py-2.5 px-3 font-semibold">Sample Values</th>
                  <th className="py-2.5 px-3 font-semibold">Filter / Display Label</th>
                  <th className="py-2.5 px-3 font-semibold">Column Role</th>
                  <th className="py-2.5 px-3 font-semibold text-center">
                    Expose as Multi-Checkbox Filter
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {stagedBundle.extractedHeaders.map((h, idx) => {
                  const mapRow = mappings[idx];
                  if (!mapRow) return null;
                  return (
                    <tr key={h.key} className="hover:bg-subtle/60">
                      <td className="py-2 px-3 font-mono font-semibold text-ink">
                        {h.originalName}
                      </td>
                      <td className="py-2 px-3">
                        <span className="inline-flex rounded bg-subtle border border-border px-1.5 py-0.5 font-mono text-[11px] text-muted">
                          {h.detectedType}
                        </span>
                      </td>
                      <td className="py-2 px-3 tabular-nums text-muted">
                        {h.uniqueCount}
                      </td>
                      <td className="py-2 px-3 text-muted truncate max-w-[200px]">
                        {h.sampleValues.join(', ')}
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={mapRow.label}
                          onChange={(e) => {
                            const next = [...mappings];
                            next[idx] = { ...mapRow, label: e.target.value };
                            setMappings(next);
                          }}
                          className="w-full max-w-[160px] rounded border border-border bg-surface px-2 py-1 text-xs text-ink focus:border-accent focus:outline-none"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <select
                          value={mapRow.role}
                          onChange={(e) => {
                            const role = e.target.value as HeaderRole;
                            const next = [...mappings];
                            next[idx] = {
                              ...mapRow,
                              role,
                              enableAsFilter:
                                role === 'dimension' || role === 'entity',
                            };
                            setMappings(next);
                          }}
                          className="rounded border border-border bg-surface px-2 py-1 text-xs text-ink focus:border-accent focus:outline-none"
                        >
                          {ROLE_OPTIONS.map((ro) => (
                            <option key={ro.value} value={ro.value}>
                              {ro.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={
                            mapRow.role === 'time' ? true : mapRow.enableAsFilter
                          }
                          disabled={mapRow.role === 'time'}
                          onChange={(e) => {
                            const next = [...mappings];
                            next[idx] = {
                              ...mapRow,
                              enableAsFilter: e.target.checked,
                            };
                            setMappings(next);
                          }}
                          className="h-4 w-4 accent-[#1b64be] rounded cursor-pointer"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Active Datasets & Filter Registry Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Registered Datasets + Cloud Backend */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-lg border border-border bg-surface p-4 shadow-panel">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-ink">Registered Datasets</h2>
              <span className="text-xs text-muted tabular-nums">
                {datasets.length} loaded
              </span>
            </div>
            <div className="space-y-2">
              {datasets.map((ds) => {
                const isSelected = ds.id === activeDataset.id;
                return (
                  <div
                    key={ds.id}
                    onClick={() => onSelectDataset(ds.id)}
                    className={`flex items-center justify-between rounded-md border p-3 cursor-pointer transition-colors ${
                      isSelected
                        ? 'border-accent bg-accent-soft/50'
                        : 'border-border hover:bg-subtle'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold text-ink">{ds.name}</div>
                      <div className="text-[11px] text-muted mt-0.5 tabular-nums">
                        {ds.historicalWeeks.length} hist weeks · {ds.entities.length}{' '}
                        entities · {ds.extractedHeaders.length} headers
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        isSelected
                          ? 'bg-accent text-white'
                          : 'bg-subtle text-muted border border-border'
                      }`}
                    >
                      {isSelected ? 'Active' : 'Select'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Google Drive / Sheets & Excel Backend Card */}
          <div className="rounded-lg border border-border bg-surface p-4 shadow-panel space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-accent" strokeWidth={1.8} />
                <h2 className="text-sm font-bold text-ink">
                  Google Sheets / Excel View Backend
                </h2>
              </div>
              <span className="rounded-full bg-semantic-success-bg px-2 py-0.5 text-[11px] font-semibold text-semantic-success">
                {syncMode === 'google_sheets_api'
                  ? 'Google Sheets API'
                  : syncMode === 'apps_script_webhook'
                  ? 'Apps Script Live'
                  : 'Excel Workbook Synced'}
              </span>
            </div>

            <div className="rounded-md border border-border bg-subtle p-2.5 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">Drive Spreadsheet ID:</span>
                <a
                  href={googleSheetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-accent hover:underline truncate max-w-[210px]"
                >
                  {spreadsheetId.slice(0, 18)}…
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>
              <div className="flex items-center justify-between text-[11px] text-muted">
                <span>Tabs: SavedViews, FilterDefinitions, ForecastConfig</span>
                <span className="tabular-nums">
                  {lastSyncedAt ? new Date(lastSyncedAt).toLocaleTimeString() : 'Ready'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={syncing}
                onClick={async () => {
                  setSyncing(true);
                  try {
                    await onSyncBackendNow();
                  } finally {
                    setSyncing(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-accent bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent hover:text-white transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`}
                  strokeWidth={1.8}
                />
                {syncing ? 'Syncing…' : 'Save & Sync Views'}
              </button>

              <a
                href="/api/backend/xlsx"
                download="sc_analytics_backend.xlsx"
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-subtle"
              >
                <Download className="w-3.5 h-3.5 text-muted" strokeWidth={1.8} />
                Download .xlsx
              </a>

              <button
                type="button"
                onClick={() => backendXlsxRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-subtle"
              >
                <Upload className="w-3.5 h-3.5 text-muted" strokeWidth={1.8} />
                Import .xlsx
              </button>
              <input
                ref={backendXlsxRef}
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onImportBackendXlsx(f);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="pt-1 border-t border-border">
              <button
                type="button"
                onClick={() => setShowAppsScript((v) => !v)}
                className="text-[11px] font-semibold text-muted hover:text-ink"
              >
                {showAppsScript ? 'Hide' : 'Configure'} Zero-Key Apps Script Webhook (Optional for Vercel)
              </button>
              {showAppsScript && (
                <div className="mt-2 space-y-2">
                  <input
                    type="url"
                    value={webhookUrl}
                    onChange={(e) => onChangeWebhookUrl(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="w-full rounded border border-border bg-subtle px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:bg-surface focus:outline-none"
                  />
                  <pre className="rounded border border-border bg-subtle p-2 text-[10px] font-mono text-muted overflow-x-auto leading-relaxed">
{`// Paste in Google Sheet -> Extensions -> Apps Script -> Deploy Web App:
function doPost(e) {
  const data = JSON.parse(e.postData.contents);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName('SavedViews') || ss.insertSheet('SavedViews');
  sh.clearContents();
  const rows = [['view_id','name','category','dataset_id','horizon_weeks','lookback_weeks','date_from','date_to','models_csv','filters_json','widgets_json','updated_at']];
  (data.views || []).forEach(v => rows.push([v.id, v.name, v.category, v.datasetId, v.horizonWeeks, v.lookbackWeeks, v.dateFrom, v.dateTo, v.selectedModels.join(','), JSON.stringify(v.filterSelections), JSON.stringify(v.widgets), v.updatedAt]));
  sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
}`}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Active Filter Definitions & Extracted Headers */}
        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-lg border border-border bg-surface shadow-panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h2 className="text-sm font-bold text-ink">
                  Defined Filter Controls ({activeDataset.name})
                </h2>
                <p className="text-xs text-muted">
                  Toggle or rename filters available inside the View Constructor and View Filter Bar.
                </p>
              </div>
              <span className="rounded bg-subtle border border-border px-2 py-0.5 text-xs font-semibold text-ink tabular-nums">
                {activeFilters.filter((f) => f.enabled).length} enabled
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border bg-subtle text-muted">
                    <th className="py-2 px-3 font-semibold">Enabled</th>
                    <th className="py-2 px-3 font-semibold">Field Key</th>
                    <th className="py-2 px-3 font-semibold">Filter Label</th>
                    <th className="py-2 px-3 font-semibold">Control Type</th>
                    <th className="py-2 px-3 font-semibold">Values ({activeFilters.length})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {/* Built-in Time & Forecast Models Controls */}
                  <tr className="bg-subtle/40">
                    <td className="py-2 px-3">
                      <input type="checkbox" checked disabled className="h-4 w-4 accent-[#1b64be]" />
                    </td>
                    <td className="py-2 px-3 font-mono text-ink">week_range</td>
                    <td className="py-2 px-3 font-semibold text-ink">Horizon & Date Range</td>
                    <td className="py-2 px-3">
                      <span className="rounded bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                        1–52W Slider + Calendar
                      </span>
                    </td>
                    <td className="py-2 px-3 text-muted tabular-nums">
                      {activeDataset.historicalWeeks[0]} → {activeDataset.extended52Weeks[51]}
                    </td>
                  </tr>
                  <tr className="bg-subtle/40">
                    <td className="py-2 px-3">
                      <input type="checkbox" checked disabled className="h-4 w-4 accent-[#1b64be]" />
                    </td>
                    <td className="py-2 px-3 font-mono text-ink">forecast_models</td>
                    <td className="py-2 px-3 font-semibold text-ink">Forecasting Models</td>
                    <td className="py-2 px-3">
                      <span className="rounded bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                        Multi-Checkbox (5)
                      </span>
                    </td>
                    <td className="py-2 px-3 text-muted">
                      ARIMAX, Holt Trend, SES, Seasonal 52W, Naïve
                    </td>
                  </tr>

                  {activeFilters.map((f) => (
                    <tr key={f.id} className="hover:bg-subtle/60">
                      <td className="py-2 px-3">
                        <input
                          type="checkbox"
                          checked={f.enabled}
                          onChange={() => toggleActiveFilterEnabled(f.id)}
                          className="h-4 w-4 accent-[#1b64be] cursor-pointer"
                        />
                      </td>
                      <td className="py-2 px-3 font-mono text-ink">{f.fieldKey}</td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          value={f.label}
                          onChange={(e) => renameActiveFilter(f.id, e.target.value)}
                          className="w-28 rounded border border-border bg-surface px-2 py-1 text-xs font-medium text-ink focus:border-accent focus:outline-none"
                        />
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        <span className="rounded border border-border bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink">
                          Multi-Check ({f.options.length})
                        </span>
                      </td>
                      <td className="py-2 px-2.5 text-muted truncate max-w-[165px]">
                        {f.options.join(', ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Add Custom Filter Definition */}
            <div className="border-t border-border bg-subtle p-3 flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={customFilterLabel}
                onChange={(e) => setCustomFilterLabel(e.target.value)}
                placeholder="New filter name (e.g. Channel)"
                className="rounded border border-border bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
              />
              <input
                type="text"
                value={customFilterValues}
                onChange={(e) => setCustomFilterValues(e.target.value)}
                placeholder="Comma-separated options (e.g. Retail, Online, Wholesale)"
                className="flex-1 min-w-[210px] rounded border border-border bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
              />
              <button
                type="button"
                onClick={addManualFilterDefinition}
                className="inline-flex items-center gap-1 rounded-md border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-subtle"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={1.8} />
                Add Filter
              </button>
            </div>
          </div>

          {/* Raw Extracted Headers Preview of Active Dataset */}
          <div className="rounded-lg border border-border bg-surface shadow-panel overflow-hidden">
            <div className="border-b border-border px-4 py-2.5">
              <h3 className="text-xs font-bold text-ink">
                Extracted Dataset Headers ({activeDataset.extractedHeaders.length})
              </h3>
            </div>
            <div className="max-h-52 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border bg-subtle text-muted">
                    <th className="py-2 px-3 font-semibold">Header</th>
                    <th className="py-2 px-3 font-semibold">Type</th>
                    <th className="py-2 px-3 font-semibold">Non-Null</th>
                    <th className="py-2 px-3 font-semibold">Sample Values</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {activeDataset.extractedHeaders.map((eh) => (
                    <tr key={eh.key}>
                      <td className="py-1.5 px-3 font-mono font-medium text-ink">
                        {eh.originalName}
                      </td>
                      <td className="py-1.5 px-3 text-muted">{eh.detectedType}</td>
                      <td className="py-1.5 px-3 tabular-nums text-muted">
                        {eh.nonNullCount}
                      </td>
                      <td className="py-1.5 px-3 text-muted">
                        {eh.sampleValues.join(', ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
