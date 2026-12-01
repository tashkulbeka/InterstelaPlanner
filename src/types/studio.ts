export type ForecastMethodId = 'arimax' | 'trend' | 'ses' | 'seasonal' | 'naive';

export type ImputationMethod = 'linear' | 'locf' | 'median';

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
  uniqueCount: number;
  sampleValues: string[];
  suggestedRole: HeaderRole;
}

export interface FilterDefinition {
  id: string;
  datasetId: string;
  fieldKey: string;
  label: string;
  role: HeaderRole | 'model';
  controlType: FilterControlType;
  enabled: boolean;
  options: string[];
  updatedAt: string;
}

export interface WeeklyObservation {
  week: string;
  weekIndex: number;
  weekOfYear: number;
  isHistorical: boolean;
  rawSales: number | null;
  rawPrice: number | null;
  imputedPrice: number | null;
  isPriceImputed: boolean;
  regularPrice: number;
  discountPct: number;
  isPromo: boolean;
  seasonEvent: 'Regular Week' | 'Black Friday' | 'Pre-Christmas' | 'Easter';
  extraMetrics?: Record<string, number | string | null>;
}

export interface CanonicalEntity {
  id: string;
  label: string;
  region: string;
  product: string;
  demandClass: 'Steady' | 'Promotional' | 'Volatile' | 'Regime Shift';
  attributes: Record<string, string>;
  activeWeeks: number;
  missingPrices: number;
  zeroSalesWeeks: number;
  cv: number;
  hasRegimeShift: boolean;
  regimeShiftWeek: string | null;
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
  holdoutPredictions: { week: string; actual: number; predicted: number }[];
  parameterSummary: string;
}

export interface EntityForecastBundle {
  entityId: string;
  holdoutWeeks: number;
  recommendedMethodId: ForecastMethodId;
  assumedFuturePrices52: number[];
  models: Record<ForecastMethodId, ModelEvaluation>;
}

export interface PromoWeekAuditRow {
  entityId: string;
  region: string;
  product: string;
  week: string;
  actualPrice: number;
  referencePrice: number;
  discountPct: number;
  seasonEvent: string;
  actualUnits: number;
  baselineUnits: number;
  extraUnits: number;
  actualUpliftPct: number;
  breakevenRevUpliftPct: number;
  breakevenMarginUpliftPct: number | null;
  netRevenueDelta: number;
  netMarginDelta: number;
  paysOffRevenue: boolean;
  paysOffMargin: boolean;
}

export interface EntityPromoSummary {
  entityId: string;
  region: string;
  product: string;
  elasticityBeta: number;
  upliftPer10PctCut: number;
  rSquared: number;
  promoWeeksCount: number;
  profitableRevCount: number;
  netRevenueImpact: number;
  netMarginImpact: number;
  baselineByWeek: Record<string, number>;
  events: PromoWeekAuditRow[];
  scatterPoints: { logPriceRatio: number; logUnitRatio: number; week: string; discountPct: number }[];
}

export interface ExceptionRecord {
  entityId: string;
  region: string;
  product: string;
  week: string;
  type: 'Missing Price' | 'Pre-Launch Zero' | 'Interior Zero Gap' | 'Demand Spike' | 'Regime Shift';
  detail: string;
  handling: string;
}

export type WidgetType =
  | 'kpi_strip'
  | 'demand_chart'
  | 'price_chart'
  | 'promo_uplift_chart'
  | 'elasticity_scatter'
  | 'price_simulator_table'
  | 'model_table'
  | 'consensus_table'
  | 'promo_audit_table'
  | 'quality_table';

export type ChartStyleType = 'line' | 'area' | 'bar' | 'composed' | 'scatter';

export interface WidgetConfig {
  id: string;
  type: WidgetType;
  title: string;
  span: 4 | 5 | 6 | 7 | 8 | 12;
  height?: 260 | 340 | 420;
  chartStyle?: ChartStyleType;
  aggregation?: 'sum' | 'mean' | 'by_entity' | 'by_region';
  showActuals?: boolean;
  showBaseline?: boolean;
  showForecasts?: boolean;
  showConfidence?: boolean;
  showPromoBands?: boolean;
  showPriceOverlay?: boolean;
  showImputedDots?: boolean;
  visibleColumns?: string[];
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}

export interface SavedView {
  id: string;
  name: string;
  category: string;
  datasetId: string;
  attachedFilterKeys: string[];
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
  imputationMethod: ImputationMethod;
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
