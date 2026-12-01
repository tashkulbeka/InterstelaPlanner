'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronDown, SlidersHorizontal } from 'lucide-react';

interface DateHorizonControlProps {
  historicalWeeks: string[];
  extended52Weeks: string[];
  horizonWeeks: number;
  lookbackWeeks: number;
  useFullHistory: boolean;
  dateFrom: string;
  dateTo: string;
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
    extended52Weeks[Math.min(51, Math.max(0, horizonWeeks - 1))] ?? extended52Weeks[12];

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
    const boundedFrom = nextFrom < minHist ? minHist : nextFrom > dateTo ? dateTo : nextFrom;
    const matchingWeeks = historicalWeeks.filter((w) => w >= boundedFrom && w <= dateTo);
    onChange({
      useFullHistory: boundedFrom <= minHist && dateTo >= maxHist,
      lookbackWeeks: Math.min(52, Math.max(1, matchingWeeks.length)),
      dateFrom: boundedFrom,
    });
  };

  const handleCalendarTo = (nextTo: string) => {
    if (!nextTo) return;
    const boundedTo = nextTo > maxHist ? maxHist : nextTo < dateFrom ? dateFrom : nextTo;
    const matchingWeeks = historicalWeeks.filter((w) => w >= dateFrom && w <= boundedTo);
    onChange({
      useFullHistory: dateFrom <= minHist && boundedTo >= maxHist,
      lookbackWeeks: Math.min(52, Math.max(1, matchingWeeks.length)),
      dateTo: boundedTo,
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

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-2 rounded-md border bg-surface px-3 py-1.5 text-[13px] transition-colors ${
          open
            ? 'border-accent ring-1 ring-accent/20'
            : 'border-border hover:border-border-strong'
        }`}
      >
        <Calendar className="w-3.5 h-3.5 text-accent" strokeWidth={1.7} />
        <span className="text-muted font-medium">Range:</span>
        <span className="font-semibold text-ink tabular-nums">
          {useFullHistory ? `All ${historicalWeeks.length}W` : `${lookbackWeeks}W Hist`}
        </span>
        <span className="text-border-strong">·</span>
        <span className="font-semibold text-accent tabular-nums">
          +{horizonWeeks}W Forecast
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-muted transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={1.8}
        />
      </button>

      {open && (
        <div className="absolute left-0 z-50 mt-1.5 w-[350px] rounded-lg border border-border bg-surface shadow-modal">
          <div className="flex border-b border-border bg-subtle p-1 rounded-t-lg">
            <button
              type="button"
              onClick={() => setActiveTab('slider')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'slider'
                  ? 'bg-surface text-ink shadow-panel border border-border'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.7} />
              1–52 Week Sliders
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('calendar')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'calendar'
                  ? 'bg-surface text-ink shadow-panel border border-border'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" strokeWidth={1.7} />
              Calendar Dates
            </button>
          </div>

          {activeTab === 'slider' ? (
            <div className="p-3.5 space-y-4">
              {/* Forecast Horizon 1..52W */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-semibold text-ink">
                    Forecast Horizon (1–52W)
                  </span>
                  <span className="font-mono font-semibold text-accent tabular-nums">
                    {horizonWeeks} {horizonWeeks === 1 ? 'week' : 'weeks'}
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={52}
                  value={horizonWeeks}
                  onChange={(e) => handleHorizonSlider(Number(e.target.value))}
                  className="studio-slider w-full"
                />
                <div className="flex items-center justify-between mt-2 gap-1.5">
                  {[4, 13, 26, 39, 52].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleHorizonSlider(preset)}
                      className={`flex-1 rounded border py-1 text-[11px] font-semibold tabular-nums transition-colors ${
                        horizonWeeks === preset
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-border bg-subtle text-muted hover:text-ink'
                      }`}
                    >
                      {preset}W
                    </button>
                  ))}
                </div>
                <div className="mt-1.5 text-[11px] text-muted tabular-nums">
                  {futureStart} → {futureEnd}
                </div>
              </div>

              <div className="border-t border-border pt-3">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-semibold text-ink">
                    Historical Window (1–52W)
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-ink tabular-nums">
                      {useFullHistory
                        ? `Full (${historicalWeeks.length}W)`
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
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold border ${
                        useFullHistory
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-border text-muted hover:text-ink'
                      }`}
                    >
                      All {historicalWeeks.length}W
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={1}
                  max={52}
                  value={lookbackWeeks}
                  onChange={(e) => handleLookbackSlider(Number(e.target.value))}
                  className="studio-slider w-full"
                />
                <div className="mt-1.5 text-[11px] text-muted tabular-nums">
                  {useFullHistory ? minHist : dateFrom} → {dateTo}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3.5 space-y-3">
              <div>
                <div className="text-xs font-semibold text-ink mb-2">
                  Historical Calendar Window
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-muted mb-1">
                      From Date
                    </label>
                    <input
                      type="date"
                      min={minHist}
                      max={dateTo}
                      value={useFullHistory ? minHist : dateFrom}
                      onChange={(e) => handleCalendarFrom(e.target.value)}
                      className="w-full rounded border border-border bg-subtle px-2 py-1.5 text-xs text-ink focus:border-accent focus:bg-surface focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-muted mb-1">
                      To Date
                    </label>
                    <input
                      type="date"
                      min={dateFrom}
                      max={maxHist}
                      value={dateTo}
                      onChange={(e) => handleCalendarTo(e.target.value)}
                      className="w-full rounded border border-border bg-subtle px-2 py-1.5 text-xs text-ink focus:border-accent focus:bg-surface focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-border pt-3">
                <div className="text-xs font-semibold text-ink mb-2">
                  Forecast End Date ({horizonWeeks}W Horizon)
                </div>
                <div className="grid grid-cols-2 gap-2 items-end">
                  <div>
                    <label className="block text-[11px] text-muted mb-1">
                      Forecast Start
                    </label>
                    <input
                      type="date"
                      value={futureStart}
                      disabled
                      className="w-full rounded border border-border bg-subtle px-2 py-1.5 text-xs text-muted cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-muted mb-1">
                      Forecast End
                    </label>
                    <input
                      type="date"
                      min={futureStart}
                      max={extended52Weeks[51]}
                      value={futureEnd}
                      onChange={(e) => handleFutureCalendarEnd(e.target.value)}
                      className="w-full rounded border border-border bg-subtle px-2 py-1.5 text-xs text-ink focus:border-accent focus:bg-surface focus:outline-none"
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
