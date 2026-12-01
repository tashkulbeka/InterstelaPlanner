# DESIGN.md — Hafen & Home View Studio

## Mode & Visual Identity
- **Surface Mode**: `Operate`
- **Design Fusion**: Hafen & Home Streamlit Light Aesthetic (`#ffffff`, `#f4f6f9`, `#14213d`, `#1b64be`, `#e3e7ee`) + EasyPost Operational Workspace Clarity + Demand Studio Analytical Rigor.
- **Anti-Slop Contract**:
  - Zero default Tailwind indigo (`#6366f1` / `#4f46e5`).
  - Zero purple-blue gradients or gradient text.
  - Zero emojis; strictly monoline `1.6px` stroke icons (`lucide-react`).
  - Zero colored left/top border strips on cards; full `1px solid #e3e7ee` hairline borders.
  - Zero kicker/eyebrow uppercase labels above H1 headings.
  - Zero long prose "insight" callout blocks; dense tabular numerals (`tabular-nums`), semantic chips, interactive charts, and editable operational tables.

## 4-Layer Palette
1. **Neutrals (85%)**: `--bg: #f4f6f9`, `--surface: #ffffff`, `--fg: #14213d`, `--muted: #526075`, `--border: #e3e7ee`.
2. **Accent (8%)**: `--accent: #1b64be` (max 2 primary filled uses per viewport).
3. **Semantic (5%)**: `--success: #008a17`, `--warn: #b45309`, `--danger: #d92d20`.
4. **Data Categorical Palette**:
   - Actual Demand: `#14213d`
   - Regular Baseline: `#94a3b8` (dashed)
   - ARIMAX (Price & Seasonality): `#f47230`
   - Damped Holt Trend: `#1b64be`
   - Simple Exponential Smoothing: `#008a6e`
   - Seasonal (52W): `#b87400`
   - Naïve (Last Week): `#64748b`
