import fs from 'fs';
import path from 'path';
import * as XLSX from 'xlsx';
import { google } from 'googleapis';
import {
  DEFAULT_FILTER_DEFINITIONS,
  DEFAULT_PLANNER_SETTINGS,
  DEFAULT_SAVED_VIEWS,
  DEFAULT_SPREADSHEET_ID,
} from '@/data/hafenHomeDefault';
import { normalizeIsoDate } from '@/lib/datasetEngine';
import type {
  BackendStatePayload,
  FilterDefinition,
  ForecastMethodId,
  PlannerRuntimeSettings,
  SavedView,
} from '@/types/studio';

function resolveWritableXlsxPath(): string {
  const repoFile = path.join(process.cwd(), 'data', 'backend_store.xlsx');
  const tmpFile = path.join(process.env.TMPDIR || process.env.TEMP || '/tmp', 'sc_backend_store.xlsx');

  if (process.env.VERCEL) {
    if (!fs.existsSync(tmpFile) && fs.existsSync(repoFile)) {
      try {
        fs.copyFileSync(repoFile, tmpFile);
      } catch {
        // ignore copy error
      }
    }
    return tmpFile;
  }

  return repoFile;
}

export function buildWorkbookBufferFromState(state: BackendStatePayload): Buffer {
  const wb = XLSX.utils.book_new();

  const viewRows = [
    [
      'view_id',
      'name',
      'category',
      'dataset_id',
      'horizon_weeks',
      'lookback_weeks',
      'use_full_history',
      'date_from',
      'date_to',
      'future_date_to',
      'models_csv',
      'attached_filters_csv',
      'filters_json',
      'widgets_json',
      'updated_at',
    ],
    ...state.views.map((v) => [
      v.id,
      v.name,
      v.category,
      v.datasetId,
      v.horizonWeeks,
      v.lookbackWeeks,
      v.useFullHistory ? 'TRUE' : 'FALSE',
      v.dateFrom,
      v.dateTo,
      v.futureDateTo,
      v.selectedModels.join(','),
      v.attachedFilterKeys.join(','),
      JSON.stringify(v.filterSelections ?? {}),
      JSON.stringify(v.widgets ?? []),
      v.updatedAt,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(viewRows), 'SavedViews');

  const filterRows = [
    [
      'filter_id',
      'dataset_id',
      'field_key',
      'label',
      'role',
      'control_type',
      'enabled',
      'options_json',
      'updated_at',
    ],
    ...state.filterDefinitions.map((f) => [
      f.id,
      f.datasetId,
      f.fieldKey,
      f.label,
      f.role,
      f.controlType,
      f.enabled ? 'TRUE' : 'FALSE',
      JSON.stringify(f.options ?? []),
      f.updatedAt,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filterRows), 'FilterDefinitions');

  const cfg = state.plannerSettings;
  const cfgRows = [
    [
      'holdout_weeks',
      'imputation_method',
      'reference_price_rule',
      'promo_threshold_pct',
      'gross_margin_pct',
      'future_price_strategy',
      'global_price_delta_pct',
      'selected_models_json',
      'weekly_overrides_json',
      'updated_at',
    ],
    [
      cfg.holdoutWeeks,
      cfg.imputationMethod,
      cfg.referencePriceRule,
      cfg.promoThresholdPct,
      cfg.grossMarginPct,
      cfg.futurePriceStrategy,
      cfg.globalPriceDeltaPct,
      JSON.stringify(cfg.selectedModelByEntity ?? {}),
      JSON.stringify(cfg.weeklyPriceOverridesByEntity ?? {}),
      state.lastSyncedAt,
    ],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cfgRows), 'ForecastConfig');

  const auditRows = [
    ['timestamp', 'sync_mode', 'spreadsheet_id', 'saved_views_count', 'filters_count'],
    [
      state.lastSyncedAt,
      state.syncMode,
      state.spreadsheetId,
      state.views.length,
      state.filterDefinitions.length,
    ],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(auditRows), 'AuditLog');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function parseStateFromWorkbook(wb: XLSX.WorkBook): Partial<BackendStatePayload> {
  const out: Partial<BackendStatePayload> = {};

  if (wb.Sheets['SavedViews']) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets['SavedViews'], {
      defval: '',
    });
    const parsedViews: SavedView[] = [];
    for (const r of rows) {
      const id = String(r['view_id'] || '').trim();
      if (!id) continue;
      let filterSelections: Record<string, string[]> = {};
      let widgets = DEFAULT_SAVED_VIEWS[0].widgets;
      try {
        if (r['filters_json']) {
          const rawObj = JSON.parse(String(r['filters_json']));
          filterSelections = rawObj;
        }
      } catch {
        filterSelections = {};
      }
      try {
        if (r['widgets_json']) {
          const parsedW = JSON.parse(String(r['widgets_json']));
          if (Array.isArray(parsedW) && parsedW.length > 0) {
            widgets = parsedW
              .filter((w: Record<string, unknown>) => w.type !== 'exception_table')
              .map((w: Record<string, unknown>, i: number) => {
                const rawType = String(w.type || 'demand_chart');
                const normalizedSpan =
                  rawType === 'model_table' && Number(w.span) === 4
                    ? 12
                    : rawType === 'demand_chart' && Number(w.span) === 8
                    ? 12
                    : [5, 6, 7, 12].includes(Number(w.span))
                    ? (Number(w.span) as SavedView['widgets'][number]['span'])
                    : 12;
                return {
                  id: String(w.id || `w-${i}`),
                  type: rawType as SavedView['widgets'][number]['type'],
                  title: String(w.title || 'Widget'),
                  span: normalizedSpan,
                  height: (w.height as 260 | 340 | 420) || 340,
                  chartStyle: (w.chartStyle as SavedView['widgets'][number]['chartStyle']) || 'line',
                  aggregation: (w.aggregation as SavedView['widgets'][number]['aggregation']) || 'sum',
                  showActuals: w.showActuals !== false,
                  showBaseline: w.showBaseline !== false,
                  showForecasts: w.showForecasts !== false,
                  showConfidence: Boolean(w.showConfidence ?? true),
                  showPromoBands: Boolean(w.showPromoBands ?? true),
                  showImputedDots: Boolean(w.showImputedDots ?? true),
                  visibleColumns: Array.isArray(w.visibleColumns)
                    ? (w.visibleColumns as string[])
                    : undefined,
                };
              });
          }
        }
      } catch {
        // keep default widgets
      }

      const rawModels = String(r['models_csv'] || 'arimax,trend,ses')
        .split(',')
        .map((m) => m.trim().toLowerCase() as ForecastMethodId)
        .filter((m): m is ForecastMethodId =>
          ['arimax', 'trend', 'ses', 'seasonal', 'naive'].includes(m)
        );

      const attachedKeys = r['attached_filters_csv']
        ? String(r['attached_filters_csv'])
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : ['region', 'product', 'entity', 'demandClass', 'promoStatus'];

      parsedViews.push({
        id,
        name: String(r['name'] || 'Untitled View'),
        category: String(r['category'] || 'Custom'),
        datasetId: String(r['dataset_id'] || 'hafen-home-default'),
        horizonWeeks: Math.min(52, Math.max(1, Number(r['horizon_weeks']) || 13)),
        lookbackWeeks: Math.min(52, Math.max(1, Number(r['lookback_weeks']) || 52)),
        useFullHistory: String(r['use_full_history']).toUpperCase() === 'TRUE',
        dateFrom: normalizeIsoDate(r['date_from']) || '2021-04-12',
        dateTo: normalizeIsoDate(r['date_to']) || '2022-04-04',
        futureDateTo: normalizeIsoDate(r['future_date_to']) || '2022-07-04',
        selectedModels: rawModels.length > 0 ? rawModels : ['arimax', 'trend', 'ses'],
        attachedFilterKeys: attachedKeys,
        filterSelections,
        widgets,
        updatedAt: String(r['updated_at'] || new Date().toISOString()),
      });
    }
    if (parsedViews.length > 0) out.views = parsedViews;
  }

  if (wb.Sheets['FilterDefinitions']) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      wb.Sheets['FilterDefinitions'],
      { defval: '' }
    );
    const parsedFilters: FilterDefinition[] = [];
    for (const r of rows) {
      const id = String(r['filter_id'] || '').trim();
      const fieldKey = String(r['field_key'] || '').trim();
      if (!id || !fieldKey || fieldKey === 'week' || fieldKey === 'forecast_models') continue;
      let options: string[] = [];
      try {
        if (r['options_json']) {
          options = JSON.parse(String(r['options_json']));
        } else if (r['values_summary']) {
          options = String(r['values_summary'])
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        }
      } catch {
        options = [];
      }
      if (options.length === 0) continue;
      parsedFilters.push({
        id,
        datasetId: String(r['dataset_id'] || 'hafen-home-default'),
        fieldKey,
        label: String(r['label'] || fieldKey),
        role: (r['role'] as FilterDefinition['role']) || 'dimension',
        controlType: 'multi_checkbox',
        enabled: String(r['enabled'] || 'TRUE').toUpperCase() !== 'FALSE',
        options,
        updatedAt: String(r['updated_at'] || new Date().toISOString()),
      });
    }
    if (parsedFilters.length >= 2) out.filterDefinitions = parsedFilters;
  }

  return out;
}

function getGoogleSheetsClient() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const rawKey = process.env.GOOGLE_PRIVATE_KEY;
  if (!email || !rawKey) return null;

  const auth = new google.auth.JWT({
    email,
    key: rawKey.replace(/\\n/g, '\n'),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  return google.sheets({ version: 'v4', auth });
}

export async function loadBackendState(): Promise<BackendStatePayload> {
  const spreadsheetId =
    process.env.GOOGLE_SHEETS_SPREADSHEET_ID || DEFAULT_SPREADSHEET_ID;

  // 1. Try Google Sheets API v4 if Service Account env vars are configured
  const sheetsClient = getGoogleSheetsClient();
  if (sheetsClient) {
    try {
      const resp = await sheetsClient.spreadsheets.values.get({
        spreadsheetId,
        range: 'SavedViews!A1:O100',
      });
      const rows = resp.data.values ?? [];
      if (rows.length > 1) {
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'SavedViews');
        const parsed = parseStateFromWorkbook(wb);
        return {
          spreadsheetId,
          syncMode: 'google_sheets_api',
          lastSyncedAt: new Date().toISOString(),
          views: parsed.views ?? DEFAULT_SAVED_VIEWS,
          filterDefinitions: parsed.filterDefinitions ?? DEFAULT_FILTER_DEFINITIONS,
          plannerSettings: DEFAULT_PLANNER_SETTINGS,
        };
      }
    } catch {
      // fall through to xlsx store
    }
  }

  // 2. Load from local/server Excel (.xlsx) workbook mirror
  const xlsxPath = resolveWritableXlsxPath();
  const fallbackRepoPath = path.join(process.cwd(), 'data', 'backend_store.xlsx');
  const readTarget = fs.existsSync(xlsxPath)
    ? xlsxPath
    : fs.existsSync(fallbackRepoPath)
    ? fallbackRepoPath
    : null;

  if (readTarget) {
    try {
      const buf = fs.readFileSync(readTarget);
      const wb = XLSX.read(buf, { type: 'buffer' });
      const parsed = parseStateFromWorkbook(wb);
      return {
        spreadsheetId,
        syncMode: 'local_xlsx_mirror',
        lastSyncedAt: new Date().toISOString(),
        views: parsed.views ?? DEFAULT_SAVED_VIEWS,
        filterDefinitions: parsed.filterDefinitions ?? DEFAULT_FILTER_DEFINITIONS,
        plannerSettings: DEFAULT_PLANNER_SETTINGS,
      };
    } catch {
      // fall through to defaults
    }
  }

  return {
    spreadsheetId,
    syncMode: 'local_xlsx_mirror',
    lastSyncedAt: new Date().toISOString(),
    views: DEFAULT_SAVED_VIEWS,
    filterDefinitions: DEFAULT_FILTER_DEFINITIONS,
    plannerSettings: DEFAULT_PLANNER_SETTINGS,
  };
}

export async function saveBackendState(
  incoming: Partial<BackendStatePayload> & { webhookUrl?: string }
): Promise<BackendStatePayload> {
  const current = await loadBackendState();
  const spreadsheetId =
    incoming.spreadsheetId ||
    process.env.GOOGLE_SHEETS_SPREADSHEET_ID ||
    DEFAULT_SPREADSHEET_ID;

  const nextState: BackendStatePayload = {
    spreadsheetId,
    syncMode: 'local_xlsx_mirror',
    lastSyncedAt: new Date().toISOString(),
    views: incoming.views ?? current.views,
    filterDefinitions: incoming.filterDefinitions ?? current.filterDefinitions,
    plannerSettings: incoming.plannerSettings ?? current.plannerSettings,
  };

  // 1. Always write the canonical 5-sheet Excel (.xlsx) store
  try {
    const xlsxPath = resolveWritableXlsxPath();
    fs.mkdirSync(path.dirname(xlsxPath), { recursive: true });
    const buf = buildWorkbookBufferFromState(nextState);
    fs.writeFileSync(xlsxPath, buf);
  } catch {
    // Vercel read-only fallback handled via client cache + download
  }

  // 2. Sync to Google Sheets API v4 if Service Account credentials are set
  const sheetsClient = getGoogleSheetsClient();
  if (sheetsClient) {
    try {
      const viewValues = [
        [
          'view_id',
          'name',
          'category',
          'dataset_id',
          'horizon_weeks',
          'lookback_weeks',
          'use_full_history',
          'date_from',
          'date_to',
          'future_date_to',
          'models_csv',
          'attached_filters_csv',
          'filters_json',
          'widgets_json',
          'updated_at',
        ],
        ...nextState.views.map((v) => [
          v.id,
          v.name,
          v.category,
          v.datasetId,
          String(v.horizonWeeks),
          String(v.lookbackWeeks),
          v.useFullHistory ? 'TRUE' : 'FALSE',
          v.dateFrom,
          v.dateTo,
          v.futureDateTo,
          v.selectedModels.join(','),
          v.attachedFilterKeys.join(','),
          JSON.stringify(v.filterSelections ?? {}),
          JSON.stringify(v.widgets ?? []),
          v.updatedAt,
        ]),
      ];

      await sheetsClient.spreadsheets.values.clear({
        spreadsheetId,
        range: 'SavedViews!A1:Z200',
      });
      await sheetsClient.spreadsheets.values.update({
        spreadsheetId,
        range: 'SavedViews!A1',
        valueInputOption: 'RAW',
        requestBody: { values: viewValues },
      });

      const filterValues = [
        [
          'filter_id',
          'dataset_id',
          'field_key',
          'label',
          'role',
          'control_type',
          'enabled',
          'options_json',
          'updated_at',
        ],
        ...nextState.filterDefinitions.map((f) => [
          f.id,
          f.datasetId,
          f.fieldKey,
          f.label,
          f.role,
          f.controlType,
          f.enabled ? 'TRUE' : 'FALSE',
          JSON.stringify(f.options ?? []),
          f.updatedAt,
        ]),
      ];
      await sheetsClient.spreadsheets.values.clear({
        spreadsheetId,
        range: 'FilterDefinitions!A1:Z200',
      });
      await sheetsClient.spreadsheets.values.update({
        spreadsheetId,
        range: 'FilterDefinitions!A1',
        valueInputOption: 'RAW',
        requestBody: { values: filterValues },
      });

      nextState.syncMode = 'google_sheets_api';
    } catch {
      // keep local_xlsx_mirror mode
    }
  }

  // 3. Optional Google Apps Script Webhook sync (zero-API-key option)
  const hookUrl = incoming.webhookUrl || process.env.GSHEETS_WEBHOOK_URL;
  if (hookUrl && /^https:\/\/script\.google\.com\/macros\/s\//.test(hookUrl)) {
    try {
      const resp = await fetch(hookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextState),
      });
      if (resp.ok) {
        nextState.syncMode = 'apps_script_webhook';
      }
    } catch {
      // ignore webhook error
    }
  }

  return nextState;
}
