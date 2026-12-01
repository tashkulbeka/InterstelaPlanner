'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface MultiCheckboxOption {
  value: string;
  label: string;
  colorDot?: string;
  meta?: string;
}

interface MultiCheckboxDropdownProps {
  label: string;
  options: MultiCheckboxOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholderAll?: string;
  compact?: boolean;
}

export function MultiCheckboxDropdown({
  label,
  options,
  selected,
  onChange,
  placeholderAll = 'All selected',
  compact = false,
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

  // Empty `selected` array represents "All options active" unless explicitly subsetted;
  // for explicit model checkboxes we always pass explicit non-empty arrays.
  const effectiveSelected = useMemo(
    () => (selected.length === 0 ? allValues : selected.filter((v) => allValues.includes(v))),
    [selected, allValues]
  );

  const isAllSelected =
    effectiveSelected.length === options.length || selected.length === 0;

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q)
    );
  }, [options, query]);

  const toggleOption = (val: string) => {
    const currentSet = new Set(effectiveSelected);
    if (currentSet.has(val)) {
      if (currentSet.size === 1) return; // keep at least 1 checked so view isn't blank
      currentSet.delete(val);
    } else {
      currentSet.add(val);
    }
    const next = Array.from(currentSet);
    onChange(next.length === options.length ? [...allValues] : next);
  };

  const selectAll = () => {
    onChange([...allValues]);
  };

  const selectOnlyFirst = () => {
    if (allValues.length > 0) onChange([allValues[0]]);
  };

  const summaryText = useMemo(() => {
    if (isAllSelected && placeholderAll) return placeholderAll;
    if (effectiveSelected.length === 1) {
      const match = options.find((o) => o.value === effectiveSelected[0]);
      return match?.label ?? effectiveSelected[0];
    }
    return `${effectiveSelected.length} of ${options.length}`;
  }, [isAllSelected, placeholderAll, effectiveSelected, options]);

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center justify-between gap-2 rounded-md border bg-surface text-left transition-colors ${
          open
            ? 'border-accent ring-1 ring-accent/20'
            : 'border-border hover:border-border-strong'
        } ${compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-1.5 text-[13px]'}`}
      >
        <span className="text-muted font-medium">{label}:</span>
        <span className="font-semibold text-ink truncate max-w-[155px] tabular-nums">
          {summaryText}
        </span>
        {!isAllSelected && (
          <span className="inline-flex items-center justify-center rounded-full bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-accent tabular-nums">
            {effectiveSelected.length}
          </span>
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 text-muted transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={1.8}
        />
      </button>

      {open && (
        <div className="absolute left-0 z-50 mt-1.5 w-64 rounded-lg border border-border bg-surface shadow-modal">
          <div className="flex items-center justify-between border-b border-border px-3 py-2 bg-subtle rounded-t-lg">
            <span className="text-xs font-semibold text-ink">{label}</span>
            <div className="flex items-center gap-2 text-[11px] font-medium">
              <button
                type="button"
                onClick={selectAll}
                className="text-accent hover:underline"
              >
                All ({options.length})
              </button>
              <span className="text-border-strong">·</span>
              <button
                type="button"
                onClick={selectOnlyFirst}
                className="text-muted hover:text-ink"
              >
                Single
              </button>
            </div>
          </div>

          {options.length > 5 && (
            <div className="p-2 border-b border-border">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2"
                  strokeWidth={1.7}
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Filter ${label.toLowerCase()}...`}
                  className="w-full rounded border border-border bg-subtle pl-8 pr-2.5 py-1 text-xs text-ink placeholder:text-muted focus:border-accent focus:bg-surface focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
            {filteredOptions.map((opt) => {
              const checked = effectiveSelected.includes(opt.value);
              return (
                <label
                  key={opt.value}
                  onClick={(e) => {
                    e.preventDefault();
                    toggleOption(opt.value);
                  }}
                  className={`flex items-center justify-between gap-2 rounded px-2 py-1.5 text-xs cursor-pointer select-none transition-colors ${
                    checked
                      ? 'bg-accent-soft/65 text-ink font-medium'
                      : 'text-ink hover:bg-subtle'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                        checked
                          ? 'border-accent bg-accent text-white'
                          : 'border-border-strong bg-surface'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" strokeWidth={2.4} />}
                    </span>
                    {opt.colorDot && (
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: opt.colorDot }}
                      />
                    )}
                    <span className="truncate">{opt.label}</span>
                  </div>
                  {opt.meta && (
                    <span className="text-[11px] text-muted tabular-nums shrink-0">
                      {opt.meta}
                    </span>
                  )}
                </label>
              );
            })}
            {filteredOptions.length === 0 && (
              <div className="px-2 py-3 text-center text-xs text-muted">
                No matching options
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
