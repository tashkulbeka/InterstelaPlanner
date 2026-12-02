'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface MultiCheckboxOption {
  value: string;
  label: string;
  colorDot?: string;
}

interface MultiCheckboxDropdownProps {
  label: string;
  options: MultiCheckboxOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholderAll?: string;
  allowEmptySelection?: boolean;
  emptyLabel?: string;
  onRemoveFromBar?: () => void;
}

export function MultiCheckboxDropdown({
  label,
  options,
  selected,
  onChange,
  placeholderAll = 'All',
  allowEmptySelection = false,
  emptyLabel = 'None',
  onRemoveFromBar,
}: MultiCheckboxDropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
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

  const allValues = useMemo(() => options.map((o) => o.value), [options]);
  const isExplicitNone =
    allowEmptySelection && selected.length === 1 && selected[0] === '__NONE__';
  const effectiveSelected = useMemo(
    () =>
      isExplicitNone
        ? []
        : selected.length === 0
        ? allValues
        : selected.filter((v) => allValues.includes(v)),
    [selected, allValues, isExplicitNone]
  );
  const isAllSelected =
    !isExplicitNone &&
    (effectiveSelected.length === options.length || selected.length === 0);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q)
    );
  }, [options, query]);

  const toggleOption = (val: string) => {
    const set = new Set(effectiveSelected);
    if (set.has(val)) {
      if (set.size === 1 && !allowEmptySelection) return;
      set.delete(val);
    } else {
      set.add(val);
    }
    if (set.size === 0 && allowEmptySelection) {
      onChange(['__NONE__']);
      return;
    }
    const next = Array.from(set);
    onChange(next.length === options.length ? [...allValues] : next);
  };

  const summaryText = useMemo(() => {
    if (isExplicitNone) return emptyLabel;
    if (isAllSelected) return placeholderAll;
    if (effectiveSelected.length === 1) {
      return (
        options.find((o) => o.value === effectiveSelected[0])?.label ??
        effectiveSelected[0]
      );
    }
    return `${effectiveSelected.length} selected`;
  }, [isExplicitNone, emptyLabel, isAllSelected, placeholderAll, effectiveSelected, options]);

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
          <span className="text-muted">{label}:</span>
          <span className="font-semibold text-ink truncate max-w-[140px] tabular-nums">
            {summaryText}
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
        <div className="absolute left-0 top-full z-50 mt-2 w-64 rounded-xl border border-border bg-surface shadow-modal">
          <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5 bg-subtle rounded-t-xl">
            <span className="text-xs font-semibold text-ink">{label}</span>
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => onChange([...allValues])}
                className="font-medium text-accent hover:underline cursor-pointer"
              >
                All ({options.length})
              </button>
              <span className="text-border-strong">·</span>
              <button
                type="button"
                onClick={() =>
                  allowEmptySelection
                    ? onChange(['__NONE__'])
                    : allValues[0] && onChange([allValues[0]])
                }
                className="text-muted hover:text-ink cursor-pointer"
              >
                {allowEmptySelection ? 'None' : 'First'}
              </button>
            </div>
          </div>

          {options.length > 5 && (
            <div className="p-2 border-b border-border">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search ${label.toLowerCase()}...`}
                  className="w-full rounded-lg border border-border bg-subtle pl-8 pr-2.5 py-1.5 text-xs text-ink focus:border-accent focus:bg-surface focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="max-h-64 overflow-y-auto p-1.5 space-y-0.5">
            {filteredOptions.map((opt) => {
              const checked = effectiveSelected.includes(opt.value);
              return (
                <label
                  key={opt.value}
                  onClick={(e) => {
                    e.preventDefault();
                    toggleOption(opt.value);
                  }}
                  className={`flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs cursor-pointer select-none transition-colors ${
                    checked
                      ? 'bg-accent-soft/80 text-ink font-medium'
                      : 'text-ink hover:bg-subtle'
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                      checked
                        ? 'border-accent bg-accent text-white'
                        : 'border-border-strong bg-surface'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3" strokeWidth={2.5} />}
                  </span>
                  {opt.colorDot && (
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: opt.colorDot }}
                    />
                  )}
                  <span className="truncate">{opt.label}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
