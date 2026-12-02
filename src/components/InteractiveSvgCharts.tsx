'use client';

import React, { useEffect, useRef, useState } from 'react';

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
