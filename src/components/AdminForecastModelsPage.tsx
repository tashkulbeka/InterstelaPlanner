'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  PenSquare,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  MODEL_CATALOG,
  validateCustomFormula,
} from '@/lib/analyticsEngine';
import type {
  BuiltInForecastMethodId,
  CanonicalDataset,
  CustomForecastModelDef,
  EntityForecastBundle,
} from '@/types/studio';

const COLOR_SWATCHES = [
  '#7c3aed',
  '#db2777',
  '#0891b2',
  '#4f46e5',
  '#059669',
  '#d97706',
  '#dc2626',
  '#334155',
];

const FORMULA_TOKENS: { token: string; label: string }[] = [
  { token: 'y_1', label: 'Last week (y_1)' },
  { token: 'y_2', label: '2W ago (y_2)' },
  { token: 'y_4', label: '4W ago (y_4)' },
  { token: 'y_52', label: 'Prior year week (y_52)' },
  { token: 'ma_4', label: '4W Moving Avg (ma_4)' },
  { token: 'ma_8', label: '8W Moving Avg (ma_8)' },
  { token: 'ma_13', label: '13W Moving Avg (ma_13)' },
  { token: 'median_13', label: '13W Median (median_13)' },
  { token: 'trend', label: 'Linear Slope (trend)' },
  { token: 'h', label: 'Horizon Step 1..52 (h)' },
  { token: 'price_ratio', label: 'Price / RefPrice (price_ratio)' },
  { token: 'arimax', label: 'ARIMAX Forecast' },
  { token: 'holt_winters', label: 'Holt-Winters Forecast' },
  { token: 'ses', label: 'SES Forecast' },
  { token: 'theta', label: 'Theta Forecast' },
];

const PRESET_FORMULAS: { name: string; formula: string; desc: string }[] = [
  {
    name: 'Price-Adjusted Momentum',
    formula: '(0.6 * ma_4 + 0.4 * ma_13) * (price_ratio ^ -1.2)',
    desc: 'Blends short/medium moving averages with an explicit -1.2 price elasticity response.',
  },
  {
    name: 'Hybrid ARIMAX + Seasonal Anchor',
    formula: '0.5 * arimax + 0.3 * holt_winters + 0.2 * y_52',
    desc: 'Combines econometric ARIMAX, Holt-Winters seasonality, and same-week last year actuals.',
  },
  {
    name: 'Damped Drift Over 8W Base',
    formula: 'ma_8 + trend * (0.9 ^ h) * h',
    desc: 'Projects damped local slope forward from a stable 8-week moving average.',
  },
];

interface AdminForecastModelsPageProps {
  dataset: CanonicalDataset;
  customModels: CustomForecastModelDef[];
  hiddenBuiltInModels: BuiltInForecastMethodId[];
  forecastBundles: Record<string, EntityForecastBundle>;
  holdoutWeeks: number;
  onSaveCustomModels: (
    next: CustomForecastModelDef[],
    newlyCreatedId?: string
  ) => void;
  onUpdateHiddenBuiltIns: (nextHidden: BuiltInForecastMethodId[]) => void;
}

export function AdminForecastModelsPage({
  dataset,
  customModels,
  hiddenBuiltInModels,
  forecastBundles,
  holdoutWeeks,
  onSaveCustomModels,
  onUpdateHiddenBuiltIns,
}: AdminForecastModelsPageProps) {
  const hiddenSet = useMemo(
    () => new Set(hiddenBuiltInModels),
    [hiddenBuiltInModels]
  );
  const visibleBuiltIns = useMemo(
    () =>
      MODEL_CATALOG.filter(
        (m) => !hiddenSet.has(m.id as BuiltInForecastMethodId)
      ),
    [hiddenSet]
  );
  const totalActiveCount = visibleBuiltIns.length + customModels.length;
  const [name, setName] = useState('');
  const [shortLabel, setShortLabel] = useState('');
  const [formula, setFormula] = useState('0.6 * arimax + 0.4 * ma_4');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(
    COLOR_SWATCHES[customModels.length % COLOR_SWATCHES.length]
  );
  const [editingId, setEditingId] = useState<string | null>(null);

  const validation = useMemo(() => validateCustomFormula(formula), [formula]);

  // Compute portfolio-average holdout MAPE & Bias across all active entities for every model
  const portfolioStats = useMemo(() => {
    const out: Record<string, { mape: number; bias: number }> = {};
    const ents = dataset.entities;
    const n = Math.max(1, ents.length);

    const allIds = [
      ...MODEL_CATALOG.map((m) => m.id),
      ...customModels.map((m) => m.id),
    ];

    allIds.forEach((mId) => {
      let mapeSum = 0;
      let biasSum = 0;
      ents.forEach((e) => {
        const ev = forecastBundles[e.id]?.models[mId];
        if (ev) {
          mapeSum += ev.mape;
          biasSum += ev.biasMpe;
        }
      });
      out[mId] = {
        mape: mapeSum / n,
        bias: biasSum / n,
      };
    });

    return out;
  }, [dataset.entities, forecastBundles, customModels]);

  const handleSaveModel = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName || !validation.valid) return;

    const cleanShort =
      shortLabel.trim() ||
      (trimmedName.length <= 16 ? trimmedName : trimmedName.slice(0, 14) + '…');

    if (editingId) {
      const updated = customModels.map((cm) =>
        cm.id === editingId
          ? {
              ...cm,
              name: trimmedName,
              shortLabel: cleanShort,
              color,
              formula: formula.trim(),
              description: description.trim() || 'User-defined custom formula model',
            }
          : cm
      );
      onSaveCustomModels(updated);
      setEditingId(null);
    } else {
      const newId = `custom_${Date.now().toString(36)}`;
      const newModel: CustomForecastModelDef = {
        id: newId,
        name: trimmedName,
        shortLabel: cleanShort,
        color,
        formula: formula.trim(),
        description: description.trim() || 'User-defined custom formula model',
        createdAt: new Date().toISOString(),
      };
      onSaveCustomModels([...customModels, newModel], newId);
    }

    setName('');
    setShortLabel('');
    setDescription('');
    setColor(COLOR_SWATCHES[(customModels.length + 1) % COLOR_SWATCHES.length]);
  };

  const startEdit = (cm: CustomForecastModelDef) => {
    setEditingId(cm.id);
    setName(cm.name);
    setShortLabel(cm.shortLabel);
    setFormula(cm.formula);
    setDescription(cm.description ?? '');
    setColor(cm.color);
  };

  const insertToken = (tok: string) => {
    setFormula((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return tok;
      if (/[+\-*/^(,]$/.test(trimmed)) return `${trimmed} ${tok}`;
      return `${trimmed} + ${tok}`;
    });
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-ink tracking-tight">
            Forecasting Models
          </h1>
          <p className="text-sm text-muted mt-1">
            Create custom mathematical forecasting models and inspect all{' '}
            {MODEL_CATALOG.length + customModels.length} active models evaluated on the{' '}
            {holdoutWeeks}-week holdout sample.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-full bg-surface border border-border px-3 py-1 font-medium text-ink tabular-nums">
            {MODEL_CATALOG.length} Included Models
          </span>
          <span className="rounded-full bg-accent-soft px-3 py-1 font-semibold text-accent tabular-nums">
            {customModels.length} Custom {customModels.length === 1 ? 'Model' : 'Models'}
          </span>
        </div>
      </div>

      {/* Add / Edit Custom Forecasting Model Card */}
      <form
        onSubmit={handleSaveModel}
        className="rounded-2xl border border-border bg-surface p-6 shadow-panel space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-ink">
              {editingId
                ? 'Edit Custom Forecasting Model'
                : `Add Custom Forecasting Model (Model #${
                    MODEL_CATALOG.length + customModels.length + 1
                  })`}
            </h2>
            <p className="text-xs text-muted mt-0.5">
              Define any formula using lagged demand, moving averages, price ratios, trend, or blends of existing models.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-muted mr-1">
              Quick Templates:
            </span>
            {PRESET_FORMULAS.map((pf) => (
              <button
                key={pf.name}
                type="button"
                onClick={() => {
                  if (!name.trim()) setName(pf.name);
                  setFormula(pf.formula);
                  setDescription(pf.desc);
                }}
                className="rounded-lg border border-border bg-subtle px-2.5 py-1 text-xs font-medium text-ink hover:border-accent hover:text-accent cursor-pointer transition-colors"
              >
                {pf.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-5 space-y-1.5">
            <label className="text-xs font-semibold text-ink">
              Model Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Model 11 · Custom Price-Weighted Blend"
              className="ui-input w-full"
            />
          </div>

          <div className="md:col-span-4 space-y-1.5">
            <label className="text-xs font-semibold text-ink">
              Short Chart Label
            </label>
            <input
              type="text"
              value={shortLabel}
              onChange={(e) => setShortLabel(e.target.value)}
              placeholder="e.g., Custom Blend"
              className="ui-input w-full"
            />
          </div>

          <div className="md:col-span-3 space-y-1.5">
            <label className="text-xs font-semibold text-ink">
              Line Color
            </label>
            <div className="flex items-center gap-1.5 pt-1">
              {COLOR_SWATCHES.map((sw) => (
                <button
                  key={sw}
                  type="button"
                  onClick={() => setColor(sw)}
                  className={`h-6 w-6 rounded-full border-2 transition-transform cursor-pointer ${
                    color === sw
                      ? 'border-ink scale-110'
                      : 'border-transparent hover:scale-105'
                  }`}
                  style={{ backgroundColor: sw }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Formula Definition Input */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-ink">
              Forecast Formula Definition *  <span className="font-normal text-muted">F(t + h) =</span>
            </label>
            {validation.valid ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-semantic-success tabular-nums">
                <Check className="w-3.5 h-3.5" />
                Valid formula · Sample output: {Math.round(validation.sampleOutput ?? 0).toLocaleString()} units
              </span>
            ) : (
              <span className="text-xs font-medium text-semantic-danger">
                {validation.error}
              </span>
            )}
          </div>

          <input
            type="text"
            required
            value={formula}
            onChange={(e) => setFormula(e.target.value)}
            placeholder="e.g., 0.5 * arimax + 0.3 * ma_4 + 0.2 * y_52"
            className="ui-input w-full text-sm font-medium"
          />

          {/* Clickable Variable Chips */}
          <div className="space-y-1.5 pt-1">
            <div className="text-[11px] font-medium text-muted">
              Click any variable or model output to insert into formula (supports +, -, *, /, ^, max(), min(), avg(), ln(), exp(), sin(), cos()):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {FORMULA_TOKENS.map((item) => (
                <button
                  key={item.token}
                  type="button"
                  onClick={() => insertToken(item.token)}
                  className="rounded-md border border-border bg-subtle px-2 py-1 text-[11px] font-medium text-ink hover:border-accent hover:bg-accent-soft/50 cursor-pointer transition-colors"
                  title={item.label}
                >
                  <span className="font-semibold text-accent">{item.token}</span>
                  <span className="text-muted ml-1">· {item.label.split(' (')[0]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-9 space-y-1.5">
            <label className="text-xs font-semibold text-ink">
              Notes / Description (Optional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain why you built this model or which SKUs it targets..."
              className="ui-input w-full"
            />
          </div>

          <div className="md:col-span-3 flex items-center justify-end gap-2">
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setName('');
                  setShortLabel('');
                  setDescription('');
                }}
                className="ui-btn ui-btn-secondary"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={!name.trim() || !validation.valid}
              className="ui-btn ui-btn-primary w-full md:w-auto"
            >
              <Plus className="w-4 h-4" />
              {editingId ? 'Update Model' : 'Add Model'}
            </button>
          </div>
        </div>
      </form>

      {/* User-Added Custom Forecasting Models */}
      {customModels.length > 0 && (
        <section className="rounded-2xl border border-border bg-surface p-6 shadow-panel space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">
              Your Custom Forecasting Models ({customModels.length})
            </h2>
            <span className="text-xs text-muted">
              Automatically available in all View Filters, Line Charts, and MAPE Tables
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {customModels.map((cm, idx) => {
              const st = portfolioStats[cm.id];
              return (
                <div
                  key={cm.id}
                  className="rounded-xl border border-accent/30 bg-accent-soft/20 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="h-3 w-3 rounded-full shrink-0"
                          style={{ backgroundColor: cm.color }}
                        />
                        <div>
                          <div className="text-sm font-semibold text-ink">
                            #{MODEL_CATALOG.length + idx + 1} · {cm.name}
                          </div>
                          <div className="text-[11px] text-muted">
                            Chart label: {cm.shortLabel}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(cm)}
                          className="rounded-lg p-1.5 text-muted hover:text-ink hover:bg-surface cursor-pointer"
                          title="Edit formula"
                        >
                          <PenSquare className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSaveCustomModels(
                              customModels.filter((x) => x.id !== cm.id)
                            )
                          }
                          className="rounded-lg p-1.5 text-muted hover:text-semantic-danger hover:bg-surface cursor-pointer"
                          title="Delete custom model"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs font-semibold text-ink tabular-nums">
                      F(t + h) = {cm.formula}
                    </div>

                    {cm.description && (
                      <p className="text-xs text-muted">{cm.description}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-border/70 text-xs tabular-nums">
                    <span className="text-muted">
                      Avg Holdout MAPE:{' '}
                      <strong className="text-ink">
                        {st ? `${st.mape.toFixed(1)}%` : '—'}
                      </strong>
                    </span>
                    <span className="text-muted">
                      Bias (MPE):{' '}
                      <strong className="text-ink">
                        {st
                          ? `${st.bias >= 0 ? '+' : ''}${st.bias.toFixed(1)}%`
                          : '—'}
                      </strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Already Included Forecasting Models (Deletable Built-In Models) */}
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Included Forecasting Models ({visibleBuiltIns.length})
            </h2>
            <p className="text-xs text-muted mt-0.5">
              Pre-built statistical and econometric models. You can delete any model to remove it from charts, filters, and benchmarks.
            </p>
          </div>
          {hiddenBuiltInModels.length > 0 && (
            <button
              type="button"
              onClick={() => onUpdateHiddenBuiltIns([])}
              className="ui-btn ui-btn-secondary text-xs"
            >
              <RotateCcw className="w-3.5 h-3.5 text-muted" />
              Restore {hiddenBuiltInModels.length} deleted{' '}
              {hiddenBuiltInModels.length === 1 ? 'model' : 'models'}
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-subtle text-muted">
                <th className="py-2.5 px-3 font-semibold">#</th>
                <th className="py-2.5 px-3 font-semibold">Model Name</th>
                <th className="py-2.5 px-3 font-semibold">Formula / Mathematical Specification</th>
                <th className="py-2.5 px-3 font-semibold">How It Works</th>
                <th className="py-2.5 px-3 font-semibold text-right">
                  Avg {holdoutWeeks}W MAPE
                </th>
                <th className="py-2.5 px-3 font-semibold text-right">Avg Bias</th>
                <th className="py-2.5 px-3 font-semibold text-right">Delete</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visibleBuiltIns.map((m, idx) => {
                const st = portfolioStats[m.id];
                const canDelete = totalActiveCount > 1;
                return (
                  <tr key={m.id} className="hover:bg-subtle/50">
                    <td className="py-3 px-3 font-semibold text-muted tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="py-3 px-3 font-semibold text-ink whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: m.color }}
                        />
                        <span>{m.name}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 font-medium text-ink">
                      <span className="inline-block rounded-md bg-subtle border border-border/80 px-2 py-1 tabular-nums">
                        {m.formula}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-muted max-w-md">
                      {m.description}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-ink tabular-nums">
                      {st ? `${st.mape.toFixed(1)}%` : '—'}
                    </td>
                    <td className="py-3 px-3 text-right text-muted tabular-nums">
                      {st
                        ? `${st.bias >= 0 ? '+' : ''}${st.bias.toFixed(1)}%`
                        : '—'}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        disabled={!canDelete}
                        onClick={() =>
                          onUpdateHiddenBuiltIns([
                            ...hiddenBuiltInModels,
                            m.id as BuiltInForecastMethodId,
                          ])
                        }
                        className="rounded-lg p-1.5 text-muted hover:text-semantic-danger hover:bg-semantic-danger-bg/60 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition-colors"
                        title={
                          canDelete
                            ? `Delete ${m.shortLabel}`
                            : 'At least one forecasting model must remain active'
                        }
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
