'use client';

import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Database,
  GitBranch,
  LayoutGrid,
  Search,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { MODEL_CATALOG } from '@/lib/analyticsEngine';

type GuideSectionId =
  | 'all'
  | 'models'
  | 'promotions'
  | 'builder'
  | 'filters'
  | 'datasets';

interface ModelDetail {
  id: string;
  name: string;
  color: string;
  formulaText: string;
  howItWorks: string;
  bestUsedFor: string;
}

const MODEL_DETAILS: ModelDetail[] = [
  {
    id: 'arimax',
    name: 'ARIMAX (Price & Seasonality)',
    color: '#1b64be',
    formulaText:
      'ln y(t) = b0 + bp · ln P(t) + bt · t + S52(w_t) + e(t),  with AR(1) residual e(t) = phi · e(t - 1) + u(t)',
    howItWorks:
      'Fits a log-linear regression combining unit price elasticity (ln P), deterministic linear trend, 52-week Fourier seasonal harmonics, structural regime indicators, and autoregressive AR(1) error correction.',
    bestUsedFor:
      'Price-elastic SKUs (such as Product 1 and Product 3) or scenario planning when simulating future price cuts or increases.',
  },
  {
    id: 'ensemble',
    name: 'Ensemble Consensus (Top-3)',
    color: '#0f766e',
    formulaText:
      'F_ens(t + h) = Sum_{m in Top3} w_m · F_m(t + h),  where w_m is proportional to 1 / MAPE_m',
    howItWorks:
      'Evaluates all individual statistical models on the held-out validation window, selects the top 3 lowest-MAPE models for that specific SKU, and blends their forecasts using inverse-MAPE weights.',
    bestUsedFor:
      'Out-of-sample forecast competitions (Task 3) where hedged multi-model combinations minimize variance and avoid single-model misspecification.',
  },
  {
    id: 'holt_winters',
    name: 'Holt-Winters (Triple Seasonal)',
    color: '#7c3aed',
    formulaText:
      'F(t + h) = (L(t) + h · b(t)) + S(t + h - 52)',
    howItWorks:
      'Decomposes demand into three smoothing equations: exponentially smoothed level L(t), local trend slope b(t), and 52-week additive seasonal indices S(t).',
    bestUsedFor:
      'Series with recurring Q4 Black Friday / Pre-Christmas peaks and multi-quarter upward or downward momentum.',
  },
  {
    id: 'trend',
    name: 'Damped Holt Trend',
    color: '#2563eb',
    formulaText:
      'L(t) = a · y(t) + (1 - a)(L(t - 1) + phi · b(t - 1)),  F(t + h) = L(t) + Sum_{j=1..h} phi^j · b(t)',
    howItWorks:
      'Tracks level and local slope via grid-searched smoothing weights (a, b), applying a damping factor phi (0.85–0.96) so multi-month projections flatten realistically instead of overshooting.',
    bestUsedFor:
      'Growing or declining items and post-regime-shift SKUs (such as Product 5 after December 2021) where recent trajectory matters.',
  },
  {
    id: 'theta',
    name: 'Theta Method',
    color: '#0284c7',
    formulaText:
      'F_theta(t + h) = 0.5 · F_LinearTrend(t + h) + 0.5 · F_SES_Curvature(t + h)',
    howItWorks:
      'Implements the M3-Competition winning Theta decomposition: combines long-term OLS drift (theta = 0 line) with Simple Exponential Smoothing of local curvature (theta = 2 line), re-seasonalized by week-of-year.',
    bestUsedFor:
      'General-purpose baseline across heterogeneous retail portfolios when balancing responsiveness and long-horizon stability.',
  },
  {
    id: 'ses',
    name: 'Simple Exponential Smoothing (SES)',
    color: '#0891b2',
    formulaText:
      'L(t) = a · y(t) + (1 - a) · L(t - 1),  F(t + h) = L(t)',
    howItWorks:
      'Computes a geometrically decaying weighted average of past observations, optimizing smoothing constant a on training error without extrapolating any trend slope.',
    bestUsedFor:
      'Mature, stationary baseline items (such as Product 4 outside promotions) with low trend and moderate random noise.',
  },
  {
    id: 'wma',
    name: 'Weighted Moving Average (8W)',
    color: '#4f46e5',
    formulaText:
      'F(t + h) = Sum_{k=0..7} (8 - k) · y(t - k) / Sum_{k=0..7} (8 - k)',
    howItWorks:
      'Averages the most recent 8 active weeks with linearly increasing weights toward the latest week, completely dropping older historical regimes.',
    bestUsedFor:
      'SKUs that experienced an abrupt assortment or channel step-change (e.g., Product 5 post-shift) where older history distorts averages.',
  },
  {
    id: 'seasonal',
    name: 'Fourier Seasonal (52W)',
    color: '#d97706',
    formulaText:
      'S52(w) = Sum_{k=1..2} [a_k · cos(2 · pi · k · w / 52) + c_k · sin(2 · pi · k · w / 52)]',
    howItWorks:
      'Extracts smooth annual calendar cycles via first- and second-order Fourier harmonics combined with deseasonalized exponential smoothing.',
    bestUsedFor:
      'Capturing smooth summer vs. winter demand waves across 1–52 week horizons without overfitting single-week spikes.',
  },
  {
    id: 'linear',
    name: 'Linear Regression Trend',
    color: '#ea580c',
    formulaText:
      'F(t + h) = intercept + slope · (t + h)',
    howItWorks:
      'Fits an Ordinary Least Squares straight line across active historical observations.',
    bestUsedFor:
      'Diagnosing long-run structural growth or erosion over the full 92-week history.',
  },
  {
    id: 'naive',
    name: 'Naïve (Last Observed)',
    color: '#64748b',
    formulaText:
      'F(t + h) = y(T)',
    howItWorks:
      'Carries the final observed historical week forward across the forecast horizon as the benchmark random-walk baseline.',
    bestUsedFor:
      'Benchmarking Forecast Value Added (FVA) — any production model should achieve a lower holdout MAPE than Naïve.',
  },
];

interface FaqItem {
  category: Exclude<GuideSectionId, 'all'>;
  categoryLabel: string;
  question: string;
  answer: string;
  bullets?: string[];
  formulaLabel?: string;
  formulaBody?: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    category: 'models',
    categoryLabel: 'Forecasting & Accuracy',
    question: 'How are Out-of-Sample MAPE, Accuracy %, and Bias (MPE) calculated?',
    answer:
      'Every model is strictly evaluated out-of-sample using time-series holdout validation. For an N-week holdout window (8, 13, or 20 weeks), the studio hides the final N historical weeks, trains all 10 models strictly on the earlier training weeks, and scores their predictions against actual held-out units (for weeks where actual demand A_t > 0):',
    formulaLabel: 'Validation Metrics (Task 3 Standard)',
    formulaBody:
      'MAPE (%) = (100 / N) × Sum |F_t - A_t| / A_t   |   Accuracy (%) = max(0%, 100% - MAPE)   |   Bias MPE (%) = (100 / N) × Sum (F_t - A_t) / A_t',
    bullets: [
      'Lower MAPE indicates higher out-of-sample forecast accuracy. Clicking "Auto-Best" in the MAPE Benchmark table automatically assigns the lowest-MAPE model to each individual SKU.',
      'Bias (MPE) diagnoses systematic error: values above +4% warn of persistent over-forecasting (excess safety stock), while values below -4% warn of under-forecasting (stockout risk).',
      'Once validated on the holdout window, the chosen model is re-estimated on 100% of available history to generate the 1–52 week operational forecast.',
    ],
  },
  {
    category: 'promotions',
    categoryLabel: 'Demand Expectation & Promo Math',
    question: 'How does the studio test whether demand aligns with expectation and separate holidays from discounts?',
    answer:
      'In Task 2, raw sales spikes can be caused by price cuts, calendar holidays (Black Friday, Pre-Christmas, Easter), or structural regime shifts. For each SKU, the studio estimates an econometric Demand Expectation curve controlling simultaneously for unit price, holiday indicators, and trend, plus a Counterfactual Regular-Price Baseline (setting P_t = Reference Price):',
    formulaLabel: 'Expectation vs. Counterfactual Regular-Price Baseline',
    formulaBody:
      'Expected Units E[y_t | P_t, Holiday_t]  vs.  Regular-Price Baseline E[y_t | P_ref, Normal Week]',
    bullets: [
      'Reference Price (P_ref): Computed via a rolling 13-week 75th percentile (default), rolling 13-week median, or full-history median to track regular shelf pricing without letting discounts drag down the baseline.',
      'Where Demand Differs from Expectation: Weeks with standardized residual |z| >= 1.75 are flagged automatically so planners can distinguish genuine holiday surges (e.g., Black Friday week 2021-11-29) and structural shifts (Product 5 from 2021-12-13) from pure price-cut volume.',
    ],
  },
  {
    category: 'promotions',
    categoryLabel: 'Demand Expectation & Promo Math',
    question: 'How do we test whether extra units sold during a price cut justify the discount?',
    answer:
      'Selling more units during a promotion does not automatically mean the discount paid back financially. For every promotional week (default >= 15% below Reference Price), the studio compares actual percentage unit uplift against both Revenue Break-Even and Gross-Margin Break-Even thresholds:',
    formulaLabel: 'Financial Break-Even Uplift Formulas (Task 2)',
    formulaBody:
      'Discount Depth d = (P_ref - P_actual) / P_ref   |   Revenue Break-Even Uplift = d / (1 - d)   |   Margin Break-Even Uplift = d / (m - d)',
    bullets: [
      'Example at d = 20% price cut and m = 45% regular gross margin: Unit volume must rise by +25.0% just to keep top-line revenue flat, and by +80.0% to preserve gross profit euros.',
      'Net Euro Impact: In the Promo Payback chart and audit table, green bars indicate promotional events where extra units generated positive incremental profit, while red bars expose margin-dilutive discounts (common on price-inelastic items like Products 2 and 4).',
    ],
  },
  {
    category: 'builder',
    categoryLabel: 'Magnetic View Builder',
    question: 'How do I build a custom dashboard view and resize or move charts on the magnetic dot grid?',
    answer:
      'Click "Build a View" in the left sidebar or "Edit Layout & Charts" on any existing dashboard to open the full-screen Magnetic View Builder:',
    bullets: [
      'Free 2D Drag & Magnetic Snap: Grab any card header to float it freely across the canvas. A dashed blue silhouette previews the nearest open grid slot; when released, the card smoothly magnetizes to the dot grid and pushes overlapping cards cleanly downward.',
      'Free Width & Length Resize: Drag the right edge of any card to adjust column width (2 to 12 columns), drag the bottom edge to adjust vertical length/height (120px to 800px in 40px steps), or drag the bottom-right corner handle to resize both dimensions simultaneously.',
      '13 Visualization Types: Click or drag Line, Bar, Area, Histogram, Pie/Donut, Scatter, Demand vs. Expectation, Promo Payback, Holdout Backtest, KPI Metric, MAPE Benchmark Table, Promo Audit Table, or Forecast Schedule onto the canvas.',
      'Custom X/Y Axes & Calculations: Select any card to configure its X-Axis (Week, Product, Region, SKU, Calendar Period, Promo Status, Unit Price), Y-Metric (Units, Price, Revenue, Discount %, Row Count), and Aggregation (Sum, Average, Count, Min, Max, Median).',
      'Export Graphs & Forecasts for Reports: Hover over any chart card and click the "PNG" button in the top-right corner to download a crisp 2x resolution chart image for PowerPoint slides, or click "Export CSV" to download the 13W–52W numerical schedule.',
    ],
  },
  {
    category: 'filters',
    categoryLabel: 'Filter Map & Controls',
    question: 'How do I connect dataset headers to filters and attach them to a view?',
    answer:
      'Open "Filter Map" under Admin & Data to visually wire raw spreadsheet columns to interactive multi-checkbox or date controls:',
    bullets: [
      'Visual Drag-Wire Mapping: Dataset headers extracted from your uploaded file appear in the left stack; active filters appear in the right stack. Drag from any header node on the left to any filter card on the right to connect them with a smooth curve.',
      'Instant New Filters: Drag a header directly onto the "+ Drop header here to create new filter" box (or click "New Filter") to spin up a new multi-checkbox dimension automatically populated with unique values from your dataset.',
      'Attaching Filters to Views: Inside the View Builder top bar, click "+ Add Filter" to toggle which filters appear at the top of that specific dashboard (including the 1–52W Horizon Slider + Calendar Date Picker and Multi-Checkbox Model Selector).',
    ],
  },
  {
    category: 'datasets',
    categoryLabel: 'Data Quality, Import & Sync',
    question: 'How does Data Quality handle empty cells and missing values?',
    answer:
      'Open "Data Quality" in the left sidebar to inspect a visual cell-by-cell completeness matrix across your entire dataset:',
    bullets: [
      'Pure Empty-Cell Detection: Every cell is scanned neutrally and flagged strictly as either a Present value or Missing data (empty cell) without pre-judging business labels.',
      '6 Analytical Cleaning Techniques: Choose between Linear Interpolation (smooth straight line between surrounding valid weeks), 4-Period Moving Average Smoothing, Forward / Backward Fill (LOCF), Series Median Imputation, Replace Empty with Zero, or Drop Incomplete Periods.',
      'Live Re-Estimation: Switching the cleaning technique immediately updates every chart, elasticity regression, and 10-model forecast across all views.',
    ],
  },
  {
    category: 'datasets',
    categoryLabel: 'Data Quality, Import & Sync',
    question: 'How do I upload new datasets or use Sync, Export, and Import?',
    answer:
      'Open "Datasets & Sync" under Admin & Data to manage both data files and saved dashboard configurations:',
    bullets: [
      'Uploading Any Dataset (.xlsx, .xls, .csv): Drag and drop either a multi-sheet matrix workbook (like Hafen & Home Sales/Prices) or a relational table (like the Hamburg & Berlin Cutlery sample with Region, Product, Week, Units, and Price columns). Headers and unique filter options are extracted automatically.',
      'Sync: Persists all custom views, magnetic layouts, filter wires, and model selections to the workspace backend.',
      'Export & Import: Click "Export" to download a portable snapshot of all your views, filters, and settings, or click "Import" to restore a saved configuration file on any machine.',
    ],
  },
];

export function FaqGuidePage() {
  const [search, setSearch] = useState('');
  const [section, setSection] = useState<GuideSectionId>('all');

  const query = search.trim().toLowerCase();

  const filteredModels = useMemo(() => {
    if (section !== 'all' && section !== 'models') return [];
    if (!query) return MODEL_DETAILS;
    return MODEL_DETAILS.filter(
      (m) =>
        m.name.toLowerCase().includes(query) ||
        m.howItWorks.toLowerCase().includes(query) ||
        m.bestUsedFor.toLowerCase().includes(query) ||
        m.formulaText.toLowerCase().includes(query)
    );
  }, [query, section]);

  const filteredFaqs = useMemo(() => {
    return FAQ_ITEMS.filter((item) => {
      if (section !== 'all' && item.category !== section) return false;
      if (!query) return true;
      const haystack = [
        item.categoryLabel,
        item.question,
        item.answer,
        item.formulaBody ?? '',
        ...(item.bullets ?? []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [query, section]);

  const tabs: { id: GuideSectionId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'all', label: 'All Topics', icon: BookOpen },
    { id: 'models', label: `Forecasting Models (${MODEL_CATALOG.length})`, icon: TrendingUp },
    { id: 'promotions', label: 'Expectation & Promo Payback', icon: ShieldCheck },
    { id: 'builder', label: 'Magnetic View Builder', icon: LayoutGrid },
    { id: 'filters', label: 'Filter Map', icon: GitBranch },
    { id: 'datasets', label: 'Data Quality & Sync', icon: Database },
  ];

  return (
    <div className="max-w-[1240px] mx-auto space-y-6">
      {/* Header & Search */}
      <div className="ui-card p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-ink tracking-tight">
              Platform Guide, Methodology & FAQ
            </h1>
            <p className="text-sm text-muted max-w-[72ch]">
              Complete reference covering all 10 statistical forecasting models, out-of-sample MAPE validation, demand expectation vs. discount break-even math, magnetic view building, filter wiring, and dataset import/export.
            </p>
          </div>

          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search models, MAPE, filters, export..."
              className="ui-input pl-9 w-full"
            />
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = section === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSection(t.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-accent text-white shadow-xs'
                    : 'bg-subtle text-ink hover:bg-border/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 10 Forecasting Models Reference Table / Cards */}
      {filteredModels.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-base font-semibold text-ink">
              10 Statistical & Econometric Forecasting Models
            </h2>
            <span className="text-xs text-muted tabular-nums">
              {filteredModels.length} of {MODEL_DETAILS.length} models shown
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredModels.map((m, idx) => (
              <div key={m.id} className="ui-card p-5 space-y-2.5 flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-3 w-3 rounded-full shrink-0"
                        style={{ backgroundColor: m.color }}
                      />
                      <h3 className="text-sm font-semibold text-ink">
                        {String(idx + 1).padStart(2, '0')}. {m.name}
                      </h3>
                    </div>
                  </div>

                  <div className="rounded-lg bg-subtle px-3 py-2 text-xs font-medium text-ink border border-border/70 tabular-nums">
                    {m.formulaText}
                  </div>

                  <p className="text-[13px] text-ink/90 leading-relaxed">
                    {m.howItWorks}
                  </p>
                </div>

                <div className="pt-2 border-t border-border/70 text-xs text-muted">
                  <span className="font-semibold text-ink">Best suited for: </span>
                  {m.bestUsedFor}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Detailed Functional & Mathematical FAQs */}
      {filteredFaqs.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-ink px-1">
            Methodology & Feature Walkthroughs
          </h2>

          <div className="space-y-4">
            {filteredFaqs.map((item, idx) => (
              <div key={idx} className="ui-card p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded-md bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-accent">
                    {item.categoryLabel}
                  </span>
                </div>

                <h3 className="text-base font-semibold text-ink">
                  {item.question}
                </h3>

                <p className="text-sm text-ink/90 leading-relaxed max-w-[78ch]">
                  {item.answer}
                </p>

                {item.formulaBody && (
                  <div className="rounded-xl bg-subtle p-3.5 border border-border space-y-1">
                    {item.formulaLabel && (
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        {item.formulaLabel}
                      </div>
                    )}
                    <div className="text-sm font-semibold text-ink tabular-nums">
                      {item.formulaBody}
                    </div>
                  </div>
                )}

                {item.bullets && item.bullets.length > 0 && (
                  <ul className="space-y-2 pt-1">
                    {item.bullets.map((b, bIdx) => (
                      <li
                        key={bIdx}
                        className="flex items-start gap-2.5 text-[13px] text-ink/90 leading-relaxed max-w-[80ch]"
                      >
                        <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-accent shrink-0" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {filteredModels.length === 0 && filteredFaqs.length === 0 && (
        <div className="ui-card p-10 text-center space-y-2">
          <div className="text-sm font-semibold text-ink">
            No matching topics for &ldquo;{search}&rdquo;
          </div>
          <p className="text-xs text-muted">
            Try searching for ARIMAX, MAPE, break-even, filter map, resize, or missing data.
          </p>
        </div>
      )}
    </div>
  );
}
