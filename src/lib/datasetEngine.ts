import * as XLSX from 'xlsx';
import {
  DEFAULT_FILTER_DEFINITIONS,
  DEFAULT_PRICES_CSV,
  DEFAULT_SALES_CSV,
} from '@/data/hafenHomeDefault';
import type {
  CanonicalDataset,
  CanonicalEntity,
  ExceptionRecord,
  ExtractedHeaderInfo,
  FilterDefinition,
  HeaderRole,
  ImputationMethod,
  ReferencePriceRule,
  WeeklyObservation,
} from '@/types/studio';

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * Math.min(1, Math.max(0, q));
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

export function normalizeIsoDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number' && raw > 25000 && raw < 80000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed) {
      const y = String(parsed.y).padStart(4, '0');
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const dmy = str.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const ts = Date.parse(str);
  if (!Number.isNaN(ts)) {
    return new Date(ts).toISOString().slice(0, 10);
  }
  return null;
}

export function getIsoWeek(dateStr: string): number {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return 1;
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.min(
    52,
    Math.max(1, Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7))
  );
}

export function addWeeksIso(dateStr: string, weeksToAdd: number): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  d.setUTCDate(d.getUTCDate() + weeksToAdd * 7);
  return d.toISOString().slice(0, 10);
}

export function getSeasonEvent(
  dateStr: string
): 'Regular Week' | 'Black Friday' | 'Pre-Christmas' | 'Easter' {
  const w = getIsoWeek(dateStr);
  const month = Number(dateStr.slice(5, 7));
  if (w === 47 || w === 48) return 'Black Friday';
  if (w >= 49 && w <= 51) return 'Pre-Christmas';
  if ((month === 3 || month === 4) && (w === 13 || w === 14 || w === 15)) {
    return 'Easter';
  }
  return 'Regular Week';
}

function splitEntityName(rawId: string): { region: string; product: string } {
  const trimmed = rawId.trim();
  const match = trimmed.match(/^(North|South|East|West|Central|[A-Za-z]+)\s+(.+)$/i);
  if (match) {
    const reg = match[1];
    const prodRaw = match[2].trim();
    const prod = /^\d+$/.test(prodRaw) ? `Product ${prodRaw}` : prodRaw;
    return { region: reg, product: prod };
  }
  return { region: 'All Regions', product: trimmed };
}

function parseCsvText(csv: string): Record<string, string>[] {
  const wb = XLSX.read(csv, { type: 'string', raw: true });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json<Record<string, string>>(sheet, { defval: '' });
}

export function imputePrices(
  rawPrices: (number | null)[],
  rawSales: (number | null)[],
  method: ImputationMethod
): { imputed: (number | null)[]; flags: boolean[] } {
  const n = rawPrices.length;
  const imputed = [...rawPrices];
  const flags = new Array<boolean>(n).fill(false);

  let firstActive = rawSales.findIndex((s, i) => (s ?? 0) > 0 || rawPrices[i] !== null);
  if (firstActive < 0) firstActive = 0;

  const validVals = rawPrices
    .slice(firstActive)
    .filter((p): p is number => p !== null && Number.isFinite(p) && p > 0);
  const medVal = median(validVals) || 25;

  for (let i = firstActive; i < n; i++) {
    if (imputed[i] !== null && (imputed[i] ?? 0) > 0) continue;
    flags[i] = true;

    if (method === 'median') {
      imputed[i] = medVal;
      continue;
    }

    let prevIdx = -1;
    for (let j = i - 1; j >= firstActive; j--) {
      if (rawPrices[j] !== null && (rawPrices[j] ?? 0) > 0) {
        prevIdx = j;
        break;
      }
    }

    let nextIdx = -1;
    for (let j = i + 1; j < n; j++) {
      if (rawPrices[j] !== null && (rawPrices[j] ?? 0) > 0) {
        nextIdx = j;
        break;
      }
    }

    if (method === 'locf') {
      if (prevIdx >= 0) imputed[i] = rawPrices[prevIdx];
      else if (nextIdx >= 0) imputed[i] = rawPrices[nextIdx];
      else imputed[i] = medVal;
    } else {
      if (prevIdx >= 0 && nextIdx >= 0) {
        const p0 = rawPrices[prevIdx]!;
        const p1 = rawPrices[nextIdx]!;
        const ratio = (i - prevIdx) / (nextIdx - prevIdx);
        imputed[i] = p0 + ratio * (p1 - p0);
      } else if (prevIdx >= 0) {
        imputed[i] = rawPrices[prevIdx];
      } else if (nextIdx >= 0) {
        imputed[i] = rawPrices[nextIdx];
      } else {
        imputed[i] = medVal;
      }
    }
  }

  return { imputed, flags };
}

export function computeReferencePrices(
  prices: (number | null)[],
  rule: ReferencePriceRule
): number[] {
  const valid = prices.filter((p): p is number => p !== null && p > 0);
  const fallback = median(valid) || 25;

  if (rule === 'full_history_median') {
    const qVal = median(valid) || fallback;
    return prices.map(() => qVal);
  }

  return prices.map((_, idx) => {
    const start = Math.max(0, idx - 6);
    const end = Math.min(prices.length, idx + 7);
    const windowVals = prices
      .slice(start, end)
      .filter((p): p is number => p !== null && p > 0);
    if (windowVals.length === 0) return fallback;
    return rule === 'rolling_75th_13w'
      ? quantile(windowVals, 0.75)
      : median(windowVals);
  });
}

function enrichEntityAndObservations(
  entityId: string,
  region: string,
  product: string,
  customAttrs: Record<string, string>,
  histWeeks: string[],
  rawSalesArr: (number | null)[],
  rawPriceArr: (number | null)[],
  imputationMethod: ImputationMethod,
  refRule: ReferencePriceRule,
  promoThresholdPct: number
): { entity: CanonicalEntity; observations: WeeklyObservation[] } {
  const { imputed, flags } = imputePrices(rawPriceArr, rawSalesArr, imputationMethod);
  const refPrices = computeReferencePrices(imputed, refRule);

  let firstActive = rawSalesArr.findIndex((s, i) => (s ?? 0) > 0 || rawPriceArr[i] !== null);
  if (firstActive < 0) firstActive = 0;

  const activeSales: number[] = [];
  let missingPrices = 0;
  let zeroSalesWeeks = 0;
  let promoUnitSum = 0;
  let totalUnitSum = 0;

  const observations: WeeklyObservation[] = histWeeks.map((wk, idx) => {
    const s = rawSalesArr[idx];
    const p = rawPriceArr[idx];
    const imp = imputed[idx];
    const regP = refPrices[idx] || imp || 25;
    const discPct = imp && regP > 0 ? Math.max(0, ((regP - imp) / regP) * 100) : 0;
    const isPromo = (s ?? 0) > 0 && discPct >= promoThresholdPct;

    if (idx >= firstActive) {
      if ((s ?? 0) === 0) zeroSalesWeeks++;
      if ((s ?? 0) > 0 && (p === null || p <= 0)) missingPrices++;
      if (s !== null && s >= 0) {
        activeSales.push(s);
        totalUnitSum += s;
        if (isPromo) promoUnitSum += s;
      }
    }

    return {
      week: wk,
      weekIndex: idx,
      weekOfYear: getIsoWeek(wk),
      isHistorical: true,
      rawSales: s,
      rawPrice: p,
      imputedPrice: imp,
      isPriceImputed: idx >= firstActive && (s ?? 0) > 0 && flags[idx],
      regularPrice: regP,
      discountPct: discPct,
      isPromo,
      seasonEvent: getSeasonEvent(wk),
    };
  });

  const meanSales =
    activeSales.length > 0
      ? activeSales.reduce((a, b) => a + b, 0) / activeSales.length
      : 0;
  const variance =
    activeSales.length > 1
      ? activeSales.reduce((a, b) => a + Math.pow(b - meanSales, 2), 0) /
        (activeSales.length - 1)
      : 0;
  const cv = meanSales > 0 ? Math.sqrt(variance) / meanSales : 0;

  // Detect structural regime shift (comparing trailing 16 weeks vs preceding active weeks)
  let hasRegimeShift = false;
  let regimeShiftWeek: string | null = null;
  if (activeSales.length >= 28) {
    const split = activeSales.length - 16;
    const medBefore = median(activeSales.slice(0, split));
    const medAfter = median(activeSales.slice(split));
    if (medBefore > 0 && (medAfter / medBefore >= 3.2 || medBefore / Math.max(1, medAfter) >= 3.2)) {
      hasRegimeShift = true;
      regimeShiftWeek = histWeeks[firstActive + split] ?? null;
    }
  }

  const promoShare = totalUnitSum > 0 ? promoUnitSum / totalUnitSum : 0;
  let demandClass: CanonicalEntity['demandClass'] = 'Steady';
  if (hasRegimeShift) demandClass = 'Regime Shift';
  else if (promoShare >= 0.35) demandClass = 'Promotional';
  else if (cv >= 0.65) demandClass = 'Volatile';

  const entity: CanonicalEntity = {
    id: entityId,
    label: entityId,
    region,
    product,
    demandClass,
    attributes: {
      region,
      product,
      entity: entityId,
      demandClass,
      ...customAttrs,
    },
    activeWeeks: histWeeks.length - firstActive,
    missingPrices,
    zeroSalesWeeks: histWeeks.slice(0, firstActive).length + zeroSalesWeeks,
    cv,
    hasRegimeShift,
    regimeShiftWeek,
  };

  return { entity, observations };
}

export function buildDualMatrixDataset(
  salesRows: Record<string, unknown>[],
  pricesRows: Record<string, unknown>[],
  datasetId = 'hafen-home-default',
  datasetName = 'Hafen & Home — Weekly Sales & Prices',
  imputationMethod: ImputationMethod = 'linear',
  refRule: ReferencePriceRule = 'rolling_75th_13w',
  promoThresholdPct = 15,
  existingFilters?: FilterDefinition[]
): CanonicalDataset {
  const salesHeaders = Object.keys(salesRows[0] ?? {});
  const weekCol =
    salesHeaders.find((h) => /week|date|period|time/i.test(h)) ?? salesHeaders[0] ?? 'Week';
  const entityCols = salesHeaders.filter((h) => h !== weekCol && h.trim() !== '');

  const priceMapByWeek: Record<string, Record<string, number | null>> = {};
  for (const r of pricesRows) {
    const wk = normalizeIsoDate(r[weekCol] ?? Object.values(r)[0]);
    if (!wk) continue;
    priceMapByWeek[wk] = {};
    for (const col of entityCols) {
      const raw = r[col];
      const num = raw === '' || raw === null || raw === undefined ? NaN : Number(raw);
      priceMapByWeek[wk][col] = Number.isFinite(num) && num > 0 ? num : null;
    }
  }

  const histWeeks: string[] = [];
  const futureWeeks: string[] = [];
  const salesByEntity: Record<string, (number | null)[]> = {};
  const pricesByEntity: Record<string, (number | null)[]> = {};
  entityCols.forEach((c) => {
    salesByEntity[c] = [];
    pricesByEntity[c] = [];
  });

  for (const r of salesRows) {
    const wk = normalizeIsoDate(r[weekCol] ?? Object.values(r)[0]);
    if (!wk) continue;
    const vals = entityCols.map((c) => {
      const raw = r[c];
      const num = raw === '' || raw === null || raw === undefined ? NaN : Number(raw);
      return Number.isFinite(num) ? num : null;
    });
    const anyNonNull = vals.some((v) => v !== null);
    if (anyNonNull) {
      histWeeks.push(wk);
      entityCols.forEach((c, idx) => {
        salesByEntity[c].push(vals[idx]);
        pricesByEntity[c].push(priceMapByWeek[wk]?.[c] ?? null);
      });
    } else {
      futureWeeks.push(wk);
    }
  }

  const lastHistWeek = histWeeks[histWeeks.length - 1] ?? '2022-04-04';
  const extended52Weeks = Array.from({ length: 52 }, (_, i) =>
    futureWeeks[i] ?? addWeeksIso(lastHistWeek, i + 1)
  );
  const futureTemplateWeeks =
    futureWeeks.length > 0 ? futureWeeks : extended52Weeks.slice(0, 13);

  const entities: CanonicalEntity[] = [];
  const observationsByEntity: Record<string, WeeklyObservation[]> = {};

  for (const col of entityCols) {
    const { region, product } = splitEntityName(col);
    const { entity, observations } = enrichEntityAndObservations(
      col,
      region,
      product,
      {},
      histWeeks,
      salesByEntity[col],
      pricesByEntity[col],
      imputationMethod,
      refRule,
      promoThresholdPct
    );
    entities.push(entity);
    observationsByEntity[col] = observations;
  }

  const extractedHeaders: ExtractedHeaderInfo[] = [
    {
      key: weekCol,
      originalName: weekCol,
      detectedType: 'date',
      nonNullCount: histWeeks.length + futureWeeks.length,
      uniqueCount: histWeeks.length + futureWeeks.length,
      sampleValues: histWeeks.slice(0, 3),
      suggestedRole: 'time',
    },
    ...entityCols.map((col) => ({
      key: col,
      originalName: col,
      detectedType: 'number' as const,
      nonNullCount: salesByEntity[col].filter((v) => v !== null).length,
      uniqueCount: new Set(salesByEntity[col].filter((v) => v !== null)).size,
      sampleValues: salesByEntity[col]
        .filter((v): v is number => v !== null)
        .slice(0, 3)
        .map((v) => String(Math.round(v))),
      suggestedRole: 'entity' as HeaderRole,
    })),
  ];

  const regions = Array.from(new Set(entities.map((e) => e.region)));
  const products = Array.from(new Set(entities.map((e) => e.product)));

  const defaultFilters: FilterDefinition[] =
    existingFilters && existingFilters.length > 0
      ? existingFilters
      : DEFAULT_FILTER_DEFINITIONS.map((f) => {
          if (f.fieldKey === 'region') return { ...f, datasetId, options: regions };
          if (f.fieldKey === 'product') return { ...f, datasetId, options: products };
          if (f.fieldKey === 'entity')
            return { ...f, datasetId, options: entities.map((e) => e.id) };
          return { ...f, datasetId };
        });

  return {
    id: datasetId,
    name: datasetName,
    sourceType: 'dual_matrix_xlsx',
    createdAt: new Date().toISOString(),
    historicalWeeks: histWeeks,
    futureTemplateWeeks,
    extended52Weeks,
    entities,
    observationsByEntity,
    extractedHeaders,
    filterDefinitions: defaultFilters,
  };
}

export function buildDefaultDataset(
  imputationMethod: ImputationMethod = 'linear',
  refRule: ReferencePriceRule = 'rolling_75th_13w',
  promoThresholdPct = 15,
  existingFilters?: FilterDefinition[]
): CanonicalDataset {
  const salesRows = parseCsvText(DEFAULT_SALES_CSV);
  const pricesRows = parseCsvText(DEFAULT_PRICES_CSV);
  return buildDualMatrixDataset(
    salesRows,
    pricesRows,
    'hafen-home-default',
    'Hafen & Home — Weekly Sales & Prices',
    imputationMethod,
    refRule,
    promoThresholdPct,
    existingFilters
  );
}

/**
 * Inspects ANY uploaded workbook/CSV buffer in Admin Dashboard and extracts headers + preview rows.
 */
export interface RawUploadedSheetBundle {
  fileName: string;
  sheetNames: string[];
  sheets: Record<string, Record<string, unknown>[]>;
  isDualMatrixCandidate: boolean;
  extractedHeaders: ExtractedHeaderInfo[];
}

export function inspectUploadedBuffer(
  buffer: ArrayBuffer,
  fileName: string
): RawUploadedSheetBundle {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
  const sheets: Record<string, Record<string, unknown>[]> = {};
  for (const name of wb.SheetNames) {
    sheets[name] = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[name], {
      defval: '',
    });
  }

  const hasSalesAndPrices =
    wb.SheetNames.length >= 2 &&
    (wb.SheetNames.some((s) => /sale|unit|vol|qty/i.test(s)) ||
      wb.SheetNames.some((s) => /price|eur|usd/i.test(s)));

  const primaryRows = sheets[wb.SheetNames[0]] ?? [];
  const rawCols = Object.keys(primaryRows[0] ?? {}).filter((k) => k.trim() !== '');

  const extractedHeaders: ExtractedHeaderInfo[] = rawCols.map((col) => {
    const vals = primaryRows
      .map((r) => r[col])
      .filter((v) => v !== '' && v !== null && v !== undefined);
    const strVals = vals.map((v) => String(v).trim());
    const dateHits = vals.slice(0, 20).filter((v) => normalizeIsoDate(v) !== null).length;
    const numHits = vals
      .slice(0, 20)
      .filter((v) => typeof v === 'number' || (!Number.isNaN(Number(v)) && String(v).trim() !== '')).length;
    const checkLen = Math.max(1, Math.min(20, vals.length));

    let detectedType: ExtractedHeaderInfo['detectedType'] = 'string';
    if (dateHits / checkLen >= 0.7 && /date|week|day|month|period|time/i.test(col)) {
      detectedType = 'date';
    } else if (numHits / checkLen >= 0.75) {
      detectedType = 'number';
    } else if (dateHits / checkLen >= 0.85) {
      detectedType = 'date';
    }

    let suggestedRole: HeaderRole = 'dimension';
    if (detectedType === 'date') suggestedRole = 'time';
    else if (/sku|entity|item|series|product_id/i.test(col)) suggestedRole = 'entity';
    else if (/sale|unit|qty|volume|demand|revenue/i.test(col) && detectedType === 'number')
      suggestedRole = 'metric_volume';
    else if (/price|cost|rate|eur|usd/i.test(col) && detectedType === 'number')
      suggestedRole = 'metric_price';
    else if (hasSalesAndPrices && detectedType === 'number') suggestedRole = 'entity';
    else if (detectedType === 'number') suggestedRole = 'metric_other';
    else suggestedRole = 'dimension';

    return {
      key: col,
      originalName: col,
      detectedType,
      nonNullCount: vals.length,
      uniqueCount: new Set(strVals).size,
      sampleValues: Array.from(new Set(strVals)).slice(0, 4),
      suggestedRole,
    };
  });

  return {
    fileName,
    sheetNames: wb.SheetNames,
    sheets,
    isDualMatrixCandidate: hasSalesAndPrices,
    extractedHeaders,
  };
}

export interface AdminColumnMapping {
  key: string;
  label: string;
  role: HeaderRole;
  enableAsFilter: boolean;
}

/**
 * Converts ANY Admin-mapped uploaded dataset (either Wide Matrix OR Flat Relational Table)
 * into a CanonicalDataset with dynamic multi-checkbox FilterDefinitions!
 */
export function buildCanonicalFromAdminUpload(
  bundle: RawUploadedSheetBundle,
  datasetName: string,
  mappings: AdminColumnMapping[],
  imputationMethod: ImputationMethod = 'linear',
  refRule: ReferencePriceRule = 'rolling_75th_13w',
  promoThresholdPct = 15
): CanonicalDataset {
  const datasetId = `ds-${Date.now().toString(36)}`;

  // Mode A: Dual-sheet matrix (Sales sheet + Prices sheet) or Wide Single Sheet where multiple columns are mapped as `entity`
  const entityMappedCols = mappings.filter((m) => m.role === 'entity');
  const timeCol = mappings.find((m) => m.role === 'time')?.key ?? bundle.extractedHeaders[0]?.key;

  if (bundle.isDualMatrixCandidate && entityMappedCols.length >= 2) {
    const salesSheetName =
      bundle.sheetNames.find((s) => /sale|unit|vol|qty/i.test(s)) ?? bundle.sheetNames[0];
    const priceSheetName =
      bundle.sheetNames.find((s) => /price|eur|usd/i.test(s) && s !== salesSheetName) ??
      bundle.sheetNames[1];
    const ds = buildDualMatrixDataset(
      bundle.sheets[salesSheetName] ?? [],
      bundle.sheets[priceSheetName] ?? [],
      datasetId,
      datasetName,
      imputationMethod,
      refRule,
      promoThresholdPct
    );
    return ds;
  }

  if (entityMappedCols.length >= 2) {
    const rows = bundle.sheets[bundle.sheetNames[0]] ?? [];
    // Wide single-sheet volume matrix (synthesize flat €25 reference price if no price sheet)
    const fakePrices = rows.map((r) => {
      const out: Record<string, unknown> = { [timeCol]: r[timeCol] };
      entityMappedCols.forEach((m) => {
        out[m.key] = 25;
      });
      return out;
    });
    return buildDualMatrixDataset(
      rows,
      fakePrices,
      datasetId,
      datasetName,
      imputationMethod,
      refRule,
      promoThresholdPct
    );
  }

  // Mode B: Relational / Flat Table (Date col + Dimension/Entity cols + Volume col + optional Price col)
  const rows = bundle.sheets[bundle.sheetNames[0]] ?? [];
  const volumeCol =
    mappings.find((m) => m.role === 'metric_volume')?.key ??
    mappings.find((m) => m.role === 'metric_other')?.key;
  const priceCol = mappings.find((m) => m.role === 'metric_price')?.key;
  const entityCol = mappings.find((m) => m.role === 'entity')?.key;
  const dimensionMappings = mappings.filter(
    (m) => m.role === 'dimension' || (m.enableAsFilter && m.role !== 'time')
  );

  // Collect sorted unique dates
  const weekSet = new Set<string>();
  rows.forEach((r) => {
    const d = timeCol ? normalizeIsoDate(r[timeCol]) : null;
    if (d) weekSet.add(d);
  });
  const sortedWeeks =
    weekSet.size > 0
      ? Array.from(weekSet).sort()
      : Array.from({ length: Math.min(rows.length, 52) }, (_, i) =>
          addWeeksIso('2022-01-03', i)
        );

  const weekIndexMap = new Map<string, number>();
  sortedWeeks.forEach((w, idx) => weekIndexMap.set(w, idx));

  // Group rows into canonical entities
  interface GroupAcc {
    id: string;
    region: string;
    product: string;
    attrs: Record<string, string>;
    salesSum: (number | null)[];
    priceWeighted: number[];
    priceWeight: number[];
  }

  const groups = new Map<string, GroupAcc>();
  const regMapping = dimensionMappings.find((d) => /region|loc|country|market|zone|store/i.test(d.key));
  const prodMapping = dimensionMappings.find(
    (d) => d.key !== regMapping?.key && /prod|cat|item|brand|group|dept/i.test(d.key)
  );

  rows.forEach((r, rowIdx) => {
    const wk =
      (timeCol ? normalizeIsoDate(r[timeCol]) : null) ??
      sortedWeeks[rowIdx % sortedWeeks.length];
    const wIdx = weekIndexMap.get(wk);
    if (wIdx === undefined) return;

    const entVal = entityCol
      ? String(r[entityCol] || 'All').trim()
      : dimensionMappings.length > 0
      ? dimensionMappings
          .slice(0, 2)
          .map((m) => String(r[m.key] || 'Unspecified').trim())
          .join(' · ')
      : 'Portfolio Total';

    if (!groups.has(entVal)) {
      const attrs: Record<string, string> = {};
      mappings.forEach((m) => {
        if (m.role === 'dimension' || m.role === 'entity' || m.enableAsFilter) {
          attrs[m.key] = String(r[m.key] ?? 'Unspecified').trim() || 'Unspecified';
        }
      });
      const regionVal = regMapping
        ? String(r[regMapping.key] || 'Default Region').trim()
        : 'All Regions';
      const productVal = prodMapping
        ? String(r[prodMapping.key] || entVal).trim()
        : entVal;

      groups.set(entVal, {
        id: entVal,
        region: regionVal,
        product: productVal,
        attrs,
        salesSum: new Array(sortedWeeks.length).fill(null),
        priceWeighted: new Array(sortedWeeks.length).fill(0),
        priceWeight: new Array(sortedWeeks.length).fill(0),
      });
    }

    const g = groups.get(entVal)!;
    const vRaw = volumeCol ? Number(r[volumeCol]) : 1;
    const vol = Number.isFinite(vRaw) ? vRaw : 0;
    g.salesSum[wIdx] = (g.salesSum[wIdx] ?? 0) + vol;

    if (priceCol) {
      const pRaw = Number(r[priceCol]);
      if (Number.isFinite(pRaw) && pRaw > 0) {
        const w = Math.max(1, vol);
        g.priceWeighted[wIdx] += pRaw * w;
        g.priceWeight[wIdx] += w;
      }
    }
  });

  const entities: CanonicalEntity[] = [];
  const observationsByEntity: Record<string, WeeklyObservation[]> = {};

  Array.from(groups.values())
    .slice(0, 60)
    .forEach((g) => {
      const prices: (number | null)[] = g.salesSum.map((_, idx) =>
        g.priceWeight[idx] > 0 ? g.priceWeighted[idx] / g.priceWeight[idx] : priceCol ? null : 25
      );
      const { entity, observations } = enrichEntityAndObservations(
        g.id,
        g.region,
        g.product,
        g.attrs,
        sortedWeeks,
        g.salesSum,
        prices,
        imputationMethod,
        refRule,
        promoThresholdPct
      );
      entities.push(entity);
      observationsByEntity[g.id] = observations;
    });

  const lastWk = sortedWeeks[sortedWeeks.length - 1] ?? '2022-04-04';
  const extended52Weeks = Array.from({ length: 52 }, (_, i) => addWeeksIso(lastWk, i + 1));

  // Build custom multi-checkbox filter definitions directly from Admin's enabled headers!
  const customFilterDefs: FilterDefinition[] = [];
  mappings
    .filter((m) => m.enableAsFilter && m.role !== 'time')
    .forEach((m) => {
      const uniqueOpts = Array.from(
        new Set(
          entities
            .map((e) => e.attributes[m.key])
            .filter((v): v is string => Boolean(v))
        )
      ).slice(0, 100);
      if (uniqueOpts.length > 0) {
        customFilterDefs.push({
          id: `flt-${datasetId}-${m.key}`,
          datasetId,
          fieldKey: m.key,
          label: m.label || m.key,
          role: m.role,
          controlType: 'multi_checkbox',
          enabled: true,
          options: uniqueOpts,
          updatedAt: new Date().toISOString(),
        });
      }
    });

  // Always include entity, demandClass, and promoStatus filters if not already mapped
  if (!customFilterDefs.some((f) => f.fieldKey === 'entity')) {
    customFilterDefs.unshift({
      id: `flt-${datasetId}-entity`,
      datasetId,
      fieldKey: 'entity',
      label: 'Entity / Series',
      role: 'entity',
      controlType: 'multi_checkbox',
      enabled: true,
      options: entities.map((e) => e.id),
      updatedAt: new Date().toISOString(),
    });
  }
  customFilterDefs.push(
    {
      id: `flt-${datasetId}-demandClass`,
      datasetId,
      fieldKey: 'demandClass',
      label: 'Demand Class',
      role: 'dimension',
      controlType: 'multi_checkbox',
      enabled: true,
      options: ['Steady', 'Promotional', 'Volatile', 'Regime Shift'],
      updatedAt: new Date().toISOString(),
    },
    {
      id: `flt-${datasetId}-promoStatus`,
      datasetId,
      fieldKey: 'promoStatus',
      label: 'Price Mode',
      role: 'dimension',
      controlType: 'multi_checkbox',
      enabled: true,
      options: ['Regular Week', 'Discounted Week'],
      updatedAt: new Date().toISOString(),
    }
  );

  return {
    id: datasetId,
    name: datasetName,
    sourceType: 'relational_table',
    createdAt: new Date().toISOString(),
    historicalWeeks: sortedWeeks,
    futureTemplateWeeks: extended52Weeks.slice(0, 13),
    extended52Weeks,
    entities,
    observationsByEntity,
    extractedHeaders: bundle.extractedHeaders,
    filterDefinitions: customFilterDefs,
  };
}

export function collectDatasetExceptions(dataset: CanonicalDataset): ExceptionRecord[] {
  const out: ExceptionRecord[] = [];
  for (const ent of dataset.entities) {
    const obs = dataset.observationsByEntity[ent.id] ?? [];
    const firstActive = obs.findIndex((o) => (o.rawSales ?? 0) > 0 || o.rawPrice !== null);

    if (firstActive > 0) {
      out.push({
        entityId: ent.id,
        region: ent.region,
        product: ent.product,
        week: `${obs[0].week} → ${obs[firstActive - 1].week}`,
        type: 'Pre-Launch Zero',
        detail: `${firstActive} leading zero-unit weeks prior to market launch`,
        handling: 'Excluded from model fitting & elasticity estimation',
      });
    }

    if (ent.hasRegimeShift && ent.regimeShiftWeek) {
      out.push({
        entityId: ent.id,
        region: ent.region,
        product: ent.product,
        week: ent.regimeShiftWeek,
        type: 'Regime Shift',
        detail: 'Structural >3.2x step shift in median weekly demand & price mix',
        handling: 'Recency-weighted OLS & AR(1) state adaptation',
      });
    }

    const activeUnits = obs
      .slice(Math.max(0, firstActive))
      .map((o) => o.rawSales ?? 0)
      .filter((u) => u > 0);
    const medU = median(activeUnits) || 1;

    obs.slice(Math.max(0, firstActive)).forEach((o) => {
      if ((o.rawSales ?? 0) > 0 && (o.rawPrice === null || o.rawPrice <= 0)) {
        out.push({
          entityId: ent.id,
          region: ent.region,
          product: ent.product,
          week: o.week,
          type: 'Missing Price',
          detail: `${Math.round(o.rawSales ?? 0)} u sold with missing price (imputed €${(
            o.imputedPrice ?? 0
          ).toFixed(2)})`,
          handling: 'Imputed via active missing-price rule',
        });
      } else if ((o.rawSales ?? 0) === 0) {
        out.push({
          entityId: ent.id,
          region: ent.region,
          product: ent.product,
          week: o.week,
          type: 'Interior Zero Gap',
          detail: 'Post-launch zero-unit week (temporary stockout / gap)',
          handling: 'Retained in timeline; skipped in log-regression',
        });
      } else if ((o.rawSales ?? 0) >= medU * 3.5 && (o.rawSales ?? 0) >= 800) {
        out.push({
          entityId: ent.id,
          region: ent.region,
          product: ent.product,
          week: o.week,
          type: 'Demand Spike',
          detail: `${Math.round(o.rawSales ?? 0).toLocaleString()} u (${(
            (o.rawSales ?? 0) / medU
          ).toFixed(1)}x median)`,
          handling: 'Controlled via holiday + price elasticity covariates',
        });
      }
    });
  }
  return out;
}
