# InterstelaPlanner — Supply Chain View Studio

Configurable Demand Planning, Promotion Elasticity & Multi-Model Forecasting Studio built with **Next.js (App Router) + React + TypeScript + Tailwind CSS**, ready for zero-config deployment on **Vercel**.

## Core Capabilities

- **Admin Dataset & Schema Hub**:
  - Upload any `.xlsx`, `.xls`, or `.csv` dataset (supports both multi-sheet wide matrices such as `Sales in unit` + `Prices in Euro` and standard flat/relational tables).
  - Automatic column header & data-type extraction with interactive **Header-to-Filter Mapping** (toggle any header into a Multi-Checkbox filter or assign Time, Entity, Volume, or Price roles).
- **Pop-up View Constructor & Saved Views**:
  - Click **`Create View`** or **`Customize View`** to configure filter controls, **1–52W Forecast & Lookback Sliders**, **Calendar Date Pickers**, **Multi-Checkbox Forecasting Models**, and customizable **Graph & Table blocks** (line, area, bar, composed, log-log elasticity scatter, visible columns, half/full grid widths, and block ordering).
- **5 Forecasting Models & Promotion Economics**:
  - `ARIMAX (Price & Seasonality)`, `Damped Holt Trend`, `Simple Exponential Smoothing (SES)`, `Seasonal (52W Fourier + SES)`, and `Naïve (Last Week)` evaluated on out-of-sample holdout windows (`8W / 13W / 20W`) with `MAPE %` and `Bias (MPE %)`.
  - Live inline **Weekly Price What-If Simulator**, Counterfactual Regular-Price Baseline, Revenue (`d/(1-d)`) & Gross-Margin (`d/(m-d)`) Break-Even Audit, and `1–52W` CSV Export.
- **Google Sheets / Excel (`.xlsx`) Backend**:
  - Persists `SavedViews`, `FilterDefinitions`, `ForecastConfig`, and `AuditLog` to a 5-sheet `.xlsx` workbook (`data/backend_store.xlsx`) and syncs with Google Sheets via environment variables (`.env.example`) or an optional zero-key Apps Script webhook. **No API keys or secrets are stored in this repository.**

## Local Development

```bash
npm install
npm run dev
```

## Vercel Deployment

Import this repository directly into Vercel (`Framework Preset: Next.js`). Optional Google Sheets cloud sync variables are documented in `.env.example`.
