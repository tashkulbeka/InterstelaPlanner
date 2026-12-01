import { getIsoWeek, median, quantile } from '@/lib/datasetEngine';
import type {
  CanonicalDataset,
  EntityForecastBundle,
  EntityPromoSummary,
  ForecastMethodId,
  FuturePriceStrategy,
  ModelEvaluation,
  PlannerRuntimeSettings,
  PromoWeekAuditRow,
  WeeklyObservation,
} from '@/types/studio';

export const MODEL_CATALOG: {
  id: ForecastMethodId;
  name: string;
  shortLabel: string;
  color: string;
}[] = [
  {
    id: 'arimax',
    name: 'ARIMAX (Price & Seasonality)',
    shortLabel: 'ARIMAX',
    color: '#f47230',
  },
  {
    id: 'trend',
    name: 'Damped Holt Trend',
    shortLabel: 'Holt Trend',
    color: '#1b64be',
  },
  {
    id: 'ses',
    name: 'Simple Exp. Smoothing',
    shortLabel: 'SES',
    color: '#008a6e',
  },
  {
    id: 'seasonal',
    name: 'Seasonal (52W Index)',
    shortLabel: 'Seasonal 52W',
    color: '#b87400',
  },
  {
    id: 'naive',
    name: 'Naïve (Last Week)',
    shortLabel: 'Naïve',
    color: '#64748b',
  },
];

export function solveLinearRegression(
  X: number[][],
  y: number[],
  ridgeLambda = 1e-4
): { coefficients: number[]; rSquared: number } {
  const n = X.length;
  const p = X[0]?.length ?? 0;
  if (n === 0 || p === 0 || n < p) {
    return { coefficients: new Array(p).fill(0), rSquared: 0 };
  }

  const XtX: number[][] = Array.from({ length: p }, () => new Array(p).fill(0));
  const Xty: number[] = new Array(p).fill(0);

  for (let i = 0; i < n; i++) {
    const row = X[i];
    const yi = y[i];
    for (let j = 0; j < p; j++) {
      Xty[j] += row[j] * yi;
      for (let k = j; k < p; k++) {
        XtX[j][k] += row[j] * row[k];
      }
    }
  }

  for (let j = 0; j < p; j++) {
    for (let k = 0; k < j; k++) {
      XtX[j][k] = XtX[k][j];
    }
    if (j > 0) XtX[j][j] += ridgeLambda;
  }

  const aug: number[][] = XtX.map((row, i) => [...row, Xty[i]]);

  for (let col = 0; col < p; col++) {
    let maxRow = col;
    let maxVal = Math.abs(aug[col][col]);
    for (let r = col + 1; r < p; r++) {
      if (Math.abs(aug[r][col]) > maxVal) {
        maxVal = Math.abs(aug[r][col]);
        maxRow = r;
      }
    }
    if (maxVal < 1e-12) continue;
    if (maxRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[maxRow];
      aug[maxRow] = tmp;
    }
    const pivot = aug[col][col];
    for (let c = col; c <= p; c++) aug[col][c] /= pivot;
    for (let r = 0; r < p; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      if (Math.abs(factor) < 1e-15) continue;
      for (let c = col; c <= p; c++) aug[r][c] -= factor * aug[col][c];
    }
  }

  const coefficients = aug.map((row) => (Number.isFinite(row[p]) ? row[p] : 0));
  const yMean = y.reduce((a, b) => a + b, 0) / n;
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < n; i++) {
    let pred = 0;
    for (let j = 0; j < p; j++) pred += X[i][j] * coefficients[j];
    ssRes += Math.pow(y[i] - pred, 2);
    ssTot += Math.pow(y[i] - yMean, 2);
  }
  const rSquared = ssTot > 1e-12 ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : 0;
  return { coefficients, rSquared };
}

function computeHoldoutStats(actuals: number[], preds: number[]) {
  let apeSum = 0;
  let peSum = 0;
  let validCnt = 0;
  let aeSum = 0;
  let seSum = 0;
  const absErrors: number[] = [];
  const n = Math.min(actuals.length, preds.length);

  for (let i = 0; i < n; i++) {
    const a = actuals[i];
    const f = Math.max(0, preds[i]);
    const err = f - a;
    aeSum += Math.abs(err);
    seSum += err * err;
    absErrors.push(err);
    if (a > 0) {
      apeSum += Math.abs(err) / a;
      peSum += err / a;
      validCnt++;
    }
  }

  const mape = validCnt > 0 ? (apeSum / validCnt) * 100 : 0;
  const biasMpe = validCnt > 0 ? (peSum / validCnt) * 100 : 0;
  const mae = n > 0 ? aeSum / n : 0;
  const rmse = n > 0 ? Math.sqrt(seSum / n) : 0;
  const accuracyPct = Math.max(0, Math.min(100, 100 - mape));
  const biasDirection: ModelEvaluation['biasDirection'] =
    biasMpe > 4 ? 'Over-forecasts' : biasMpe < -4 ? 'Under-forecasts' : 'Balanced';

  const errLo = absErrors.length > 0 ? quantile(absErrors, 0.1) : -mae;
  const errHi = absErrors.length > 0 ? quantile(absErrors, 0.9) : mae;

  return { mape, accuracyPct, biasMpe, biasDirection, mae, rmse, errLo, errHi };
}

export function buildAssumedFuturePrices(
  activeHist: WeeklyObservation[],
  futureWeeks52: string[],
  strategy: FuturePriceStrategy,
  globalDeltaPct: number,
  overrides?: Record<number, number>
): number[] {
  const validPrices = activeHist
    .map((o) => o.imputedPrice)
    .filter((p): p is number => p !== null && p > 0);
  const lastObserved = validPrices[validPrices.length - 1] ?? 25;
  const recentRegPrices = activeHist.slice(-13).map((o) => o.regularPrice);
  const baseRegular = median(recentRegPrices.length > 0 ? recentRegPrices : validPrices) || lastObserved;
  const mult = Math.max(0.15, 1 + globalDeltaPct / 100);

  return futureWeeks52.map((_, hIdx) => {
    const ov = overrides?.[hIdx];
    if (ov !== undefined && Number.isFinite(ov) && ov > 0) return ov;

    let p = baseRegular;
    if (strategy === 'last_observed') p = lastObserved;
    else if (strategy === 'seasonal_prior_year') {
      const lookIdx = activeHist.length - 52 + hIdx;
      if (lookIdx >= 0 && lookIdx < activeHist.length) {
        p = activeHist[lookIdx].imputedPrice ?? baseRegular;
      }
    } else if (strategy === 'custom_adjustment') {
      p = baseRegular * mult;
    }
    return Math.max(0.5, Number(p.toFixed(2)));
  });
}

function fitNaive(yTrain: number[], horizon: number) {
  const lastVal = yTrain[yTrain.length - 1] ?? 0;
  const fitted = yTrain.map((_, i) => (i === 0 ? yTrain[0] : yTrain[i - 1]));
  return {
    fitted,
    forecast: new Array<number>(horizon).fill(Math.max(0, lastVal)),
    summary: `Last = ${Math.round(lastVal)} u`,
  };
}

function fitSES(yTrain: number[], horizon: number) {
  if (yTrain.length === 0) {
    return { fitted: [], forecast: new Array<number>(horizon).fill(0), summary: 'α=0.30' };
  }
  let bestAlpha = 0.3;
  let bestScore = Infinity;
  const evalStart = Math.max(1, Math.floor(yTrain.length * 0.4));

  for (let s = 1; s <= 19; s++) {
    const alpha = s * 0.05;
    let level = yTrain[0];
    let ape = 0;
    let cnt = 0;
    for (let t = 1; t < yTrain.length; t++) {
      if (t >= evalStart && yTrain[t] > 0) {
        ape += Math.abs(yTrain[t] - level) / yTrain[t];
        cnt++;
      }
      const capped = level > 0 ? Math.min(yTrain[t], level * 2.4) : yTrain[t];
      level = alpha * capped + (1 - alpha) * level;
    }
    const score = cnt > 0 ? ape / cnt : Infinity;
    if (score < bestScore) {
      bestScore = score;
      bestAlpha = alpha;
    }
  }

  let level = yTrain[0];
  const fitted: number[] = [yTrain[0]];
  for (let t = 1; t < yTrain.length; t++) {
    fitted.push(Math.max(0, level));
    const capped = level > 0 ? Math.min(yTrain[t], level * 2.4) : yTrain[t];
    level = bestAlpha * capped + (1 - bestAlpha) * level;
  }

  return {
    fitted,
    forecast: new Array<number>(horizon).fill(Math.max(0, level)),
    summary: `α=${bestAlpha.toFixed(2)}`,
  };
}

function fitHoltTrend(yTrain: number[], horizon: number) {
  const n = yTrain.length;
  if (n < 4) return fitSES(yTrain, horizon);

  let bestAlpha = 0.3;
  let bestBeta = 0.1;
  let bestPhi = 0.92;
  let bestScore = Infinity;
  const initTrend = (yTrain[Math.min(3, n - 1)] - yTrain[0]) / Math.min(3, n - 1);

  for (const alpha of [0.15, 0.3, 0.5, 0.75]) {
    for (const beta of [0.05, 0.12, 0.25]) {
      for (const phi of [0.88, 0.95, 1.0]) {
        let l = yTrain[0];
        let b = initTrend;
        let ape = 0;
        let cnt = 0;
        for (let t = 1; t < n; t++) {
          const pred = Math.max(0, l + phi * b);
          if (yTrain[t] > 0) {
            ape += Math.abs(yTrain[t] - pred) / yTrain[t];
            cnt++;
          }
          const prevL = l;
          l = alpha * yTrain[t] + (1 - alpha) * (prevL + phi * b);
          b = beta * (l - prevL) + (1 - beta) * phi * b;
        }
        const score = cnt > 0 ? ape / cnt : Infinity;
        if (score < bestScore) {
          bestScore = score;
          bestAlpha = alpha;
          bestBeta = beta;
          bestPhi = phi;
        }
      }
    }
  }

  let l = yTrain[0];
  let b = initTrend;
  const fitted: number[] = [yTrain[0]];
  for (let t = 1; t < n; t++) {
    fitted.push(Math.max(0, l + bestPhi * b));
    const prevL = l;
    l = bestAlpha * yTrain[t] + (1 - bestAlpha) * (prevL + bestPhi * b);
    b = bestBeta * (l - prevL) + (1 - bestBeta) * bestPhi * b;
  }

  const forecast: number[] = [];
  let phiSum = 0;
  for (let h = 1; h <= horizon; h++) {
    phiSum += Math.pow(bestPhi, h);
    forecast.push(Math.max(0, l + phiSum * b));
  }

  return {
    fitted,
    forecast,
    summary: `α=${bestAlpha.toFixed(2)}, β=${bestBeta.toFixed(2)}, φ=${bestPhi.toFixed(2)}`,
  };
}

function fitSeasonal52(yTrain: number[], wTrain: number[], wFuture: number[]) {
  const n = yTrain.length;
  if (n < 12) return fitSES(yTrain, wFuture.length);

  const X: number[][] = [];
  const yLog: number[] = [];
  for (let i = 0; i < n; i++) {
    if (yTrain[i] <= 0) continue;
    const w = wTrain[i];
    const a1 = (2 * Math.PI * w) / 52;
    const a2 = (4 * Math.PI * w) / 52;
    const isHol = w >= 47 && w <= 52 ? 1 : 0;
    X.push([1, Math.sin(a1), Math.cos(a1), Math.sin(a2), Math.cos(a2), isHol]);
    yLog.push(Math.log(yTrain[i]));
  }

  const { coefficients } = solveLinearRegression(X, yLog, 0.25);
  const factor = (w: number) => {
    const a1 = (2 * Math.PI * w) / 52;
    const a2 = (4 * Math.PI * w) / 52;
    const isHol = w >= 47 && w <= 52 ? 1 : 0;
    const ls =
      (coefficients[1] ?? 0) * Math.sin(a1) +
      (coefficients[2] ?? 0) * Math.cos(a1) +
      (coefficients[3] ?? 0) * Math.sin(a2) +
      (coefficients[4] ?? 0) * Math.cos(a2) +
      (coefficients[5] ?? 0) * isHol;
    return Math.min(2.4, Math.max(0.55, Math.exp(ls)));
  };

  const deseas = yTrain.map((y, i) => y / factor(wTrain[i]));
  const ses = fitSES(deseas, wFuture.length);
  return {
    fitted: ses.fitted.map((lvl, i) => Math.max(0, lvl * factor(wTrain[i]))),
    forecast: ses.forecast.map((lvl, h) => Math.max(0, lvl * factor(wFuture[h]))),
    summary: `52W Fourier + ${ses.summary}`,
  };
}

function fitARIMAX(
  yTrain: number[],
  pTrain: number[],
  wTrain: number[],
  pFuture: number[],
  wFuture: number[]
) {
  const n = yTrain.length;
  if (n < 8) return fitSES(yTrain, pFuture.length);

  const X: number[][] = [];
  const yLog: number[] = [];
  const validIdx: number[] = [];

  for (let t = 0; t < n; t++) {
    if (yTrain[t] <= 0 || pTrain[t] <= 0) continue;
    const w = wTrain[t];
    const a1 = (2 * Math.PI * w) / 52;
    const a2 = (4 * Math.PI * w) / 52;
    const isHol = w >= 47 && w <= 52 ? 1 : 0;
    const tNorm = t / Math.max(1, n - 1);
    const rw = Math.sqrt(0.5 + 0.5 * tNorm);
    X.push(
      [1, Math.log(pTrain[t]), tNorm, Math.sin(a1), Math.cos(a1), Math.sin(a2), Math.cos(a2), isHol].map(
        (v) => v * rw
      )
    );
    yLog.push(Math.log(yTrain[t]) * rw);
    validIdx.push(t);
  }

  const { coefficients } = solveLinearRegression(X, yLog, 0.12);
  const betaPrice = coefficients[1] ?? 0;
  const betaTrend = coefficients[2] ?? 0;

  const evalStruct = (price: number, w: number, tNorm: number) => {
    const a1 = (2 * Math.PI * w) / 52;
    const a2 = (4 * Math.PI * w) / 52;
    const isHol = w >= 47 && w <= 52 ? 1 : 0;
    return (
      (coefficients[0] ?? 0) +
      betaPrice * Math.log(Math.max(0.5, price)) +
      betaTrend * tNorm +
      (coefficients[3] ?? 0) * Math.sin(a1) +
      (coefficients[4] ?? 0) * Math.cos(a1) +
      (coefficients[5] ?? 0) * Math.sin(a2) +
      (coefficients[6] ?? 0) * Math.cos(a2) +
      (coefficients[7] ?? 0) * isHol
    );
  };

  const eta = new Array<number>(n).fill(0);
  for (const t of validIdx) {
    eta[t] = Math.log(yTrain[t]) - evalStruct(pTrain[t], wTrain[t], t / Math.max(1, n - 1));
  }

  let num = 0;
  let den = 0;
  for (let t = 1; t < n; t++) {
    if (yTrain[t] > 0 && yTrain[t - 1] > 0) {
      num += eta[t] * eta[t - 1];
      den += eta[t - 1] * eta[t - 1];
    }
  }
  const phi1 = den > 1e-8 ? Math.min(0.9, Math.max(0, num / den)) : 0.3;

  const fitted: number[] = [];
  for (let t = 0; t < n; t++) {
    const s = evalStruct(pTrain[t], wTrain[t], t / Math.max(1, n - 1));
    const ar = t > 0 ? phi1 * eta[t - 1] : 0;
    fitted.push(Math.max(0, Math.exp(s + ar)));
  }

  const tail = eta.slice(-Math.min(3, n));
  const lastEta =
    tail.reduce((acc, v, idx) => acc + v * (idx + 1), 0) /
    ((tail.length * (tail.length + 1)) / 2 || 1);

  const forecast: number[] = [];
  for (let h = 0; h < pFuture.length; h++) {
    const dampedStep = (1 - Math.pow(0.9, h + 1)) / (1 - 0.9);
    const tNormFuture = 1 + dampedStep / Math.max(20, n - 1);
    const s = evalStruct(pFuture[h], wFuture[h], tNormFuture);
    const propEta = Math.pow(phi1, h + 1) * lastEta;
    forecast.push(Math.max(0, Math.exp(s + propEta)));
  }

  return {
    fitted,
    forecast,
    summary: `β_p=${betaPrice.toFixed(2)}, AR(1)=${phi1.toFixed(2)}`,
  };
}

export function evaluateEntityForecasts(
  dataset: CanonicalDataset,
  entityId: string,
  settings: PlannerRuntimeSettings
): EntityForecastBundle {
  const allHist = dataset.observationsByEntity[entityId] ?? [];
  let activeStart = allHist.findIndex((o) => (o.rawSales ?? 0) > 0);
  if (activeStart < 0) activeStart = 0;

  const activeHist = allHist.slice(activeStart);
  const nActive = activeHist.length;
  const effHoldout = Math.min(
    Math.max(4, settings.holdoutWeeks),
    Math.max(4, Math.floor(nActive * 0.35))
  );
  const splitIdx = Math.max(4, nActive - effHoldout);

  const fallbackPrice =
    median(
      activeHist
        .map((o) => o.imputedPrice)
        .filter((p): p is number => p !== null && p > 0)
    ) || 25;

  const yFull = activeHist.map((o) => Math.max(0, o.rawSales ?? 0));
  const pFull = activeHist.map((o) => o.imputedPrice ?? fallbackPrice);
  const wFull = activeHist.map((o) => o.weekOfYear);

  const yTrain = yFull.slice(0, splitIdx);
  const pTrain = pFull.slice(0, splitIdx);
  const wTrain = wFull.slice(0, splitIdx);

  const yTest = yFull.slice(splitIdx);
  const pTest = pFull.slice(splitIdx);
  const wTest = wFull.slice(splitIdx);
  const weeksTest = activeHist.slice(splitIdx).map((o) => o.week);

  const futurePrices52 = buildAssumedFuturePrices(
    activeHist,
    dataset.extended52Weeks,
    settings.futurePriceStrategy,
    settings.globalPriceDeltaPct,
    settings.weeklyPriceOverridesByEntity[entityId]
  );
  const futureWeeks52 = dataset.extended52Weeks.map(getIsoWeek);

  const hNaive = fitNaive(yTrain, yTest.length);
  const hSes = fitSES(yTrain, yTest.length);
  const hTrend = fitHoltTrend(yTrain, yTest.length);
  const hSeas = fitSeasonal52(yTrain, wTrain, wTest);
  const hArimax = fitARIMAX(yTrain, pTrain, wTrain, pTest, wTest);

  const fNaive = fitNaive(yFull, 52);
  const fSes = fitSES(yFull, 52);
  const fTrend = fitHoltTrend(yFull, 52);
  const fSeas = fitSeasonal52(yFull, wFull, futureWeeks52);
  const fArimax = fitARIMAX(yFull, pFull, wFull, futurePrices52, futureWeeks52);

  const pad = (arr: number[]): (number | null)[] => [
    ...new Array(activeStart).fill(null),
    ...arr,
  ];

  const makeEval = (
    id: ForecastMethodId,
    holdFc: number[],
    fullRun: { fitted: number[]; forecast: number[]; summary: string }
  ): ModelEvaluation => {
    const cat = MODEL_CATALOG.find((m) => m.id === id)!;
    const stats = computeHoldoutStats(yTest, holdFc);
    return {
      methodId: id,
      methodName: cat.name,
      shortLabel: cat.shortLabel,
      color: cat.color,
      mape: stats.mape,
      accuracyPct: stats.accuracyPct,
      mae: stats.mae,
      rmse: stats.rmse,
      biasMpe: stats.biasMpe,
      biasDirection: stats.biasDirection,
      fittedHistorical: pad(fullRun.fitted),
      forecast52: fullRun.forecast,
      ciLow52: fullRun.forecast.map((v) => Math.max(0, v + stats.errLo)),
      ciHigh52: fullRun.forecast.map((v) => Math.max(0, v + Math.max(0, stats.errHi))),
      holdoutPredictions: weeksTest.map((wk, i) => ({
        week: wk,
        actual: yTest[i],
        predicted: holdFc[i],
      })),
      parameterSummary: fullRun.summary,
    };
  };

  const models: Record<ForecastMethodId, ModelEvaluation> = {
    arimax: makeEval('arimax', hArimax.forecast, fArimax),
    trend: makeEval('trend', hTrend.forecast, fTrend),
    ses: makeEval('ses', hSes.forecast, fSes),
    seasonal: makeEval('seasonal', hSeas.forecast, fSeas),
    naive: makeEval('naive', hNaive.forecast, fNaive),
  };

  const sorted = Object.values(models).sort((a, b) => a.mape - b.mape);
  const best = sorted[0];

  return {
    entityId,
    holdoutWeeks: effHoldout,
    recommendedMethodId: best.methodId,
    assumedFuturePrices52: futurePrices52,
    models,
  };
}

export function analyzeEntityPromotions(
  dataset: CanonicalDataset,
  entityId: string,
  settings: PlannerRuntimeSettings
): EntityPromoSummary {
  const ent = dataset.entities.find((e) => e.id === entityId)!;
  const obs = dataset.observationsByEntity[entityId] ?? [];
  let firstActive = obs.findIndex((o) => (o.rawSales ?? 0) > 0);
  if (firstActive < 0) firstActive = 0;

  const active = obs.slice(firstActive);
  const X: number[][] = [];
  const yLog: number[] = [];

  // Control for regime shifts (e.g., Product 5 mix shift) so price elasticity isn't confounded
  const regimeIdx = ent.regimeShiftWeek
    ? active.findIndex((o) => o.week >= ent.regimeShiftWeek!)
    : -1;

  active.forEach((o, i) => {
    const u = o.rawSales ?? 0;
    const p = o.imputedPrice ?? 0;
    if (u <= 0 || p <= 0) return;
    const w = o.weekOfYear;
    const a1 = (2 * Math.PI * w) / 52;
    const isBf = o.seasonEvent === 'Black Friday' ? 1 : 0;
    const isXmas = o.seasonEvent === 'Pre-Christmas' ? 1 : 0;
    const isPostRegime = regimeIdx > 0 && i >= regimeIdx ? 1 : 0;
    const tNorm = i / Math.max(1, active.length - 1);

    X.push([
      1,
      Math.log(p),
      tNorm,
      Math.sin(a1),
      Math.cos(a1),
      isBf,
      isXmas,
      isPostRegime,
    ]);
    yLog.push(Math.log(u));
  });

  const { coefficients, rSquared } = solveLinearRegression(X, yLog, 0.08);
  const betaPrice = coefficients[1] ?? 0;
  // Change in volume for a 10% price cut (P_new = 0.9 * P_ref)
  const upliftPer10PctCut = (Math.pow(0.9, betaPrice) - 1) * 100;

  const baselineByWeek: Record<string, number> = {};
  const events: PromoWeekAuditRow[] = [];
  const scatterPoints: EntityPromoSummary['scatterPoints'] = [];
  const marginFrac = Math.min(0.95, Math.max(0.05, settings.grossMarginPct / 100));

  active.forEach((o, i) => {
    const u = o.rawSales ?? 0;
    const p = o.imputedPrice ?? o.regularPrice ?? 25;
    const refP = o.regularPrice > 0 ? o.regularPrice : p;
    const w = o.weekOfYear;
    const a1 = (2 * Math.PI * w) / 52;
    const isBf = o.seasonEvent === 'Black Friday' ? 1 : 0;
    const isXmas = o.seasonEvent === 'Pre-Christmas' ? 1 : 0;
    const isPostRegime = regimeIdx > 0 && i >= regimeIdx ? 1 : 0;
    const tNorm = i / Math.max(1, active.length - 1);

    const logAtRef =
      (coefficients[0] ?? 0) +
      betaPrice * Math.log(Math.max(0.5, refP)) +
      (coefficients[2] ?? 0) * tNorm +
      (coefficients[3] ?? 0) * Math.sin(a1) +
      (coefficients[4] ?? 0) * Math.cos(a1) +
      (coefficients[5] ?? 0) * isBf +
      (coefficients[6] ?? 0) * isXmas +
      (coefficients[7] ?? 0) * isPostRegime;

    const modelRefUnits = Math.max(1, Math.exp(logAtRef));
    const elastScale = Math.pow(refP / Math.max(0.5, p), Math.min(0, betaPrice));
    const baseline =
      p < refP && u > 0 ? Math.max(1, 0.6 * modelRefUnits + 0.4 * (u * elastScale)) : modelRefUnits;
    baselineByWeek[o.week] = baseline;

    if (u > 0 && p > 0 && refP > 0) {
      // Seasonally & regime-adjusted unit ratio for clean cross-region elasticity scatter
      const nonPriceEffect =
        (coefficients[0] ?? 0) +
        betaPrice * Math.log(refP) +
        (coefficients[2] ?? 0) * tNorm +
        (coefficients[3] ?? 0) * Math.sin(a1) +
        (coefficients[4] ?? 0) * Math.cos(a1) +
        (coefficients[5] ?? 0) * isBf +
        (coefficients[6] ?? 0) * isXmas +
        (coefficients[7] ?? 0) * isPostRegime;
      scatterPoints.push({
        logPriceRatio: Number(Math.log(p / refP).toFixed(4)),
        logUnitRatio: Number((Math.log(u) - nonPriceEffect).toFixed(4)),
        week: o.week,
        discountPct: Number(o.discountPct.toFixed(1)),
      });
    }

    const cutPct = refP > 0 ? Math.max(0, ((refP - p) / refP) * 100) : 0;
    if (u > 0 && cutPct >= settings.promoThresholdPct) {
      const d = Math.min(0.95, cutPct / 100);
      const extraUnits = u - baseline;
      const actualUpliftPct = ((u - baseline) / Math.max(1, baseline)) * 100;
      const beRev = (d / (1 - d)) * 100;
      const beMargin = marginFrac > d ? (d / (marginFrac - d)) * 100 : null;

      const revActual = u * p;
      const revBase = baseline * refP;
      const netRev = revActual - revBase;

      const unitCost = refP * (1 - marginFrac);
      const gpActual = u * (p - unitCost);
      const gpBase = baseline * (refP - unitCost);
      const netMargin = gpActual - gpBase;

      events.push({
        entityId,
        region: ent.region,
        product: ent.product,
        week: o.week,
        actualPrice: p,
        referencePrice: refP,
        discountPct: cutPct,
        seasonEvent: o.seasonEvent,
        actualUnits: u,
        baselineUnits: baseline,
        extraUnits,
        actualUpliftPct,
        breakevenRevUpliftPct: beRev,
        breakevenMarginUpliftPct: beMargin,
        netRevenueDelta: netRev,
        netMarginDelta: netMargin,
        paysOffRevenue: netRev >= 0,
        paysOffMargin: netMargin >= 0,
      });
    }
  });

  return {
    entityId,
    region: ent.region,
    product: ent.product,
    elasticityBeta: betaPrice,
    upliftPer10PctCut,
    rSquared,
    promoWeeksCount: events.length,
    profitableRevCount: events.filter((e) => e.paysOffRevenue).length,
    netRevenueImpact: events.reduce((s, e) => s + e.netRevenueDelta, 0),
    netMarginImpact: events.reduce((s, e) => s + e.netMarginDelta, 0),
    baselineByWeek,
    events,
    scatterPoints,
  };
}

export function exportForecastCsvString(
  dataset: CanonicalDataset,
  bundles: Record<string, EntityForecastBundle>,
  selectedModelByEntity: Record<string, ForecastMethodId>,
  horizonWeeks: number,
  entityIds?: string[]
): string {
  const cols = entityIds && entityIds.length > 0
    ? dataset.entities.filter((e) => entityIds.includes(e.id)).map((e) => e.id)
    : dataset.entities.map((e) => e.id);

  const hCount = Math.min(52, Math.max(1, Math.round(horizonWeeks)));
  const lines = [['Week', ...cols].join(',')];

  for (let h = 0; h < hCount; h++) {
    const wk = dataset.extended52Weeks[h];
    const row = [wk];
    for (const id of cols) {
      const b = bundles[id];
      const chosen = selectedModelByEntity[id] ?? b?.recommendedMethodId ?? 'ses';
      const val = b?.models[chosen]?.forecast52[h] ?? 0;
      row.push(String(Math.max(0, Math.round(val))));
    }
    lines.push(row.join(','));
  }

  return lines.join('\n');
}
