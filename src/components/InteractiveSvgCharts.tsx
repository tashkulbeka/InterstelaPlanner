'use client';

import React, { useEffect, useId, useRef, useState } from 'react';

const SLICE_PALETTE = [
  '#1b64be',
  '#e85d04',
  '#0f766e',
  '#b45309',
  '#0284c7',
  '#15803d',
  '#be123c',
  '#334155',
  '#65a30d',
  '#64748b',
];

function useMeasuredWidth(fallback = 620) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(fallback);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 80) setWidth(Math.round(w));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return { ref, width };
}

/** Measures the real pixel height available to the plot area (below any wrapped legend). */
function useMeasuredHeight(fallback: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(fallback);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 60) setHeight(Math.floor(h));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return { ref, height };
}

export function fmtVal(v: number, isCurrency = false, isPct = false): string {
  if (!Number.isFinite(v)) return '0';
  if (isPct) return `${v.toFixed(1)}%`;
  const prefix = isCurrency ? '€' : '';
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${prefix}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}${prefix}${(abs / 1_000).toFixed(1)}k`;
  if (isCurrency) return `${sign}€${abs.toFixed(2)}`;
  if (abs < 10 && Math.round(abs) !== abs) return `${sign}${abs.toFixed(2)}`;
  return `${sign}${Math.round(abs).toLocaleString('en-US')}`;
}

export type PeakDayEvent = 'Regular Week' | 'Black Friday' | 'Pre-Christmas' | 'Easter';

export const PEAK_BAND_STYLES: Record<
  Exclude<PeakDayEvent, 'Regular Week'>,
  { fill: string; label: string; dot: string }
> = {
  'Black Friday': {
    fill: '#ede9fe',
    dot: '#8b5cf6',
    label: 'Black Friday / Cyber week',
  },
  'Pre-Christmas': {
    fill: '#ffe4e6',
    dot: '#f43f5e',
    label: '1–21 December (Pre-Christmas)',
  },
  Easter: {
    fill: '#dcfce7',
    dot: '#10b981',
    label: 'Easter',
  },
};

export interface CartesianSeries {
  key: string;
  label: string;
  color: string;
  dashed?: boolean;
}

export interface CartesianPoint {
  xLabel: string;
  fullLabel: string;
  isForecast?: boolean;
  isPromo?: boolean;
  seasonEvent?: PeakDayEvent;
  ciLow?: number | null;
  ciHigh?: number | null;
  values: Record<string, number | null | undefined>;
}

/**
 * 1. Line / Bar / Area Cartesian Chart (1:1 pixel-measured SVG — never collapses)
 */
export function UniversalCartesianChart({
  data,
  series,
  mode,
  svgHeight,
  showConfidence = false,
  forecastStartIndex,
  isCurrency = false,
  isPct = false,
  highlightedPeakEvents,
  showPromoDots = false,
  promoSeriesKey = 'actual',
}: {
  data: CartesianPoint[];
  series: CartesianSeries[];
  mode: 'line' | 'bar' | 'area';
  svgHeight: number;
  showConfidence?: boolean;
  forecastStartIndex?: number;
  isCurrency?: boolean;
  isPct?: boolean;
  highlightedPeakEvents?: string[];
  showPromoDots?: boolean;
  promoSeriesKey?: string;
}) {
  const { ref, width: W } = useMeasuredWidth(620);
  const { ref: plotRef, height: plotBoxH } = useMeasuredHeight(svgHeight);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const H = Math.max(110, plotBoxH);
  const padL = 54;
  const padR = 16;
  const padT = 14;
  const padB = 28;
  const plotW = Math.max(40, W - padL - padR);
  const plotH = Math.max(40, H - padT - padB);

  if (data.length === 0 || series.length === 0) {
    return (
      <div
        ref={ref}
        style={{ height: H }}
        className="flex items-center justify-center text-xs text-muted"
      >
        No data in selected scope
      </div>
    );
  }

  let maxVal = 0;
  data.forEach((pt) => {
    series.forEach((s) => {
      const v = pt.values[s.key];
      if (v !== null && v !== undefined && Number.isFinite(v) && v > maxVal) {
        maxVal = v;
      }
    });
    if (showConfidence && pt.ciHigh && pt.ciHigh > maxVal) {
      maxVal = pt.ciHigh;
    }
  });
  const yMax = maxVal > 0 ? maxVal * 1.12 : 10;

  const xAt = (i: number) =>
    mode === 'bar'
      ? padL + ((i + 0.5) / Math.max(1, data.length)) * plotW
      : data.length <= 1
      ? padL + plotW / 2
      : padL + (i / (data.length - 1)) * plotW;

  const yAt = (v: number) => padT + plotH - (Math.max(0, v) / yMax) * plotH;

  const tickCount = 4;
  const yTicks = Array.from({ length: tickCount + 1 }, (_, i) => (i / tickCount) * yMax);
  const maxXTicks = Math.max(3, Math.floor(plotW / 76));
  const xStep = Math.max(1, Math.ceil(data.length / maxXTicks));

  // Confidence band polygon
  let ciPoints = '';
  if (showConfidence && mode !== 'bar') {
    const up: string[] = [];
    const dn: string[] = [];
    data.forEach((pt, idx) => {
      if (pt.ciHigh !== null && pt.ciHigh !== undefined && pt.ciLow !== null && pt.ciLow !== undefined) {
        up.push(`${xAt(idx).toFixed(1)},${yAt(pt.ciHigh).toFixed(1)}`);
        dn.unshift(`${xAt(idx).toFixed(1)},${yAt(pt.ciLow).toFixed(1)}`);
      }
    });
    if (up.length >= 2) ciPoints = [...up, ...dn].join(' ');
  }

  const buildSegments = (key: string) => {
    const segs: { line: string; area: string; singlePt?: { x: number; y: number } }[] = [];
    let pts: { x: number; y: number }[] = [];
    const flush = () => {
      if (pts.length >= 2) {
        const line = pts
          .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
          .join(' ');
        const base = yAt(0).toFixed(1);
        const area = `${line} L${pts[pts.length - 1].x.toFixed(1)},${base} L${pts[0].x.toFixed(
          1
        )},${base} Z`;
        segs.push({ line, area });
      } else if (pts.length === 1) {
        segs.push({ line: '', area: '', singlePt: pts[0] });
      }
      pts = [];
    };

    data.forEach((pt, idx) => {
      const v = pt.values[key];
      if (v !== null && v !== undefined && Number.isFinite(v)) {
        pts.push({ x: xAt(idx), y: yAt(v) });
      } else {
        flush();
      }
    });
    flush();
    return segs;
  };

  const barGroupW = (plotW / Math.max(1, data.length)) * 0.72;
  const singleBarW = Math.max(3, Math.min(36, barGroupW / Math.max(1, series.length)));
  const bandStepW = data.length > 1 ? plotW / (data.length - 1) : plotW;

  const activePeakSet = new Set(
    (highlightedPeakEvents ?? []).filter((e) => e && e !== '__NONE__')
  );
  const hasAnyPromoPoint =
    showPromoDots &&
    mode !== 'bar' &&
    data.some(
      (pt) =>
        pt.isPromo &&
        pt.values[promoSeriesKey] !== null &&
        pt.values[promoSeriesKey] !== undefined
    );

  const hovered = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div ref={ref} className="w-full h-full flex flex-col select-none">
      {/* Legend */}
      {(series.length > 1 || hasAnyPromoPoint || activePeakSet.size > 0) && (
        <div data-chart-legend className="shrink-0 flex flex-wrap items-center gap-x-3.5 gap-y-1 pb-1.5 text-xs text-muted">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: s.color }}
              />
              <span className="text-ink font-medium">{s.label}</span>
            </span>
          ))}
          {hasAnyPromoPoint && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ea580c]" />
              <span className="text-ink font-medium">Promotion week</span>
            </span>
          )}
          {(['Black Friday', 'Pre-Christmas', 'Easter'] as const).map((ev) =>
            activePeakSet.has(ev) ? (
              <span key={ev} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-3 rounded-xs border border-black/10"
                  style={{ backgroundColor: PEAK_BAND_STYLES[ev].fill }}
                />
                <span className="text-muted">{ev}</span>
              </span>
            ) : null
          )}
        </div>
      )}

      <div ref={plotRef} className="relative flex-1 min-h-0">
        <svg
          data-chart-svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className="block w-full overflow-visible"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = e.clientX - rect.left - padL;
            const ratio = Math.max(0, Math.min(1, relX / Math.max(1, plotW)));
            const idx =
              mode === 'bar'
                ? Math.min(data.length - 1, Math.floor(ratio * data.length))
                : Math.round(ratio * (data.length - 1));
            setHoverIdx(Math.max(0, Math.min(data.length - 1, idx)));
          }}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Peak Day Shaded Vertical Bands (Violet = Black Friday, Rose = Pre-Christmas, Green = Easter) */}
          {activePeakSet.size > 0 &&
            data.map((pt, idx) => {
              const ev = pt.seasonEvent;
              if (
                !ev ||
                ev === 'Regular Week' ||
                !activePeakSet.has(ev)
              ) {
                return null;
              }
              const cx = xAt(idx);
              const left = Math.max(padL, cx - bandStepW * 0.5);
              const right = Math.min(W - padR, cx + bandStepW * 0.5);
              return (
                <rect
                  key={`peak-${idx}`}
                  x={left}
                  y={padT}
                  width={Math.max(2, right - left)}
                  height={plotH}
                  fill={PEAK_BAND_STYLES[ev].fill}
                  fillOpacity={0.78}
                />
              );
            })}

          {/* Y Grid */}
          {yTicks.map((tv, idx) => {
            const y = yAt(tv);
            return (
              <g key={idx}>
                <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="#edf1f7" />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize={11}
                  fill="#64748b"
                >
                  {fmtVal(tv, isCurrency, isPct)}
                </text>
              </g>
            );
          })}

          {/* Forecast Divider */}
          {forecastStartIndex !== undefined &&
            forecastStartIndex > 0 &&
            forecastStartIndex < data.length && (
              <g>
                <rect
                  x={xAt(forecastStartIndex)}
                  y={padT}
                  width={Math.max(0, W - padR - xAt(forecastStartIndex))}
                  height={plotH}
                  fill="#f8fafc"
                />
                <line
                  x1={xAt(forecastStartIndex)}
                  x2={xAt(forecastStartIndex)}
                  y1={padT}
                  y2={padT + plotH}
                  stroke="#94a3b8"
                  strokeDasharray="4 4"
                />
              </g>
            )}

          {/* Confidence Interval */}
          {ciPoints && (
            <polygon
              points={ciPoints}
              fill="#e85d04"
              fillOpacity={0.12}
              stroke="#e85d04"
              strokeOpacity={0.25}
            />
          )}

          {/* Bars vs Lines/Areas */}
          {mode === 'bar'
            ? data.map((pt, dIdx) => {
                const center = xAt(dIdx);
                const startX = center - (singleBarW * series.length) / 2;
                return (
                  <g key={dIdx}>
                    {series.map((s, sIdx) => {
                      const v = pt.values[s.key];
                      if (v === null || v === undefined || !Number.isFinite(v)) {
                        return null;
                      }
                      const y = yAt(v);
                      const h = Math.max(1.5, yAt(0) - y);
                      const fill =
                        series.length === 1 && data.length <= 14
                          ? SLICE_PALETTE[dIdx % SLICE_PALETTE.length]
                          : s.color;
                      return (
                        <rect
                          key={s.key}
                          x={startX + sIdx * singleBarW}
                          y={y}
                          width={Math.max(2, singleBarW - 1)}
                          height={h}
                          rx={3}
                          fill={fill}
                          fillOpacity={hoverIdx === dIdx ? 1 : 0.86}
                        />
                      );
                    })}
                  </g>
                );
              })
            : series.map((s) => {
                const segs = buildSegments(s.key);
                return (
                  <g key={s.key}>
                    {mode === 'area' &&
                      !s.dashed &&
                      segs.map(
                        (seg, i) =>
                          seg.area && (
                            <path
                              key={`a-${i}`}
                              d={seg.area}
                              fill={s.color}
                              fillOpacity={0.14}
                            />
                          )
                      )}
                    {segs.map((seg, i) =>
                      seg.singlePt ? (
                        <circle
                          key={`pt-${i}`}
                          cx={seg.singlePt.x}
                          cy={seg.singlePt.y}
                          r={4}
                          fill={s.color}
                        />
                      ) : (
                        <path
                          key={`l-${i}`}
                          d={seg.line}
                          fill="none"
                          stroke={s.color}
                          strokeWidth={s.dashed ? 1.6 : 2.3}
                          strokeDasharray={s.dashed ? '4 4' : undefined}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )
                    )}
                  </g>
                );
              })}

          {/* Promotion Week Orange Dots */}
          {hasAnyPromoPoint &&
            data.map((pt, idx) => {
              if (!pt.isPromo || pt.isForecast) return null;
              const v = pt.values[promoSeriesKey];
              if (v === null || v === undefined || !Number.isFinite(v)) return null;
              return (
                <circle
                  key={`promo-dot-${idx}`}
                  cx={xAt(idx)}
                  cy={yAt(v)}
                  r={3.5}
                  fill="#ea580c"
                  stroke="#ffffff"
                  strokeWidth={1.2}
                />
              );
            })}

          {/* X Axis */}
          <line
            x1={padL}
            x2={W - padR}
            y1={padT + plotH}
            y2={padT + plotH}
            stroke="#cbd5e1"
          />
          {data.map((pt, idx) => {
            const isLast = idx === data.length - 1;
            const tooClose = !isLast && data.length - 1 - idx < xStep * 0.65;
            if ((idx % xStep !== 0 || tooClose) && !isLast) return null;
            return (
              <text
                key={idx}
                x={xAt(idx)}
                y={H - 7}
                textAnchor={isLast ? 'end' : idx === 0 ? 'start' : 'middle'}
                fontSize={11}
                fill="#64748b"
              >
                {pt.xLabel.length > 12 ? `${pt.xLabel.slice(0, 11)}…` : pt.xLabel}
              </text>
            );
          })}

          {/* Hover Crosshair */}
          {hoverIdx !== null && hovered && (
            <g>
              <line
                x1={xAt(hoverIdx)}
                x2={xAt(hoverIdx)}
                y1={padT}
                y2={padT + plotH}
                stroke="#111827"
                strokeOpacity={0.28}
                strokeDasharray="3 3"
              />
              {mode !== 'bar' &&
                series.map((s) => {
                  const v = hovered.values[s.key];
                  if (v === null || v === undefined || !Number.isFinite(v)) return null;
                  return (
                    <circle
                      key={s.key}
                      cx={xAt(hoverIdx)}
                      cy={yAt(v)}
                      r={4.5}
                      fill={s.color}
                      stroke="#ffffff"
                      strokeWidth={1.8}
                    />
                  );
                })}
            </g>
          )}
        </svg>

        {hoverIdx !== null && hovered && (
          <div
            className="pointer-events-none absolute top-2 z-20 rounded-xl border border-border bg-surface/95 px-3 py-2 text-xs shadow-modal"
            style={{
              left: hoverIdx > data.length * 0.6 ? 'auto' : 64,
              right: hoverIdx > data.length * 0.6 ? 18 : 'auto',
            }}
          >
            <div className="font-semibold text-ink mb-1">
              {hovered.fullLabel}
              {hovered.isForecast ? ' · Forecast' : ''}
              {hovered.isPromo ? ' · Promo Week' : ''}
              {hovered.seasonEvent && hovered.seasonEvent !== 'Regular Week'
                ? ` · ${hovered.seasonEvent}`
                : ''}
            </div>
            <div className="space-y-0.5 tabular-nums">
              {series.map((s) => {
                const v = hovered.values[s.key];
                if (v === null || v === undefined || !Number.isFinite(v)) return null;
                return (
                  <div key={s.key} className="flex items-center justify-between gap-4">
                    <span className="inline-flex items-center gap-1.5 text-muted">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: s.color }}
                      />
                      {s.label}
                    </span>
                    <span className="font-semibold text-ink">
                      {fmtVal(v, isCurrency, isPct)}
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

/**
 * 2. Statistical Histogram Chart (Frequency distribution across bins)
 */
export function UniversalHistogramChart({
  values,
  binsCount = 12,
  svgHeight,
  isCurrency = false,
}: {
  values: number[];
  binsCount?: number;
  svgHeight: number;
  isCurrency?: boolean;
}) {
  const { ref, width: W } = useMeasuredWidth(520);
  const [hoverBin, setHoverBin] = useState<number | null>(null);

  const H = Math.max(170, svgHeight);
  const padL = 46;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = Math.max(40, W - padL - padR);
  const plotH = Math.max(40, H - padT - padB);

  if (values.length === 0) {
    return (
      <div
        ref={ref}
        style={{ height: H }}
        className="flex items-center justify-center text-xs text-muted"
      >
        No observations for histogram
      </div>
    );
  }

  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  const span = maxV - minV || 1;
  const k = Math.max(5, Math.min(24, binsCount));
  const step = span / k;

  const bins = Array.from({ length: k }, (_, i) => ({
    lo: minV + i * step,
    hi: minV + (i + 1) * step,
    count: 0,
  }));

  values.forEach((v) => {
    const idx = Math.min(k - 1, Math.max(0, Math.floor((v - minV) / step)));
    bins[idx].count++;
  });

  const maxCount = Math.max(1, ...bins.map((b) => b.count)) * 1.12;
  const yAt = (c: number) => padT + plotH - (c / maxCount) * plotH;
  const colW = plotW / k;

  return (
    <div ref={ref} className="relative w-full select-none">
      <svg data-chart-svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block w-full">
        {[0, 0.5, 1].map((t, i) => {
          const cv = t * maxCount;
          const y = yAt(cv);
          return (
            <g key={i}>
              <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="#edf1f7" />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fontSize={11}
                fill="#64748b"
              >
                {Math.round(cv)}
              </text>
            </g>
          );
        })}

        {bins.map((b, i) => {
          const x = padL + i * colW + 1.5;
          const y = yAt(b.count);
          const h = Math.max(1, yAt(0) - y);
          return (
            <rect
              key={i}
              x={x}
              y={y}
              width={Math.max(2, colW - 3)}
              height={h}
              rx={3}
              fill={hoverBin === i ? '#15519a' : '#1b64be'}
              fillOpacity={hoverBin === i ? 0.95 : 0.8}
              onMouseEnter={() => setHoverBin(i)}
              onMouseLeave={() => setHoverBin(null)}
            />
          );
        })}

        <line
          x1={padL}
          x2={W - padR}
          y1={padT + plotH}
          y2={padT + plotH}
          stroke="#cbd5e1"
        />

        {[0, Math.floor(k / 2), k - 1].map((idx) => (
          <text
            key={idx}
            x={padL + (idx + 0.5) * colW}
            y={H - 7}
            textAnchor="middle"
            fontSize={11}
            fill="#64748b"
          >
            {fmtVal(bins[idx].lo, isCurrency)}
          </text>
        ))}
      </svg>

      {hoverBin !== null && bins[hoverBin] && (
        <div className="pointer-events-none absolute top-2 right-3 rounded-xl border border-border bg-surface/95 px-3 py-1.5 text-xs shadow-modal tabular-nums">
          <div className="font-semibold text-ink">
            Bin: {fmtVal(bins[hoverBin].lo, isCurrency)} –{' '}
            {fmtVal(bins[hoverBin].hi, isCurrency)}
          </div>
          <div className="text-muted">
            Count: <strong className="text-ink">{bins[hoverBin].count}</strong>{' '}
            observations
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * 3. Pie / Donut Share Chart
 */
export function UniversalPieDonutChart({
  slices,
  svgHeight,
  isCurrency = false,
}: {
  slices: { label: string; value: number }[];
  svgHeight: number;
  isCurrency?: boolean;
}) {
  const { ref, width: W } = useMeasuredWidth(420);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const H = Math.max(180, svgHeight);
  const cleanSlices = slices.filter((s) => s.value > 0).slice(0, 10);
  const total = cleanSlices.reduce((a, s) => a + s.value, 0);

  if (cleanSlices.length === 0 || total <= 0) {
    return (
      <div
        ref={ref}
        style={{ height: H }}
        className="flex items-center justify-center text-xs text-muted"
      >
        No positive values to display
      </div>
    );
  }

  const isCompact = W < 340;
  const cx = isCompact ? W / 2 : Math.min(W * 0.36, H * 0.55 + 16);
  const cy = H / 2;
  const outerR = Math.max(44, Math.min(cx - 18, H / 2 - 16));
  const innerR = outerR * 0.56;

  let startAngle = -Math.PI / 2;

  const arcPath = (a0: number, a1: number, rOut: number, rIn: number) => {
    // Handle ~100% single slice cleanly
    if (a1 - a0 >= Math.PI * 1.999) {
      a1 = a0 + Math.PI * 1.998;
    }
    const x0 = cx + rOut * Math.cos(a0);
    const y0 = cy + rOut * Math.sin(a0);
    const x1 = cx + rOut * Math.cos(a1);
    const y1 = cy + rOut * Math.sin(a1);
    const x2 = cx + rIn * Math.cos(a1);
    const y2 = cy + rIn * Math.sin(a1);
    const x3 = cx + rIn * Math.cos(a0);
    const y3 = cy + rIn * Math.sin(a0);
    const largeArc = a1 - a0 > Math.PI ? 1 : 0;
    return [
      `M ${x0.toFixed(2)} ${y0.toFixed(2)}`,
      `A ${rOut} ${rOut} 0 ${largeArc} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`,
      `L ${x2.toFixed(2)} ${y2.toFixed(2)}`,
      `A ${rIn} ${rIn} 0 ${largeArc} 0 ${x3.toFixed(2)} ${y3.toFixed(2)}`,
      'Z',
    ].join(' ');
  };

  const activeSlice = hoverIdx !== null ? cleanSlices[hoverIdx] : null;

  return (
    <div ref={ref} className="relative flex items-center w-full select-none" style={{ height: H }}>
      <svg data-chart-svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block w-full">
        {cleanSlices.map((sl, idx) => {
          const angle = (sl.value / total) * Math.PI * 2;
          const a0 = startAngle;
          const a1 = startAngle + angle;
          startAngle = a1;
          const isHovered = hoverIdx === idx;
          return (
            <path
              key={sl.label}
              d={arcPath(a0, a1, isHovered ? outerR + 4 : outerR, innerR)}
              fill={SLICE_PALETTE[idx % SLICE_PALETTE.length]}
              stroke="#ffffff"
              strokeWidth={2}
              className="cursor-pointer transition-opacity"
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
            />
          );
        })}

        {/* Center Donut Label */}
        <text
          x={cx}
          y={cy - 4}
          textAnchor="middle"
          fontSize={11}
          fill="#64748b"
        >
          {activeSlice ? activeSlice.label : 'Total'}
        </text>
        <text
          x={cx}
          y={cy + 14}
          textAnchor="middle"
          fontSize={14}
          fontWeight={600}
          fill="#111827"
        >
          {activeSlice
            ? `${((activeSlice.value / total) * 100).toFixed(1)}%`
            : fmtVal(total, isCurrency)}
        </text>
      </svg>

      {/* Right Legend List */}
      {!isCompact && (
        <div
          className="absolute right-2 top-1/2 -translate-y-1/2 space-y-1.5 pr-2 max-h-full overflow-y-auto"
          style={{ width: Math.max(120, W - cx - outerR - 20) }}
        >
          {cleanSlices.map((sl, idx) => {
            const pct = ((sl.value / total) * 100).toFixed(1);
            return (
              <div
                key={sl.label}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
                className="flex items-center justify-between gap-2 text-xs cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 truncate text-ink">
                  <span
                    className="h-2.5 w-2.5 rounded-sm shrink-0"
                    style={{
                      backgroundColor: SLICE_PALETTE[idx % SLICE_PALETTE.length],
                    }}
                  />
                  <span className="truncate">{sl.label}</span>
                </span>
                <span className="font-semibold text-muted tabular-nums shrink-0">
                  {pct}%
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * 4. X vs Y Scatter Plot with OLS Fit Line
 */
export function UniversalScatterChart({
  points,
  xLabel,
  yLabel,
  svgHeight,
}: {
  points: { x: number; y: number; label: string }[];
  xLabel: string;
  yLabel: string;
  svgHeight: number;
}) {
  const { ref, width: W } = useMeasuredWidth(500);
  const [hovered, setHovered] = useState<{ x: number; y: number; label: string } | null>(
    null
  );

  const H = Math.max(170, svgHeight);
  const padL = 52;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = Math.max(40, W - padL - padR);
  const plotH = Math.max(40, H - padT - padB);

  if (points.length === 0) {
    return (
      <div
        ref={ref}
        style={{ height: H }}
        className="flex items-center justify-center text-xs text-muted"
      >
        No X/Y points available
      </div>
    );
  }

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const xMin = Math.min(...xs) * 0.95;
  const xMax = Math.max(...xs) * 1.05 || 10;
  const yMin = 0;
  const yMax = Math.max(...ys) * 1.1 || 10;

  const xAt = (v: number) =>
    padL + ((v - xMin) / Math.max(1e-6, xMax - xMin)) * plotW;
  const yAt = (v: number) =>
    padT + plotH - ((v - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;

  // Simple OLS Trendline y = a + b*x
  const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
  const meanY = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  points.forEach((p) => {
    num += (p.x - meanX) * (p.y - meanY);
    den += (p.x - meanX) * (p.x - meanX);
  });
  const slope = den > 1e-8 ? num / den : 0;
  const intercept = meanY - slope * meanX;
  const ty1 = Math.max(yMin, Math.min(yMax, intercept + slope * xMin));
  const ty2 = Math.max(yMin, Math.min(yMax, intercept + slope * xMax));

  return (
    <div ref={ref} className="relative w-full select-none">
      <svg data-chart-svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block w-full">
        <rect
          x={padL}
          y={padT}
          width={plotW}
          height={plotH}
          fill="#f8fafc"
          stroke="#e2e8f0"
        />

        {[0, 0.5, 1].map((t, idx) => {
          const yv = yMin + t * (yMax - yMin);
          return (
            <g key={idx}>
              <line
                x1={padL}
                x2={padL + plotW}
                y1={yAt(yv)}
                y2={yAt(yv)}
                stroke="#edf1f7"
              />
              <text
                x={padL - 8}
                y={yAt(yv) + 4}
                textAnchor="end"
                fontSize={11}
                fill="#64748b"
              >
                {fmtVal(yv)}
              </text>
            </g>
          );
        })}

        <line
          x1={xAt(xMin)}
          y1={yAt(ty1)}
          x2={xAt(xMax)}
          y2={yAt(ty2)}
          stroke="#e85d04"
          strokeWidth={2}
        />

        {points.slice(0, 400).map((pt, idx) => (
          <circle
            key={idx}
            cx={xAt(pt.x)}
            cy={yAt(pt.y)}
            r={4}
            fill="#1b64be"
            fillOpacity={0.62}
            className="cursor-pointer hover:fill-[#e85d04]"
            onMouseEnter={() => setHovered(pt)}
            onMouseLeave={() => setHovered(null)}
          />
        ))}

        {[0, 0.5, 1].map((t, idx) => {
          const xv = xMin + t * (xMax - xMin);
          return (
            <text
              key={idx}
              x={xAt(xv)}
              y={H - 8}
              textAnchor="middle"
              fontSize={11}
              fill="#64748b"
            >
              {fmtVal(xv)}
            </text>
          );
        })}
      </svg>

      {hovered && (
        <div className="pointer-events-none absolute top-2 right-3 rounded-xl border border-border bg-surface/95 px-3 py-1.5 text-xs shadow-modal tabular-nums">
          <div className="font-semibold text-ink">{hovered.label}</div>
          <div className="text-muted">
            {xLabel}: <strong className="text-ink">{fmtVal(hovered.x)}</strong> ·{' '}
            {yLabel}: <strong className="text-ink">{fmtVal(hovered.y)}</strong>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * 5. Promotion Payback Chart (Actual Units vs Counterfactual Regular Baseline, Green = Justifies Discount, Red = Dilutive)
 */
export function PromoPaybackSvgChart({
  events,
  svgHeight,
}: {
  events: {
    label: string;
    fullLabel: string;
    actualUnits: number;
    baselineUnits: number;
    actualUpliftPct: number;
    breakevenRevPct: number;
    netRevDelta: number;
    justifiesRev: boolean;
  }[];
  svgHeight: number;
}) {
  const { ref, width: W } = useMeasuredWidth(580);
  const { ref: plotRef, height: plotBoxH } = useMeasuredHeight(svgHeight);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const H = Math.max(110, plotBoxH);
  const padL = 52;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = Math.max(40, W - padL - padR);
  const plotH = Math.max(40, H - padT - padB);

  if (events.length === 0) {
    return (
      <div
        ref={ref}
        style={{ height: H }}
        className="flex items-center justify-center text-xs text-muted"
      >
        No price-cut weeks detected in selected scope
      </div>
    );
  }

  const yMax =
    Math.max(...events.map((e) => Math.max(e.actualUnits, e.baselineUnits)), 10) *
    1.12;
  const xAt = (i: number) =>
    padL + ((i + 0.5) / Math.max(1, events.length)) * plotW;
  const yAt = (v: number) => padT + plotH - (v / yMax) * plotH;
  const barW = Math.max(4, Math.min(22, (plotW / events.length) * 0.66));

  const basePath = events
    .map(
      (e, i) =>
        `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(e.baselineUnits).toFixed(1)}`
    )
    .join(' ');

  const xStep = Math.max(1, Math.ceil(events.length / Math.max(3, Math.floor(plotW / 80))));
  const hovered = hoverIdx !== null ? events[hoverIdx] : null;

  return (
    <div ref={ref} className="w-full h-full flex flex-col select-none">
      <div data-chart-legend className="shrink-0 flex flex-wrap items-center gap-4 pb-1.5 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#15803d]" />
          <span className="text-ink font-medium">Justifies Discount (Rev+)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#dc2626]" />
          <span className="text-ink font-medium">Below Break-Even (Rev-)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 bg-[#111827]" />
          <span className="text-ink font-medium">Regular-Price Baseline</span>
        </span>
      </div>

      <div ref={plotRef} className="relative flex-1 min-h-0">
        <svg data-chart-svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block w-full">
          {[0, 0.5, 1].map((t, i) => {
            const tv = t * yMax;
            return (
              <g key={i}>
                <line
                  x1={padL}
                  x2={W - padR}
                  y1={yAt(tv)}
                  y2={yAt(tv)}
                  stroke="#edf1f7"
                />
                <text
                  x={padL - 8}
                  y={yAt(tv) + 4}
                  textAnchor="end"
                  fontSize={11}
                  fill="#64748b"
                >
                  {fmtVal(tv)}
                </text>
              </g>
            );
          })}

          {events.map((ev, idx) => {
            const y = yAt(ev.actualUnits);
            const h = Math.max(1.5, yAt(0) - y);
            return (
              <rect
                key={idx}
                x={xAt(idx) - barW / 2}
                y={y}
                width={barW}
                height={h}
                rx={2.5}
                fill={ev.justifiesRev ? '#15803d' : '#dc2626'}
                fillOpacity={hoverIdx === idx ? 1 : 0.84}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            );
          })}

          <path
            d={basePath}
            fill="none"
            stroke="#111827"
            strokeWidth={2}
            strokeLinecap="round"
          />

          <line
            x1={padL}
            x2={W - padR}
            y1={padT + plotH}
            y2={padT + plotH}
            stroke="#cbd5e1"
          />
          {events.map((ev, idx) =>
            idx % xStep === 0 ? (
              <text
                key={idx}
                x={xAt(idx)}
                y={H - 7}
                textAnchor="middle"
                fontSize={10.5}
                fill="#64748b"
              >
                {ev.label}
              </text>
            ) : null
          )}
        </svg>

        {hovered && (
          <div className="pointer-events-none absolute top-2 right-3 z-20 rounded-xl border border-border bg-surface/95 px-3 py-2 text-xs shadow-modal tabular-nums">
            <div className="font-semibold text-ink">{hovered.fullLabel}</div>
            <div className="mt-1 space-y-0.5 text-muted">
              <div>
                Actual: <strong className="text-ink">{fmtVal(hovered.actualUnits)} u</strong> ·{' '}
                Regular Est: <strong className="text-ink">{fmtVal(hovered.baselineUnits)} u</strong>
              </div>
              <div>
                Uplift: <strong className="text-ink">{hovered.actualUpliftPct >= 0 ? '+' : ''}{hovered.actualUpliftPct.toFixed(0)}%</strong>{' '}
                (Needed: +{hovered.breakevenRevPct.toFixed(0)}%)
              </div>
              <div
                className={
                  hovered.justifiesRev
                    ? 'font-semibold text-semantic-success'
                    : 'font-semibold text-semantic-danger'
                }
              >
                Net Revenue Δ: {hovered.netRevDelta >= 0 ? '+' : ''}
                {fmtVal(hovered.netRevDelta, true)}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export interface PriceDemandTimelinePoint {
  week: string;
  xLabel: string;
  units: number;
  price: number;
  regularPrice: number;
  discountPct: number;
  isPromo: boolean;
  seasonEvent: PeakDayEvent;
}

/**
 * 6. Synchronized Dual-Panel Price vs. Demand Timeline (Matches Reference App Screenshot):
 *    - Top subplot: Units per week (blue curve) + orange promotion-week dots
 *    - Bottom subplot: Price (EUR) solid curve + dashed Regular price curve
 *    - Shared X-axis + shaded peak-day vertical bands across BOTH panels (violet = Black Friday, rose = Pre-Christmas, green = Easter)
 */
export function PriceVsDemandTimelineChart({
  points,
  svgHeight,
  unitsLabel = 'Units',
  refRuleLabel = 'rolling 13-week 75th percentile',
  highlightedPeakEvents,
}: {
  points: PriceDemandTimelinePoint[];
  svgHeight: number;
  unitsLabel?: string;
  refRuleLabel?: string;
  highlightedPeakEvents?: string[];
}) {
  const { ref, width: W } = useMeasuredWidth(680);
  const { ref: plotRef, height: plotBoxH } = useMeasuredHeight(svgHeight);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const H = Math.max(210, plotBoxH);
  const padL = 56;
  const padR = 16;
  const topTitleY = 13;
  const topY0 = 22;
  const gapBetweenPanels = 30;
  const bottomPad = 26;
  const usablePlotH = Math.max(110, H - topY0 - gapBetweenPanels - bottomPad);
  const topPlotH = Math.round(usablePlotH * 0.62);
  const botPlotH = Math.max(44, usablePlotH - topPlotH);
  const botY0 = topY0 + topPlotH + gapBetweenPanels;
  const plotW = Math.max(60, W - padL - padR);

  if (points.length === 0) {
    return (
      <div
        ref={ref}
        style={{ height: H }}
        className="flex items-center justify-center text-xs text-muted"
      >
        No historical observations in selected scope
      </div>
    );
  }

  const maxUnits = Math.max(...points.map((p) => p.units), 10) * 1.12;
  const maxPrice =
    Math.max(...points.map((p) => Math.max(p.price, p.regularPrice)), 5) * 1.14;

  const xAt = (i: number) =>
    points.length === 1
      ? padL + plotW / 2
      : padL + (i / (points.length - 1)) * plotW;

  const yUnits = (u: number) =>
    topY0 + topPlotH - (Math.max(0, u) / maxUnits) * topPlotH;
  const yPrice = (p: number) =>
    botY0 + botPlotH - (Math.max(0, p) / maxPrice) * botPlotH;

  const bandStepW = points.length > 1 ? plotW / (points.length - 1) : plotW;
  const activePeakSet = new Set(
    (highlightedPeakEvents ?? ['Black Friday', 'Pre-Christmas', 'Easter']).filter(
      (e) => e && e !== '__NONE__'
    )
  );

  const unitsPath = points
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yUnits(p.units).toFixed(1)}`
    )
    .join(' ');

  const pricePath = points
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yPrice(p.price).toFixed(1)}`
    )
    .join(' ');

  const regPricePath = points
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yPrice(
          p.regularPrice
        ).toFixed(1)}`
    )
    .join(' ');

  const unitTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * maxUnits);
  const priceTicks = [0, 0.33, 0.67, 1].map((t) => t * maxPrice);
  const xStep = Math.max(
    1,
    Math.ceil(points.length / Math.max(4, Math.floor(plotW / 105)))
  );

  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div ref={ref} className="w-full h-full flex flex-col select-none">
      {/* Top Legend Row */}
      <div data-chart-legend className="shrink-0 flex flex-wrap items-center gap-x-4 gap-y-1 pb-1.5 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-[#2563eb] inline-block" />
          <span className="text-ink font-medium">{unitsLabel}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ea580c] inline-block" />
          <span className="text-ink font-medium">Promotion week</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-[#475569] inline-block" />
          <span className="text-ink font-medium">Price</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dashed border-[#64748b] inline-block" />
          <span className="text-ink font-medium">Regular price</span>
        </span>
      </div>

      {/* Dual Synchronized SVG Subplots */}
      <div ref={plotRef} className="relative flex-1 min-h-0">
        <svg
          data-chart-svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className="block w-full"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = e.clientX - rect.left - padL;
            const ratio = Math.max(0, Math.min(1, relX / Math.max(1, plotW)));
            const idx = Math.round(ratio * (points.length - 1));
            setHoverIdx(Math.max(0, Math.min(points.length - 1, idx)));
          }}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Panel Titles */}
          <text
            x={padL + plotW / 2}
            y={topTitleY}
            textAnchor="middle"
            fontSize={11.5}
            fontWeight={600}
            fill="#475569"
          >
            Units per week
          </text>
          <text
            x={padL + plotW / 2}
            y={botY0 - 8}
            textAnchor="middle"
            fontSize={11.5}
            fontWeight={600}
            fill="#475569"
          >
            Price (EUR)
          </text>

          {/* Shaded Peak-Day Vertical Bands in Both Subplots */}
          {activePeakSet.size > 0 &&
            points.map((pt, idx) => {
              if (
                pt.seasonEvent === 'Regular Week' ||
                !activePeakSet.has(pt.seasonEvent)
              ) {
                return null;
              }
              const cx = xAt(idx);
              const left = Math.max(padL, cx - bandStepW * 0.5);
              const right = Math.min(W - padR, cx + bandStepW * 0.5);
              const bw = Math.max(3, right - left);
              const fill = PEAK_BAND_STYLES[pt.seasonEvent].fill;
              return (
                <g key={`band-${idx}`}>
                  <rect
                    x={left}
                    y={topY0}
                    width={bw}
                    height={topPlotH}
                    fill={fill}
                    fillOpacity={0.82}
                  />
                  <rect
                    x={left}
                    y={botY0}
                    width={bw}
                    height={botPlotH}
                    fill={fill}
                    fillOpacity={0.82}
                  />
                </g>
              );
            })}

          {/* Top Y Grid (Units) */}
          {unitTicks.map((tv, i) => {
            const y = yUnits(tv);
            return (
              <g key={`ut-${i}`}>
                <line
                  x1={padL}
                  x2={W - padR}
                  y1={y}
                  y2={y}
                  stroke="#edf1f7"
                />
                <text
                  x={padL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize={10.5}
                  fill="#64748b"
                >
                  {fmtVal(tv)}
                </text>
              </g>
            );
          })}

          {/* Bottom Y Grid (Price EUR) */}
          {priceTicks.map((tv, i) => {
            const y = yPrice(tv);
            return (
              <g key={`pt-${i}`}>
                <line
                  x1={padL}
                  x2={W - padR}
                  y1={y}
                  y2={y}
                  stroke="#edf1f7"
                />
                <text
                  x={padL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize={10.5}
                  fill="#64748b"
                >
                  {Math.round(tv)}
                </text>
              </g>
            );
          })}

          {/* Top Panel: Demand Line + Orange Promotion Week Dots */}
          <path
            d={unitsPath}
            fill="none"
            stroke="#2563eb"
            strokeWidth={1.85}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {points.map((pt, idx) =>
            pt.isPromo ? (
              <circle
                key={`pdot-${idx}`}
                cx={xAt(idx)}
                cy={yUnits(pt.units)}
                r={3.5}
                fill="#ea580c"
                stroke="#ffffff"
                strokeWidth={1.1}
              />
            ) : null
          )}

          {/* Bottom Panel: Dashed Regular Price + Solid Actual Price */}
          <path
            d={regPricePath}
            fill="none"
            stroke="#64748b"
            strokeWidth={1.45}
            strokeDasharray="5 4"
            strokeLinecap="round"
          />
          <path
            d={pricePath}
            fill="none"
            stroke="#475569"
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Baseline Axes */}
          <line
            x1={padL}
            x2={W - padR}
            y1={topY0 + topPlotH}
            y2={topY0 + topPlotH}
            stroke="#cbd5e1"
          />
          <line
            x1={padL}
            x2={W - padR}
            y1={botY0 + botPlotH}
            y2={botY0 + botPlotH}
            stroke="#cbd5e1"
          />

          {/* Shared X-Axis Labels */}
          {points.map((pt, idx) => {
            const isLast = idx === points.length - 1;
            const tooClose = !isLast && points.length - 1 - idx < xStep * 0.65;
            if ((idx % xStep !== 0 || tooClose) && !isLast) return null;
            return (
              <text
                key={`xl-${idx}`}
                x={xAt(idx)}
                y={H - 6}
                textAnchor={isLast ? 'end' : idx === 0 ? 'start' : 'middle'}
                fontSize={10.5}
                fill="#64748b"
              >
                {pt.xLabel}
              </text>
            );
          })}

          {/* Synchronized Hover Crosshair Across Both Panels */}
          {hoverIdx !== null && hovered && (
            <g>
              <line
                x1={xAt(hoverIdx)}
                x2={xAt(hoverIdx)}
                y1={topY0}
                y2={botY0 + botPlotH}
                stroke="#111827"
                strokeOpacity={0.28}
                strokeDasharray="3 3"
              />
              <circle
                cx={xAt(hoverIdx)}
                cy={yUnits(hovered.units)}
                r={4.5}
                fill={hovered.isPromo ? '#ea580c' : '#2563eb'}
                stroke="#ffffff"
                strokeWidth={1.8}
              />
              <circle
                cx={xAt(hoverIdx)}
                cy={yPrice(hovered.price)}
                r={4}
                fill="#475569"
                stroke="#ffffff"
                strokeWidth={1.6}
              />
            </g>
          )}
        </svg>

        {hoverIdx !== null && hovered && (
          <div
            className="pointer-events-none absolute top-2 z-20 rounded-xl border border-border bg-surface/95 px-3 py-2 text-xs shadow-modal tabular-nums"
            style={{
              left: hoverIdx > points.length * 0.58 ? 'auto' : 64,
              right: hoverIdx > points.length * 0.58 ? 18 : 'auto',
            }}
          >
            <div className="font-semibold text-ink mb-1">
              {hovered.week}
              {hovered.isPromo
                ? ` · Promo (-${hovered.discountPct.toFixed(1)}%)`
                : ''}
              {hovered.seasonEvent !== 'Regular Week'
                ? ` · ${hovered.seasonEvent}`
                : ''}
            </div>
            <div className="space-y-0.5 text-muted">
              <div className="flex items-center justify-between gap-4">
                <span>{unitsLabel}:</span>
                <strong className="text-ink">{fmtVal(hovered.units)}</strong>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>Observed Price:</span>
                <strong className="text-ink">€{hovered.price.toFixed(2)}</strong>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>Regular Price:</span>
                <strong className="text-ink">
                  €{hovered.regularPrice.toFixed(2)}
                </strong>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Caption Footer Matching Reference Screenshot */}
      <div data-chart-caption className="shrink-0 pt-1 text-[11px] text-muted truncate">
        Shaded weeks: violet = Black Friday / Cyber week, red = 1–21 December, green = Easter. Regular price = {refRuleLabel} of observed price.
      </div>
    </div>
  );
}

export interface SalesSnapshotRegionSlice {
  region: string;
  units: number;
  sharePct: number;
}

export interface SalesSnapshotHolidayLift {
  holiday: 'Black Friday' | 'Pre-Christmas' | 'Easter';
  liftMultiple: number | null;
  holidayAvgUnits: number;
  regularAvgUnits: number;
  holidayWeeksCount: number;
  avgObsPrice: number;
  avgRefPrice: number;
  priceDiffPct: number;
  priceRelation: 'above regular price' | 'at regular price' | 'below regular price';
}

export interface SalesSnapshotProductRow {
  product: string;
  totalUnits: number;
  portfolioSharePct: number;
  regionSlices: SalesSnapshotRegionSlice[];
  growthPct: number | null;
  growthLabel: string;
  growthTone: 'positive' | 'negative' | 'neutral';
  recentWindowUnits: number;
  priorWindowUnits: number;
  comparisonWindowLabel: string;
  holidayLifts: SalesSnapshotHolidayLift[];
}

export interface SalesSnapshotRegionSummary {
  region: string;
  units: number;
  sharePct: number;
  color: string;
}

const HOLIDAY_SERIES_SPEC: {
  key: 'Black Friday' | 'Pre-Christmas' | 'Easter';
  color: string;
  shortLabel: string;
}[] = [
  { key: 'Black Friday', color: '#e85d04', shortLabel: 'Black Friday' },
  { key: 'Pre-Christmas', color: '#1b64be', shortLabel: 'Pre-Christmas' },
  { key: 'Easter', color: '#0f766e', shortLabel: 'Easter' },
];

function fmtCompactUnits(v: number): string {
  if (!Number.isFinite(v)) return '0 units';
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M units`;
  if (abs >= 100_000) return `${Math.round(v / 1_000)}k units`;
  if (abs >= 10_000) return `${(v / 1_000).toFixed(1)}k units`;
  return `${Math.round(v).toLocaleString('en-US')} units`;
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(2, maxChars - 1))}…`;
}

function wrapProductLabel(text: string, maxCharsPerLine: number): string[] {
  if (text.length <= maxCharsPerLine) return [text];
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= 1) return [truncateText(text, maxCharsPerLine)];
  const line1: string[] = [];
  const line2: string[] = [];
  for (const w of words) {
    const candidate = [...line1, w].join(' ');
    if (line1.length === 0 || candidate.length <= maxCharsPerLine) {
      line1.push(w);
    } else {
      line2.push(w);
    }
  }
  if (line2.length === 0) return [truncateText(line1.join(' '), maxCharsPerLine)];
  return [
    truncateText(line1.join(' '), maxCharsPerLine),
    truncateText(line2.join(' '), maxCharsPerLine),
  ];
}

/**
 * 7. Sales & Holiday Seasonality Snapshot (Two-Panel 12-Col Executive SVG)
 *    - Panel A: Horizontal stacked volume by product & region + dynamic YoY / half-over-half growth
 *    - Panel B: Grouped holiday lift multiples vs. 1x normal week + automatic peak callout box
 */
export function SalesSnapshotSvgChart({
  products,
  regionSummaries,
  svgHeight,
}: {
  products: SalesSnapshotProductRow[];
  regionSummaries: SalesSnapshotRegionSummary[];
  svgHeight: number;
}) {
  const { ref, width: W } = useMeasuredWidth(1040);
  const { ref: plotRef, height: plotBoxH } = useMeasuredHeight(svgHeight);
  const [hoverA, setHoverA] = useState<number | null>(null);
  const [hoverB, setHoverB] = useState<{ prodIdx: number; holIdx: number } | null>(null);

  const isStacked = W < 680;
  const H = Math.max(isStacked ? 420 : 250, plotBoxH);

  if (products.length === 0) {
    return (
      <div
        ref={ref}
        style={{ height: H }}
        className="flex items-center justify-center text-xs text-muted"
      >
        No historical sales in selected scope
      </div>
    );
  }

  const regionColorMap = new Map<string, string>();
  regionSummaries.forEach((rs) => regionColorMap.set(rs.region, rs.color));

  // Panel bounds
  const padOuter = 8;
  const midX = Math.round(W * 0.5);
  const panelA = isStacked
    ? { x: padOuter, y: 4, w: W - padOuter * 2, h: Math.floor(H * 0.48) }
    : { x: padOuter, y: 4, w: midX - padOuter - 14, h: H - 8 };
  const panelB = isStacked
    ? {
        x: padOuter,
        y: Math.floor(H * 0.52),
        w: W - padOuter * 2,
        h: H - Math.floor(H * 0.52) - 4,
      }
    : { x: midX + 14, y: 4, w: W - midX - padOuter - 14, h: H - 8 };

  // --- PANEL A GEOMETRY ---
  const maxProdUnits = Math.max(...products.map((p) => p.totalUnits), 1);
  const longestProdLen = Math.max(...products.map((p) => p.product.length), 8);
  const aLabelW = Math.min(
    Math.round(panelA.w * 0.27),
    Math.max(72, Math.min(132, longestProdLen * 6.4 + 10))
  );
  const aAnnotW = Math.min(168, Math.max(122, Math.round(panelA.w * 0.31)));
  const aTrackX = panelA.x + aLabelW + 8;
  const aTrackW = Math.max(54, panelA.w - aLabelW - aAnnotW - 18);
  const aBarTop = panelA.y + 50;
  const aBarBottom = panelA.y + panelA.h - 20;
  const aBarAreaH = Math.max(60, aBarBottom - aBarTop);
  const aRowPitch = aBarAreaH / Math.max(1, products.length);
  const aBarH = Math.max(12, Math.min(26, aRowPitch * 0.56));
  const aTwoLineAnnot = aRowPitch >= 31;
  const aMaxLabelChars = Math.max(8, Math.floor((aLabelW - 4) / 6.4));

  // Legend A item positions (horizontal with graceful clamping)
  const legendAItems: { x: number; label: string; color: string }[] = [];
  let legAX = panelA.x;
  regionSummaries.slice(0, 6).forEach((rs) => {
    const lbl = `${rs.region} (${rs.sharePct.toFixed(0)}%)`;
    const itemW = lbl.length * 6.2 + 22;
    if (legAX + itemW <= panelA.x + panelA.w + 8 || legendAItems.length === 0) {
      legendAItems.push({ x: legAX, label: lbl, color: rs.color });
      legAX += itemW;
    }
  });

  // --- PANEL B GEOMETRY ---
  const allValidLifts: number[] = [];
  let bestSpike: {
    prodIdx: number;
    holIdx: number;
    product: string;
    holiday: 'Black Friday' | 'Pre-Christmas' | 'Easter';
    lift: number;
    priceRelation: SalesSnapshotHolidayLift['priceRelation'];
    color: string;
  } | null = null;

  products.forEach((prod, pIdx) => {
    HOLIDAY_SERIES_SPEC.forEach((hSpec, hIdx) => {
      const found = prod.holidayLifts.find((hl) => hl.holiday === hSpec.key);
      if (found && found.liftMultiple !== null && Number.isFinite(found.liftMultiple)) {
        allValidLifts.push(found.liftMultiple);
        if (!bestSpike || found.liftMultiple > bestSpike.lift) {
          bestSpike = {
            prodIdx: pIdx,
            holIdx: hIdx,
            product: prod.product,
            holiday: hSpec.key,
            lift: found.liftMultiple,
            priceRelation: found.priceRelation,
            color: hSpec.color,
          };
        }
      }
    });
  });

  const showCallout = bestSpike !== null && (bestSpike as { lift: number }).lift >= 2.0;
  const rawMaxLift = Math.max(1.8, ...allValidLifts);
  const bYMax = Math.max(2.2, rawMaxLift * (showCallout ? 1.32 : 1.18));

  const bPlotLeft = panelB.x + 36;
  const bPlotRight = panelB.x + panelB.w - 8;
  const bPlotW = Math.max(60, bPlotRight - bPlotLeft);
  const bPlotTop = panelB.y + 52;
  const bPlotBottom = panelB.y + panelB.h - 32;
  const bPlotH = Math.max(60, bPlotBottom - bPlotTop);
  const bYAt = (mult: number) =>
    bPlotTop + bPlotH - (Math.max(0, mult) / bYMax) * bPlotH;

  // Clean Y-axis ticks for Panel B
  const yStepB = bYMax > 6 ? 2 : bYMax > 3.2 ? 1 : 0.5;
  const bYTicks: number[] = [];
  for (let tv = 0; tv <= bYMax + 1e-6; tv += yStepB) {
    bYTicks.push(Number(tv.toFixed(1)));
  }

  const bGroupW = bPlotW / Math.max(1, products.length);
  const bBarGap = bGroupW > 56 ? 3 : 2;
  const bBarW = Math.max(
    5,
    Math.min(20, (bGroupW * 0.72 - bBarGap * 2) / 3)
  );
  const bGroupSpanW = bBarW * 3 + bBarGap * 2;
  const bBarCenterX = (pIdx: number, hIdx: number) => {
    const groupCenter = bPlotLeft + (pIdx + 0.5) * bGroupW;
    const startX = groupCenter - bGroupSpanW / 2;
    return startX + hIdx * (bBarW + bBarGap) + bBarW / 2;
  };

  // Callout geometry (smart non-overlapping side placement)
  let calloutGeom: {
    boxX: number;
    boxY: number;
    boxW: number;
    boxH: number;
    lineX1: number;
    lineY1: number;
    lineX2: number;
    lineY2: number;
    line1: string;
    line2: string;
    color: string;
  } | null = null;

  if (showCallout && bestSpike) {
    const bs = bestSpike as {
      prodIdx: number;
      holIdx: number;
      product: string;
      holiday: 'Black Friday' | 'Pre-Christmas' | 'Easter';
      lift: number;
      priceRelation: SalesSnapshotHolidayLift['priceRelation'];
      color: string;
    };
    const peakCX = bBarCenterX(bs.prodIdx, bs.holIdx);
    const peakY = bYAt(bs.lift);
    const line1 = `${truncateText(bs.product, 22)}: ${bs.lift.toFixed(1)}× normal sales`;
    const line2 = `on ${bs.holiday} (${bs.priceRelation})`;
    const maxLineChars = Math.max(line1.length, line2.length);
    const boxW = Math.min(bPlotW * 0.72, Math.max(158, Math.round(maxLineChars * 5.4 + 22)));
    const maxBoxChars = Math.max(18, Math.floor((boxW - 18) / 5.4));
    const safeLine1 = truncateText(line1, maxBoxChars);
    const safeLine2 = truncateText(line2, maxBoxChars + 4);
    const boxH = 34;
    const boxY = bPlotTop + 2;
    const placeRight = peakCX < bPlotLeft + bPlotW * 0.52;
    let boxX = placeRight
      ? Math.min(bPlotRight - boxW - 2, peakCX + bBarW / 2 + 18)
      : Math.max(bPlotLeft + 4, peakCX - bBarW / 2 - boxW - 18);

    // Ensure box doesn't cover the peak bar center when space is tight (e.g., 1 product)
    if (placeRight && boxX < peakCX + bBarW / 2 + 8) {
      boxX = bPlotRight - boxW - 2;
    } else if (!placeRight && boxX + boxW > peakCX - bBarW / 2 - 8) {
      boxX = bPlotLeft + 4;
    }

    const lineX1 = boxX > peakCX ? boxX : boxX + boxW;
    const lineY1 = boxY + boxH * 0.52;
    const lineX2 = boxX > peakCX ? peakCX + bBarW / 2 + 3 : peakCX - bBarW / 2 - 3;
    const lineY2 = Math.max(bPlotTop + 6, Math.min(bPlotBottom - 10, peakY + 8));

    calloutGeom = {
      boxX,
      boxY,
      boxW,
      boxH,
      lineX1,
      lineY1,
      lineX2,
      lineY2,
      line1: safeLine1,
      line2: safeLine2,
      color: bs.color,
    };
  }

  const hoveredProductA = hoverA !== null ? products[hoverA] : null;
  const hoveredHolidayB =
    hoverB !== null
      ? {
          product: products[hoverB.prodIdx],
          spec: HOLIDAY_SERIES_SPEC[hoverB.holIdx],
          lift: products[hoverB.prodIdx]?.holidayLifts.find(
            (hl) => hl.holiday === HOLIDAY_SERIES_SPEC[hoverB.holIdx].key
          ),
        }
      : null;

  const y1x = bYAt(1);
  const bMaxCharsPerLine = Math.max(7, Math.floor((bGroupW - 6) / 6.1));

  return (
    <div ref={ref} className="w-full h-full flex flex-col select-none">
      <div ref={plotRef} className="relative flex-1 min-h-0">
        <svg
          data-chart-svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className="block w-full"
        >
          {/* Vertical / Horizontal Divider Between Panels */}
          {isStacked ? (
            <line
              x1={padOuter}
              x2={W - padOuter}
              y1={Math.floor(H * 0.5)}
              y2={Math.floor(H * 0.5)}
              stroke="#e3e7ee"
              strokeWidth={1}
            />
          ) : (
            <line
              x1={midX}
              x2={midX}
              y1={8}
              y2={H - 8}
              stroke="#e3e7ee"
              strokeWidth={1}
            />
          )}

          {/* ===================== PANEL A ===================== */}
          <text
            x={panelA.x}
            y={panelA.y + 15}
            fontSize={12.5}
            fontWeight={600}
            fill="#14213d"
          >
            A. What Sells Most? — Volume &amp; Regional Split
          </text>

          {/* Panel A Dynamic Region Legend */}
          {legendAItems.map((it) => (
            <g key={it.label}>
              <rect
                x={it.x}
                y={panelA.y + 26}
                width={9}
                height={9}
                rx={2}
                fill={it.color}
              />
              <text
                x={it.x + 13}
                y={panelA.y + 34}
                fontSize={10.5}
                fontWeight={500}
                fill="#526075"
              >
                {it.label}
              </text>
            </g>
          ))}

          {/* Panel A Horizontal Stacked Bars */}
          {products.map((prod, idx) => {
            const rowTop = aBarTop + idx * aRowPitch;
            const barY = rowTop + (aRowPitch - aBarH) / 2;
            const isHovered = hoverA === idx;
            let cursorX = aTrackX;

            const growthColor =
              prod.growthTone === 'positive'
                ? '#008a17'
                : prod.growthTone === 'negative'
                ? '#d92d20'
                : '#526075';

            return (
              <g
                key={prod.product}
                className="cursor-pointer"
                onMouseEnter={() => {
                  setHoverA(idx);
                  setHoverB(null);
                }}
                onMouseLeave={() => setHoverA(null)}
              >
                {/* Invisible full-row hover target */}
                <rect
                  x={panelA.x}
                  y={rowTop}
                  width={panelA.w}
                  height={aRowPitch}
                  rx={6}
                  fill={isHovered ? '#f4f6f9' : 'transparent'}
                />

                {/* Product label */}
                <text
                  x={aTrackX - 8}
                  y={barY + aBarH / 2 + 4}
                  textAnchor="end"
                  fontSize={11}
                  fontWeight={isHovered ? 600 : 500}
                  fill="#14213d"
                >
                  {truncateText(prod.product, aMaxLabelChars)}
                </text>

                {/* Subtle full-width track */}
                <rect
                  x={aTrackX}
                  y={barY}
                  width={aTrackW}
                  height={aBarH}
                  rx={4}
                  fill="#f1f5f9"
                />

                {/* Stacked region segments */}
                {prod.regionSlices.map((sl, sIdx) => {
                  const segW = Math.max(
                    sl.units > 0 ? 2 : 0,
                    (sl.units / maxProdUnits) * aTrackW
                  );
                  const segX = cursorX;
                  cursorX += segW;
                  const fill = regionColorMap.get(sl.region) ?? '#1b64be';
                  return (
                    <rect
                      key={sl.region}
                      x={segX}
                      y={barY}
                      width={Math.max(0, segW - (sIdx < prod.regionSlices.length - 1 ? 1 : 0))}
                      height={aBarH}
                      rx={sIdx === 0 || sIdx === prod.regionSlices.length - 1 ? 3 : 0}
                      fill={fill}
                      fillOpacity={isHovered ? 1 : 0.9}
                    />
                  );
                })}

                {/* Right-side volume & plain-English growth annotation */}
                {aTwoLineAnnot ? (
                  <>
                    <text
                      x={aTrackX + aTrackW + 10}
                      y={barY + aBarH / 2 - 1}
                      fontSize={11}
                      fontWeight={600}
                      fill="#14213d"
                    >
                      {fmtCompactUnits(prod.totalUnits)} ({prod.portfolioSharePct.toFixed(1)}%)
                    </text>
                    <text
                      x={aTrackX + aTrackW + 10}
                      y={barY + aBarH / 2 + 11.5}
                      fontSize={10.5}
                      fontWeight={600}
                      fill={growthColor}
                    >
                      {prod.growthLabel}
                    </text>
                  </>
                ) : (
                  <text
                    x={aTrackX + aTrackW + 10}
                    y={barY + aBarH / 2 + 3.5}
                    fontSize={10}
                    fontWeight={600}
                    fill="#14213d"
                  >
                    {fmtCompactUnits(prod.totalUnits)} · {prod.growthLabel}
                  </text>
                )}
              </g>
            );
          })}

          {/* Panel A Subtle Scale Reference */}
          <line
            x1={aTrackX}
            x2={aTrackX + aTrackW}
            y1={aBarBottom + 4}
            y2={aBarBottom + 4}
            stroke="#e3e7ee"
          />
          {[0, 0.5, 1].map((frac) => (
            <text
              key={`atick-${frac}`}
              x={aTrackX + frac * aTrackW}
              y={aBarBottom + 16}
              textAnchor={frac === 0 ? 'start' : frac === 1 ? 'end' : 'middle'}
              fontSize={9.5}
              fill="#64748b"
            >
              {fmtVal(frac * maxProdUnits)}
            </text>
          ))}

          {/* ===================== PANEL B ===================== */}
          <text
            x={panelB.x}
            y={panelB.y + 15}
            fontSize={12.5}
            fontWeight={600}
            fill="#14213d"
          >
            B. When Do Sales Spike? — Holiday vs. Normal Week
          </text>

          {/* Panel B Holiday Legend */}
          {(() => {
            let lx = panelB.x;
            return (
              <g>
                {HOLIDAY_SERIES_SPEC.map((hs) => {
                  const curX = lx;
                  lx += hs.shortLabel.length * 6.2 + 22;
                  return (
                    <g key={hs.key}>
                      <rect
                        x={curX}
                        y={panelB.y + 26}
                        width={9}
                        height={9}
                        rx={2}
                        fill={hs.color}
                      />
                      <text
                        x={curX + 13}
                        y={panelB.y + 34}
                        fontSize={10.5}
                        fontWeight={500}
                        fill="#526075"
                      >
                        {hs.shortLabel}
                      </text>
                    </g>
                  );
                })}
                {lx + 68 <= panelB.x + panelB.w + 8 && (
                  <g>
                    <line
                      x1={lx}
                      x2={lx + 14}
                      y1={panelB.y + 30.5}
                      y2={panelB.y + 30.5}
                      stroke="#64748b"
                      strokeWidth={1.5}
                      strokeDasharray="3 3"
                    />
                    <text
                      x={lx + 18}
                      y={panelB.y + 34}
                      fontSize={10.5}
                      fontWeight={500}
                      fill="#526075"
                    >
                      1× Normal
                    </text>
                  </g>
                )}
              </g>
            );
          })()}

          {/* Panel B Y-Axis Gridlines */}
          {bYTicks.map((tv) => {
            const y = bYAt(tv);
            const isOne = Math.abs(tv - 1) < 0.01;
            return (
              <g key={`btick-${tv}`}>
                <line
                  x1={bPlotLeft}
                  x2={bPlotRight}
                  y1={y}
                  y2={y}
                  stroke={isOne ? '#94a3b8' : '#edf1f7'}
                  strokeWidth={isOne ? 1.25 : 1}
                  strokeDasharray={isOne ? '4 4' : undefined}
                />
                <text
                  x={bPlotLeft - 7}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize={10.5}
                  fontWeight={isOne ? 600 : 400}
                  fill={isOne ? '#14213d' : '#64748b'}
                >
                  {tv % 1 === 0 ? `${tv}×` : `${tv.toFixed(1)}×`}
                </text>
              </g>
            );
          })}

          {/* Explicit Dashed 1x (Normal) Reference Line (in case 1.0 wasn't on step) */}
          <line
            x1={bPlotLeft}
            x2={bPlotRight}
            y1={y1x}
            y2={y1x}
            stroke="#64748b"
            strokeWidth={1.3}
            strokeDasharray="4 4"
          />

          {/* Panel B Grouped Vertical Bars */}
          {products.map((prod, pIdx) => {
            const groupCenter = bPlotLeft + (pIdx + 0.5) * bGroupW;
            const wrapped = wrapProductLabel(prod.product, bMaxCharsPerLine);
            const lifts = HOLIDAY_SERIES_SPEC.map((hs) => {
              const hl = prod.holidayLifts.find((item) => item.holiday === hs.key);
              return hl?.liftMultiple ?? null;
            });

            return (
              <g key={`pb-${prod.product}`}>
                {HOLIDAY_SERIES_SPEC.map((hs, hIdx) => {
                  const liftVal = lifts[hIdx];
                  if (liftVal === null || !Number.isFinite(liftVal)) return null;
                  const cx = bBarCenterX(pIdx, hIdx);
                  const barX = cx - bBarW / 2;
                  const barTopY = bYAt(liftVal);
                  const barH = Math.max(2, bYAt(0) - barTopY);
                  const isHov =
                    hoverB?.prodIdx === pIdx && hoverB?.holIdx === hIdx;

                  // Anti-collision stagger if adjacent bar inside same product also has a label near same Y
                  let labelY = barTopY - 4;
                  if (liftVal >= 1.4 && bBarW + bBarGap < 25) {
                    const prevLift = hIdx > 0 ? lifts[hIdx - 1] : null;
                    if (
                      prevLift !== null &&
                      prevLift >= 1.4 &&
                      Math.abs(bYAt(prevLift) - barTopY) < 15
                    ) {
                      labelY = Math.min(barTopY, bYAt(prevLift)) - 15;
                    }
                  }

                  return (
                    <g
                      key={`${prod.product}-${hs.key}`}
                      className="cursor-pointer"
                      onMouseEnter={() => {
                        setHoverB({ prodIdx: pIdx, holIdx: hIdx });
                        setHoverA(null);
                      }}
                      onMouseLeave={() => setHoverB(null)}
                    >
                      <rect
                        x={barX}
                        y={barTopY}
                        width={bBarW}
                        height={barH}
                        rx={2.5}
                        fill={hs.color}
                        fillOpacity={isHov ? 1 : 0.88}
                      />
                      {liftVal >= 1.4 && (
                        <text
                          x={cx}
                          y={Math.max(bPlotTop + 9, labelY)}
                          textAnchor="middle"
                          fontSize={9.5}
                          fontWeight={600}
                          fill={hs.color}
                        >
                          {liftVal.toFixed(1)}×
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Product X-Axis Label (1 or 2 clean lines) */}
                {wrapped.map((line, lIdx) => (
                  <text
                    key={`pl-${lIdx}`}
                    x={groupCenter}
                    y={bPlotBottom + 12 + lIdx * 12.5}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={500}
                    fill="#526075"
                  >
                    {line}
                  </text>
                ))}
              </g>
            );
          })}

          {/* Panel B Baseline & Right-Side 1x Normal Pill */}
          <line
            x1={bPlotLeft}
            x2={bPlotRight}
            y1={bPlotBottom}
            y2={bPlotBottom}
            stroke="#cbd5e1"
          />
          <rect
            x={bPlotRight - 58}
            y={y1x - 14}
            width={56}
            height={12}
            rx={3}
            fill="#ffffff"
            fillOpacity={0.88}
          />
          <text
            x={bPlotRight - 3}
            y={y1x - 5}
            textAnchor="end"
            fontSize={9}
            fontWeight={600}
            fill="#526075"
          >
            1× (Normal)
          </text>

          {/* Dynamic Highest-Spike Callout Box (only when >= 2.0x) */}
          {calloutGeom && (
            <g className="pointer-events-none">
              <line
                x1={calloutGeom.lineX1}
                y1={calloutGeom.lineY1}
                x2={calloutGeom.lineX2}
                y2={calloutGeom.lineY2}
                stroke={calloutGeom.color}
                strokeWidth={1.2}
                strokeDasharray="3 2"
              />
              <circle
                cx={calloutGeom.lineX2}
                cy={calloutGeom.lineY2}
                r={2.5}
                fill={calloutGeom.color}
              />
              <rect
                x={calloutGeom.boxX}
                y={calloutGeom.boxY}
                width={calloutGeom.boxW}
                height={calloutGeom.boxH}
                rx={7}
                fill="#ffffff"
                fillOpacity={0.96}
                stroke={calloutGeom.color}
                strokeWidth={1.1}
              />
              <text
                x={calloutGeom.boxX + 9}
                y={calloutGeom.boxY + 13.5}
                fontSize={10.5}
                fontWeight={600}
                fill="#14213d"
              >
                {calloutGeom.line1}
              </text>
              <text
                x={calloutGeom.boxX + 9}
                y={calloutGeom.boxY + 26.5}
                fontSize={9.5}
                fontWeight={500}
                fill="#526075"
              >
                {calloutGeom.line2}
              </text>
            </g>
          )}
        </svg>

        {/* Interactive Tooltip for Panel A */}
        {hoveredProductA && (
          <div
            className="pointer-events-none absolute top-2 z-20 rounded-xl border border-border bg-surface/95 px-3 py-2 text-xs shadow-modal tabular-nums"
            style={{
              left: isStacked ? 12 : midX + 16,
              maxWidth: 260,
            }}
          >
            <div className="font-semibold text-ink">
              {hoveredProductA.product}
            </div>
            <div className="mt-1 space-y-0.5 text-muted">
              <div className="flex items-center justify-between gap-4">
                <span>Total Volume:</span>
                <strong className="text-ink">
                  {Math.round(hoveredProductA.totalUnits).toLocaleString('en-US')} u ({hoveredProductA.portfolioSharePct.toFixed(1)}%)
                </strong>
              </div>
              {hoveredProductA.regionSlices.map((sl) => (
                <div key={sl.region} className="flex items-center justify-between gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 rounded-sm"
                      style={{ backgroundColor: regionColorMap.get(sl.region) ?? '#1b64be' }}
                    />
                    {sl.region}:
                  </span>
                  <span className="font-medium text-ink">
                    {Math.round(sl.units).toLocaleString('en-US')} u ({sl.sharePct.toFixed(1)}%)
                  </span>
                </div>
              ))}
              <div className="pt-1 mt-1 border-t border-border/70 flex items-center justify-between gap-4">
                <span>{hoveredProductA.comparisonWindowLabel}:</span>
                <strong
                  style={{
                    color:
                      hoveredProductA.growthTone === 'positive'
                        ? '#008a17'
                        : hoveredProductA.growthTone === 'negative'
                        ? '#d92d20'
                        : '#526075',
                  }}
                >
                  {hoveredProductA.growthLabel}
                </strong>
              </div>
            </div>
          </div>
        )}

        {/* Interactive Tooltip for Panel B */}
        {hoveredHolidayB && hoveredHolidayB.lift && (
          <div
            className="pointer-events-none absolute top-2 z-20 rounded-xl border border-border bg-surface/95 px-3 py-2 text-xs shadow-modal tabular-nums"
            style={{
              left: isStacked ? 12 : 14,
              maxWidth: 270,
            }}
          >
            <div className="font-semibold text-ink">
              {hoveredHolidayB.product.product} · {hoveredHolidayB.spec.shortLabel}
            </div>
            <div className="mt-1 space-y-0.5 text-muted">
              <div className="flex items-center justify-between gap-4">
                <span>Holiday Multiple:</span>
                <strong style={{ color: hoveredHolidayB.spec.color }}>
                  {hoveredHolidayB.lift.liftMultiple !== null
                    ? `${hoveredHolidayB.lift.liftMultiple.toFixed(2)}× normal`
                    : '—'}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>Holiday Avg / Wk:</span>
                <strong className="text-ink">
                  {Math.round(hoveredHolidayB.lift.holidayAvgUnits).toLocaleString('en-US')} u ({hoveredHolidayB.lift.holidayWeeksCount}W)
                </strong>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>Normal Avg / Wk:</span>
                <strong className="text-ink">
                  {Math.round(hoveredHolidayB.lift.regularAvgUnits).toLocaleString('en-US')} u
                </strong>
              </div>
              <div className="pt-1 mt-1 border-t border-border/70 flex items-center justify-between gap-4">
                <span>Avg Price vs. Ref:</span>
                <strong className="text-ink">
                  €{hoveredHolidayB.lift.avgObsPrice.toFixed(2)} ({hoveredHolidayB.lift.priceDiffPct >= 0 ? '+' : ''}
                  {hoveredHolidayB.lift.priceDiffPct.toFixed(1)}%)
                </strong>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export interface ResidualHeatmapCell {
  week: string;
  actualUnits: number;
  expectedUnits: number;
  zScore: number | null;
  deviationPct: number;
  isAnomaly: boolean;
  driver: string;
}

export interface ResidualHeatmapRow {
  entityId: string;
  label: string;
  product: string;
  region: string;
  r2: number;
  alignedPct: number;
  anomalyCount: number;
  activeWeeksCount: number;
  cells: ResidualHeatmapCell[];
}

function lerpHexColor(hexA: string, hexB: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * clamped);
  const g = Math.round(ag + (bg - ag) * clamped);
  const bl = Math.round(ab + (bb - ab) * clamped);
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}

function zScoreToHeatmapColor(z: number | null): string {
  if (z === null || !Number.isFinite(z)) return '#e2e8f0';
  const zc = Math.max(-3, Math.min(3, z));
  const absZ = Math.abs(zc);
  if (absZ <= 0.3) return '#f1f5f9';
  if (zc < 0) {
    if (absZ <= 1.5) return lerpHexColor('#f1f5f9', '#93c5fd', (absZ - 0.3) / 1.2);
    return lerpHexColor('#93c5fd', '#1d4ed8', (absZ - 1.5) / 1.5);
  }
  if (absZ <= 1.5) return lerpHexColor('#f1f5f9', '#fdba74', (absZ - 0.3) / 1.2);
  return lerpHexColor('#fdba74', '#c2410c', (absZ - 1.5) / 1.5);
}

/**
 * 8. Expectation Alignment Map — Series-by-Week Deviations (Diverging z-score Heatmap)
 *    - Rows ordered by product with regions paired adjacent + subtle white dividers between product pairs
 *    - Diverging scale clamped to [-3, +3]: blue (below), light neutral (aligned), orange (above), grey (inactive/0)
 */
export function ResidualHeatmapSvgChart({
  rows,
  weeks,
  overallAlignedPct,
  avgR2,
  svgHeight,
}: {
  rows: ResidualHeatmapRow[];
  weeks: string[];
  overallAlignedPct: number;
  avgR2: number;
  svgHeight: number;
}) {
  const { ref, width: W } = useMeasuredWidth(1040);
  const { ref: plotRef, height: plotBoxH } = useMeasuredHeight(svgHeight);
  const [hovered, setHovered] = useState<{ rowIdx: number; colIdx: number } | null>(null);
  const rawUid = useId();
  const gradId = `resHeatmapDivGrad_${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const H = Math.max(240, plotBoxH);

  if (rows.length === 0 || weeks.length === 0) {
    return (
      <div
        ref={ref}
        style={{ height: H }}
        className="flex items-center justify-center text-xs text-muted"
      >
        No series observations available for alignment map
      </div>
    );
  }

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmtMonYr = (iso: string) => {
    const m = Number(iso.slice(5, 7));
    const y = iso.slice(0, 4);
    return m >= 1 && m <= 12 ? `${MONTHS[m - 1]} ${y}` : iso;
  };

  const compactHeader = W < 820;
  const headerH = compactHeader ? 48 : 30;
  const bottomAxisH = 24;

  const longestLabelLen = Math.max(...rows.map((r) => r.label.length), 7);
  const maxLeftCap = W >= 880 ? 196 : 152;
  const leftLabelW = Math.min(maxLeftCap, Math.max(76, longestLabelLen * 6.3 + 16));
  const rightStatW = Math.min(176, Math.max(146, Math.round(W * 0.16)));
  const gridLeft = leftLabelW;
  const gridRight = Math.max(gridLeft + 120, W - rightStatW - 10);
  const gridW = Math.max(120, gridRight - gridLeft);
  const gridTop = headerH + 4;
  const gridBottom = H - bottomAxisH;
  const gridH = Math.max(80, gridBottom - gridTop);

  // Identify product-group boundaries so adjacent regions pair together visually
  const dividerBeforeRow: boolean[] = rows.map(
    (r, idx) => idx > 0 && r.product !== rows[idx - 1].product
  );
  const dividerCount = dividerBeforeRow.filter(Boolean).length;
  const dividerGapPx = rows.length <= 12 ? 7 : 4;
  const totalDividerPx = dividerCount * dividerGapPx;
  const rowPitch = Math.max(11, (gridH - totalDividerPx) / Math.max(1, rows.length));
  const cellH = Math.max(8, rowPitch - 2);

  // Precompute Y coordinate for each row
  const rowYs: number[] = [];
  let accY = gridTop;
  rows.forEach((_, idx) => {
    if (dividerBeforeRow[idx]) accY += dividerGapPx;
    rowYs.push(accY);
    accY += rowPitch;
  });

  const colW = gridW / Math.max(1, weeks.length);
  const cellGapX = colW >= 4.5 ? 0.9 : 0.3;
  const maxLabelChars = Math.max(9, Math.floor((leftLabelW - 12) / 6.3));

  const maxXTicks = Math.max(4, Math.floor(gridW / 92));
  const xStep = Math.max(1, Math.ceil(weeks.length / maxXTicks));

  // Legend coordinates
  const legBarW = 128;
  const legRightEdge = W - 8;
  const legY = compactHeader ? 28 : 10;
  const inactiveX = legRightEdge - 58;
  const aboveLblX = inactiveX - 10;
  const barRightX = aboveLblX - 54;
  const barLeftX = barRightX - legBarW;

  const hovRow = hovered !== null ? rows[hovered.rowIdx] : null;
  const hovCell =
    hovered !== null && hovRow ? hovRow.cells[hovered.colIdx] ?? null : null;

  const summaryText = `${overallAlignedPct.toFixed(1)}% of active weeks aligned within normal range (|z| < 1.5) · Avg R² ${avgR2.toFixed(2)}`;

  const getStatusInfo = (cell: ResidualHeatmapCell) => {
    if (cell.zScore === null) {
      return { text: 'Inactive / Zero Sales', color: '#526075' };
    }
    if (cell.zScore >= 1.5) {
      return { text: 'Above Expectation (Spike)', color: '#c2410c' };
    }
    if (cell.zScore <= -1.5) {
      return { text: 'Below Expectation (Dip)', color: '#1d4ed8' };
    }
    return { text: 'Aligned (Normal Range)', color: '#008a17' };
  };

  return (
    <div ref={ref} className="w-full h-full flex flex-col select-none">
      <div ref={plotRef} className="relative flex-1 min-h-0">
        <svg
          data-chart-svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className="block w-full"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#1d4ed8" />
              <stop offset="25%" stopColor="#93c5fd" />
              <stop offset="50%" stopColor="#f1f5f9" />
              <stop offset="75%" stopColor="#fdba74" />
              <stop offset="100%" stopColor="#c2410c" />
            </linearGradient>
          </defs>

          {/* Summary Header */}
          <text
            x={6}
            y={17}
            fontSize={11.5}
            fontWeight={600}
            fill="#14213d"
          >
            {summaryText}
          </text>

          {/* Diverging Legend */}
          <g>
            <text
              x={barLeftX - 6}
              y={legY + 9}
              textAnchor="end"
              fontSize={10}
              fontWeight={500}
              fill="#1d4ed8"
            >
              Below Exp
            </text>
            <rect
              x={barLeftX}
              y={legY}
              width={legBarW}
              height={10}
              rx={3}
              fill={`url(#${gradId})`}
              stroke="#e3e7ee"
              strokeWidth={0.8}
            />
            <text
              x={barLeftX + legBarW / 2}
              y={legY + 9}
              textAnchor="middle"
              fontSize={8.5}
              fontWeight={600}
              fill="#14213d"
            >
              Aligned
            </text>
            <text
              x={barRightX + 6}
              y={legY + 9}
              textAnchor="start"
              fontSize={10}
              fontWeight={500}
              fill="#c2410c"
            >
              Above Exp
            </text>
            <rect
              x={inactiveX}
              y={legY + 0.5}
              width={9}
              height={9}
              rx={2}
              fill="#e2e8f0"
              stroke="#cbd5e1"
              strokeWidth={0.7}
            />
            <text
              x={inactiveX + 13}
              y={legY + 9}
              fontSize={10}
              fontWeight={500}
              fill="#526075"
            >
              Inactive
            </text>
          </g>

          {/* Subtle Product-Pair Dividers */}
          {rows.map((r, rIdx) => {
            if (!dividerBeforeRow[rIdx]) return null;
            const divY = rowYs[rIdx] - dividerGapPx / 2 - 0.5;
            return (
              <line
                key={`div-${r.entityId}`}
                x1={6}
                x2={W - 8}
                y1={divY}
                y2={divY}
                stroke="#e3e7ee"
                strokeWidth={1}
              />
            );
          })}

          {/* Rows: Label + Cells + Alignment Summary */}
          {rows.map((row, rIdx) => {
            const ry = rowYs[rIdx];
            const cy = ry + (rowPitch - cellH) / 2;
            const textY = ry + rowPitch / 2 + 3.5;
            const isRowHov = hovered?.rowIdx === rIdx;
            const spikeWord = row.anomalyCount === 1 ? 'spike/dip' : 'spikes/dips';
            const alignColor =
              row.alignedPct >= 85
                ? '#008a17'
                : row.alignedPct >= 75
                ? '#14213d'
                : '#b45309';

            return (
              <g key={row.entityId}>
                {/* Left series label */}
                <text
                  x={gridLeft - 9}
                  y={textY}
                  textAnchor="end"
                  fontSize={10.5}
                  fontWeight={isRowHov ? 700 : 500}
                  fill="#14213d"
                >
                  {truncateText(row.label, maxLabelChars)}
                </text>

                {/* Weekly heatmap cells */}
                {row.cells.map((cell, cIdx) => {
                  const cx = gridLeft + cIdx * colW;
                  const isCellHov =
                    hovered?.rowIdx === rIdx && hovered?.colIdx === cIdx;
                  return (
                    <rect
                      key={`${row.entityId}-${cell.week}`}
                      x={cx}
                      y={cy}
                      width={Math.max(1.2, colW - cellGapX)}
                      height={cellH}
                      rx={1.5}
                      fill={zScoreToHeatmapColor(cell.zScore)}
                      stroke={isCellHov ? '#14213d' : 'none'}
                      strokeWidth={isCellHov ? 1.5 : 0}
                      className="cursor-pointer"
                      onMouseEnter={() => setHovered({ rowIdx: rIdx, colIdx: cIdx })}
                      onMouseLeave={() => setHovered(null)}
                    />
                  );
                })}

                {/* Right-margin compact plain-English alignment stats */}
                <text
                  x={gridRight + 10}
                  y={textY}
                  fontSize={10.5}
                  fill="#526075"
                >
                  <tspan fontWeight={600} fill={alignColor}>
                    {Math.round(row.alignedPct)}% aligned
                  </tspan>
                  <tspan fill="#526075">
                    {' '}({row.anomalyCount} {spikeWord})
                  </tspan>
                </text>
              </g>
            );
          })}

          {/* Bottom Timeline X-Axis */}
          <line
            x1={gridLeft}
            x2={gridRight}
            y1={gridBottom + 2}
            y2={gridBottom + 2}
            stroke="#e3e7ee"
          />
          {weeks.map((wk, idx) => {
            const isLast = idx === weeks.length - 1;
            const tooClose = !isLast && weeks.length - 1 - idx < xStep * 0.88;
            if ((idx % xStep !== 0 || tooClose) && !isLast) return null;
            const tx = gridLeft + (idx + 0.5) * colW;
            return (
              <text
                key={`hm-x-${idx}`}
                x={tx}
                y={gridBottom + 16}
                textAnchor={isLast ? 'end' : idx === 0 ? 'start' : 'middle'}
                fontSize={10}
                fill="#526075"
              >
                {fmtMonYr(wk)}
              </text>
            );
          })}
        </svg>

        {/* Cell Hover Tooltip */}
        {hovered && hovRow && hovCell && (
          <div
            className="pointer-events-none absolute z-20 rounded-xl border border-border bg-surface/95 px-3 py-2 text-xs shadow-modal tabular-nums"
            style={{
              top: hovered.rowIdx < rows.length * 0.5 ? 'auto' : 38,
              bottom: hovered.rowIdx < rows.length * 0.5 ? 28 : 'auto',
              left: hovered.colIdx > weeks.length * 0.55 ? 'auto' : gridLeft + 8,
              right: hovered.colIdx > weeks.length * 0.55 ? rightStatW + 16 : 'auto',
              minWidth: 225,
            }}
          >
            <div className="font-semibold text-ink">
              {hovRow.label} · {hovCell.week}
            </div>
            {hovCell.zScore === null ? (
              <div className="mt-1 text-muted">
                Status: <strong className="text-ink">Inactive / Zero Sales</strong>
              </div>
            ) : (
              <div className="mt-1 space-y-0.5 text-muted">
                <div className="flex items-center justify-between gap-4">
                  <span>Actual vs. Expected:</span>
                  <strong className="text-ink">
                    {fmtVal(hovCell.actualUnits)} u vs. {fmtVal(hovCell.expectedUnits)} u
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span>z-score / Deviation:</span>
                  <strong className="text-ink">
                    {hovCell.zScore >= 0 ? '+' : ''}
                    {hovCell.zScore.toFixed(2)} ({hovCell.deviationPct >= 0 ? '+' : ''}
                    {hovCell.deviationPct.toFixed(1)}%)
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-4 pt-0.5 border-t border-border/60">
                  <span>Status:</span>
                  <strong style={{ color: getStatusInfo(hovCell).color }}>
                    {getStatusInfo(hovCell).text}
                  </strong>
                </div>
                {hovCell.driver !== 'Normal' && (
                  <div className="flex items-center justify-between gap-4">
                    <span>Context:</span>
                    <span className="font-medium text-ink">{hovCell.driver}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export interface PromoPaybackProductRow {
  product: string;
  promoWeeks: number;
  netRevenueDelta: number;
  netMarginDelta: number;
  revWinCount: number;
  marginWinCount: number;
  avgDiscountPct: number;
  extraUnits: number;
}

export interface PromoPaybackDepthBucket {
  key: string;
  rangeLabel: string;
  tierLabel: string;
  count: number;
  revWinCount: number;
  marginWinCount: number;
  salesWinRatePct: number;
  profitWinRatePct: number;
  netRevenueDelta: number;
  netMarginDelta: number;
}

export function fmtSignedEur(v: number): string {
  if (!Number.isFinite(v) || Math.abs(v) < 0.5) return '€0';
  const sign = v > 0 ? '+' : '-';
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${sign}€${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}€${Math.round(abs / 1_000)}k`;
  if (abs >= 1_000) return `${sign}€${(abs / 1_000).toFixed(1)}k`;
  return `${sign}€${Math.round(abs)}`;
}

/**
 * 9. Do Price Cuts Pay Off? — Sales vs. Profit & Discount Depth (Two-Panel 12-Col Executive SVG)
 *    - Panel A: Horizontal paired diverging bars by product (Net Sales Revenue Δ vs. Net Gross Profit Δ) centered on €0
 *    - Panel B: Grouped vertical win-rate bars (0%-100%) by discount-depth bucket anchored to active promoThresholdPct
 */
export function PromoPaybackSummarySvgChart({
  productRows,
  depthBuckets,
  totalPromoWeeks,
  promoThresholdPct,
  grossMarginPct,
  deepOver25Count,
  deepOver25ProfitWins,
  deepOver25MarginDelta,
  svgHeight,
}: {
  productRows: PromoPaybackProductRow[];
  depthBuckets: PromoPaybackDepthBucket[];
  totalPromoWeeks: number;
  promoThresholdPct: number;
  grossMarginPct: number;
  deepOver25Count: number;
  deepOver25ProfitWins: number;
  deepOver25MarginDelta: number;
  svgHeight: number;
}) {
  const { ref, width: W } = useMeasuredWidth(1040);
  const { ref: plotRef, height: plotBoxH } = useMeasuredHeight(svgHeight);
  const [hoverProdIdx, setHoverProdIdx] = useState<number | null>(null);
  const [hoverBucket, setHoverBucket] = useState<{
    bucketIdx: number;
    metric: 'sales' | 'profit';
  } | null>(null);

  const isStacked = W < 720;
  const H = Math.max(isStacked ? 480 : 280, plotBoxH);

  if (totalPromoWeeks === 0 || productRows.length === 0) {
    return (
      <div ref={ref} className="w-full h-full flex flex-col select-none">
        <div ref={plotRef} className="relative flex-1 min-h-0">
          <svg
            data-chart-svg
            width={W}
            height={H}
            viewBox={`0 0 ${W} ${H}`}
            className="block w-full"
          >
            <rect
              x={16}
              y={Math.max(16, H / 2 - 44)}
              width={Math.max(120, W - 32)}
              height={88}
              rx={10}
              fill="#f8fafc"
              stroke="#e3e7ee"
              strokeDasharray="4 4"
            />
            <text
              x={W / 2}
              y={H / 2 - 8}
              textAnchor="middle"
              fontSize={12.5}
              fontWeight={600}
              fill="#14213d"
            >
              No discount weeks detected at ≥{promoThresholdPct}% off reference price
            </text>
            <text
              x={W / 2}
              y={H / 2 + 14}
              textAnchor="middle"
              fontSize={11}
              fill="#64748b"
            >
              Lower the Promo Cut Threshold in the Audit table below, expand the active filters, or load a dataset with price reductions.
            </text>
          </svg>
        </div>
      </div>
    );
  }

  // Panel bounds
  const padOuter = 8;
  const midX = Math.round(W * 0.52);
  const panelA = isStacked
    ? { x: padOuter, y: 4, w: W - padOuter * 2, h: Math.floor(H * 0.5) - 6 }
    : { x: padOuter, y: 4, w: midX - padOuter - 14, h: H - 8 };
  const panelB = isStacked
    ? {
        x: padOuter,
        y: Math.floor(H * 0.5) + 4,
        w: W - padOuter * 2,
        h: H - Math.floor(H * 0.5) - 8,
      }
    : { x: midX + 14, y: 4, w: W - midX - padOuter - 14, h: H - 8 };

  // --- PANEL A: Sales vs. Profit Trap Callout Check ---
  const trapRows = productRows.filter(
    (p) => p.promoWeeks > 0 && p.netRevenueDelta > 0 && p.netMarginDelta < 0
  );
  const showTrapCallout = trapRows.length > 0;
  const trapSalesGain = trapRows.reduce((s, r) => s + r.netRevenueDelta, 0);
  const trapProfitLoss = trapRows.reduce((s, r) => s + r.netMarginDelta, 0);
  const trapFullText =
    trapRows.length === 1
      ? `Sales vs. Profit Trap: ${truncateText(trapRows[0].product, 16)} boosted sales (${fmtSignedEur(trapSalesGain)}), while deep cuts lost ${fmtSignedEur(trapProfitLoss)} in profit`
      : `Sales vs. Profit Trap: ${trapRows.length} products boosted sales (${fmtSignedEur(trapSalesGain)}), while deep cuts lost ${fmtSignedEur(trapProfitLoss)} in profit`;
  const trapTwoLines = trapFullText.length * 5.2 + 24 > panelA.w;
  const trapBoxH = showTrapCallout ? (trapTwoLines ? 34 : 24) : 0;

  // --- PANEL A GEOMETRY ---
  const longestProdLen = Math.max(...productRows.map((p) => p.product.length), 8);
  const aLabelW = Math.min(
    Math.round(panelA.w * 0.25),
    Math.max(82, Math.min(126, longestProdLen * 6.0 + 12))
  );
  const aValPadL = panelA.w >= 430 ? 54 : 48;
  const aValPadR = panelA.w >= 430 ? 54 : 48;
  const aBarLeftBound = panelA.x + aLabelW + aValPadL;
  const aBarRightBound = panelA.x + panelA.w - aValPadR;
  const aBarSpanW = Math.max(70, aBarRightBound - aBarLeftBound);

  const aPlotTop = panelA.y + 48;
  const aAxisGap = 20;
  const aPlotBottom =
    panelA.y + panelA.h - aAxisGap - (showTrapCallout ? trapBoxH + 8 : 4);
  const aPlotH = Math.max(70, aPlotBottom - aPlotTop);
  const aRowPitch = aPlotH / Math.max(1, productRows.length);
  const aBarH = Math.max(5.5, Math.min(10.5, (aRowPitch - 9) / 2));
  const aBarPairGap = Math.max(1.5, Math.min(2.5, aRowPitch * 0.06));
  const aTwoLineLabel = aRowPitch >= 30;
  const aMaxLabelChars = Math.max(8, Math.floor((aLabelW - 8) / 6.0));

  const allAValues = productRows.flatMap((p) => [
    p.netRevenueDelta,
    p.netMarginDelta,
  ]);
  const rawMinA = Math.min(0, ...allAValues);
  const rawMaxA = Math.max(0, ...allAValues);
  let negSpan = Math.abs(rawMinA) * 1.06;
  let posSpan = Math.abs(rawMaxA) * 1.06;
  if (negSpan + posSpan < 1) {
    negSpan = 1000;
    posSpan = 1000;
  } else {
    const totalRaw = negSpan + posSpan;
    if (negSpan > 0 && negSpan < totalRaw * 0.08) negSpan = totalRaw * 0.08;
    if (posSpan > 0 && posSpan < totalRaw * 0.08) posSpan = totalRaw * 0.08;
  }
  const xAtA = (val: number) =>
    aBarLeftBound + ((val + negSpan) / (negSpan + posSpan)) * aBarSpanW;
  const zeroX = xAtA(0);

  // Clean Panel A X-axis ticks (guaranteed non-overlapping)
  const aAxisTicks: { x: number; label: string; isZero?: boolean; anchor: 'start' | 'middle' | 'end' }[] = [
    { x: zeroX, label: '€0', isZero: true, anchor: 'middle' },
  ];
  if (rawMinA < -1 && zeroX - aBarLeftBound >= 52) {
    aAxisTicks.push({
      x: aBarLeftBound,
      label: fmtSignedEur(-negSpan),
      anchor: 'start',
    });
  }
  if (rawMaxA > 1 && aBarRightBound - zeroX >= 52) {
    aAxisTicks.push({
      x: aBarRightBound,
      label: fmtSignedEur(posSpan),
      anchor: 'end',
    });
  }

  // --- PANEL B: Deep-Cut Failure Callout Check ---
  const deepProfitWinRate =
    deepOver25Count > 0 ? (deepOver25ProfitWins / deepOver25Count) * 100 : 100;
  const showDeepCallout = deepOver25Count > 0 && deepProfitWinRate < 20;
  const deepLine1 = `${deepOver25ProfitWins} of ${deepOver25Count} discounts over 25% off increased profit`;
  const deepLine2 = `(${fmtSignedEur(deepOver25MarginDelta)} ${
    deepOver25MarginDelta < 0 ? 'margin lost' : 'net margin'
  })`;

  // --- PANEL B GEOMETRY ---
  const bPlotLeft = panelB.x + 36;
  const bPlotRight = panelB.x + panelB.w - 10;
  const bPlotW = Math.max(100, bPlotRight - bPlotLeft);
  const bPlotTop = panelB.y + 52;
  const bAxisLabelH = 38;

  // Test if floating callout fits cleanly above buckets 1 & 2 without touching bar % labels
  const rightBucketsMaxPct = Math.max(
    0,
    ...depthBuckets.slice(1).flatMap((b) => [b.salesWinRatePct, b.profitWinRatePct])
  );
  const preliminaryBottom = panelB.y + panelB.h - bAxisLabelH;
  const preliminaryH = Math.max(80, preliminaryBottom - bPlotTop);
  const prelimYTop100 = bPlotTop + 14;
  const prelimSpanH = Math.max(50, preliminaryBottom - prelimYTop100);
  const rightBarsHighestLabelY =
    preliminaryBottom - (Math.min(100, rightBucketsMaxPct) / 100) * prelimSpanH - 16;

  const floatBoxH = 34;
  const floatBoxY = bPlotTop + 2;
  const maxDeepChars = Math.max(deepLine1.length, deepLine2.length);
  const floatBoxW = Math.min(
    bPlotW * 0.74,
    Math.max(180, Math.round(maxDeepChars * 5.2 + 20))
  );
  const canFloatDeepCallout =
    showDeepCallout &&
    depthBuckets.length >= 3 &&
    floatBoxY + floatBoxH + 10 <= rightBarsHighestLabelY &&
    floatBoxW <= bPlotW * 0.76 &&
    panelB.w >= 340;

  const bUseBottomBanner = showDeepCallout && !canFloatDeepCallout;
  const deepCombined = `${deepLine1} ${deepLine2}`;
  const bBannerTwoLines =
    bUseBottomBanner && deepCombined.length * 5.2 + 24 > panelB.w;
  const bBottomBannerH = bUseBottomBanner ? (bBannerTwoLines ? 34 : 24) : 0;
  const bPlotBottom =
    panelB.y + panelB.h - bAxisLabelH - (bUseBottomBanner ? bBottomBannerH + 8 : 0);
  const bY100 = bPlotTop + 14;
  const bSpanH = Math.max(50, bPlotBottom - bY100);
  const bYAtPct = (pct: number) =>
    bPlotBottom - (Math.max(0, Math.min(100, pct)) / 100) * bSpanH;

  const bGroupW = bPlotW / Math.max(1, depthBuckets.length);
  const bBarGap = bGroupW > 95 ? 8 : 5;
  const bBarW = Math.max(16, Math.min(34, (bGroupW * 0.62 - bBarGap) / 2));
  const bPairSpanW = bBarW * 2 + bBarGap;

  const bGroupCenterX = (idx: number) => bPlotLeft + (idx + 0.5) * bGroupW;
  const bBarLeftX = (bIdx: number, barIdx: 0 | 1) =>
    bGroupCenterX(bIdx) - bPairSpanW / 2 + barIdx * (bBarW + bBarGap);

  // Floating callout box coordinates (anchored above right buckets 1 & 2, pointing directly to deepest profit bar)
  const floatBoxX = bPlotRight - floatBoxW - 2;
  const targetBucketIdx = Math.max(0, depthBuckets.length - 1);
  const floatTargetX = bBarLeftX(targetBucketIdx, 1) + bBarW / 2;
  const targetProfitPct = depthBuckets[targetBucketIdx]?.profitWinRatePct ?? 0;
  const floatTargetY = Math.max(
    floatBoxY + floatBoxH + 8,
    Math.min(bPlotBottom - 20, bYAtPct(targetProfitPct) - 20)
  );

  // Check if any profit bar in Panel B reached >= 50% so legend accurately reflects colors
  const anyProfitHigh = depthBuckets.some(
    (b) => b.count > 0 && b.profitWinRatePct >= 50
  );

  const hoveredProduct = hoverProdIdx !== null ? productRows[hoverProdIdx] : null;
  const hoveredBucketObj =
    hoverBucket !== null ? depthBuckets[hoverBucket.bucketIdx] : null;

  return (
    <div ref={ref} className="w-full h-full flex flex-col select-none">
      <div ref={plotRef} className="relative flex-1 min-h-0">
        <svg
          data-chart-svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className="block w-full"
        >
          {/* Panel Divider */}
          {isStacked ? (
            <line
              x1={padOuter}
              x2={W - padOuter}
              y1={Math.floor(H * 0.5)}
              y2={Math.floor(H * 0.5)}
              stroke="#e3e7ee"
              strokeWidth={1}
            />
          ) : (
            <line
              x1={midX}
              x2={midX}
              y1={8}
              y2={H - 8}
              stroke="#e3e7ee"
              strokeWidth={1}
            />
          )}

          {/* ===================== PANEL A ===================== */}
          <text
            x={panelA.x}
            y={panelA.y + 15}
            fontSize={12}
            fontWeight={600}
            fill="#14213d"
          >
            {panelA.w < 410
              ? 'A. Do Price Cuts Pay Back? — Sales vs. Profit'
              : 'A. Do Price Cuts Pay Back by Product? — Sales vs. Profit'}
          </text>

          {/* Panel A Legend */}
          {(() => {
            const items = [
              { label: 'Net Sales Δ (+)', color: '#1b64be' },
              { label: 'Net Profit Δ (+)', color: '#0f766e' },
              { label: 'Net Profit Δ (-)', color: '#be123c' },
            ];
            let lx = panelA.x;
            return (
              <g>
                {items.map((it) => {
                  const cx = lx;
                  lx += it.label.length * 5.7 + 20;
                  if (cx + 60 > panelA.x + panelA.w + 4) return null;
                  return (
                    <g key={it.label}>
                      <rect
                        x={cx}
                        y={panelA.y + 25}
                        width={9}
                        height={9}
                        rx={2}
                        fill={it.color}
                      />
                      <text
                        x={cx + 13}
                        y={panelA.y + 33}
                        fontSize={10}
                        fontWeight={500}
                        fill="#526075"
                      >
                        {it.label}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })()}

          {/* Panel A Subtle Vertical Grid & Crisp €0 Axis */}
          {aAxisTicks.map((tk) => (
            <line
              key={`ag-${tk.label}`}
              x1={tk.x}
              x2={tk.x}
              y1={aPlotTop - 2}
              y2={aPlotBottom + 2}
              stroke={tk.isZero ? '#14213d' : '#edf1f7'}
              strokeWidth={tk.isZero ? 1.3 : 1}
              strokeOpacity={tk.isZero ? 0.55 : 1}
            />
          ))}

          {/* Panel A Product Diverging Paired Bars */}
          {productRows.map((row, idx) => {
            const rowTop = aPlotTop + idx * aRowPitch;
            const rowMid = rowTop + aRowPitch / 2;
            const salesBarY = rowMid - aBarPairGap / 2 - aBarH;
            const profitBarY = rowMid + aBarPairGap / 2;
            const isHov = hoverProdIdx === idx;

            const salesEndX = xAtA(row.netRevenueDelta);
            const salesX = Math.min(zeroX, salesEndX);
            const salesW = Math.max(
              row.promoWeeks > 0 ? 2 : 0,
              Math.abs(salesEndX - zeroX)
            );
            const salesColor = row.netRevenueDelta >= 0 ? '#1b64be' : '#64748b';
            const salesLblX =
              row.netRevenueDelta >= 0
                ? Math.max(zeroX, salesX + salesW) + 5
                : Math.min(zeroX, salesX) - 5;
            const salesAnchor = row.netRevenueDelta >= 0 ? 'start' : 'end';

            const profitEndX = xAtA(row.netMarginDelta);
            const profitX = Math.min(zeroX, profitEndX);
            const profitW = Math.max(
              row.promoWeeks > 0 ? 2 : 0,
              Math.abs(profitEndX - zeroX)
            );
            const profitColor = row.netMarginDelta >= 0 ? '#0f766e' : '#be123c';
            const profitLblX =
              row.netMarginDelta >= 0
                ? Math.max(zeroX, profitX + profitW) + 5
                : Math.min(zeroX, profitX) - 5;
            const profitAnchor = row.netMarginDelta >= 0 ? 'start' : 'end';

            const wkWord = row.promoWeeks === 1 ? 'promo wk' : 'promo wks';

            return (
              <g
                key={row.product}
                className="cursor-pointer"
                onMouseEnter={() => {
                  setHoverProdIdx(idx);
                  setHoverBucket(null);
                }}
                onMouseLeave={() => setHoverProdIdx(null)}
              >
                {/* Row hover highlight */}
                <rect
                  x={panelA.x}
                  y={rowTop + 1}
                  width={panelA.w}
                  height={Math.max(12, aRowPitch - 2)}
                  rx={6}
                  fill={isHov ? '#f4f6f9' : 'transparent'}
                />

                {/* Subtle hairline separator between products */}
                {idx > 0 && (
                  <line
                    x1={panelA.x}
                    x2={panelA.x + panelA.w}
                    y1={rowTop}
                    y2={rowTop}
                    stroke="#f1f5f9"
                    strokeWidth={1}
                  />
                )}

                {/* Product Y-axis Label + Promo Week Count */}
                {aTwoLineLabel ? (
                  <>
                    <text
                      x={panelA.x + aLabelW - 8}
                      y={rowMid - 2}
                      textAnchor="end"
                      fontSize={10.5}
                      fontWeight={isHov ? 700 : 600}
                      fill="#14213d"
                    >
                      {truncateText(row.product, aMaxLabelChars)}
                    </text>
                    <text
                      x={panelA.x + aLabelW - 8}
                      y={rowMid + 10.5}
                      textAnchor="end"
                      fontSize={9}
                      fontWeight={500}
                      fill="#64748b"
                    >
                      ({row.promoWeeks} {wkWord})
                    </text>
                  </>
                ) : (
                  <text
                    x={panelA.x + aLabelW - 8}
                    y={rowMid + 3.5}
                    textAnchor="end"
                    fontSize={9.5}
                    fontWeight={isHov ? 700 : 600}
                    fill="#14213d"
                  >
                    {truncateText(`${row.product} (${row.promoWeeks}w)`, aMaxLabelChars + 4)}
                  </text>
                )}

                {/* Top bar: Net Sales Revenue Delta */}
                <rect
                  x={salesX}
                  y={salesBarY}
                  width={salesW}
                  height={aBarH}
                  rx={2}
                  fill={salesColor}
                  fillOpacity={isHov ? 1 : 0.9}
                />
                {row.promoWeeks > 0 && (
                  <text
                    x={salesLblX}
                    y={salesBarY + aBarH / 2 + 3.2}
                    textAnchor={salesAnchor}
                    fontSize={9.2}
                    fontWeight={600}
                    fill={salesColor}
                  >
                    {fmtSignedEur(row.netRevenueDelta)}
                  </text>
                )}

                {/* Bottom bar: Net Gross Profit Delta */}
                <rect
                  x={profitX}
                  y={profitBarY}
                  width={profitW}
                  height={aBarH}
                  rx={2}
                  fill={profitColor}
                  fillOpacity={isHov ? 1 : 0.9}
                />
                {row.promoWeeks > 0 && (
                  <text
                    x={profitLblX}
                    y={profitBarY + aBarH / 2 + 3.5}
                    textAnchor={profitAnchor}
                    fontSize={9.2}
                    fontWeight={600}
                    fill={profitColor}
                  >
                    {fmtSignedEur(row.netMarginDelta)}
                  </text>
                )}
              </g>
            );
          })}

          {/* Panel A Bottom Scale Line & Labels */}
          <line
            x1={aBarLeftBound}
            x2={aBarRightBound}
            y1={aPlotBottom + 2}
            y2={aPlotBottom + 2}
            stroke="#cbd5e1"
          />
          {aAxisTicks.map((tk) => (
            <text
              key={`al-${tk.label}`}
              x={tk.x}
              y={aPlotBottom + 14}
              textAnchor={tk.anchor}
              fontSize={9.5}
              fontWeight={tk.isZero ? 600 : 400}
              fill={tk.isZero ? '#14213d' : '#64748b'}
            >
              {tk.label}
            </text>
          ))}

          {/* Panel A Dynamic Callout Box (Dedicated Non-Overlapping Strip) */}
          {showTrapCallout && (() => {
            const boxY = panelA.y + panelA.h - trapBoxH - 2;
            const maxCharsLine = Math.max(24, Math.floor((panelA.w - 22) / 5.2));
            const line1Text =
              trapRows.length === 1
                ? `Sales vs. Profit Trap: ${truncateText(trapRows[0].product, 16)} boosted sales (${fmtSignedEur(trapSalesGain)})`
                : `Sales vs. Profit Trap: ${trapRows.length} products boosted sales (${fmtSignedEur(trapSalesGain)})`;
            const line2Text = `while deep cuts lost ${fmtSignedEur(trapProfitLoss)} in gross profit`;
            return (
              <g className="pointer-events-none">
                <rect
                  x={panelA.x}
                  y={boxY}
                  width={panelA.w}
                  height={trapBoxH}
                  rx={6}
                  fill="#fff1f2"
                  stroke="#fecdd3"
                  strokeWidth={1}
                />
                {trapTwoLines ? (
                  <>
                    <text
                      x={panelA.x + 10}
                      y={boxY + 13}
                      fontSize={9.5}
                      fontWeight={600}
                      fill="#be123c"
                    >
                      {truncateText(line1Text, maxCharsLine)}
                    </text>
                    <text
                      x={panelA.x + 10}
                      y={boxY + 26}
                      fontSize={9.5}
                      fontWeight={500}
                      fill="#14213d"
                    >
                      {truncateText(line2Text, maxCharsLine)}
                    </text>
                  </>
                ) : (
                  <text
                    x={panelA.x + 10}
                    y={boxY + 15.5}
                    fontSize={9.8}
                    fill="#14213d"
                  >
                    <tspan fontWeight={700} fill="#be123c">
                      Sales vs. Profit Trap:{' '}
                    </tspan>
                    <tspan fontWeight={500}>
                      {trapRows.length === 1
                        ? `${truncateText(trapRows[0].product, 16)} boosted sales (${fmtSignedEur(trapSalesGain)}), while deep cuts lost ${fmtSignedEur(trapProfitLoss)} in profit`
                        : `${trapRows.length} products boosted sales (${fmtSignedEur(trapSalesGain)}), while deep cuts lost ${fmtSignedEur(trapProfitLoss)} in profit`}
                    </tspan>
                  </text>
                )}
              </g>
            );
          })()}

          {/* ===================== PANEL B ===================== */}
          <text
            x={panelB.x}
            y={panelB.y + 15}
            fontSize={12}
            fontWeight={600}
            fill="#14213d"
          >
            {panelB.w < 390
              ? 'B. Why Deep Cuts Fail — Payback by Depth'
              : 'B. Why Deep Cuts Fail — Payback Rate by Discount Size'}
          </text>

          {/* Panel B Legend */}
          {(() => {
            const bLegend = [
              { label: 'Protected Sales (Rev ≥ 0)', color: '#1b64be' },
              {
                label: anyProfitHigh
                  ? 'Protected Profit (<50% / ≥50%)'
                  : 'Protected Profit (Margin ≥ 0)',
                color: '#be123c',
                secondColor: anyProfitHigh ? '#0f766e' : undefined,
              },
            ];
            let lx = panelB.x;
            return (
              <g>
                {bLegend.map((it) => {
                  const cx = lx;
                  const shortText =
                    panelB.w < 410
                      ? it.color === '#1b64be'
                        ? 'Protected Sales'
                        : 'Protected Profit'
                      : it.label;
                  const extraSw = it.secondColor ? 11 : 0;
                  lx += shortText.length * 5.6 + 22 + extraSw;
                  return (
                    <g key={it.label}>
                      <rect
                        x={cx}
                        y={panelB.y + 25}
                        width={9}
                        height={9}
                        rx={2}
                        fill={it.color}
                      />
                      {it.secondColor && (
                        <rect
                          x={cx + 11}
                          y={panelB.y + 25}
                          width={9}
                          height={9}
                          rx={2}
                          fill={it.secondColor}
                        />
                      )}
                      <text
                        x={cx + 13 + extraSw}
                        y={panelB.y + 33}
                        fontSize={10}
                        fontWeight={500}
                        fill="#526075"
                      >
                        {shortText}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })()}

          {/* Panel B Y-Axis Gridlines (0% - 100%) */}
          {[0, 25, 50, 75, 100].map((pct) => {
            const y = bYAtPct(pct);
            return (
              <g key={`bp-${pct}`}>
                <line
                  x1={bPlotLeft}
                  x2={bPlotRight}
                  y1={y}
                  y2={y}
                  stroke={pct === 50 ? '#cbd5e1' : '#edf1f7'}
                  strokeDasharray={pct === 50 ? '3 3' : undefined}
                />
                <text
                  x={bPlotLeft - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize={10}
                  fill="#64748b"
                >
                  {pct}%
                </text>
              </g>
            );
          })}

          {/* Panel B Grouped Vertical Win-Rate Bars */}
          {depthBuckets.map((bkt, bIdx) => {
            const gc = bGroupCenterX(bIdx);
            const salesX = bBarLeftX(bIdx, 0);
            const profitX = bBarLeftX(bIdx, 1);

            const salesTopY = bYAtPct(bkt.salesWinRatePct);
            const salesH =
              bkt.salesWinRatePct > 0
                ? Math.max(3, bPlotBottom - salesTopY)
                : bkt.count > 0
                ? 2.5
                : 0;
            const salesDrawY =
              bkt.salesWinRatePct > 0 ? salesTopY : bPlotBottom - salesH;

            const profitTopY = bYAtPct(bkt.profitWinRatePct);
            const profitH =
              bkt.profitWinRatePct > 0
                ? Math.max(3, bPlotBottom - profitTopY)
                : bkt.count > 0
                ? 2.5
                : 0;
            const profitDrawY =
              bkt.profitWinRatePct > 0 ? profitTopY : bPlotBottom - profitH;
            const profitColor =
              bkt.profitWinRatePct >= 50 ? '#0f766e' : '#be123c';

            const isHovSales =
              hoverBucket?.bucketIdx === bIdx && hoverBucket.metric === 'sales';
            const isHovProfit =
              hoverBucket?.bucketIdx === bIdx && hoverBucket.metric === 'profit';

            const salesPctText = `${Math.round(bkt.salesWinRatePct)}%`;
            const profitPctText = `${Math.round(bkt.profitWinRatePct)}%`;
            const wkLabel = `(${bkt.count} ${bkt.count === 1 ? 'wk' : 'wks'})`;

            return (
              <g key={bkt.key}>
                {/* Sales Bar */}
                <g
                  className="cursor-pointer"
                  onMouseEnter={() => {
                    setHoverBucket({ bucketIdx: bIdx, metric: 'sales' });
                    setHoverProdIdx(null);
                  }}
                  onMouseLeave={() => setHoverBucket(null)}
                >
                  {/* Full-column easy hover hit target for sales */}
                  <rect
                    x={salesX - 2}
                    y={bY100}
                    width={bBarW + 4}
                    height={bPlotBottom - bY100}
                    fill="transparent"
                  />
                  {salesH > 0 && (
                    <rect
                      x={salesX}
                      y={salesDrawY}
                      width={bBarW}
                      height={salesH}
                      rx={2.5}
                      fill="#1b64be"
                      fillOpacity={isHovSales ? 1 : 0.88}
                    />
                  )}
                  <text
                    x={salesX + bBarW / 2}
                    y={Math.max(bPlotTop + 9, salesDrawY - 5)}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={600}
                    fill={bkt.count > 0 ? '#1b64be' : '#94a3b8'}
                  >
                    {salesPctText}
                  </text>
                </g>

                {/* Profit Bar */}
                <g
                  className="cursor-pointer"
                  onMouseEnter={() => {
                    setHoverBucket({ bucketIdx: bIdx, metric: 'profit' });
                    setHoverProdIdx(null);
                  }}
                  onMouseLeave={() => setHoverBucket(null)}
                >
                  {/* Full-column easy hover hit target for profit */}
                  <rect
                    x={profitX - 2}
                    y={bY100}
                    width={bBarW + 4}
                    height={bPlotBottom - bY100}
                    fill="transparent"
                  />
                  {profitH > 0 && (
                    <rect
                      x={profitX}
                      y={profitDrawY}
                      width={bBarW}
                      height={profitH}
                      rx={2.5}
                      fill={profitColor}
                      fillOpacity={isHovProfit ? 1 : 0.88}
                    />
                  )}
                  <text
                    x={profitX + bBarW / 2}
                    y={Math.max(bPlotTop + 9, profitDrawY - 5)}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={600}
                    fill={bkt.count > 0 ? profitColor : '#94a3b8'}
                  >
                    {profitPctText}
                  </text>
                </g>

                {/* Bucket X-Axis Labels (Range + Tier + Week Count) */}
                <text
                  x={gc}
                  y={bPlotBottom + 13}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={600}
                  fill="#14213d"
                >
                  {bkt.rangeLabel}
                </text>
                <text
                  x={gc}
                  y={bPlotBottom + 26}
                  textAnchor="middle"
                  fontSize={9}
                  fontWeight={500}
                  fill="#64748b"
                >
                  {bkt.tierLabel ? `${bkt.tierLabel} · ${wkLabel}` : wkLabel}
                </text>
              </g>
            );
          })}

          {/* Panel B Baseline */}
          <line
            x1={bPlotLeft}
            x2={bPlotRight}
            y1={bPlotBottom}
            y2={bPlotBottom}
            stroke="#cbd5e1"
          />

          {/* Panel B Dynamic Callout Box (Floating cleanly above bars when clear, else dedicated bottom strip) */}
          {canFloatDeepCallout && (
            <g className="pointer-events-none">
              <line
                x1={Math.min(floatBoxX + floatBoxW - 14, Math.max(floatBoxX + 14, floatTargetX))}
                y1={floatBoxY + floatBoxH}
                x2={floatTargetX}
                y2={floatTargetY}
                stroke="#be123c"
                strokeWidth={1.1}
                strokeDasharray="3 2"
              />
              <circle
                cx={floatTargetX}
                cy={floatTargetY}
                r={2.5}
                fill="#be123c"
              />
              <rect
                x={floatBoxX}
                y={floatBoxY}
                width={floatBoxW}
                height={floatBoxH}
                rx={7}
                fill="#fff1f2"
                fillOpacity={0.96}
                stroke="#be123c"
                strokeWidth={1}
              />
              <text
                x={floatBoxX + 9}
                y={floatBoxY + 13.5}
                fontSize={10}
                fontWeight={600}
                fill="#be123c"
              >
                {truncateText(deepLine1, Math.max(24, Math.floor((floatBoxW - 16) / 5.2)))}
              </text>
              <text
                x={floatBoxX + 9}
                y={floatBoxY + 26.5}
                fontSize={9.5}
                fontWeight={500}
                fill="#14213d"
              >
                {truncateText(deepLine2, Math.max(24, Math.floor((floatBoxW - 16) / 5.2)))}
              </text>
            </g>
          )}

          {bUseBottomBanner && (() => {
            const boxY = panelB.y + panelB.h - bBottomBannerH - 2;
            const maxC = Math.max(24, Math.floor((panelB.w - 20) / 5.2));
            return (
              <g className="pointer-events-none">
                <rect
                  x={panelB.x}
                  y={boxY}
                  width={panelB.w}
                  height={bBottomBannerH}
                  rx={6}
                  fill="#fff1f2"
                  stroke="#fecdd3"
                  strokeWidth={1}
                />
                {bBannerTwoLines ? (
                  <>
                    <text
                      x={panelB.x + 10}
                      y={boxY + 13}
                      fontSize={9.5}
                      fontWeight={600}
                      fill="#be123c"
                    >
                      {truncateText(deepLine1, maxC)}
                    </text>
                    <text
                      x={panelB.x + 10}
                      y={boxY + 26}
                      fontSize={9.5}
                      fontWeight={500}
                      fill="#14213d"
                    >
                      {truncateText(deepLine2, maxC)}
                    </text>
                  </>
                ) : (
                  <text
                    x={panelB.x + 10}
                    y={boxY + 15.5}
                    fontSize={9.8}
                    fontWeight={600}
                    fill="#be123c"
                  >
                    {truncateText(deepCombined, maxC)}
                  </text>
                )}
              </g>
            );
          })()}
        </svg>

        {/* Interactive Tooltip for Panel A */}
        {hoveredProduct && (
          <div
            className="pointer-events-none absolute top-2 z-20 rounded-xl border border-border bg-surface/95 px-3 py-2 text-xs shadow-modal tabular-nums"
            style={{
              left: isStacked ? 12 : midX + 16,
              maxWidth: 270,
            }}
          >
            <div className="font-semibold text-ink">
              {hoveredProduct.product} · {hoveredProduct.promoWeeks}{' '}
              {hoveredProduct.promoWeeks === 1 ? 'promo wk' : 'promo wks'}
            </div>
            <div className="mt-1 space-y-0.5 text-muted">
              <div className="flex items-center justify-between gap-4">
                <span>Net Sales Revenue Δ:</span>
                <strong
                  style={{
                    color:
                      hoveredProduct.netRevenueDelta >= 0 ? '#1b64be' : '#64748b',
                  }}
                >
                  {fmtSignedEur(hoveredProduct.netRevenueDelta)}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>Net Gross Profit Δ ({grossMarginPct}%):</span>
                <strong
                  style={{
                    color:
                      hoveredProduct.netMarginDelta >= 0 ? '#0f766e' : '#be123c',
                  }}
                >
                  {fmtSignedEur(hoveredProduct.netMarginDelta)}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>Avg Discount Depth:</span>
                <strong className="text-ink">
                  -{hoveredProduct.avgDiscountPct.toFixed(1)}%
                </strong>
              </div>
              <div className="flex items-center justify-between gap-4 pt-1 mt-1 border-t border-border/70">
                <span>Win Rate (Sales / Profit):</span>
                <strong className="text-ink">
                  {hoveredProduct.revWinCount}/{hoveredProduct.promoWeeks} ·{' '}
                  {hoveredProduct.marginWinCount}/{hoveredProduct.promoWeeks}
                </strong>
              </div>
            </div>
          </div>
        )}

        {/* Interactive Tooltip for Panel B */}
        {hoveredBucketObj && (
          <div
            className="pointer-events-none absolute top-2 z-20 rounded-xl border border-border bg-surface/95 px-3 py-2 text-xs shadow-modal tabular-nums"
            style={{
              left: isStacked ? 12 : 14,
              maxWidth: 275,
            }}
          >
            <div className="font-semibold text-ink">
              {hoveredBucketObj.rangeLabel}
              {hoveredBucketObj.tierLabel ? ` (${hoveredBucketObj.tierLabel})` : ''} ·{' '}
              {hoveredBucketObj.count} {hoveredBucketObj.count === 1 ? 'wk' : 'wks'}
            </div>
            <div className="mt-1 space-y-0.5 text-muted">
              <div className="flex items-center justify-between gap-4">
                <span>Protected Sales:</span>
                <strong style={{ color: '#1b64be' }}>
                  {hoveredBucketObj.salesWinRatePct.toFixed(1)}% ({hoveredBucketObj.revWinCount}/
                  {hoveredBucketObj.count})
                </strong>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>Protected Profit ({grossMarginPct}%):</span>
                <strong
                  style={{
                    color:
                      hoveredBucketObj.profitWinRatePct >= 50 ? '#0f766e' : '#be123c',
                  }}
                >
                  {hoveredBucketObj.profitWinRatePct.toFixed(1)}% (
                  {hoveredBucketObj.marginWinCount}/{hoveredBucketObj.count})
                </strong>
              </div>
              <div className="flex items-center justify-between gap-4 pt-1 mt-1 border-t border-border/70">
                <span>Bucket Sales / Profit Δ:</span>
                <strong className="text-ink">
                  {fmtSignedEur(hoveredBucketObj.netRevenueDelta)} /{' '}
                  {fmtSignedEur(hoveredBucketObj.netMarginDelta)}
                </strong>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Exports any card's rendered chart SVG + Title + Subtitle cleanly as a 2x Retina PNG for PowerPoint reports.
 * Picks `[data-chart-svg]` (or the largest `<svg>` inside the card) so it never grabs the header Lucide icon!
 */
export function exportCardSvgAsPng(cardEl: HTMLElement | null, title: string) {
  if (!cardEl) return;

  let svgEl = cardEl.querySelector<SVGSVGElement>('svg[data-chart-svg]');
  if (!svgEl) {
    const allSvgs = Array.from(cardEl.querySelectorAll('svg'));
    svgEl =
      allSvgs.sort((a, b) => {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        return rb.width * rb.height - ra.width * ra.height;
      })[0] ?? null;
  }
  if (!svgEl) return;

  const rect = svgEl.getBoundingClientRect();
  const vb = svgEl.viewBox?.baseVal;
  const w = Math.max(
    420,
    Math.round(rect.width || vb?.width || Number(svgEl.getAttribute('width')) || 640)
  );
  const h = Math.max(
    180,
    Math.round(rect.height || vb?.height || Number(svgEl.getAttribute('height')) || 280)
  );

  // Extract optional subtitle, legend items, and footer caption from card DOM
  const subEl = cardEl.querySelector('[data-drag-handle] div.text-\\[11px\\]');
  const subtitle = subEl?.textContent?.trim() ?? '';

  const legendItems: { label: string; color: string; dashed: boolean }[] = [];
  const legendEl = cardEl.querySelector('[data-chart-legend]');
  if (legendEl) {
    Array.from(legendEl.children).forEach((child) => {
      const text = child.textContent?.trim();
      if (!text) return;
      const swatch = child.querySelector('span') as HTMLElement | null;
      const styleStr = swatch?.getAttribute('style') ?? '';
      const clsStr = swatch?.className ?? '';
      const dashed = clsStr.includes('border-dashed');
      let color = '#1b64be';
      if (swatch) {
        const computed = window.getComputedStyle(swatch);
        color = dashed
          ? computed.borderTopColor || '#64748b'
          : computed.backgroundColor && computed.backgroundColor !== 'rgba(0, 0, 0, 0)'
          ? computed.backgroundColor
          : styleStr.match(/#[0-9a-fA-F]{3,6}/)?.[0] || '#1b64be';
      }
      legendItems.push({ label: text, color, dashed });
    });
  }

  const captionText =
    cardEl.querySelector('[data-chart-caption]')?.textContent?.trim() ?? '';

  const padX = 20;
  const legendRows = legendItems.length > 0 ? Math.ceil(legendItems.length / 5) : 0;
  const legendH = legendRows * 20;
  const headerH = (subtitle ? 54 : 38) + legendH;
  const footerH = captionText ? 26 : 14;
  const scale = 2;

  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(w));
  clone.setAttribute('height', String(h));
  if (!clone.getAttribute('viewBox')) {
    clone.setAttribute('viewBox', `0 0 ${w} ${h}`);
  }
  clone.style.fontFamily =
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

  const xml = new XMLSerializer().serializeToString(clone);
  const svgDataUrl =
    'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);

  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    const totalW = w + padX * 2;
    const totalH = h + headerH + footerH;
    canvas.width = totalW * scale;
    canvas.height = totalH * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(scale, scale);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, totalW, totalH);

    ctx.fillStyle = '#111827';
    ctx.font =
      '600 15px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
    ctx.fillText(title, padX, 24);

    if (subtitle) {
      ctx.fillStyle = '#64748b';
      ctx.font =
        '400 11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
      ctx.fillText(subtitle, padX, 42);
    }

    if (legendItems.length > 0) {
      ctx.font =
        '500 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
      let lx = padX;
      let ly = subtitle ? 60 : 44;
      legendItems.forEach((it) => {
        const itemW = ctx.measureText(it.label).width + 24;
        if (lx + itemW > totalW - padX && lx > padX) {
          lx = padX;
          ly += 18;
        }
        if (it.dashed) {
          ctx.save();
          ctx.strokeStyle = it.color;
          ctx.lineWidth = 1.8;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(lx, ly - 3.5);
          ctx.lineTo(lx + 12, ly - 3.5);
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.fillStyle = it.color;
          ctx.beginPath();
          ctx.arc(lx + 4.5, ly - 3.5, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#1f2937';
        ctx.fillText(it.label, lx + 14, ly);
        lx += itemW;
      });
    }

    ctx.drawImage(img, padX, headerH, w, h);

    if (captionText) {
      ctx.fillStyle = '#64748b';
      ctx.font =
        '400 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
      ctx.fillText(captionText, padX, headerH + h + 16);
    }

    const safeFileName = `${
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'chart_export'
    }.png`;

    const triggerDownload = (href: string, revokeAfter = false) => {
      const a = document.createElement('a');
      a.href = href;
      a.download = safeFileName;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        a.remove();
        if (revokeAfter) URL.revokeObjectURL(href);
      }, 250);
    };

    if (canvas.toBlob) {
      canvas.toBlob((blob) => {
        if (blob) {
          triggerDownload(URL.createObjectURL(blob), true);
        } else {
          triggerDownload(canvas.toDataURL('image/png'));
        }
      }, 'image/png');
    } else {
      triggerDownload(canvas.toDataURL('image/png'));
    }
  };
  img.src = svgDataUrl;
}
