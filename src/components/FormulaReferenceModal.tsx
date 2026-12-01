'use client';

import React, { useState } from 'react';
import { BookOpen, Search, X } from 'lucide-react';

interface FormulaReferenceModalProps {
  open: boolean;
  onClose: () => void;
}

const REFERENCE_ITEMS = [
  {
    cat: 'Forecasting',
    title: '5 Statistical Forecasting Models',
    formula: `1. Naïve (Last Week):          F(t+h) = y(t)
2. Simple Exp. Smoothing (SES): L(t) = α·y(t) + (1-α)·L(t-1),  F(t+h) = L(t)
3. Damped Holt Trend:           L(t) = α·y(t) + (1-α)(L(t-1)+φ·b(t-1)),  b(t) = β(L(t)-L(t-1)) + (1-β)φ·b(t-1)
4. Seasonal (52W Fourier+SES):  F(t+h) = L_deseas(t) × S_52(week_of_year)
5. ARIMAX (Price & Seasonality): ln y(t) = β_0 + β_p·ln P(t) + β_t·t + S_52(w_t) + η_t,  η_t = φ_1·η_(t-1) + ε_t`,
  },
  {
    cat: 'Accuracy',
    title: 'Out-of-Sample MAPE, Accuracy & Bias (MPE)',
    formula: `MAPE (%) = (100 / N) · Σ |F_t - A_t| / A_t     (evaluated strictly on A_t > 0 across 8W/13W/20W holdout)
Accuracy = max(0, 100% - MAPE)
Bias MPE = (100 / N) · Σ (F_t - A_t) / A_t     (> +4%: Over-forecasts, < -4%: Under-forecasts)`,
  },
  {
    cat: 'Promotions',
    title: 'Reference Price, Counterfactual Baseline & Break-Even Uplift',
    formula: `Reference Price P_ref: Rolling 13W 75th percentile (default), Rolling 13W Median, or Full Median
Discount Depth d     = (P_ref - P_actual) / P_ref
Revenue Break-Even   = d / (1 - d)
Gross Margin BE      = d / (m - d)   where m = regular gross margin fraction (if m > d)`,
  },
  {
    cat: 'Data',
    title: 'Pre-Launch Zeros, Missing Prices & Structural Regime Shifts',
    formula: `• Pre-launch leading zero-unit weeks excluded from model fitting & elasticity regression
• Missing positive-sale prices imputed via Linear Interpolation, LOCF, or Series Median
• Structural >3.2× median step shifts flagged and controlled via regime indicator & recency weighting`,
  },
];

export function FormulaReferenceModal({
  open,
  onClose,
}: FormulaReferenceModalProps) {
  const [query, setQuery] = useState('');
  if (!open) return null;

  const filtered = REFERENCE_ITEMS.filter(
    (item) =>
      !query.trim() ||
      item.title.toLowerCase().includes(query.toLowerCase()) ||
      item.formula.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4">
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-xl border border-border bg-surface shadow-modal overflow-hidden">
        <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-4 h-4 text-accent" strokeWidth={1.8} />
            <h2 className="text-sm font-bold text-ink">
              Methodology & Formula Reference
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-muted hover:text-ink"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-border">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search models, MAPE, break-even formulas..."
              className="w-full rounded-md border border-border bg-subtle pl-8 pr-3 py-1.5 text-xs text-ink focus:border-accent focus:bg-surface focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {filtered.map((item) => (
            <div
              key={item.title}
              className="rounded-lg border border-border bg-surface p-3.5 space-y-2"
            >
              <div className="flex items-center gap-2">
                <span className="rounded bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent">
                  {item.cat}
                </span>
                <span className="text-xs font-bold text-ink">{item.title}</span>
              </div>
              <pre className="rounded border border-border bg-subtle p-2.5 font-mono text-[11px] text-ink overflow-x-auto leading-relaxed">
                {item.formula}
              </pre>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
