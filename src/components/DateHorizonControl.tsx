'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronDown, SlidersHorizontal, X } from 'lucide-react';

interface DateHorizonControlProps {
  historicalWeeks: string[];
  extended52Weeks: string[];
  horizonWeeks: number;
  lookbackWeeks: number;
  useFullHistory: boolean;
  dateFrom: string;
  dateTo: string;
  onRemoveFromBar?: () => void;
  onChange: (patch: {
    horizonWeeks?: number;
    lookbackWeeks?: number;
    useFullHistory?: boolean;
    dateFrom?: string;
    dateTo?: string;
    futureDateTo?: string;
  }) => void;
}

export function DateHorizonControl({
  historicalWeeks,
  extended52Weeks,
  horizonWeeks,
  lookbackWeeks,
  useFullHistory,
  dateFrom,
  dateTo,
  onRemoveFromBar,
  onChange,
}: DateHorizonControlProps) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'slider' | 'calendar'>('slider');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const minHist = historicalWeeks[0] ?? '2020-07-06';
  const maxHist = historicalWeeks[historicalWeeks.length - 1] ?? '2022-04-04';
  const futureStart = extended52Weeks[0] ?? '2022-04-11';
  const futureEnd =
    extended52Weeks[Math.min(51, Math.max(0, horizonWeeks - 1))] ??
    extended52Weeks[12];

  const safeFrom = /^\d{4}-\d{2}-\d{2}$/.test(dateFrom) ? dateFrom : minHist;
  const safeTo = /^\d{4}-\d{2}-\d{2}$/.test(dateTo) ? dateTo : maxHist;

  const handleHorizonSlider = (val: number) => {
    const clamped = Math.min(52, Math.max(1, val));
    onChange({
      horizonWeeks: clamped,
      futureDateTo: extended52Weeks[clamped - 1] ?? futureEnd,
    });
  };

  const handleLookbackSlider = (val: number) => {
    const clamped = Math.min(52, Math.max(1, val));
    const startIdx = Math.max(0, historicalWeeks.length - clamped);
    onChange({
      lookbackWeeks: clamped,
      useFullHistory: false,
      dateFrom: historicalWeeks[startIdx] ?? minHist,
      dateTo: maxHist,
    });
  };

  const handleCalendarFrom = (nextFrom: string) => {
    if (!nextFrom) return;
    const bounded = nextFrom < minHist ? minHist : nextFrom > safeTo ? safeTo : nextFrom;
    const matching = historicalWeeks.filter((w) => w >= bounded && w <= safeTo);
    onChange({
      useFullHistory: bounded <= minHist && safeTo >= maxHist,
      lookbackWeeks: Math.min(52, Math.max(1, matching.length)),
      dateFrom: bounded,
    });
  };

  const handleCalendarTo = (nextTo: string) => {
    if (!nextTo) return;
    const bounded = nextTo > maxHist ? maxHist : nextTo < safeFrom ? safeFrom : nextTo;
    const matching = historicalWeeks.filter((w) => w >= safeFrom && w <= bounded);
    onChange({
      useFullHistory: safeFrom <= minHist && bounded >= maxHist,
      lookbackWeeks: Math.min(52, Math.max(1, matching.length)),
      dateTo: bounded,
    });
  };

  const handleFutureCalendarEnd = (targetDate: string) => {
    if (!targetDate) return;
    let bestIdx = 0;
    extended52Weeks.forEach((wk, i) => {
      if (wk <= targetDate) bestIdx = i;
    });
    handleHorizonSlider(bestIdx + 1);
  };

  const horizonPct = ((horizonWeeks - 1) / 51) * 100;
  const lookbackPct = ((lookbackWeeks - 1) / 51) * 100;

  return (
    <div ref={rootRef} className="relative inline-flex items-center">
      <div
        className={`inline-flex items-center rounded-lg border bg-surface shadow-panel transition-all ${
          open
            ? 'border-accent ring-2 ring-accent/15'
            : 'border-border hover:border-border-strong'
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-2 px-3 py-1.5 text-[13px] cursor-pointer active:scale-[0.99]"
        >
          <Calendar className="w-3.5 h-3.5 text-accent" />
          <span className="text-muted">Date Range:</span>
          <span className="font-semibold text-ink tabular-nums">
            {useFullHistory ? `All ${historicalWeeks.length}W` : `${lookbackWeeks}W`}
          </span>
          <span className="text-border-strong">·</span>
          <span className="font-semibold text-accent tabular-nums">
            +{horizonWeeks}W Forecast
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-muted transition-transform ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>

        {onRemoveFromBar && (
          <button
            type="button"
            onClick={onRemoveFromBar}
            className="pr-2 pl-0.5 py-1.5 text-muted hover:text-semantic-danger"
            title="Remove filter from view"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-2 w-[360px] rounded-xl border border-border bg-surface shadow-modal">
          <div className="flex border-b border-border bg-subtle p-1.5 rounded-t-xl gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('slider')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                activeTab === 'slider'
                  ? 'bg-surface text-ink shadow-panel border border-border'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              1–52W Sliders
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('calendar')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                activeTab === 'calendar'
                  ? 'bg-surface text-ink shadow-panel border border-border'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              Calendar Picker
            </button>
          </div>

          {activeTab === 'slider' ? (
            <div className="p-4 space-y-4">
              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-semibold text-ink">
                    Forecast Horizon (1–52 weeks)
                  </span>
                  <span className="rounded-md bg-accent-soft px-2 py-0.5 font-semibold text-accent tabular-nums">
                    {horizonWeeks}W
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={52}
                  value={horizonWeeks}
                  onChange={(e) => handleHorizonSlider(Number(e.target.value))}
                  style={{
                    background: `linear-gradient(to right, #1b64be 0%, #1b64be ${horizonPct}%, #e2e8f0 ${horizonPct}%, #e2e8f0 100%)`,
                  }}
                  className="tactile-slider w-full"
                />
                <div className="flex items-center justify-between mt-2.5 gap-1.5">
                  {[4, 13, 26, 39, 52].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleHorizonSlider(preset)}
                      className={`flex-1 rounded-md border py-1 text-xs font-medium tabular-nums transition-all cursor-pointer active:scale-95 ${
                        horizonWeeks === preset
                          ? 'border-accent bg-accent text-white'
                          : 'border-border bg-subtle text-muted hover:text-ink'
                      }`}
                    >
                      {preset}W
                    </button>
                  ))}
                </div>
                <div className="mt-2 text-xs text-muted tabular-nums">
                  {futureStart} → {futureEnd}
                </div>
              </div>

              <div className="border-t border-border pt-3.5">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-semibold text-ink">
                    History Window (1–52 weeks)
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-ink tabular-nums">
                      {useFullHistory
                        ? `All ${historicalWeeks.length}W`
                        : `${lookbackWeeks}W`}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          useFullHistory: !useFullHistory,
                          dateFrom: !useFullHistory
                            ? minHist
                            : historicalWeeks[
                                Math.max(0, historicalWeeks.length - lookbackWeeks)
                              ] ?? minHist,
                          dateTo: maxHist,
                        })
                      }
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium border cursor-pointer ${
                        useFullHistory
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-border text-muted hover:text-ink'
                      }`}
                    >
                      Full History
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={1}
                  max={52}
                  value={lookbackWeeks}
                  onChange={(e) => handleLookbackSlider(Number(e.target.value))}
                  style={{
                    background: `linear-gradient(to right, #1b64be 0%, #1b64be ${lookbackPct}%, #e2e8f0 ${lookbackPct}%, #e2e8f0 100%)`,
                  }}
                  className="tactile-slider w-full"
                />
                <div className="mt-2 text-xs text-muted tabular-nums">
                  {useFullHistory ? minHist : safeFrom} → {safeTo}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 space-y-4">
              <div>
                <div className="text-xs font-semibold text-ink mb-2">
                  Historical Calendar Dates
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs text-muted mb-1">From</label>
                    <input
                      type="date"
                      min={minHist}
                      max={safeTo}
                      value={useFullHistory ? minHist : safeFrom}
                      onChange={(e) => handleCalendarFrom(e.target.value)}
                      className="w-full rounded-lg border border-border bg-subtle px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:bg-surface focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-muted mb-1">To</label>
                    <input
                      type="date"
                      min={safeFrom}
                      max={maxHist}
                      value={safeTo}
                      onChange={(e) => handleCalendarTo(e.target.value)}
                      className="w-full rounded-lg border border-border bg-subtle px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:bg-surface focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-border pt-3.5">
                <div className="text-xs font-semibold text-ink mb-2">
                  Forecast Horizon Calendar ({horizonWeeks}W)
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs text-muted mb-1">Start</label>
                    <input
                      type="date"
                      value={futureStart}
                      disabled
                      className="w-full rounded-lg border border-border bg-subtle px-2.5 py-1.5 text-xs text-muted cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-muted mb-1">End</label>
                    <input
                      type="date"
                      min={futureStart}
                      max={extended52Weeks[51]}
                      value={futureEnd}
                      onChange={(e) => handleFutureCalendarEnd(e.target.value)}
                      className="w-full rounded-lg border border-border bg-subtle px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:bg-surface focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
