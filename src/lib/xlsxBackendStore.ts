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
  GridSpan,
  PlannerRuntimeSettings,
  SavedView,
  WidgetConfig,
} from '@/types/studio';

const VALID_MODELS: ForecastMethodId[] = [
  'arimax',
  'ensemble',
  'holt_winters',
  'trend',
  'theta',
  'ses',
  'wma',
  'seasonal',
  'linear',
  'naive',
];

function resolveWritableXlsxPath(): string {
  const repoFile = path.join(process.cwd(), 'data', 'backend_store.xlsx');
  const tmpFile = path.join(
    process.env.TMPDIR || process.env.TEMP || '/tmp',
    'sc_backend_store_v2.xlsx'
  );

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
      'schema_version',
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
      'v5',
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
      JSON.stringify(
        (v.widgets ?? []).map((w) => {
          const clean = { ...w };
          delete clean.gridX;
          delete clean.gridY;
          return clean;
        })
      ),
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
      'source_headers_json',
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
      JSON.stringify(f.sourceHeaders ?? []),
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
      'missing_data_handling',
      'missing_data_by_column_json',
      'missing_sales_by_column_json',
      'missing_price_by_column_json',
      'reference_price_rule',
      'promo_threshold_pct',
      'gross_margin_pct',
      'future_price_strategy',
      'global_price_delta_pct',
      'selected_models_json',
      'weekly_overrides_json',
      'custom_models_json',
      'hidden_builtin_models_json',
      'updated_at',
    ],
    [
      cfg.holdoutWeeks,
      cfg.missingDataHandling,
      JSON.stringify(cfg.missingDataHandlingByColumn ?? {}),
      JSON.stringify(cfg.missingSalesHandlingByColumn ?? {}),
      JSON.stringify(cfg.missingPriceHandlingByColumn ?? {}),
      cfg.referencePriceRule,
      cfg.promoThresholdPct,
      cfg.grossMarginPct,
      cfg.futurePriceStrategy,
      cfg.globalPriceDeltaPct,
      JSON.stringify(cfg.selectedModelByEntity ?? {}),
      JSON.stringify(cfg.weeklyPriceOverridesByEntity ?? {}),
      JSON.stringify(cfg.customModels ?? []),
      JSON.stringify(cfg.hiddenBuiltInModels ?? []),
      state.lastSyncedAt,
    ],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cfgRows), 'ForecastConfig');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function parseStateFromWorkbook(wb: XLSX.WorkBook): Partial<BackendStatePayload> {
  const out: Partial<BackendStatePayload> = {};

  if (wb.Sheets['SavedViews']) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      wb.Sheets['SavedViews'],
      { defval: '' }
    );
    const parsedViews: SavedView[] = [];
    for (const r of rows) {
      // Only load v5 schema rows so legacy widgets don't override clean Task 1-3 defaults
      if (String(r['schema_version'] || '') !== 'v5') continue;
      const id = String(r['view_id'] || '').trim();
      if (!id) continue;

      let filterSelections: Record<string, string[]> = {};
      let widgets: WidgetConfig[] = DEFAULT_SAVED_VIEWS[0].widgets;
      try {
        if (r['filters_json']) {
          filterSelections = JSON.parse(String(r['filters_json']));
        }
      } catch {
        filterSelections = {};
      }
      try {
        if (r['widgets_json']) {
          const parsedW = JSON.parse(String(r['widgets_json']));
          if (Array.isArray(parsedW) && parsedW.length > 0) {
            widgets = parsedW.map((w: Record<string, unknown>, i: number) => {
              const spanNum = Math.min(
                12,
                Math.max(2, Math.round(Number(w.gridW ?? w.span) || 6))
              ) as GridSpan;
              const heightNum = Math.min(
                800,
                Math.max(120, Math.round(Number(w.height) || 320))
              );
              return {
                id: String(w.id || `w-${i}`),
                title: String(w.title || 'Visualization'),
                vizType: (w.vizType as WidgetConfig['vizType']) || 'line',
                span: spanNum,
                height: heightNum,
                gridW:
                  w.gridW !== undefined && Number.isFinite(Number(w.gridW))
                    ? Number(w.gridW)
                    : spanNum,
                gridH:
                  w.gridH !== undefined && Number.isFinite(Number(w.gridH))
                    ? Number(w.gridH)
                    : Math.round(heightNum / 40),
                xAxis: (w.xAxis as WidgetConfig['xAxis']) || 'week',
                yMetric: (w.yMetric as WidgetConfig['yMetric']) || 'units',
                aggregation: (w.aggregation as WidgetConfig['aggregation']) || 'sum',
                includeForecast: Boolean(w.includeForecast ?? true),
                showConfidence: Boolean(w.showConfidence ?? true),
                showBaseline: Boolean(w.showBaseline ?? false),
                histogramBins: Number(w.histogramBins) || 12,
                scopedEntities: Array.isArray(w.scopedEntities)
                  ? (w.scopedEntities as string[])
                  : undefined,
              };
            });
          }
        }
      } catch {
        // keep default widgets
      }

      const rawModels = String(r['models_csv'] || 'arimax,ensemble,trend')
        .split(',')
        .map((m) => m.trim().toLowerCase() as ForecastMethodId)
        .filter((m): m is ForecastMethodId =>
          Boolean(m) && (VALID_MODELS.includes(m) || m.startsWith('custom_'))
        );

      const attachedKeys = r['attached_filters_csv']
        ? String(r['attached_filters_csv'])
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : ['date_range', 'forecast_models', 'region', 'product', 'entity'];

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
        selectedModels: rawModels.length > 0 ? rawModels : ['arimax', 'ensemble', 'trend'],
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
      if (!r['source_headers_json']) continue;
      const id = String(r['filter_id'] || '').trim();
      const fieldKey = String(r['field_key'] || '').trim();
      if (!id || !fieldKey) continue;
      let options: string[] = [];
      let sourceHeaders: string[] = [];
      try {
        options = JSON.parse(String(r['options_json'] || '[]'));
      } catch {
        options = [];
      }
      try {
        sourceHeaders = JSON.parse(String(r['source_headers_json'] || '[]'));
      } catch {
        sourceHeaders = [];
      }
      if (options.length === 0) continue;
      parsedFilters.push({
        id,
        datasetId: String(r['dataset_id'] || 'hafen-home-default'),
        fieldKey,
        label: String(r['label'] || fieldKey),
        sourceHeaders,
        role: (r['role'] as FilterDefinition['role']) || 'dimension',
        controlType: 'multi_checkbox',
        enabled: String(r['enabled'] || 'TRUE').toUpperCase() !== 'FALSE',
        options,
        updatedAt: String(r['updated_at'] || new Date().toISOString()),
      });
    }
    if (parsedFilters.length > 0) out.filterDefinitions = parsedFilters;
  }

  if (wb.Sheets['ForecastConfig']) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      wb.Sheets['ForecastConfig'],
      { defval: '' }
    );
    const r = rows[0];
    if (r) {
      let customModels = DEFAULT_PLANNER_SETTINGS.customModels ?? [];
      let hiddenBuiltInModels =
        DEFAULT_PLANNER_SETTINGS.hiddenBuiltInModels ?? [];
      try {
        if (r['hidden_builtin_models_json']) {
          const parsed = JSON.parse(String(r['hidden_builtin_models_json']));
          if (Array.isArray(parsed)) hiddenBuiltInModels = parsed;
        }
      } catch {
        // ignore
      }
      let selectedModelByEntity = DEFAULT_PLANNER_SETTINGS.selectedModelByEntity;
      let weeklyPriceOverridesByEntity =
        DEFAULT_PLANNER_SETTINGS.weeklyPriceOverridesByEntity;
      let missingDataHandlingByColumn =
        DEFAULT_PLANNER_SETTINGS.missingDataHandlingByColumn ?? {};
      let missingSalesHandlingByColumn =
        DEFAULT_PLANNER_SETTINGS.missingSalesHandlingByColumn ?? {};
      let missingPriceHandlingByColumn =
        DEFAULT_PLANNER_SETTINGS.missingPriceHandlingByColumn ?? {};
      try {
        if (r['missing_data_by_column_json']) {
          const parsed = JSON.parse(String(r['missing_data_by_column_json']));
          if (parsed && typeof parsed === 'object') {
            missingDataHandlingByColumn = parsed;
          }
        }
      } catch {
        // ignore
      }
      try {
        if (r['missing_sales_by_column_json']) {
          const parsed = JSON.parse(String(r['missing_sales_by_column_json']));
          if (parsed && typeof parsed === 'object') {
            missingSalesHandlingByColumn = parsed;
          }
        }
      } catch {
        // ignore
      }
      try {
        if (r['missing_price_by_column_json']) {
          const parsed = JSON.parse(String(r['missing_price_by_column_json']));
          if (parsed && typeof parsed === 'object') {
            missingPriceHandlingByColumn = parsed;
          }
        }
      } catch {
        // ignore
      }
      try {
        if (r['custom_models_json']) {
          const parsed = JSON.parse(String(r['custom_models_json']));
          if (Array.isArray(parsed)) customModels = parsed;
        }
      } catch {
        // ignore
      }
      try {
        if (r['selected_models_json']) {
          const parsed = JSON.parse(String(r['selected_models_json']));
          if (parsed && typeof parsed === 'object') selectedModelByEntity = parsed;
        }
      } catch {
        // ignore
      }
      try {
        if (r['weekly_overrides_json']) {
          const parsed = JSON.parse(String(r['weekly_overrides_json']));
          if (parsed && typeof parsed === 'object') {
            weeklyPriceOverridesByEntity = parsed;
          }
        }
      } catch {
        // ignore
      }
      const holdNum = Number(r['holdout_weeks']);
      const holdoutWeeks: 8 | 13 | 20 =
        holdNum === 8 || holdNum === 13 || holdNum === 20
          ? holdNum
          : DEFAULT_PLANNER_SETTINGS.holdoutWeeks;
      out.plannerSettings = {
        ...DEFAULT_PLANNER_SETTINGS,
        holdoutWeeks,
        missingDataHandling:
          (String(r['missing_data_handling'] || '') as PlannerRuntimeSettings['missingDataHandling']) ||
          DEFAULT_PLANNER_SETTINGS.missingDataHandling,
        missingDataHandlingByColumn,
        missingSalesHandlingByColumn,
        missingPriceHandlingByColumn,
        referencePriceRule:
          (String(r['reference_price_rule'] || '') as PlannerRuntimeSettings['referencePriceRule']) ||
          DEFAULT_PLANNER_SETTINGS.referencePriceRule,
        promoThresholdPct: Number.isFinite(Number(r['promo_threshold_pct'])) && Number(r['promo_threshold_pct']) > 0
          ? Number(r['promo_threshold_pct'])
          : DEFAULT_PLANNER_SETTINGS.promoThresholdPct,
        grossMarginPct: Number.isFinite(Number(r['gross_margin_pct'])) && Number(r['gross_margin_pct']) > 0
          ? Number(r['gross_margin_pct'])
          : DEFAULT_PLANNER_SETTINGS.grossMarginPct,
        futurePriceStrategy:
          (String(r['future_price_strategy'] || '') as PlannerRuntimeSettings['futurePriceStrategy']) ||
          DEFAULT_PLANNER_SETTINGS.futurePriceStrategy,
        globalPriceDeltaPct: Number.isFinite(Number(r['global_price_delta_pct']))
          ? Number(r['global_price_delta_pct'])
          : DEFAULT_PLANNER_SETTINGS.globalPriceDeltaPct,
        selectedModelByEntity,
        weeklyPriceOverridesByEntity,
        customModels,
        hiddenBuiltInModels,
      };
    }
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

  const sheetsClient = getGoogleSheetsClient();
  if (sheetsClient) {
    try {
      const resp = await sheetsClient.spreadsheets.values.get({
        spreadsheetId,
        range: 'SavedViews!A1:P100',
      });
      const rows = resp.data.values ?? [];
      if (rows.length > 1) {
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'SavedViews');
        const parsed = parseStateFromWorkbook(wb);
        if (parsed.views && parsed.views.length > 0) {
          return {
            spreadsheetId,
            syncMode: 'google_sheets_api',
            lastSyncedAt: new Date().toISOString(),
            views: parsed.views,
            filterDefinitions: parsed.filterDefinitions ?? DEFAULT_FILTER_DEFINITIONS,
            plannerSettings: DEFAULT_PLANNER_SETTINGS,
          };
        }
      }
    } catch {
      // fall through
    }
  }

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
      if (parsed.views && parsed.views.length > 0) {
        return {
          spreadsheetId,
          syncMode: 'local_xlsx_mirror',
          lastSyncedAt: new Date().toISOString(),
          views: parsed.views,
          filterDefinitions: parsed.filterDefinitions ?? DEFAULT_FILTER_DEFINITIONS,
          plannerSettings: parsed.plannerSettings ?? DEFAULT_PLANNER_SETTINGS,
        };
      }
    } catch {
      // fall through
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
  incoming: Partial<BackendStatePayload>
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

  try {
    const xlsxPath = resolveWritableXlsxPath();
    fs.mkdirSync(path.dirname(xlsxPath), { recursive: true });
    fs.writeFileSync(xlsxPath, buildWorkbookBufferFromState(nextState));
  } catch {
    // ignore read-only fs
  }

  const sheetsClient = getGoogleSheetsClient();
  if (sheetsClient) {
    try {
      const viewValues = [
        [
          'schema_version',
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
          'v5',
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
      nextState.syncMode = 'google_sheets_api';
    } catch {
      // keep mirror mode
    }
  }

  const hookUrl = process.env.GSHEETS_WEBHOOK_URL;
  if (hookUrl && /^https:\/\/script\.google\.com\/macros\/s\//.test(hookUrl)) {
    try {
      const resp = await fetch(hookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextState),
      });
      if (resp.ok) nextState.syncMode = 'apps_script_webhook';
    } catch {
      // ignore
    }
  }

  return nextState;
}
