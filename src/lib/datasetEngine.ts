import * as XLSX from 'xlsx';
import {
  DEFAULT_FILTER_DEFINITIONS,
  DEFAULT_PRICES_CSV,
  DEFAULT_SALES_CSV,
} from '@/data/hafenHomeDefault';
import type {
  CanonicalDataset,
  CanonicalEntity,
  EmptyCellMapRow,
  ExtractedHeaderInfo,
  FilterDefinition,
  HeaderRole,
  MissingDataHandling,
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
  const asNum = typeof raw === 'number' ? raw : Number(raw);
  if (Number.isFinite(asNum) && asNum > 25000 && asNum < 80000 && /^\d+(\.\d+)?$/.test(String(raw).trim())) {
    const parsed = XLSX.SSF.parse_date_code(asNum);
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
    const dt = new Date(ts);
    if (dt.getUTCFullYear() >= 1990 && dt.getUTCFullYear() <= 2100) {
      return dt.toISOString().slice(0, 10);
    }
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

/**
 * Cleans a numeric array containing null (empty) cells according to user's selected technique.
 */
export function cleanNumericSeries(
  raw: (number | null)[],
  method: MissingDataHandling,
  fallbackDefault = 0
): number[] {
  const n = raw.length;
  const valid = raw.filter((v): v is number => v !== null && Number.isFinite(v));
  const med = valid.length > 0 ? median(valid) : fallbackDefault;

  if (method === 'zero') {
    return raw.map((v) => (v !== null && Number.isFinite(v) ? v : 0));
  }

  if (method === 'median') {
    return raw.map((v) => (v !== null && Number.isFinite(v) ? v : med));
  }

  const out = raw.map((v) => (v !== null && Number.isFinite(v) ? v : null));

  if (method === 'moving_average') {
    return out.map((v, idx) => {
      if (v !== null) return v;
      const neighbors: number[] = [];
      for (let d = -3; d <= 3; d++) {
        if (d === 0) continue;
        const nv = out[idx + d];
        if (nv !== null && nv !== undefined) neighbors.push(nv);
      }
      if (neighbors.length > 0) {
        return neighbors.reduce((a, b) => a + b, 0) / neighbors.length;
      }
      return med;
    });
  }

  return out.map((v, idx) => {
    if (v !== null) return v;

    let prevIdx = -1;
    for (let j = idx - 1; j >= 0; j--) {
      if (out[j] !== null) {
        prevIdx = j;
        break;
      }
    }
    let nextIdx = -1;
    for (let j = idx + 1; j < n; j++) {
      if (out[j] !== null) {
        nextIdx = j;
        break;
      }
    }

    if (method === 'locf') {
      if (prevIdx >= 0) return out[prevIdx]!;
      if (nextIdx >= 0) return out[nextIdx]!;
      return med;
    }

    // Default: Linear interpolation
    if (prevIdx >= 0 && nextIdx >= 0) {
      const y0 = out[prevIdx]!;
      const y1 = out[nextIdx]!;
      const t = (idx - prevIdx) / (nextIdx - prevIdx);
      return y0 + t * (y1 - y0);
    }
    if (prevIdx >= 0) return out[prevIdx]!;
    if (nextIdx >= 0) return out[nextIdx]!;
    return med;
  });
}

export function computeReferencePrices(
  prices: number[],
  rule: ReferencePriceRule
): number[] {
  const valid = prices.filter((p) => p > 0);
  const fallback = median(valid) || 25;
  if (rule === 'full_history_median') {
    return prices.map(() => fallback);
  }
  return prices.map((_, idx) => {
    const start = Math.max(0, idx - 6);
    const end = Math.min(prices.length, idx + 7);
    const win = prices.slice(start, end).filter((p) => p > 0);
    if (win.length === 0) return fallback;
    return rule === 'rolling_75th_13w' ? quantile(win, 0.75) : median(win);
  });
}

export function buildDualMatrixDataset(
  salesRows: Record<string, unknown>[],
  pricesRows: Record<string, unknown>[],
  datasetId = 'hafen-home-default',
  datasetName = 'Hafen & Home — Weekly Sales & Prices',
  missingDataHandling: MissingDataHandling = 'interpolate',
  refRule: ReferencePriceRule = 'rolling_75th_13w',
  promoThresholdPct = 15,
  existingFilters?: FilterDefinition[],
  missingDataHandlingByColumn?: Record<string, MissingDataHandling>,
  missingSalesHandlingByColumn?: Record<string, MissingDataHandling>,
  missingPriceHandlingByColumn?: Record<string, MissingDataHandling>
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
      const str = raw === null || raw === undefined ? '' : String(raw).trim();
      const num = str === '' ? NaN : Number(str);
      priceMapByWeek[wk][col] = Number.isFinite(num) ? num : null;
    }
  }

  const rawHistWeeks: string[] = [];
  const futureWeeks: string[] = [];
  const rawSalesByEntity: Record<string, (number | null)[]> = {};
  const rawPricesByEntity: Record<string, (number | null)[]> = {};
  entityCols.forEach((c) => {
    rawSalesByEntity[c] = [];
    rawPricesByEntity[c] = [];
  });

  for (const r of salesRows) {
    const wk = normalizeIsoDate(r[weekCol] ?? Object.values(r)[0]);
    if (!wk) continue;
    const vals = entityCols.map((c) => {
      const raw = r[c];
      const str = raw === null || raw === undefined ? '' : String(raw).trim();
      const num = str === '' ? NaN : Number(str);
      return Number.isFinite(num) ? num : null;
    });
    const anyNonNull = vals.some((v) => v !== null);
    if (anyNonNull) {
      rawHistWeeks.push(wk);
      entityCols.forEach((c, idx) => {
        rawSalesByEntity[c].push(vals[idx]);
        rawPricesByEntity[c].push(priceMapByWeek[wk]?.[c] ?? null);
      });
    } else {
      futureWeeks.push(wk);
    }
  }

  // Build pure Empty-Cell Grid Map BEFORE cleaning (strictly flagging empty cells!)
  let totalEmptyCells = 0;
  const emptyCellGrid: EmptyCellMapRow[] = entityCols.map((col) => {
    let rowEmptyCount = 0;
    let emptySalesCount = 0;
    let emptyPriceCount = 0;
    const cells = rawHistWeeks.map((wk, wIdx) => {
      const isSaleEmpty = rawSalesByEntity[col][wIdx] === null;
      const isPriceEmpty = rawPricesByEntity[col][wIdx] === null;
      if (isSaleEmpty) emptySalesCount++;
      if (isPriceEmpty) emptyPriceCount++;
      const isEmpty = isSaleEmpty || isPriceEmpty;
      if (isEmpty) {
        rowEmptyCount++;
        totalEmptyCells++;
      }
      return { colLabel: wk, isEmpty };
    });
    return {
      rowLabel: col,
      cells,
      emptyCount: rowEmptyCount,
      emptySalesCount,
      emptyPriceCount,
    };
  });

  // Apply Drop Rows for columns configured with 'drop_rows' (for sales, price, or global)
  const getSalesMethod = (col: string): MissingDataHandling =>
    missingSalesHandlingByColumn?.[col] ??
    missingDataHandlingByColumn?.[col] ??
    missingDataHandling;
  const getPriceMethod = (col: string): MissingDataHandling =>
    missingPriceHandlingByColumn?.[col] ??
    missingDataHandlingByColumn?.[col] ??
    missingDataHandling;

  let keptWeekIndices = rawHistWeeks.map((_, i) => i);
  const dropSalesCols = entityCols.filter((col) => getSalesMethod(col) === 'drop_rows');
  const dropPriceCols = entityCols.filter((col) => getPriceMethod(col) === 'drop_rows');
  if (dropSalesCols.length > 0 || dropPriceCols.length > 0) {
    const completeIndices = keptWeekIndices.filter(
      (wIdx) =>
        dropSalesCols.every((col) => rawSalesByEntity[col][wIdx] !== null) &&
        dropPriceCols.every((col) => rawPricesByEntity[col][wIdx] !== null)
    );
    if (completeIndices.length >= 8) {
      keptWeekIndices = completeIndices;
    }
  }

  const histWeeks = keptWeekIndices.map((i) => rawHistWeeks[i]);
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
    const salesMethod = getSalesMethod(col);
    const priceMethod = getPriceMethod(col);
    const sRawSlice = keptWeekIndices.map((i) => rawSalesByEntity[col][i]);
    const pRawSlice = keptWeekIndices.map((i) => rawPricesByEntity[col][i]);

    const sClean = cleanNumericSeries(sRawSlice, salesMethod, 0);
    const pClean = cleanNumericSeries(pRawSlice, priceMethod, 25);
    const refPrices = computeReferencePrices(pClean, refRule);

    let firstActive = sClean.findIndex((v) => v > 0);
    if (firstActive < 0) firstActive = 0;

    const activeSales = sClean.slice(firstActive);
    const mean =
      activeSales.reduce((a, b) => a + b, 0) / Math.max(1, activeSales.length);
    const std = Math.sqrt(
      activeSales.reduce((a, b) => a + Math.pow(b - mean, 2), 0) /
        Math.max(1, activeSales.length - 1)
    );
    const cv = mean > 0 ? std / mean : 0;

    let promoUnits = 0;
    let totUnits = 0;
    const obs: WeeklyObservation[] = histWeeks.map((wk, idx) => {
      const sVal = Math.max(0, sClean[idx]);
      const pVal = Math.max(0.01, pClean[idx]);
      const rVal = Math.max(0.01, refPrices[idx]);
      const disc = rVal > 0 ? Math.max(0, ((rVal - pVal) / rVal) * 100) : 0;
      const isPromo = sVal > 0 && disc >= promoThresholdPct;
      if (idx >= firstActive) {
        totUnits += sVal;
        if (isPromo) promoUnits += sVal;
      }
      return {
        week: wk,
        weekIndex: idx,
        weekOfYear: getIsoWeek(wk),
        isHistorical: true,
        rawSales: sRawSlice[idx],
        rawPrice: pRawSlice[idx],
        cleanSales: sVal,
        imputedPrice: pVal,
        wasEmptyCell: sRawSlice[idx] === null || pRawSlice[idx] === null,
        regularPrice: rVal,
        discountPct: disc,
        isPromo,
        seasonEvent: getSeasonEvent(wk),
      };
    });

    const promoShare = totUnits > 0 ? promoUnits / totUnits : 0;
    const demandClass: CanonicalEntity['demandClass'] =
      promoShare >= 0.35 ? 'Promotional' : cv >= 0.65 ? 'Volatile' : 'Steady';

    const emptyRow = emptyCellGrid.find((r) => r.rowLabel === col);

    entities.push({
      id: col,
      label: col,
      region,
      product,
      demandClass,
      attributes: {
        region,
        product,
        entity: col,
        demandClass,
      },
      activeWeeks: histWeeks.length - firstActive,
      emptyCellsCount: emptyRow?.emptyCount ?? 0,
      cv,
    });
    observationsByEntity[col] = obs;
  }

  const extractedHeaders: ExtractedHeaderInfo[] = [
    {
      key: weekCol,
      originalName: weekCol,
      detectedType: 'date',
      nonNullCount: rawHistWeeks.length,
      emptyCount: 0,
      totalRows: rawHistWeeks.length,
      uniqueCount: rawHistWeeks.length,
      sampleValues: rawHistWeeks.slice(0, 3),
      suggestedRole: 'time',
    },
    ...entityCols.map((col) => {
      const emp = emptyCellGrid.find((r) => r.rowLabel === col)?.emptyCount ?? 0;
      return {
        key: col,
        originalName: col,
        detectedType: 'number' as const,
        nonNullCount: rawHistWeeks.length - emp,
        emptyCount: emp,
        totalRows: rawHistWeeks.length,
        uniqueCount: new Set(
          rawSalesByEntity[col].filter((v): v is number => v !== null)
        ).size,
        sampleValues: rawSalesByEntity[col]
          .filter((v): v is number => v !== null)
          .slice(0, 3)
          .map((v) => String(Math.round(v))),
        suggestedRole: 'entity' as HeaderRole,
      };
    }),
  ];

  const regions = Array.from(new Set(entities.map((e) => e.region)));
  const products = Array.from(new Set(entities.map((e) => e.product)));

  const filters: FilterDefinition[] =
    existingFilters && existingFilters.length > 0
      ? existingFilters.map((f) => ({
          ...f,
          sourceHeaders:
            f.sourceHeaders && f.sourceHeaders.length > 0
              ? f.sourceHeaders
              : f.fieldKey === 'seasonEvent' || f.fieldKey === 'peakHighlights'
              ? [weekCol]
              : entityCols,
        }))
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
    emptyCellGrid,
    totalEmptyCells,
    remainingEmptyCellsAfterClean: 0,
    filterDefinitions: filters,
  };
}

export function buildDefaultDataset(
  missingDataHandling: MissingDataHandling = 'interpolate',
  refRule: ReferencePriceRule = 'rolling_75th_13w',
  promoThresholdPct = 15,
  existingFilters?: FilterDefinition[],
  missingDataHandlingByColumn?: Record<string, MissingDataHandling>,
  missingSalesHandlingByColumn?: Record<string, MissingDataHandling>,
  missingPriceHandlingByColumn?: Record<string, MissingDataHandling>
): CanonicalDataset {
  const salesRows = parseCsvText(DEFAULT_SALES_CSV);
  const pricesRows = parseCsvText(DEFAULT_PRICES_CSV);
  return buildDualMatrixDataset(
    salesRows,
    pricesRows,
    'hafen-home-default',
    'Hafen & Home — Weekly Sales & Prices',
    missingDataHandling,
    refRule,
    promoThresholdPct,
    existingFilters,
    missingDataHandlingByColumn,
    missingSalesHandlingByColumn,
    missingPriceHandlingByColumn
  );
}

export function parseUploadedDatasetBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  missingDataHandling: MissingDataHandling = 'interpolate',
  refRule: ReferencePriceRule = 'rolling_75th_13w',
  promoThresholdPct = 15,
  forcedDatasetId?: string,
  existingFilters?: FilterDefinition[],
  missingDataHandlingByColumn?: Record<string, MissingDataHandling>,
  missingSalesHandlingByColumn?: Record<string, MissingDataHandling>,
  missingPriceHandlingByColumn?: Record<string, MissingDataHandling>
): CanonicalDataset {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
  const datasetId = forcedDatasetId ?? `ds-${Date.now().toString(36)}`;
  const cleanTitle = fileName.replace(/\.(xlsx|xls|csv)$/i, '');

  const sheets: Record<string, Record<string, unknown>[]> = {};
  for (const sName of wb.SheetNames) {
    sheets[sName] = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      wb.Sheets[sName],
      { defval: '' }
    );
  }

  // Dual sheet Sales + Price workbook
  if (wb.SheetNames.length >= 2) {
    const sSheet =
      wb.SheetNames.find((s) => /sale|unit|vol|qty/i.test(s)) ?? wb.SheetNames[0];
    const pSheet =
      wb.SheetNames.find((s) => /price|eur|usd/i.test(s) && s !== sSheet) ??
      wb.SheetNames[1];
    return buildDualMatrixDataset(
      sheets[sSheet] ?? [],
      sheets[pSheet] ?? [],
      datasetId,
      cleanTitle,
      missingDataHandling,
      refRule,
      promoThresholdPct,
      existingFilters,
      missingDataHandlingByColumn,
      missingSalesHandlingByColumn,
      missingPriceHandlingByColumn
    );
  }

  // Single-sheet table: inspect headers automatically
  const rows = sheets[wb.SheetNames[0]] ?? [];
  const rawCols = Object.keys(rows[0] ?? {}).filter((k) => k.trim() !== '');

  const extractedHeaders: ExtractedHeaderInfo[] = rawCols.map((col) => {
    let emptyCnt = 0;
    const nonEmpty: string[] = [];
    rows.forEach((r) => {
      const v = r[col];
      if (v === '' || v === null || v === undefined) emptyCnt++;
      else nonEmpty.push(String(v).trim());
    });
    const check = nonEmpty.slice(0, 20);
    const dateHits = check.filter((v) => normalizeIsoDate(v) !== null).length;
    const numHits = check.filter((v) => !Number.isNaN(Number(v))).length;
    const denom = Math.max(1, check.length);

    let detectedType: ExtractedHeaderInfo['detectedType'] = 'string';
    if (dateHits / denom >= 0.7) detectedType = 'date';
    else if (numHits / denom >= 0.75) detectedType = 'number';

    let suggestedRole: HeaderRole = 'dimension';
    if (detectedType === 'date') suggestedRole = 'time';
    else if (/sale|unit|qty|vol|demand/i.test(col) && detectedType === 'number')
      suggestedRole = 'metric_volume';
    else if (/price|cost|eur|usd/i.test(col) && detectedType === 'number')
      suggestedRole = 'metric_price';
    else if (detectedType === 'number') suggestedRole = 'entity';

    return {
      key: col,
      originalName: col,
      detectedType,
      nonNullCount: nonEmpty.length,
      emptyCount: emptyCnt,
      totalRows: rows.length,
      uniqueCount: new Set(nonEmpty).size,
      sampleValues: Array.from(new Set(nonEmpty)).slice(0, 3),
      suggestedRole,
    };
  });

  const numCols = extractedHeaders.filter((h) => h.detectedType === 'number');
  const strCols = extractedHeaders.filter((h) => h.detectedType === 'string');
  const dateCol = extractedHeaders.find((h) => h.detectedType === 'date')?.key;

  // Wide numeric matrix (Date + multiple numeric entity columns)
  if (strCols.length === 0 && numCols.length >= 2) {
    const fakePrices = rows.map((r) => {
      const o: Record<string, unknown> = {};
      if (dateCol) o[dateCol] = r[dateCol];
      numCols.forEach((nc) => {
        o[nc.key] = r[nc.key] === '' ? '' : 25;
      });
      return o;
    });
    return buildDualMatrixDataset(
      rows,
      fakePrices,
      datasetId,
      cleanTitle,
      missingDataHandling,
      refRule,
      promoThresholdPct
    );
  }

  // Flat relational table (supports multi-column dimensions like City + Cutlery_Line + Tier)
  const volCol =
    extractedHeaders.find((h) => h.suggestedRole === 'metric_volume')?.key ??
    numCols[0]?.key;
  const priceCol = extractedHeaders.find(
    (h) => h.suggestedRole === 'metric_price' && h.key !== volCol
  )?.key;

  const regionCol =
    strCols.find((c) => /city|region|hub|loc|market|zone|branch/i.test(c.key))?.key ??
    (strCols.length >= 2 ? strCols[0].key : undefined);
  const prodCol =
    strCols.find(
      (c) =>
        c.key !== regionCol &&
        /cutlery|product|item|line|sku|knife|article|model/i.test(c.key)
    )?.key ??
    strCols.find((c) => c.key !== regionCol)?.key ??
    strCols[0]?.key;

  const allWeeksSet = new Set<string>();
  rows.forEach((r) => {
    const d = dateCol ? normalizeIsoDate(r[dateCol]) : null;
    if (d) allWeeksSet.add(d);
  });
  const allSortedWeeks =
    allWeeksSet.size > 0
      ? Array.from(allWeeksSet).sort()
      : Array.from({ length: Math.min(52, Math.max(12, rows.length)) }, (_, i) =>
          addWeeksIso('2023-07-03', i)
        );
  const allWkMap = new Map(allSortedWeeks.map((w, i) => [w, i]));

  const rawGroups = new Map<
    string,
    {
      region: string;
      product: string;
      attrs: Record<string, string>;
      sales: (number | null)[];
      prices: (number | null)[];
    }
  >();

  rows.forEach((r, idx) => {
    const wk =
      (dateCol ? normalizeIsoDate(r[dateCol]) : null) ??
      allSortedWeeks[idx % allSortedWeeks.length];
    const wIdx = allWkMap.get(wk) ?? 0;

    const regVal = regionCol
      ? String(r[regionCol] || 'Unspecified').trim() || 'Unspecified'
      : 'All Locations';
    const prodVal = prodCol
      ? String(r[prodCol] || 'Item').trim() || 'Item'
      : 'All Items';
    const entId =
      regionCol && prodCol && regionCol !== prodCol
        ? `${regVal} · ${prodVal}`
        : prodVal;

    if (!rawGroups.has(entId)) {
      const attrs: Record<string, string> = {
        entity: entId,
        region: regVal,
        product: prodVal,
      };
      strCols.forEach((sc) => {
        attrs[sc.key] = String(r[sc.key] || 'Unspecified').trim() || 'Unspecified';
      });
      rawGroups.set(entId, {
        region: regVal,
        product: prodVal,
        attrs,
        sales: new Array(allSortedWeeks.length).fill(null),
        prices: new Array(allSortedWeeks.length).fill(null),
      });
    }

    const g = rawGroups.get(entId)!;
    const rawV = volCol ? r[volCol] : '';
    const vStr = rawV === null || rawV === undefined ? '' : String(rawV).trim();
    if (vStr !== '' && Number.isFinite(Number(vStr))) {
      g.sales[wIdx] = (g.sales[wIdx] ?? 0) + Number(vStr);
    }

    if (priceCol) {
      const rawP = r[priceCol];
      const pStr = rawP === null || rawP === undefined ? '' : String(rawP).trim();
      if (pStr !== '' && Number.isFinite(Number(pStr))) {
        g.prices[wIdx] = Number(pStr);
      }
    }
  });

  // Build crisp Series × Week Empty-Cell Grid Map BEFORE cleaning
  let totalEmptyCells = 0;
  const groupEntries = Array.from(rawGroups.entries()).slice(0, 50);
  const emptyCellGrid: EmptyCellMapRow[] = groupEntries.map(([entId, g]) => {
    let ec = 0;
    let emptySalesCount = 0;
    let emptyPriceCount = 0;
    const cells = allSortedWeeks.map((wk, wIdx) => {
      const missingSale = g.sales[wIdx] === null;
      const missingPrice = priceCol ? g.prices[wIdx] === null : false;
      if (missingSale) emptySalesCount++;
      if (missingPrice) emptyPriceCount++;
      const isEmpty = missingSale || missingPrice;
      if (isEmpty) {
        ec++;
        totalEmptyCells++;
      }
      return { colLabel: wk, isEmpty };
    });
    return {
      rowLabel: entId,
      cells,
      emptyCount: ec,
      emptySalesCount,
      emptyPriceCount,
    };
  });

  const getRelSalesMethod = (entId: string): MissingDataHandling =>
    missingSalesHandlingByColumn?.[entId] ??
    missingDataHandlingByColumn?.[entId] ??
    missingDataHandling;
  const getRelPriceMethod = (entId: string): MissingDataHandling =>
    missingPriceHandlingByColumn?.[entId] ??
    missingDataHandlingByColumn?.[entId] ??
    missingDataHandling;

  let keptWeekIndices = allSortedWeeks.map((_, i) => i);
  const dropSalesEntries = groupEntries.filter(
    ([entId]) => getRelSalesMethod(entId) === 'drop_rows'
  );
  const dropPriceEntries = groupEntries.filter(
    ([entId]) => getRelPriceMethod(entId) === 'drop_rows'
  );
  if (dropSalesEntries.length > 0 || dropPriceEntries.length > 0) {
    const complete = keptWeekIndices.filter(
      (wIdx) =>
        dropSalesEntries.every(([, g]) => g.sales[wIdx] !== null) &&
        dropPriceEntries.every(([, g]) => !priceCol || g.prices[wIdx] !== null)
    );
    if (complete.length >= 8) keptWeekIndices = complete;
  }

  const sortedWeeks = keptWeekIndices.map((i) => allSortedWeeks[i]);
  const entities: CanonicalEntity[] = [];
  const observationsByEntity: Record<string, WeeklyObservation[]> = {};

  groupEntries.forEach(([entId, g]) => {
    const salesMethod = getRelSalesMethod(entId);
    const priceMethod = getRelPriceMethod(entId);
    const sRaw = keptWeekIndices.map((i) => g.sales[i]);
    const pRaw = keptWeekIndices.map((i) => (priceCol ? g.prices[i] : 35));
    const sClean = cleanNumericSeries(sRaw, salesMethod, 0);
    const pClean = cleanNumericSeries(pRaw, priceMethod, 35);
    const refP = computeReferencePrices(pClean, refRule);

    const mean = sClean.reduce((a, b) => a + b, 0) / Math.max(1, sClean.length);
    const std = Math.sqrt(
      sClean.reduce((a, b) => a + Math.pow(b - mean, 2), 0) /
        Math.max(1, sClean.length - 1)
    );
    const cv = mean > 0 ? std / mean : 0.2;
    const emptyRow = emptyCellGrid.find((er) => er.rowLabel === entId);

    entities.push({
      id: entId,
      label: entId,
      region: g.region,
      product: g.product,
      demandClass: cv >= 0.55 ? 'Volatile' : 'Steady',
      attributes: g.attrs,
      activeWeeks: sortedWeeks.length,
      emptyCellsCount: emptyRow?.emptyCount ?? 0,
      cv,
    });

    observationsByEntity[entId] = sortedWeeks.map((wk, idx) => {
      const sVal = Math.max(0, sClean[idx]);
      const pVal = Math.max(0.01, pClean[idx]);
      const rVal = Math.max(0.01, refP[idx]);
      const disc = rVal > 0 ? Math.max(0, ((rVal - pVal) / rVal) * 100) : 0;
      return {
        week: wk,
        weekIndex: idx,
        weekOfYear: getIsoWeek(wk),
        isHistorical: true,
        rawSales: sRaw[idx],
        rawPrice: pRaw[idx],
        cleanSales: sVal,
        imputedPrice: pVal,
        wasEmptyCell: sRaw[idx] === null || (Boolean(priceCol) && pRaw[idx] === null),
        regularPrice: rVal,
        discountPct: disc,
        isPromo: sVal > 0 && disc >= promoThresholdPct,
        seasonEvent: getSeasonEvent(wk),
      };
    });
  });

  const lastWk = sortedWeeks[sortedWeeks.length - 1] ?? '2024-12-23';
  const extended52Weeks = Array.from({ length: 52 }, (_, i) => addWeeksIso(lastWk, i + 1));

  const dynamicFilters: FilterDefinition[] = strCols.map((sc) => ({
    id: `flt-${datasetId}-${sc.key}`,
    datasetId,
    fieldKey: sc.key,
    label: sc.originalName.replace(/_/g, ' '),
    sourceHeaders: [sc.key],
    role: 'dimension',
    controlType: 'multi_checkbox',
    enabled: true,
    options: Array.from(
      new Set(entities.map((e) => e.attributes[sc.key]).filter(Boolean))
    ),
    updatedAt: new Date().toISOString(),
  }));

  dynamicFilters.push({
    id: `flt-${datasetId}-entity`,
    datasetId,
    fieldKey: 'entity',
    label: 'Series',
    sourceHeaders: [regionCol, prodCol].filter((x): x is string => Boolean(x)),
    role: 'entity',
    controlType: 'multi_checkbox',
    enabled: true,
    options: entities.map((e) => e.id),
    updatedAt: new Date().toISOString(),
  });

  dynamicFilters.push({
    id: `flt-${datasetId}-peaks`,
    datasetId,
    fieldKey: 'peakHighlights',
    label: 'Peak Days',
    sourceHeaders: [dateCol].filter((x): x is string => Boolean(x)),
    role: 'dimension',
    controlType: 'multi_checkbox',
    enabled: true,
    options: ['Black Friday', 'Pre-Christmas', 'Easter'],
    updatedAt: new Date().toISOString(),
  });

  return {
    id: datasetId,
    name: cleanTitle,
    sourceType: 'relational_table',
    createdAt: new Date().toISOString(),
    historicalWeeks: sortedWeeks,
    futureTemplateWeeks: extended52Weeks.slice(0, 13),
    extended52Weeks,
    entities,
    observationsByEntity,
    extractedHeaders,
    emptyCellGrid,
    totalEmptyCells,
    remainingEmptyCellsAfterClean: 0,
    filterDefinitions:
      existingFilters && existingFilters.length > 0 ? existingFilters : dynamicFilters,
  };
}
