export type BuiltInForecastMethodId =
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

export type ForecastMethodId = BuiltInForecastMethodId | string;

export interface CustomForecastModelDef {
  id: string;
  name: string;
  shortLabel: string;
  color: string;
  formula: string;
  description?: string;
  createdAt: string;
}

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
  sourceHeaders: string[];
  role: HeaderRole | 'model';
  controlType: FilterControlType;
  enabled: boolean;
  options: string[];
  updatedAt: string;
}

export interface EmptyCellMapRow {
  rowLabel: string;
  cells: {
    colLabel: string;
    isEmpty: boolean;
  }[];
  emptyCount: number;
  emptySalesCount?: number;
  emptyPriceCount?: number;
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
  holdoutWeeksList: string[];
  holdoutActuals: number[];
  holdoutPredicted: number[];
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

export interface PromoWeekRow {
  entityId: string;
  region: string;
  product: string;
  week: string;
  actualPrice: number;
  referencePrice: number;
  discountPct: number;
  seasonEvent: string;
  actualUnits: number;
  regularBaselineUnits: number;
  extraUnits: number;
  actualUpliftPct: number;
  breakevenRevUpliftPct: number;
  breakevenMarginUpliftPct: number | null;
  netRevenueDelta: number;
  netMarginDelta: number;
  justifiesRevenue: boolean;
  justifiesMargin: boolean;
}

export interface ExpectationPoint {
  week: string;
  actualUnits: number;
  expectedUnits: number;
  regularBaselineUnits: number;
  deviationPct: number;
  zScore: number;
  z: number;
  isAnomaly: boolean;
  driver: 'Price Cut + Holiday' | 'Price Cut' | 'Holiday Peak' | 'Unexplained Shift' | 'Normal';
}

export interface EntityPromoEvaluation {
  entityId: string;
  region: string;
  product: string;
  priceElasticity: number;
  upliftPer10PctCut: number;
  rSquared: number;
  r2: number;
  alignedPct: number;
  anomalyWeeksCount: number;
  activeEvalWeeksCount: number;
  promoWeeksCount: number;
  justifiedRevCount: number;
  justifiedMarginCount: number;
  totalExtraUnits: number;
  netRevenueImpact: number;
  netMarginImpact: number;
  expectationTimeline: Record<string, ExpectationPoint>;
  promoEvents: PromoWeekRow[];
}

export type VizType =
  | 'line'
  | 'price_vs_demand'
  | 'sales_snapshot'
  | 'residual_heatmap'
  | 'bar'
  | 'area'
  | 'histogram'
  | 'pie'
  | 'scatter'
  | 'demand_expectation'
  | 'promo_payback'
  | 'promo_payback_summary'
  | 'holdout_backtest'
  | 'kpi'
  | 'forecast_table'
  | 'promo_table'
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

export type GridSpan = number; // 2..12 columns on the magnetic dot grid

export interface WidgetConfig {
  id: string;
  title: string;
  vizType: VizType;
  span: number; // 2..12 columns
  height: number; // pixel height (snapped to 40px dot-grid rows: e.g. 160..680)
  gridX?: number; // 0..11 column start on magnetic 2D canvas
  gridY?: number; // 0..N row start (each row = 40px = 2 dots)
  gridW?: number; // 2..12 column width
  gridH?: number; // 3..18 row height (40px per row)
  xAxis: XAxisField;
  yMetric: YMetricField;
  aggregation: AggregationMethod;
  includeForecast: boolean;
  showConfidence: boolean;
  showBaseline: boolean;
  histogramBins?: number;
  scopedEntities?: string[];
}

export interface SavedView {
  id: string;
  name: string;
  category: string;
  datasetId: string;
  attachedFilterKeys: string[];
  filterSelections: Record<string, string[]>;
  selectedModels: ForecastMethodId[];
  horizonWeeks: number;
  lookbackWeeks: number;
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
  missingDataHandlingByColumn?: Record<string, MissingDataHandling>;
  missingSalesHandlingByColumn?: Record<string, MissingDataHandling>;
  missingPriceHandlingByColumn?: Record<string, MissingDataHandling>;
  referencePriceRule: ReferencePriceRule;
  promoThresholdPct: number;
  grossMarginPct: number;
  futurePriceStrategy: FuturePriceStrategy;
  globalPriceDeltaPct: number;
  selectedModelByEntity: Record<string, ForecastMethodId>;
  weeklyPriceOverridesByEntity: Record<string, Record<number, number>>;
  customModels?: CustomForecastModelDef[];
  hiddenBuiltInModels?: BuiltInForecastMethodId[];
}

export interface BackendStatePayload {
  spreadsheetId: string;
  syncMode: 'google_sheets_api' | 'apps_script_webhook' | 'local_xlsx_mirror';
  lastSyncedAt: string;
  views: SavedView[];
  filterDefinitions: FilterDefinition[];
  plannerSettings: PlannerRuntimeSettings;
}
