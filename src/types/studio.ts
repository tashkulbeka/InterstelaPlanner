export type ForecastMethodId =
  | 'arimax'
  | 'ensemble'
  | 'holt_winters'
  | 'trend'
  | 'theta'
  | 'ses'
  | 'wma'
  | 'seasonal'
  | 'linear'
  | 'naive';

export type MissingDataHandling =
  | 'interpolate'
  | 'moving_average'
  | 'locf'
  | 'median'
  | 'zero'
  | 'drop_rows';

export type ReferencePriceRule =
  | 'rolling_75th_13w'
  | 'rolling_median_13w'
  | 'full_history_median';

export type FuturePriceStrategy =
  | 'last_regular'
  | 'last_observed'
  | 'seasonal_prior_year'
  | 'custom_adjustment';

export type HeaderRole =
  | 'time'
  | 'entity'
  | 'dimension'
  | 'metric_volume'
  | 'metric_price'
  | 'metric_other'
  | 'ignore';

export type FilterControlType = 'multi_checkbox' | 'slider_and_calendar';

export interface ExtractedHeaderInfo {
  key: string;
  originalName: string;
  detectedType: 'date' | 'number' | 'string';
  nonNullCount: number;
  emptyCount: number;
  totalRows: number;
  uniqueCount: number;
  sampleValues: string[];
  suggestedRole: HeaderRole;
}

export interface FilterDefinition {
  id: string;
  datasetId: string;
  fieldKey: string;
  label: string;
  sourceHeaders: string[]; // headers connected via the visual drag-wire mapper
  role: HeaderRole | 'model';
  controlType: FilterControlType;
  enabled: boolean;
  options: string[];
  updatedAt: string;
}

export interface EmptyCellMapRow {
  rowLabel: string; // e.g., column/series name (North 1..South 5)
  cells: {
    colLabel: string; // e.g., week date or row index
    isEmpty: boolean;
  }[];
  emptyCount: number;
}

export interface WeeklyObservation {
  week: string;
  weekIndex: number;
  weekOfYear: number;
  isHistorical: boolean;
  rawSales: number | null;
  rawPrice: number | null;
  cleanSales: number;
  imputedPrice: number;
  wasEmptyCell: boolean;
  regularPrice: number;
  discountPct: number;
  isPromo: boolean;
  seasonEvent: 'Regular Week' | 'Black Friday' | 'Pre-Christmas' | 'Easter';
}

export interface CanonicalEntity {
  id: string;
  label: string;
  region: string;
  product: string;
  demandClass: 'Steady' | 'Promotional' | 'Volatile' | 'Shift';
  attributes: Record<string, string>;
  activeWeeks: number;
  emptyCellsCount: number;
  cv: number;
}

export interface CanonicalDataset {
  id: string;
  name: string;
  sourceType: 'dual_matrix_xlsx' | 'relational_table' | 'wide_single_sheet';
  createdAt: string;
  historicalWeeks: string[];
  futureTemplateWeeks: string[];
  extended52Weeks: string[];
  entities: CanonicalEntity[];
  observationsByEntity: Record<string, WeeklyObservation[]>;
  extractedHeaders: ExtractedHeaderInfo[];
  emptyCellGrid: EmptyCellMapRow[];
  totalEmptyCells: number;
  remainingEmptyCellsAfterClean: number;
  filterDefinitions: FilterDefinition[];
}

export interface ModelEvaluation {
  methodId: ForecastMethodId;
  methodName: string;
  shortLabel: string;
  color: string;
  mape: number;
  accuracyPct: number;
  mae: number;
  rmse: number;
  biasMpe: number;
  biasDirection: 'Over-forecasts' | 'Under-forecasts' | 'Balanced';
  fittedHistorical: (number | null)[];
  forecast52: number[];
  ciLow52: number[];
  ciHigh52: number[];
  parameterSummary: string;
}

export interface EntityForecastBundle {
  entityId: string;
  holdoutWeeks: number;
  recommendedMethodId: ForecastMethodId;
  assumedFuturePrices52: number[];
  models: Record<ForecastMethodId, ModelEvaluation>;
}

export type VizType =
  | 'line'
  | 'bar'
  | 'area'
  | 'histogram'
  | 'pie'
  | 'scatter'
  | 'kpi'
  | 'forecast_table'
  | 'data_table';

export type XAxisField =
  | 'week'
  | 'product'
  | 'region'
  | 'entity'
  | 'seasonEvent'
  | 'promoStatus'
  | 'price';

export type YMetricField =
  | 'units'
  | 'price'
  | 'revenue'
  | 'discountPct'
  | 'rowCount';

export type AggregationMethod =
  | 'sum'
  | 'avg'
  | 'count'
  | 'min'
  | 'max'
  | 'median';

export type GridSpan = 3 | 4 | 6 | 8 | 9 | 12;

export interface WidgetConfig {
  id: string;
  title: string;
  vizType: VizType;
  span: GridSpan;
  height: 260 | 320 | 400;
  xAxis: XAxisField;
  yMetric: YMetricField;
  aggregation: AggregationMethod;
  includeForecast: boolean;
  showConfidence: boolean;
  showBaseline: boolean;
  histogramBins?: number;
  scopedEntities?: string[]; // optional per-widget entity subset
}

export interface SavedView {
  id: string;
  name: string;
  category: string;
  datasetId: string;
  attachedFilterKeys: string[]; // includes 'date_range', 'forecast_models', plus filter fieldKeys
  filterSelections: Record<string, string[]>;
  selectedModels: ForecastMethodId[];
  horizonWeeks: number; // 1..52
  lookbackWeeks: number; // 1..52
  useFullHistory: boolean;
  dateFrom: string;
  dateTo: string;
  futureDateTo: string;
  widgets: WidgetConfig[];
  updatedAt: string;
}

export interface PlannerRuntimeSettings {
  holdoutWeeks: 8 | 13 | 20;
  missingDataHandling: MissingDataHandling;
  referencePriceRule: ReferencePriceRule;
  promoThresholdPct: number;
  grossMarginPct: number;
  futurePriceStrategy: FuturePriceStrategy;
  globalPriceDeltaPct: number;
  selectedModelByEntity: Record<string, ForecastMethodId>;
  weeklyPriceOverridesByEntity: Record<string, Record<number, number>>;
}

export interface BackendStatePayload {
  spreadsheetId: string;
  syncMode: 'google_sheets_api' | 'apps_script_webhook' | 'local_xlsx_mirror';
  lastSyncedAt: string;
  views: SavedView[];
  filterDefinitions: FilterDefinition[];
  plannerSettings: PlannerRuntimeSettings;
}
