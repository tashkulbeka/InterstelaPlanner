'use client';

import React, { useRef, useState } from 'react';
import type { ChartStyleType } from '@/types/studio';

export interface SvgSeriesSpec {
  key: string;
  label: string;
  color: string;
  dashed?: boolean;
  asBar?: boolean;
  strokeWidth?: number;
}

export interface TimeChartPoint {
  week: string;
  fullWeek: string;
  isForecast?: boolean;
  isPromo?: boolean;
  isImputed?: boolean;
  ciLow?: number | null;
  ciHigh?: number | null;
  values: Record<string, number | null | undefined>;
}

interface SeriesTimeChartProps {
  data: TimeChartPoint[];
  series: SvgSeriesSpec[];
  height: number;
  chartStyle: ChartStyleType;
  showConfidence?: boolean;
  showPromoBands?: boolean;
  showImputedDots?: boolean;
  imputedSeriesKey?: string;
  yPrefix?: string;
  forecastStartIndex?: number;
}

function formatAxisVal(v: number, prefix = ''): string {
  if (Math.abs(v) >= 1_000_000) return `${prefix}${(v / 1_000_000).toFixed(1)}M`;
  if (Math.abs(v) >= 1_000) return `${prefix}${(v / 1_000).toFixed(1)}k`;
  if (prefix === '€') return `€${v.toFixed(0)}`;
  return `${prefix}${Math.round(v)}`;
}

export function SeriesTimeChart({
  data,
  series,
  height,
  chartStyle,
  showConfidence = false,
  showPromoBands = false,
  showImputedDots = false,
  imputedSeriesKey,
  yPrefix = '',
  forecastStartIndex,
}: SeriesTimeChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const W = 920;
  const H = height;
  const padL = 56;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  if (data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-muted"
        style={{ height }}
      >
        No data in selected range
      </div>
    );
  }

  let maxVal = 0;
  let minVal = Infinity;

  data.forEach((pt) => {
    series.forEach((s) => {
      const v = pt.values[s.key];
      if (v !== null && v !== undefined && Number.isFinite(v)) {
        if (v > maxVal) maxVal = v;
        if (v < minVal) minVal = v;
      }
    });
    if (showConfidence && pt.ciHigh !== null && pt.ciHigh !== undefined) {
      if (pt.ciHigh > maxVal) maxVal = pt.ciHigh;
    }
  });

  if (!Number.isFinite(minVal)) minVal = 0;
  const yMin = yPrefix === '€' ? Math.max(0, Math.floor(minVal * 0.85)) : 0;
  const yMax = Math.max(yMin + 10, maxVal * 1.1);

  const xAt = (i: number) =>
    data.length <= 1 ? padL + plotW / 2 : padL + (i / (data.length - 1)) * plotW;
  const yAt = (v: number) =>
    padT + plotH - ((v - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(
    (t) => yMin + t * (yMax - yMin)
  );
  const xTickStep = Math.max(1, Math.ceil(data.length / 8));

  // Confidence polygon path
  let ciPolygonPoints = '';
  if (showConfidence) {
    const upperPts: string[] = [];
    const lowerPts: string[] = [];
    data.forEach((pt, idx) => {
      if (
        pt.ciHigh !== null &&
        pt.ciHigh !== undefined &&
        pt.ciLow !== null &&
        pt.ciLow !== undefined
      ) {
        upperPts.push(`${xAt(idx).toFixed(1)},${yAt(pt.ciHigh).toFixed(1)}`);
        lowerPts.unshift(`${xAt(idx).toFixed(1)},${yAt(pt.ciLow).toFixed(1)}`);
      }
    });
    if (upperPts.length >= 2) {
      ciPolygonPoints = [...upperPts, ...lowerPts].join(' ');
    }
  }

  const buildLineAndArea = (key: string) => {
    const segments: { line: string; area: string }[] = [];
    let curPts: { x: number; y: number }[] = [];

    const flush = () => {
      if (curPts.length >= 2) {
        const line = curPts
          .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
          .join(' ');
        const baseY = yAt(yMin).toFixed(1);
        const area = `${line} L${curPts[curPts.length - 1].x.toFixed(
          1
        )},${baseY} L${curPts[0].x.toFixed(1)},${baseY} Z`;
        segments.push({ line, area });
      }
      curPts = [];
    };

    data.forEach((pt, idx) => {
      const v = pt.values[key];
      if (v !== null && v !== undefined && Number.isFinite(v)) {
        curPts.push({ x: xAt(idx), y: yAt(v) });
      } else {
        flush();
      }
    });
    flush();
    return segments;
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
    const clamped = Math.max(padL, Math.min(padL + plotW, relX));
    const idx = Math.round(((clamped - padL) / Math.max(1, plotW)) * (data.length - 1));
    setHoverIdx(Math.max(0, Math.min(data.length - 1, idx)));
  };

  const barWidth = Math.max(2.5, Math.min(14, (plotW / Math.max(1, data.length)) * 0.66));
  const hovered = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="relative flex flex-col h-full select-none">
      {/* Compact Legend */}
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 px-2 pb-1 text-[11px] text-muted">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2 w-3.5 rounded-sm"
              style={{
                backgroundColor: s.color,
                opacity: s.dashed ? 0.65 : 1,
              }}
            />
            <span className="font-medium text-ink">{s.label}</span>
          </span>
        ))}
        {showConfidence && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-3.5 rounded-sm bg-[#f47230]/20 border border-[#f47230]/40" />
            <span>80% Band</span>
          </span>
        )}
        {showPromoBands && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-3.5 rounded-sm bg-[#1b64be]/10" />
            <span>Promo Week</span>
          </span>
        )}
      </div>

      <div className="relative flex-1 min-h-0">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="w-full h-full overflow-visible"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Horizontal Grid & Y Labels */}
          {yTicks.map((tv, idx) => {
            const y = yAt(tv);
            return (
              <g key={idx}>
                <line
                  x1={padL}
                  x2={W - padR}
                  y1={y}
                  y2={y}
                  stroke="#eef1f6"
                  strokeWidth={1}
                />
                <text
                  x={padL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize={11}
                  fill="#526075"
                >
                  {formatAxisVal(tv, yPrefix)}
                </text>
              </g>
            );
          })}

          {/* Shaded Promotion Weeks */}
          {showPromoBands &&
            data.map((pt, idx) =>
              pt.isPromo ? (
                <rect
                  key={`pro-${idx}`}
                  x={xAt(idx) - barWidth / 2}
                  y={padT}
                  width={barWidth}
                  height={plotH}
                  fill="#1b64be"
                  fillOpacity={0.09}
                />
              ) : null
            )}

          {/* Forecast Horizon Divider */}
          {forecastStartIndex !== undefined &&
            forecastStartIndex > 0 &&
            forecastStartIndex < data.length && (
              <g>
                <rect
                  x={xAt(forecastStartIndex)}
                  y={padT}
                  width={W - padR - xAt(forecastStartIndex)}
                  height={plotH}
                  fill="#f8fafd"
                  fillOpacity={0.65}
                />
                <line
                  x1={xAt(forecastStartIndex)}
                  x2={xAt(forecastStartIndex)}
                  y1={padT}
                  y2={padT + plotH}
                  stroke="#94a3b8"
                  strokeDasharray="4 4"
                  strokeWidth={1.2}
                />
              </g>
            )}

          {/* 80% Confidence Band */}
          {ciPolygonPoints && (
            <polygon
              points={ciPolygonPoints}
              fill="#f47230"
              fillOpacity={0.14}
              stroke="#f47230"
              strokeOpacity={0.28}
              strokeWidth={0.8}
            />
          )}

          {/* Series Rendering */}
          {series.map((s) => {
            const renderBars =
              s.asBar ||
              chartStyle === 'bar' ||
              (chartStyle === 'composed' && s.key === 'actual');

            if (renderBars && !s.dashed) {
              return (
                <g key={s.key}>
                  {data.map((pt, idx) => {
                    const v = pt.values[s.key];
                    if (v === null || v === undefined || !Number.isFinite(v)) {
                      return null;
                    }
                    const y = yAt(v);
                    const h = Math.max(1, yAt(yMin) - y);
                    return (
                      <rect
                        key={idx}
                        x={xAt(idx) - barWidth / 2}
                        y={y}
                        width={barWidth}
                        height={h}
                        fill={s.color}
                        fillOpacity={0.82}
                        rx={1.5}
                      />
                    );
                  })}
                </g>
              );
            }

            const segs = buildLineAndArea(s.key);
            return (
              <g key={s.key}>
                {chartStyle === 'area' &&
                  !s.dashed &&
                  segs.map((seg, i) => (
                    <path
                      key={`area-${i}`}
                      d={seg.area}
                      fill={s.color}
                      fillOpacity={0.12}
                    />
                  ))}
                {segs.map((seg, i) => (
                  <path
                    key={`ln-${i}`}
                    d={seg.line}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={s.strokeWidth ?? (s.dashed ? 1.5 : 2.2)}
                    strokeDasharray={s.dashed ? '4 4' : undefined}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
              </g>
            );
          })}

          {/* Imputed Price Dots */}
          {showImputedDots &&
            imputedSeriesKey &&
            data.map((pt, idx) => {
              const v = pt.values[imputedSeriesKey];
              if (!pt.isImputed || v === null || v === undefined) return null;
              return (
                <circle
                  key={`imp-${idx}`}
                  cx={xAt(idx)}
                  cy={yAt(v)}
                  r={4}
                  fill="#d92d20"
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
              );
            })}

          {/* X Axis Line & Labels */}
          <line
            x1={padL}
            x2={W - padR}
            y1={padT + plotH}
            y2={padT + plotH}
            stroke="#cbd3e1"
            strokeWidth={1}
          />
          {data.map((pt, idx) => {
            const isLast = idx === data.length - 1;
            const tooCloseToLast = !isLast && data.length - 1 - idx < xTickStep * 0.65;
            if ((idx % xTickStep !== 0 || tooCloseToLast) && !isLast) return null;
            return (
              <text
                key={idx}
                x={xAt(idx)}
                y={H - 8}
                textAnchor="middle"
                fontSize={10.5}
                fill="#526075"
              >
                {pt.week}
              </text>
            );
          })}

          {/* Hover Crosshair & Active Dots */}
          {hoverIdx !== null && hovered && (
            <g>
              <line
                x1={xAt(hoverIdx)}
                x2={xAt(hoverIdx)}
                y1={padT}
                y2={padT + plotH}
                stroke="#14213d"
                strokeOpacity={0.35}
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              {series.map((s) => {
                const v = hovered.values[s.key];
                if (v === null || v === undefined || !Number.isFinite(v)) return null;
                return (
                  <circle
                    key={s.key}
                    cx={xAt(hoverIdx)}
                    cy={yAt(v)}
                    r={4}
                    fill={s.color}
                    stroke="#ffffff"
                    strokeWidth={1.5}
                  />
                );
              })}
            </g>
          )}
        </svg>

        {/* Floating Tooltip */}
        {hoverIdx !== null && hovered && (
          <div
            className="pointer-events-none absolute top-2 z-20 rounded-lg border border-border bg-surface/95 px-3 py-2 text-xs shadow-modal backdrop-blur-sm"
            style={{
              left: hoverIdx > data.length * 0.62 ? 'auto' : 68,
              right: hoverIdx > data.length * 0.62 ? 20 : 'auto',
            }}
          >
            <div className="font-mono font-bold text-ink mb-1 tabular-nums">
              {hovered.fullWeek}
              {hovered.isForecast ? ' (Forecast)' : ''}
            </div>
            <div className="space-y-0.5">
              {series.map((s) => {
                const v = hovered.values[s.key];
                if (v === null || v === undefined || !Number.isFinite(v)) return null;
                return (
                  <div
                    key={s.key}
                    className="flex items-center justify-between gap-4 tabular-nums"
                  >
                    <span className="inline-flex items-center gap-1.5 text-muted">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: s.color }}
                      />
                      {s.label}:
                    </span>
                    <span className="font-semibold text-ink">
                      {yPrefix === '€'
                        ? `€${v.toFixed(2)}`
                        : Math.round(v).toLocaleString()}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export interface PromoBarItem {
  label: string;
  fullWeek: string;
  entityId: string;
  actual: number;
  baseline: number;
  netRev: number;
  paysOff: boolean;
}

export function PromoUpliftSvgChart({
  rows,
  height,
}: {
  rows: PromoBarItem[];
  height: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const W = 760;
  const H = height;
  const padL = 52;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  if (rows.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-muted"
        style={{ height }}
      >
        No promotion weeks in current filter scope.
      </div>
    );
  }

  const maxY =
    Math.max(...rows.map((r) => Math.max(r.actual, r.baseline)), 10) * 1.12;
  const xAt = (i: number) =>
    padL + ((i + 0.5) / Math.max(1, rows.length)) * plotW;
  const yAt = (v: number) => padT + plotH - (v / maxY) * plotH;
  const barW = Math.max(4, Math.min(20, (plotW / rows.length) * 0.64));

  const baselinePath = rows
    .map(
      (r, idx) =>
        `${idx === 0 ? 'M' : 'L'}${xAt(idx).toFixed(1)},${yAt(r.baseline).toFixed(1)}`
    )
    .join(' ');

  const hovered = hoverIdx !== null ? rows[hoverIdx] : null;
  const tickStep = Math.max(1, Math.ceil(rows.length / 6));

  return (
    <div className="relative flex flex-col h-full select-none">
      <div className="flex items-center gap-4 px-2 pb-1 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#008a17]" />
          <span className="text-ink font-medium">Revenue-Accretive Promo</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#d92d20]" />
          <span className="text-ink font-medium">Revenue-Dilutive Promo</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 bg-[#14213d]" />
          <span className="text-ink font-medium">Regular-Price Baseline</span>
        </span>
      </div>

      <div className="relative flex-1 min-h-0">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full h-full">
          {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
            const v = t * maxY;
            const y = yAt(v);
            return (
              <g key={i}>
                <line
                  x1={padL}
                  x2={W - padR}
                  y1={y}
                  y2={y}
                  stroke="#eef1f6"
                />
                <text
                  x={padL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize={11}
                  fill="#526075"
                >
                  {formatAxisVal(v)}
                </text>
              </g>
            );
          })}

          {rows.map((r, idx) => {
            const y = yAt(r.actual);
            const h = Math.max(1, yAt(0) - y);
            return (
              <rect
                key={idx}
                x={xAt(idx) - barW / 2}
                y={y}
                width={barW}
                height={h}
                rx={2}
                fill={r.paysOff ? '#008a17' : '#d92d20'}
                fillOpacity={hoverIdx === idx ? 1 : 0.82}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            );
          })}

          <path
            d={baselinePath}
            fill="none"
            stroke="#14213d"
            strokeWidth={2}
            strokeLinecap="round"
          />

          <line
            x1={padL}
            x2={W - padR}
            y1={padT + plotH}
            y2={padT + plotH}
            stroke="#cbd3e1"
          />
          {rows.map((r, idx) =>
            idx % tickStep === 0 ? (
              <text
                key={idx}
                x={xAt(idx)}
                y={H - 8}
                textAnchor="middle"
                fontSize={10}
                fill="#526075"
              >
                {r.label}
              </text>
            ) : null
          )}
        </svg>

        {hovered && (
          <div className="pointer-events-none absolute top-2 right-4 z-20 rounded-lg border border-border bg-surface/95 px-3 py-2 text-xs shadow-modal">
            <div className="font-bold text-ink">
              {hovered.entityId} · {hovered.fullWeek}
            </div>
            <div className="mt-1 space-y-0.5 tabular-nums">
              <div>Actual: {hovered.actual.toLocaleString()} u</div>
              <div>Baseline: {hovered.baseline.toLocaleString()} u</div>
              <div
                className={
                  hovered.paysOff
                    ? 'font-semibold text-semantic-success'
                    : 'font-semibold text-semantic-danger'
                }
              >
                Net Rev Δ: {hovered.netRev >= 0 ? '+' : ''}€
                {hovered.netRev.toLocaleString()}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export interface ScatterItem {
  logPriceRatio: number;
  logUnitRatio: number;
  week: string;
  discountPct: number;
  entity: string;
}

export function ElasticitySvgScatter({
  points,
  slopeBeta,
  height,
}: {
  points: ScatterItem[];
  slopeBeta: number;
  height: number;
}) {
  const [hovered, setHovered] = useState<ScatterItem | null>(null);
  const W = 560;
  const H = height;
  const padL = 48;
  const padR = 18;
  const padT = 18;
  const padB = 32;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  if (points.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-muted"
        style={{ height }}
      >
        No price-volume observations
      </div>
    );
  }

  const xs = points.map((p) => p.logPriceRatio);
  const ys = points.map((p) => p.logUnitRatio);
  const xMin = Math.min(-0.45, ...xs) * 1.08;
  const xMax = Math.max(0.15, ...xs) * 1.08;
  const yMin = Math.min(-0.8, ...ys) * 1.08;
  const yMax = Math.max(0.8, ...ys) * 1.08;

  const xAt = (v: number) =>
    padL + ((v - xMin) / Math.max(1e-6, xMax - xMin)) * plotW;
  const yAt = (v: number) =>
    padT + plotH - ((v - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;

  const lineY1 = Math.max(yMin, Math.min(yMax, slopeBeta * xMin));
  const lineY2 = Math.max(yMin, Math.min(yMax, slopeBeta * xMax));

  return (
    <div className="relative flex flex-col h-full select-none">
      <div className="flex items-center justify-between px-2 pb-1 text-[11px] text-muted">
        <span>X: ln(Actual Price / Ref Price)</span>
        <span>Y: Seasonally Adjusted ln(Units)</span>
      </div>
      <div className="relative flex-1 min-h-0">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full h-full">
          <rect
            x={padL}
            y={padT}
            width={plotW}
            height={plotH}
            fill="#f8fafd"
            stroke="#e3e7ee"
          />
          {xMin < 0 && xMax > 0 && (
            <line
              x1={xAt(0)}
              x2={xAt(0)}
              y1={padT}
              y2={padT + plotH}
              stroke="#cbd3e1"
              strokeDasharray="3 3"
            />
          )}
          {yMin < 0 && yMax > 0 && (
            <line
              x1={padL}
              x2={padL + plotW}
              y1={yAt(0)}
              y2={yAt(0)}
              stroke="#cbd3e1"
              strokeDasharray="3 3"
            />
          )}

          {/* OLS Elasticity Fit Line */}
          <line
            x1={xAt(xMin)}
            y1={yAt(lineY1)}
            x2={xAt(xMax)}
            y2={yAt(lineY2)}
            stroke="#f47230"
            strokeWidth={2.2}
          />

          {/* Observation Dots */}
          {points.slice(0, 450).map((pt, idx) => (
            <circle
              key={idx}
              cx={xAt(pt.logPriceRatio)}
              cy={yAt(pt.logUnitRatio)}
              r={3.5}
              fill={pt.discountPct >= 15 ? '#f47230' : '#1b64be'}
              fillOpacity={0.65}
              onMouseEnter={() => setHovered(pt)}
              onMouseLeave={() => setHovered(null)}
            />
          ))}

          {/* Axis Labels */}
          {[-0.4, -0.2, 0, 0.1].map((xv) =>
            xv >= xMin && xv <= xMax ? (
              <text
                key={xv}
                x={xAt(xv)}
                y={H - 8}
                textAnchor="middle"
                fontSize={10.5}
                fill="#526075"
              >
                {xv.toFixed(1)}
              </text>
            ) : null
          )}
          {[-0.6, 0, 0.6].map((yv) =>
            yv >= yMin && yv <= yMax ? (
              <text
                key={yv}
                x={padL - 6}
                y={yAt(yv) + 3.5}
                textAnchor="end"
                fontSize={10.5}
                fill="#526075"
              >
                {yv.toFixed(1)}
              </text>
            ) : null
          )}
        </svg>

        {hovered && (
          <div className="pointer-events-none absolute top-2 right-3 z-20 rounded-lg border border-border bg-surface/95 px-2.5 py-1.5 text-[11px] shadow-modal tabular-nums">
            <div className="font-bold text-ink">
              {hovered.entity} · {hovered.week}
            </div>
            <div>Cut: -{hovered.discountPct}%</div>
            <div>
              ln(P/P₀): {hovered.logPriceRatio.toFixed(2)} · ln(Q):{' '}
              {hovered.logUnitRatio.toFixed(2)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
