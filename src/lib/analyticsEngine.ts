import { getIsoWeek, median, quantile } from '@/lib/datasetEngine';
import type {
  AggregationMethod,
  BuiltInForecastMethodId,
  CanonicalDataset,
  CustomForecastModelDef,
  EntityForecastBundle,
  EntityPromoEvaluation,
  ExpectationPoint,
  ForecastMethodId,
  FuturePriceStrategy,
  ModelEvaluation,
  PlannerRuntimeSettings,
  PromoWeekRow,
  WeeklyObservation,
  WidgetConfig,
} from '@/types/studio';

export interface CatalogModelItem {
  id: ForecastMethodId;
  name: string;
  shortLabel: string;
  color: string;
  formula: string;
  description: string;
  isCustom?: boolean;
}

export const MODEL_CATALOG: CatalogModelItem[] = [
  {
    id: 'arimax',
    name: 'ARIMAX (Price & Seasonality)',
    shortLabel: 'ARIMAX',
    color: '#e85d04',
    formula: 'exp(b0 + bp*ln(price) + bt*t + S52(week) + phi*error_t_1)',
    description:
      'Log-linear price elasticity + deterministic trend + 52-week Fourier seasonality with AR(1) error correction.',
  },
  {
    id: 'ensemble',
    name: 'Ensemble Consensus (Top-3 Blend)',
    shortLabel: 'Ensemble',
    color: '#111827',
    formula: 'mean(Top_3_Lowest_MAPE_Models)',
    description:
      'Blends the top 3 lowest holdout-MAPE models per series to reduce out-of-sample variance.',
  },
  {
    id: 'holt_winters',
    name: 'Holt-Winters (Triple Seasonal)',
    shortLabel: 'Holt-Winters',
    color: '#0284c7',
    formula: '(Level_t + h * Trend_t) + Seasonal_52(week)',
    description:
      'Triple exponential smoothing decomposing demand into level, local slope, and 52-week additive seasonality.',
  },
  {
    id: 'trend',
    name: 'Damped Holt Trend',
    shortLabel: 'Holt Trend',
    color: '#1b64be',
    formula: 'Level_t + sum_{j=1..h} (phi^j * Trend_t)',
    description:
      'Double exponential smoothing with damping phi so multi-week projections flatten realistically.',
  },
  {
    id: 'theta',
    name: 'Theta Method (SES + Drift)',
    shortLabel: 'Theta',
    color: '#0f766e',
    formula: '0.5 * LinearTrend(t + h) + 0.5 * SES_Curvature(t)',
    description:
      'M3-competition benchmark blending long-run OLS drift (theta=0) with local SES curvature (theta=2).',
  },
  {
    id: 'ses',
    name: 'Simple Exp. Smoothing (SES)',
    shortLabel: 'SES',
    color: '#15803d',
    formula: 'alpha * y_t + (1 - alpha) * Level_{t-1}',
    description:
      'Geometrically decaying weighted average of past demand with grid-optimized alpha.',
  },
  {
    id: 'wma',
    name: 'Weighted Moving Average (8W)',
    shortLabel: 'Weighted MA',
    color: '#65a30d',
    formula: '(8*y_1 + 7*y_2 + ... + 1*y_8) / 36',
    description:
      'Linearly weighted 8-week moving average emphasizing the most recent observations.',
  },
  {
    id: 'seasonal',
    name: 'Fourier Seasonal (52W)',
    shortLabel: 'Fourier 52W',
    color: '#b45309',
    formula: 'Deseasonalized_SES(t) + Harmonic_52(week)',
    description:
      'First- and second-order 52-week sine/cosine harmonics paired with exponential smoothing.',
  },
  {
    id: 'linear',
    name: 'Linear Regression Trend',
    shortLabel: 'Linear OLS',
    color: '#be123c',
    formula: 'intercept + slope * (t + h)',
    description:
      'Ordinary Least Squares straight-line projection over active historical weeks.',
  },
  {
    id: 'naive',
    name: 'Naïve (Last Observed)',
    shortLabel: 'Naïve',
    color: '#64748b',
    formula: 'y_1',
    description:
      'Random-walk benchmark carrying the latest observed week forward across the horizon.',
  },
];

export function getFullModelCatalog(
  customModels?: CustomForecastModelDef[],
  hiddenBuiltInModels?: BuiltInForecastMethodId[]
): CatalogModelItem[] {
  const hiddenSet = new Set(hiddenBuiltInModels ?? []);
  const visibleBuiltIns =
    hiddenSet.size > 0
      ? MODEL_CATALOG.filter((m) => !hiddenSet.has(m.id as BuiltInForecastMethodId))
      : MODEL_CATALOG;
  if (!customModels || customModels.length === 0) return visibleBuiltIns;
  const extras: CatalogModelItem[] = customModels.map((cm) => ({
    id: cm.id,
    name: cm.name,
    shortLabel: cm.shortLabel || cm.name.slice(0, 14),
    color: cm.color || '#7c3aed',
    formula: cm.formula,
    description: cm.description || 'User-defined custom formula model',
    isCustom: true,
  }));
  return [...visibleBuiltIns, ...extras];
}

type FormulaToken =
  | { type: 'num'; value: number }
  | { type: 'ident'; name: string }
  | { type: 'op'; op: '+' | '-' | '*' | '/' | '^' }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

function tokenizeFormula(expr: string): FormulaToken[] {
  const tokens: FormulaToken[] = [];
  let i = 0;
  const s = expr.trim();
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < s.length && /[0-9.]/.test(s[i])) {
        numStr += s[i++];
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) throw new Error(`Invalid number "${numStr}"`);
      tokens.push({ type: 'num', value: val });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) {
        id += s[i++];
      }
      tokens.push({ type: 'ident', name: id.toLowerCase() });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      tokens.push({ type: 'op', op: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    throw new Error(`Unexpected character "${ch}"`);
  }
  return tokens;
}

export function evaluateFormulaExpression(
  formula: string,
  vars: Record<string, number>
): number {
  const tokens = tokenizeFormula(formula);
  if (tokens.length === 0) return 0;
  let pos = 0;

  const parseExpr = (): number => {
    let left = parseTerm();
    while (
      pos < tokens.length &&
      tokens[pos].type === 'op' &&
      ((tokens[pos] as { type: 'op'; op: string }).op === '+' ||
        (tokens[pos] as { type: 'op'; op: string }).op === '-')
    ) {
      const op = (tokens[pos++] as { type: 'op'; op: string }).op;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (
      pos < tokens.length &&
      tokens[pos].type === 'op' &&
      ((tokens[pos] as { type: 'op'; op: string }).op === '*' ||
        (tokens[pos] as { type: 'op'; op: string }).op === '/')
    ) {
      const op = (tokens[pos++] as { type: 'op'; op: string }).op;
      const right = parsePower();
      left = op === '*' ? left * right : Math.abs(right) < 1e-9 ? 0 : left / right;
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (
      pos < tokens.length &&
      tokens[pos].type === 'op' &&
      (tokens[pos] as { type: 'op'; op: string }).op === '^'
    ) {
      pos++;
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  };

  const parseUnary = (): number => {
    if (pos < tokens.length && tokens[pos].type === 'op') {
      const op = (tokens[pos] as { type: 'op'; op: string }).op;
      if (op === '+' || op === '-') {
        pos++;
        const v = parseUnary();
        return op === '-' ? -v : v;
      }
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    const tok = tokens[pos];
    if (!tok) throw new Error('Incomplete formula');
    if (tok.type === 'num') {
      pos++;
      return tok.value;
    }
    if (tok.type === 'lparen') {
      pos++;
      const v = parseExpr();
      if (tokens[pos]?.type === 'rparen') pos++;
      return v;
    }
    if (tok.type === 'ident') {
      pos++;
      if (tokens[pos]?.type === 'lparen') {
        pos++;
        const args: number[] = [];
        if (tokens[pos]?.type !== 'rparen') {
          args.push(parseExpr());
          while (tokens[pos]?.type === 'comma') {
            pos++;
            args.push(parseExpr());
          }
        }
        if (tokens[pos]?.type === 'rparen') pos++;
        const fn = tok.name;
        if (fn === 'max') return args.length ? Math.max(...args) : 0;
        if (fn === 'min') return args.length ? Math.min(...args) : 0;
        if (fn === 'abs') return Math.abs(args[0] ?? 0);
        if (fn === 'sqrt') return Math.sqrt(Math.max(0, args[0] ?? 0));
        if (fn === 'ln' || fn === 'log') return Math.log(Math.max(1e-6, args[0] ?? 1));
        if (fn === 'exp') return Math.exp(Math.min(20, args[0] ?? 0));
        if (fn === 'sin') return Math.sin(args[0] ?? 0);
        if (fn === 'cos') return Math.cos(args[0] ?? 0);
        if (fn === 'pow') return Math.pow(args[0] ?? 0, args[1] ?? 1);
        if (fn === 'avg' || fn === 'mean') {
          return args.length
            ? args.reduce((a, b) => a + b, 0) / args.length
            : 0;
        }
        throw new Error(`Unknown function "${fn}()"`);
      }
      if (tok.name === 'pi') return Math.PI;
      if (tok.name in vars) return vars[tok.name];
      throw new Error(`Unknown variable "${tok.name}"`);
    }
    throw new Error('Syntax error in formula');
  };

  const out = parseExpr();
  if (pos < tokens.length) {
    throw new Error('Unexpected trailing expression');
  }
  return Number.isFinite(out) ? out : 0;
}

export function validateCustomFormula(formula: string): {
  valid: boolean;
  sampleOutput?: number;
  error?: string;
} {
  if (!formula.trim()) {
    return { valid: false, error: 'Enter a mathematical formula.' };
  }
  try {
    const sampleVars: Record<string, number> = {
      y_1: 1200,
      y_2: 1140,
      y_3: 1090,
      y_4: 1160,
      y_52: 1250,
      ma_4: 1147.5,
      ma_8: 1120,
      ma_13: 1105,
      median_13: 1110,
      mean_all: 1080,
      trend: 8.5,
      h: 1,
      t: 93,
      week: 15,
      price: 28.5,
      ref_price: 30.0,
      price_ratio: 0.95,
      arimax: 1210,
      ensemble: 1195,
      holt_winters: 1225,
      holt_trend: 1185,
      theta: 1180,
      ses: 1165,
      wma: 1170,
      seasonal: 1205,
      linear: 1190,
      naive: 1200,
    };
    const res = evaluateFormulaExpression(formula, sampleVars);
    return { valid: true, sampleOutput: Math.max(0, res) };
  } catch (e) {
    return {
      valid: false,
      error: e instanceof Error ? e.message : 'Invalid formula syntax',
    };
  }
}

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
      for (let k = 0; k < p; k++) {
        XtX[j][k] += row[j] * row[k];
      }
    }
  }

  for (let j = 0; j < p; j++) {
    for (let k = 0; k < j; k++) XtX[j][k] = XtX[k][j];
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
  const errs: number[] = [];
  const n = Math.min(actuals.length, preds.length);

  for (let i = 0; i < n; i++) {
    const a = actuals[i];
    const f = Math.max(0, preds[i]);
    const err = f - a;
    aeSum += Math.abs(err);
    seSum += err * err;
    errs.push(err);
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

  return {
    mape,
    accuracyPct,
    biasMpe,
    biasDirection,
    mae,
    rmse,
    errLo: errs.length > 0 ? quantile(errs, 0.1) : -mae,
    errHi: errs.length > 0 ? quantile(errs, 0.9) : mae,
  };
}

export function buildAssumedFuturePrices(
  activeHist: WeeklyObservation[],
  futureWeeks52: string[],
  strategy: FuturePriceStrategy,
  globalDeltaPct: number,
  overrides?: Record<number, number>
): number[] {
  const validPrices = activeHist.map((o) => o.imputedPrice).filter((p) => p > 0);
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

// 1. Naive
function fitNaive(yTrain: number[], horizon: number) {
  const lastVal = yTrain[yTrain.length - 1] ?? 0;
  return {
    fitted: yTrain.map((_, i) => (i === 0 ? yTrain[0] : yTrain[i - 1])),
    forecast: new Array<number>(horizon).fill(Math.max(0, lastVal)),
    summary: `Last = ${Math.round(lastVal)}`,
  };
}

// 2. Simple Exponential Smoothing
function fitSES(yTrain: number[], horizon: number) {
  if (yTrain.length === 0) {
    return { fitted: [], forecast: new Array<number>(horizon).fill(0), summary: 'a=0.30' };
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
    summary: `Alpha=${bestAlpha.toFixed(2)}`,
  };
}

// 3. Weighted Moving Average (8-week linear decay weights)
function fitWMA(yTrain: number[], horizon: number) {
  const n = yTrain.length;
  if (n < 3) return fitSES(yTrain, horizon);
  const windowLen = Math.min(8, n);
  const calcAt = (arr: number[], endExclusive: number) => {
    const slice = arr.slice(Math.max(0, endExclusive - windowLen), endExclusive);
    let wSum = 0;
    let vSum = 0;
    slice.forEach((v, idx) => {
      const w = idx + 1;
      vSum += v * w;
      wSum += w;
    });
    return wSum > 0 ? vSum / wSum : 0;
  };
  const fitted = yTrain.map((_, i) => (i === 0 ? yTrain[0] : calcAt(yTrain, i)));
  const fcVal = calcAt(yTrain, n);
  return {
    fitted,
    forecast: new Array<number>(horizon).fill(Math.max(0, fcVal)),
    summary: `Window=${windowLen}W`,
  };
}

// 4. Linear Regression Trend
function fitLinearOLS(yTrain: number[], horizon: number) {
  const n = yTrain.length;
  if (n < 4) return fitSES(yTrain, horizon);
  const X = yTrain.map((_, i) => [1, i]);
  const { coefficients } = solveLinearRegression(X, yTrain, 0.5);
  const b0 = coefficients[0] ?? 0;
  const b1 = coefficients[1] ?? 0;
  const fitted = yTrain.map((_, i) => Math.max(0, b0 + b1 * i));
  // Gentle damping on pure linear slope over long horizons
  const forecast = Array.from({ length: horizon }, (_, h) =>
    Math.max(0, b0 + b1 * (n - 1 + (h + 1) * 0.7))
  );
  return {
    fitted,
    forecast,
    summary: `Slope=${b1 >= 0 ? '+' : ''}${b1.toFixed(1)}/wk`,
  };
}

// 5. Theta Method (M3 Competition Standard: SES + 0.5 * OLS Drift)
function fitTheta(yTrain: number[], horizon: number) {
  const n = yTrain.length;
  if (n < 5) return fitSES(yTrain, horizon);
  const ses = fitSES(yTrain, horizon);
  const X = yTrain.map((_, i) => [1, i]);
  const { coefficients } = solveLinearRegression(X, yTrain, 1.0);
  const halfDrift = 0.5 * (coefficients[1] ?? 0);
  const baseLevel = ses.forecast[0] ?? 0;
  const forecast = Array.from({ length: horizon }, (_, h) =>
    Math.max(0, baseLevel + halfDrift * (h + 1))
  );
  return {
    fitted: ses.fitted,
    forecast,
    summary: `Theta=2, Drift=${halfDrift.toFixed(1)}`,
  };
}

// 6. Damped Holt Trend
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
    summary: `a=${bestAlpha.toFixed(2)}, b=${bestBeta.toFixed(2)}, d=${bestPhi.toFixed(2)}`,
  };
}

// 7. Fourier Seasonal 52W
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
    summary: `52W Harmonics`,
  };
}

// 8. Holt-Winters Triple Exponential Smoothing (Quarterly/Monthly-Bucket Multiplicative Seasonality + Damped Trend)
function fitHoltWinters(yTrain: number[], wTrain: number[], wFuture: number[]) {
  const n = yTrain.length;
  if (n < 16) return fitHoltTrend(yTrain, wFuture.length);

  // Compute 13-bucket (4-week seasonal period) indices + apply Damped Holt on deseasonalized series
  const bucketSums = new Array(13).fill(0);
  const bucketCnts = new Array(13).fill(0);
  const overallMean = yTrain.reduce((a, b) => a + b, 0) / Math.max(1, n) || 1;

  yTrain.forEach((v, i) => {
    const b = Math.min(12, Math.floor((wTrain[i] - 1) / 4));
    bucketSums[b] += v;
    bucketCnts[b] += 1;
  });

  const seasIdx = bucketSums.map((s, b) => {
    if (bucketCnts[b] === 0) return 1;
    const rawRatio = s / bucketCnts[b] / overallMean;
    return Math.min(2.1, Math.max(0.6, 0.7 * rawRatio + 0.3));
  });

  const deseas = yTrain.map((v, i) => {
    const b = Math.min(12, Math.floor((wTrain[i] - 1) / 4));
    return v / seasIdx[b];
  });

  const holt = fitHoltTrend(deseas, wFuture.length);
  return {
    fitted: holt.fitted.map((v, i) => {
      const b = Math.min(12, Math.floor((wTrain[i] - 1) / 4));
      return Math.max(0, v * seasIdx[b]);
    }),
    forecast: holt.forecast.map((v, h) => {
      const b = Math.min(12, Math.floor((wFuture[h] - 1) / 4));
      return Math.max(0, v * seasIdx[b]);
    }),
    summary: `Triple Smooth`,
  };
}

// 9. ARIMAX with Prices & Seasonality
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

  const fitted = yTrain.map((_, t) => {
    const s = evalStruct(pTrain[t], wTrain[t], t / Math.max(1, n - 1));
    const ar = t > 0 ? phi1 * eta[t - 1] : 0;
    return Math.max(0, Math.exp(s + ar));
  });

  const tail = eta.slice(-Math.min(3, n));
  const lastEta =
    tail.reduce((acc, v, idx) => acc + v * (idx + 1), 0) /
    ((tail.length * (tail.length + 1)) / 2 || 1);

  const forecast = pFuture.map((pf, h) => {
    const dampedStep = (1 - Math.pow(0.9, h + 1)) / (1 - 0.9);
    const tNormFuture = 1 + dampedStep / Math.max(20, n - 1);
    const s = evalStruct(pf, wFuture[h], tNormFuture);
    const propEta = Math.pow(phi1, h + 1) * lastEta;
    return Math.max(0, Math.exp(s + propEta));
  });

  return {
    fitted,
    forecast,
    summary: `Price Elas=${betaPrice.toFixed(2)}, AR=${phi1.toFixed(2)}`,
  };
}

export function evaluateEntityForecasts(
  dataset: CanonicalDataset,
  entityId: string,
  settings: PlannerRuntimeSettings
): EntityForecastBundle {
  const allHist = dataset.observationsByEntity[entityId] ?? [];
  // 7c: Start active history at the first sustained positive-sales run (2+ consecutive positive weeks)
  // so isolated pre-launch spikes followed by 0-unit weeks (e.g. Product 5 on 2020-08-31) don't inject zeros into active training.
  let activeStart = allHist.findIndex(
    (o, i) =>
      o.cleanSales > 0 &&
      (i + 1 >= allHist.length || allHist[i + 1].cleanSales > 0)
  );
  if (activeStart < 0) {
    activeStart = allHist.findIndex((o) => o.cleanSales > 0);
  }
  if (activeStart < 0) activeStart = 0;

  const activeHist = allHist.slice(activeStart);
  const nActive = activeHist.length;
  const effHoldout = Math.min(
    Math.max(4, settings.holdoutWeeks),
    Math.max(4, Math.floor(nActive * 0.35))
  );
  const splitIdx = Math.max(4, nActive - effHoldout);

  const yFull = activeHist.map((o) => o.cleanSales);
  const pFull = activeHist.map((o) => o.imputedPrice);
  const wFull = activeHist.map((o) => o.weekOfYear);

  const trainHist = activeHist.slice(0, splitIdx);
  const yTrain = yFull.slice(0, splitIdx);
  const pTrain = pFull.slice(0, splitIdx);
  const wTrain = wFull.slice(0, splitIdx);

  const yTest = yFull.slice(splitIdx);
  const wTest = wFull.slice(splitIdx);
  const weeksTest = activeHist.slice(splitIdx).map((o) => o.week);

  // 7b: Ex-ante holdout prices — during holdout validation, ARIMAX receives assumed future prices
  // generated strictly from training history (identical to how real future 13W prices are formed),
  // eliminating ex-post price leakage in the holdout MAPE benchmark.
  const holdoutAssumedPrices = buildAssumedFuturePrices(
    trainHist,
    weeksTest,
    settings.futurePriceStrategy,
    0,
    undefined
  );

  const futurePrices52 = buildAssumedFuturePrices(
    activeHist,
    dataset.extended52Weeks,
    settings.futurePriceStrategy,
    settings.globalPriceDeltaPct,
    settings.weeklyPriceOverridesByEntity[entityId]
  );
  const futureWeeks52 = dataset.extended52Weeks.map(getIsoWeek);

  const baseRuns: Record<
    Exclude<BuiltInForecastMethodId, 'ensemble'>,
    {
      hold: { forecast: number[] };
      full: { fitted: number[]; forecast: number[]; summary: string };
    }
  > = {
    arimax: {
      hold: fitARIMAX(yTrain, pTrain, wTrain, holdoutAssumedPrices, wTest),
      full: fitARIMAX(yFull, pFull, wFull, futurePrices52, futureWeeks52),
    },
    holt_winters: {
      hold: fitHoltWinters(yTrain, wTrain, wTest),
      full: fitHoltWinters(yFull, wFull, futureWeeks52),
    },
    trend: {
      hold: fitHoltTrend(yTrain, yTest.length),
      full: fitHoltTrend(yFull, 52),
    },
    theta: {
      hold: fitTheta(yTrain, yTest.length),
      full: fitTheta(yFull, 52),
    },
    ses: {
      hold: fitSES(yTrain, yTest.length),
      full: fitSES(yFull, 52),
    },
    wma: {
      hold: fitWMA(yTrain, yTest.length),
      full: fitWMA(yFull, 52),
    },
    seasonal: {
      hold: fitSeasonal52(yTrain, wTrain, wTest),
      full: fitSeasonal52(yFull, wFull, futureWeeks52),
    },
    linear: {
      hold: fitLinearOLS(yTrain, yTest.length),
      full: fitLinearOLS(yFull, 52),
    },
    naive: {
      hold: fitNaive(yTrain, yTest.length),
      full: fitNaive(yFull, 52),
    },
  };

  const pad = (arr: number[]): (number | null)[] => [
    ...new Array(activeStart).fill(null),
    ...arr,
  ];

  const fullCatalog = getFullModelCatalog(settings.customModels);

  const makeEval = (
    id: ForecastMethodId,
    holdFc: number[],
    fullRun: { fitted: number[]; forecast: number[]; summary: string }
  ): ModelEvaluation => {
    const cat =
      fullCatalog.find((m) => m.id === id) ?? {
        id,
        name: String(id),
        shortLabel: String(id),
        color: '#7c3aed',
      };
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
      holdoutWeeksList: weeksTest,
      holdoutActuals: yTest,
      holdoutPredicted: holdFc.map((v) => Math.max(0, v)),
      forecast52: fullRun.forecast,
      ciLow52: fullRun.forecast.map((v) => Math.max(0, v + stats.errLo)),
      ciHigh52: fullRun.forecast.map((v) => Math.max(0, v + Math.max(0, stats.errHi))),
      parameterSummary: fullRun.summary,
    };
  };

  const partialModels: Record<ForecastMethodId, ModelEvaluation> = {};
  (Object.keys(baseRuns) as Exclude<BuiltInForecastMethodId, 'ensemble'>[]).forEach((k) => {
    partialModels[k] = makeEval(k, baseRuns[k].hold.forecast, baseRuns[k].full);
  });

  // 10. Ensemble Consensus (7a): Strictly out-of-sample nested validation!
  // Select the Top-3 base models on an earlier inner validation split inside `yTrain`
  // so the outer `effHoldout` MAPE has zero in-sample selection optimism.
  const baseKeys = Object.keys(baseRuns) as Exclude<BuiltInForecastMethodId, 'ensemble'>[];
  const innerLen = Math.min(effHoldout, Math.max(4, Math.floor(yTrain.length * 0.25)));
  const innerSplit = yTrain.length - innerLen;

  let top3Ids: Exclude<BuiltInForecastMethodId, 'ensemble'>[];
  if (innerSplit >= 8 && innerLen >= 4) {
    const yInTrain = yTrain.slice(0, innerSplit);
    const pInTrain = pTrain.slice(0, innerSplit);
    const wInTrain = wTrain.slice(0, innerSplit);
    const yInVal = yTrain.slice(innerSplit);
    const wInVal = wTrain.slice(innerSplit);
    const inValWeeks = trainHist.slice(innerSplit).map((o) => o.week);
    const inValAssumedPrices = buildAssumedFuturePrices(
      trainHist.slice(0, innerSplit),
      inValWeeks,
      settings.futurePriceStrategy,
      0,
      undefined
    );

    const innerPreds: Record<Exclude<BuiltInForecastMethodId, 'ensemble'>, number[]> = {
      arimax: fitARIMAX(yInTrain, pInTrain, wInTrain, inValAssumedPrices, wInVal).forecast,
      holt_winters: fitHoltWinters(yInTrain, wInTrain, wInVal).forecast,
      trend: fitHoltTrend(yInTrain, yInVal.length).forecast,
      theta: fitTheta(yInTrain, yInVal.length).forecast,
      ses: fitSES(yInTrain, yInVal.length).forecast,
      wma: fitWMA(yInTrain, yInVal.length).forecast,
      seasonal: fitSeasonal52(yInTrain, wInTrain, wInVal).forecast,
      linear: fitLinearOLS(yInTrain, yInVal.length).forecast,
      naive: fitNaive(yInTrain, yInVal.length).forecast,
    };

    top3Ids = [...baseKeys]
      .sort(
        (a, b) =>
          computeHoldoutStats(yInVal, innerPreds[a]).mape -
          computeHoldoutStats(yInVal, innerPreds[b]).mape
      )
      .slice(0, 3);
  } else {
    top3Ids = ['arimax', 'holt_winters', 'theta'];
  }

  const top3 = top3Ids
    .map((id) => partialModels[id])
    .filter((m): m is ModelEvaluation => Boolean(m));

  const ensHold = yTest.map((_, idx) => {
    const vals = top3.map(
      (m) => baseRuns[m.methodId as Exclude<BuiltInForecastMethodId, 'ensemble'>].hold.forecast[idx] ?? 0
    );
    return vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
  });
  const ensFitted = yFull.map((_, idx) => {
    const vals = top3.map(
      (m) => baseRuns[m.methodId as Exclude<BuiltInForecastMethodId, 'ensemble'>].full.fitted[idx] ?? 0
    );
    return vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
  });
  const ensForecast = Array.from({ length: 52 }, (_, h) => {
    const vals = top3.map((m) => m.forecast52[h] ?? 0);
    return vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
  });

  partialModels.ensemble = makeEval('ensemble', ensHold, {
    fitted: ensFitted,
    forecast: ensForecast,
    summary: `Nested-CV Top-3: ${top3.map((m) => m.shortLabel).join(' + ')}`,
  });

  // 11+. Evaluate User-Defined Custom Formula Models recursively on both holdout & 52W horizon!
  const runCustomFormulaSeries = (
    histY: number[],
    histP: number[],
    futureP: number[],
    futureW: number[],
    horizonLen: number,
    formula: string,
    mode: 'hold' | 'full'
  ): { fitted: number[]; forecast: number[] } => {
    const nH = histY.length;
    const meanAll =
      nH > 0 ? histY.reduce((a, b) => a + b, 0) / nH : 0;
    const refPrice = median(histP.filter((v) => v > 0)) || 25;
    // Local OLS slope
    const ols = fitLinearOLS(histY, 1);
    const slopeMatch = ols.summary.match(/slope=([+-]?[0-9.]+)/i);
    const slopeVal = slopeMatch ? Number(slopeMatch[1]) || 0 : 0;

    const buildVarsAt = (
      seriesSoFar: number[],
      stepH: number,
      wkOfYear: number,
      priceAtStep: number,
      stepIdxForBuiltins: number
    ): Record<string, number> => {
      const len = seriesSoFar.length;
      const getLag = (lag: number) =>
        len - lag >= 0 ? seriesSoFar[len - lag] : seriesSoFar[0] ?? 0;
      const sliceRecent = (k: number) => seriesSoFar.slice(Math.max(0, len - k));
      const avgArr = (arr: number[]) =>
        arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

      const bVal = (mId: BuiltInForecastMethodId): number => {
        if (mId === 'ensemble') {
          return mode === 'hold'
            ? ensHold[stepIdxForBuiltins] ?? getLag(1)
            : ensForecast[stepIdxForBuiltins] ?? getLag(1);
        }
        return mode === 'hold'
          ? baseRuns[mId].hold.forecast[stepIdxForBuiltins] ?? getLag(1)
          : baseRuns[mId].full.forecast[stepIdxForBuiltins] ?? getLag(1);
      };

      const safePrice = priceAtStep > 0 ? priceAtStep : refPrice;
      return {
        y_1: getLag(1),
        y_2: getLag(2),
        y_3: getLag(3),
        y_4: getLag(4),
        y_52: len >= 52 ? getLag(52) : getLag(1),
        ma_4: avgArr(sliceRecent(4)),
        ma_8: avgArr(sliceRecent(8)),
        ma_13: avgArr(sliceRecent(13)),
        median_13: median(sliceRecent(13)),
        mean_all: meanAll,
        trend: slopeVal,
        h: stepH,
        t: len + 1,
        week: wkOfYear,
        price: safePrice,
        ref_price: refPrice,
        price_ratio: refPrice > 0 ? safePrice / refPrice : 1,
        arimax: bVal('arimax'),
        ensemble: bVal('ensemble'),
        holt_winters: bVal('holt_winters'),
        holt_trend: bVal('trend'),
        theta: bVal('theta'),
        ses: bVal('ses'),
        wma: bVal('wma'),
        seasonal: bVal('seasonal'),
        linear: bVal('linear'),
        naive: bVal('naive'),
      };
    };

    // 1-step-ahead fitted values on history
    const fitted: number[] = histY.map((val, idx) => {
      if (idx === 0) return val;
      try {
        const sub = histY.slice(0, idx);
        const vars = {
          ...buildVarsAt(
            sub,
            1,
            wFull[Math.min(idx, wFull.length - 1)] ?? 1,
            histP[idx] ?? refPrice,
            0
          ),
          arimax: baseRuns.arimax.full.fitted[idx] ?? val,
          ensemble: ensFitted[idx] ?? val,
          holt_winters: baseRuns.holt_winters.full.fitted[idx] ?? val,
          holt_trend: baseRuns.trend.full.fitted[idx] ?? val,
          theta: baseRuns.theta.full.fitted[idx] ?? val,
          ses: baseRuns.ses.full.fitted[idx] ?? val,
          wma: baseRuns.wma.full.fitted[idx] ?? val,
          seasonal: baseRuns.seasonal.full.fitted[idx] ?? val,
          linear: baseRuns.linear.full.fitted[idx] ?? val,
          naive: histY[idx - 1] ?? val,
        };
        return Math.max(0, evaluateFormulaExpression(formula, vars));
      } catch {
        return val;
      }
    });

    // Recursive multi-step forecast
    const rolling = [...histY];
    const forecast: number[] = [];
    for (let h = 0; h < horizonLen; h++) {
      let pred = rolling[rolling.length - 1] ?? 0;
      try {
        const vars = buildVarsAt(
          rolling,
          h + 1,
          futureW[h] ?? 1,
          futureP[h] ?? refPrice,
          h
        );
        pred = Math.max(0, evaluateFormulaExpression(formula, vars));
      } catch {
        pred = Math.max(0, pred);
      }
      forecast.push(pred);
      rolling.push(pred);
    }

    return { fitted, forecast };
  };

  for (const cm of settings.customModels ?? []) {
    const holdCustom = runCustomFormulaSeries(
      yTrain,
      pTrain,
      holdoutAssumedPrices,
      wTest,
      yTest.length,
      cm.formula,
      'hold'
    );
    const fullCustom = runCustomFormulaSeries(
      yFull,
      pFull,
      futurePrices52,
      futureWeeks52,
      52,
      cm.formula,
      'full'
    );
    partialModels[cm.id] = makeEval(cm.id, holdCustom.forecast, {
      fitted: fullCustom.fitted,
      forecast: fullCustom.forecast,
      summary: `Formula: ${cm.formula}`,
    });
  }

  const models = partialModels;
  const sorted = Object.values(models).sort((a, b) => a.mape - b.mape);

  return {
    entityId,
    holdoutWeeks: effHoldout,
    recommendedMethodId: sorted[0]?.methodId ?? 'arimax',
    assumedFuturePrices52: futurePrices52,
    models,
  };
}

export function evaluateEntityPromotions(
  dataset: CanonicalDataset,
  entityId: string,
  settings: PlannerRuntimeSettings
): EntityPromoEvaluation {
  const ent = dataset.entities.find((e) => e.id === entityId)!;
  const obsList = dataset.observationsByEntity[entityId] ?? [];
  let activeStart = obsList.findIndex((o) => o.cleanSales > 0);
  if (activeStart < 0) activeStart = 0;

  const active = obsList.slice(activeStart);
  const X: number[][] = [];
  const yLog: number[] = [];

  active.forEach((o, i) => {
    if (o.cleanSales <= 0 || o.imputedPrice <= 0) return;
    const a1 = (2 * Math.PI * o.weekOfYear) / 52;
    const isBf = o.seasonEvent === 'Black Friday' ? 1 : 0;
    const isXmas = o.seasonEvent === 'Pre-Christmas' ? 1 : 0;
    const tNorm = i / Math.max(1, active.length - 1);
    X.push([
      1,
      Math.log(o.imputedPrice),
      tNorm,
      Math.sin(a1),
      Math.cos(a1),
      isBf,
      isXmas,
    ]);
    yLog.push(Math.log(o.cleanSales));
  });

  const { coefficients, rSquared } = solveLinearRegression(X, yLog, 0.1);
  const betaPrice = coefficients[1] ?? 0;
  const upliftPer10PctCut = (Math.pow(0.9, betaPrice) - 1) * 100;
  const marginFrac = Math.min(0.95, Math.max(0.05, settings.grossMarginPct / 100));

  const expectationTimeline: Record<string, ExpectationPoint> = {};
  const promoEvents: PromoWeekRow[] = [];
  const logResiduals: { week: string; res: number }[] = [];

  const rawPoints = active.map((o, i) => {
    const a1 = (2 * Math.PI * o.weekOfYear) / 52;
    const isBf = o.seasonEvent === 'Black Friday' ? 1 : 0;
    const isXmas = o.seasonEvent === 'Pre-Christmas' ? 1 : 0;
    const tNorm = i / Math.max(1, active.length - 1);

    const evalLog = (p: number) =>
      (coefficients[0] ?? 0) +
      betaPrice * Math.log(Math.max(0.5, p)) +
      (coefficients[2] ?? 0) * tNorm +
      (coefficients[3] ?? 0) * Math.sin(a1) +
      (coefficients[4] ?? 0) * Math.cos(a1) +
      (coefficients[5] ?? 0) * isBf +
      (coefficients[6] ?? 0) * isXmas;

    const expectedAtActual = Math.max(1, Math.exp(evalLog(o.imputedPrice)));
    const modelAtRef = Math.max(1, Math.exp(evalLog(o.regularPrice)));
    const elastRatio = Math.pow(
      o.regularPrice / Math.max(0.5, o.imputedPrice),
      Math.min(0, betaPrice)
    );
    const regularBaseline =
      o.imputedPrice < o.regularPrice && o.cleanSales > 0
        ? Math.max(1, 0.6 * modelAtRef + 0.4 * (o.cleanSales * elastRatio))
        : modelAtRef;

    const res =
      o.cleanSales > 0
        ? Math.log(o.cleanSales) - Math.log(expectedAtActual)
        : 0;
    if (o.cleanSales > 0) {
      logResiduals.push({ week: o.week, res });
    }

    return { o, expectedAtActual, regularBaseline, res };
  });

  const meanRes =
    logResiduals.reduce((a, b) => a + b.res, 0) / Math.max(1, logResiduals.length);
  const sdRes =
    Math.sqrt(
      logResiduals.reduce((a, b) => a + Math.pow(b.res - meanRes, 2), 0) /
        Math.max(1, logResiduals.length - 1)
    ) || 0.25;

  let activeEvalWeeksCount = 0;
  let anomalyWeeksCount = 0;

  rawPoints.forEach(({ o, expectedAtActual, regularBaseline, res }) => {
    const isActiveWeek = o.cleanSales > 0;
    const z = isActiveWeek ? (res - meanRes) / sdRes : 0;
    const isAnomaly = isActiveWeek && Math.abs(z) >= 1.5;
    if (isActiveWeek) {
      activeEvalWeeksCount++;
      if (isAnomaly) anomalyWeeksCount++;
    }
    const isHoliday = o.seasonEvent !== 'Regular Week';
    const isCut = o.discountPct >= settings.promoThresholdPct;

    let driver: ExpectationPoint['driver'] = 'Normal';
    if (isCut && isHoliday) driver = 'Price Cut + Holiday';
    else if (isCut) driver = 'Price Cut';
    else if (isHoliday) driver = 'Holiday Peak';
    else if (isAnomaly) driver = 'Unexplained Shift';

    expectationTimeline[o.week] = {
      week: o.week,
      actualUnits: o.cleanSales,
      expectedUnits: expectedAtActual,
      regularBaselineUnits: regularBaseline,
      deviationPct: isActiveWeek
        ? ((o.cleanSales - expectedAtActual) / Math.max(1, expectedAtActual)) * 100
        : 0,
      zScore: z,
      z,
      isAnomaly,
      driver,
    };

    if (o.cleanSales > 0 && isCut) {
      const d = Math.min(0.95, o.discountPct / 100);
      const extra = o.cleanSales - regularBaseline;
      const actualUplift = (extra / Math.max(1, regularBaseline)) * 100;
      const beRev = (d / (1 - d)) * 100;
      const beMargin = marginFrac > d ? (d / (marginFrac - d)) * 100 : null;

      const netRev = o.cleanSales * o.imputedPrice - regularBaseline * o.regularPrice;
      const unitCost = o.regularPrice * (1 - marginFrac);
      const netMargin =
        o.cleanSales * (o.imputedPrice - unitCost) -
        regularBaseline * (o.regularPrice - unitCost);

      promoEvents.push({
        entityId,
        region: ent.region,
        product: ent.product,
        week: o.week,
        actualPrice: o.imputedPrice,
        referencePrice: o.regularPrice,
        discountPct: o.discountPct,
        seasonEvent: o.seasonEvent,
        actualUnits: o.cleanSales,
        regularBaselineUnits: regularBaseline,
        extraUnits: extra,
        actualUpliftPct: actualUplift,
        breakevenRevUpliftPct: beRev,
        breakevenMarginUpliftPct: beMargin,
        netRevenueDelta: netRev,
        netMarginDelta: netMargin,
        justifiesRevenue: netRev >= 0,
        justifiesMargin: netMargin >= 0,
      });
    }
  });

  const alignedPct =
    activeEvalWeeksCount > 0
      ? ((activeEvalWeeksCount - anomalyWeeksCount) / activeEvalWeeksCount) * 100
      : 100;

  return {
    entityId,
    region: ent.region,
    product: ent.product,
    priceElasticity: betaPrice,
    upliftPer10PctCut,
    rSquared,
    r2: rSquared,
    alignedPct,
    anomalyWeeksCount,
    activeEvalWeeksCount,
    promoWeeksCount: promoEvents.length,
    justifiedRevCount: promoEvents.filter((p) => p.justifiesRevenue).length,
    justifiedMarginCount: promoEvents.filter((p) => p.justifiesMargin).length,
    totalExtraUnits: promoEvents.reduce((s, p) => s + p.extraUnits, 0),
    netRevenueImpact: promoEvents.reduce((s, p) => s + p.netRevenueDelta, 0),
    netMarginImpact: promoEvents.reduce((s, p) => s + p.netMarginDelta, 0),
    expectationTimeline,
    promoEvents,
  };
}

export function applyAggregation(values: number[], method: AggregationMethod): number {
  if (values.length === 0) return 0;
  if (method === 'count') return values.length;
  if (method === 'sum') return values.reduce((a, b) => a + b, 0);
  if (method === 'avg') return values.reduce((a, b) => a + b, 0) / values.length;
  if (method === 'min') return Math.min(...values);
  if (method === 'max') return Math.max(...values);
  return median(values);
}

export function getObservationMetricValue(
  obs: WeeklyObservation,
  metric: WidgetConfig['yMetric']
): number {
  if (metric === 'units') return obs.cleanSales;
  if (metric === 'price') return obs.imputedPrice;
  if (metric === 'revenue') return obs.cleanSales * obs.imputedPrice;
  if (metric === 'discountPct') return obs.discountPct;
  return 1;
}

export function exportForecastCsvString(
  dataset: CanonicalDataset,
  bundles: Record<string, EntityForecastBundle>,
  selectedModelByEntity: Record<string, ForecastMethodId>,
  horizonWeeks: number,
  entityIds?: string[],
  activeViewModels?: ForecastMethodId[]
): string {
  const cols =
    entityIds && entityIds.length > 0
      ? dataset.entities.filter((e) => entityIds.includes(e.id)).map((e) => e.id)
      : dataset.entities.map((e) => e.id);

  const hCount = Math.min(52, Math.max(1, Math.round(horizonWeeks)));
  const lines = [['Week', ...cols].join(',')];
  const allowedModels =
    activeViewModels && activeViewModels.length > 0 ? activeViewModels : null;

  for (let h = 0; h < hCount; h++) {
    const wk = dataset.extended52Weeks[h];
    const row = [wk];
    for (const id of cols) {
      const b = bundles[id];
      let chosen: ForecastMethodId;
      if (allowedModels && allowedModels.length === 1) {
        chosen = allowedModels[0];
      } else {
        const manual = selectedModelByEntity[id];
        if (manual && (!allowedModels || allowedModels.includes(manual))) {
          chosen = manual;
        } else if (allowedModels && b) {
          // Pick lowest-MAPE model among the models currently checked in the top bar
          const bestAllowed = [...allowedModels]
            .filter((mId) => Boolean(b.models[mId]))
            .sort(
              (a, m2) =>
                (b.models[a]?.mape ?? Infinity) - (b.models[m2]?.mape ?? Infinity)
            )[0];
          chosen = bestAllowed ?? allowedModels[0];
        } else {
          chosen = b?.recommendedMethodId ?? 'arimax';
        }
      }
      const val = b?.models[chosen]?.forecast52[h] ?? 0;
      row.push(String(Math.max(0, Math.round(val))));
    }
    lines.push(row.join(','));
  }

  return lines.join('\n');
}
