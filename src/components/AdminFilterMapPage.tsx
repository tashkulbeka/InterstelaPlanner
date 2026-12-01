'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GripHorizontal, Plus, Trash2, Unlink } from 'lucide-react';
import type { CanonicalDataset, FilterDefinition } from '@/types/studio';

interface AdminFilterMapPageProps {
  dataset: CanonicalDataset;
  filterDefinitions: FilterDefinition[];
  onUpdateFilters: (next: FilterDefinition[]) => void;
}

interface WireSegment {
  id: string;
  headerKey: string;
  filterId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function AdminFilterMapPage({
  dataset,
  filterDefinitions,
  onUpdateFilters,
}: AdminFilterMapPageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const headerPortRefs = useRef<Record<string, HTMLSpanElement | null>>({});
  const filterPortRefs = useRef<Record<string, HTMLSpanElement | null>>({});

  const [wires, setWires] = useState<WireSegment[]>([]);
  const [draggingHeader, setDraggingHeader] = useState<string | null>(null);
  const [dragStartPt, setDragStartPt] = useState<{ x: number; y: number } | null>(null);
  const [dragCursorPt, setDragCursorPt] = useState<{ x: number; y: number } | null>(null);
  const [hoverTargetFilterId, setHoverTargetFilterId] = useState<string | null>(null);

  const [newFilterName, setNewFilterName] = useState('');
  const [newFilterOptions, setNewFilterOptions] = useState('');

  const datasetFilters = filterDefinitions.filter(
    (f) => f.datasetId === dataset.id
  );

  const recomputeWires = useCallback(() => {
    const root = containerRef.current;
    if (!root) return;
    const rootRect = root.getBoundingClientRect();
    const nextWires: WireSegment[] = [];

    datasetFilters.forEach((flt) => {
      const fPort = filterPortRefs.current[flt.id];
      if (!fPort) return;
      const fRect = fPort.getBoundingClientRect();
      const x2 = fRect.left - rootRect.left + fRect.width / 2;
      const y2 = fRect.top - rootRect.top + fRect.height / 2;

      (flt.sourceHeaders ?? []).forEach((hKey) => {
        const hPort = headerPortRefs.current[hKey];
        if (!hPort) return;
        const hRect = hPort.getBoundingClientRect();
        const x1 = hRect.left - rootRect.left + hRect.width / 2;
        const y1 = hRect.top - rootRect.top + hRect.height / 2;
        nextWires.push({
          id: `${hKey}::${flt.id}`,
          headerKey: hKey,
          filterId: flt.id,
          x1,
          y1,
          x2,
          y2,
        });
      });
    });

    setWires(nextWires);
  }, [datasetFilters]);

  useEffect(() => {
    recomputeWires();
    const ro = new ResizeObserver(() => recomputeWires());
    if (containerRef.current) ro.observe(containerRef.current);
    window.addEventListener('resize', recomputeWires);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', recomputeWires);
    };
  }, [recomputeWires, dataset.extractedHeaders.length, datasetFilters.length]);

  // Pointer drag wire from a left Header node
  useEffect(() => {
    if (!draggingHeader) return;

    const handleMove = (e: PointerEvent) => {
      const root = containerRef.current;
      if (!root) return;
      const rect = root.getBoundingClientRect();
      setDragCursorPt({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
    };

    const handleUp = () => {
      if (draggingHeader && hoverTargetFilterId) {
        if (hoverTargetFilterId === '__NEW__') {
          createFilterFromHeader(draggingHeader);
        } else {
          connectHeaderToFilter(draggingHeader, hoverTargetFilterId);
        }
      }
      setDraggingHeader(null);
      setDragStartPt(null);
      setDragCursorPt(null);
      setHoverTargetFilterId(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  });

  const deriveOptionsFromHeaders = (headerKeys: string[]): string[] => {
    const opts = new Set<string>();
    headerKeys.forEach((hk) => {
      const matchEnt = dataset.entities.find((e) => e.id === hk);
      if (matchEnt) {
        opts.add(matchEnt.id);
      } else {
        const hdr = dataset.extractedHeaders.find((h) => h.key === hk);
        hdr?.sampleValues.forEach((sv) => opts.add(sv));
      }
    });
    return opts.size > 0 ? Array.from(opts) : headerKeys;
  };

  const connectHeaderToFilter = (headerKey: string, filterId: string) => {
    const next = filterDefinitions.map((f) => {
      if (f.id !== filterId) return f;
      const existing = new Set(f.sourceHeaders ?? []);
      existing.add(headerKey);
      const mergedHeaders = Array.from(existing);
      const nextOpts =
        f.fieldKey === 'region' || f.fieldKey === 'product' || f.fieldKey === 'seasonEvent'
          ? f.options
          : Array.from(new Set([...f.options, ...deriveOptionsFromHeaders([headerKey])]));
      return {
        ...f,
        sourceHeaders: mergedHeaders,
        options: nextOpts,
        updatedAt: new Date().toISOString(),
      };
    });
    onUpdateFilters(next);
    setTimeout(recomputeWires, 30);
  };

  const disconnectWire = (headerKey: string, filterId: string) => {
    const next = filterDefinitions.map((f) => {
      if (f.id !== filterId) return f;
      return {
        ...f,
        sourceHeaders: (f.sourceHeaders ?? []).filter((h) => h !== headerKey),
        updatedAt: new Date().toISOString(),
      };
    });
    onUpdateFilters(next);
    setTimeout(recomputeWires, 30);
  };

  const createFilterFromHeader = (headerKey: string) => {
    const hdr = dataset.extractedHeaders.find((h) => h.key === headerKey);
    const label = hdr?.originalName || headerKey;
    const fieldKey = `custom_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now()
      .toString(36)
      .slice(-3)}`;

    const created: FilterDefinition = {
      id: `flt-${Date.now().toString(36)}`,
      datasetId: dataset.id,
      fieldKey,
      label,
      sourceHeaders: [headerKey],
      role: 'dimension',
      controlType: 'multi_checkbox',
      enabled: true,
      options: deriveOptionsFromHeaders([headerKey]),
      updatedAt: new Date().toISOString(),
    };
    onUpdateFilters([...filterDefinitions, created]);
    setTimeout(recomputeWires, 40);
  };

  const handleAddManualFilter = () => {
    const label = newFilterName.trim();
    if (!label) return;
    const opts = newFilterOptions
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const created: FilterDefinition = {
      id: `flt-${Date.now().toString(36)}`,
      datasetId: dataset.id,
      fieldKey: label.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      label,
      sourceHeaders: [],
      role: 'dimension',
      controlType: 'multi_checkbox',
      enabled: true,
      options: opts.length > 0 ? opts : dataset.entities.map((e) => e.id),
      updatedAt: new Date().toISOString(),
    };
    onUpdateFilters([...filterDefinitions, created]);
    setNewFilterName('');
    setNewFilterOptions('');
    setTimeout(recomputeWires, 40);
  };

  const deleteFilter = (filterId: string) => {
    onUpdateFilters(filterDefinitions.filter((f) => f.id !== filterId));
    setTimeout(recomputeWires, 40);
  };

  const renameFilter = (filterId: string, label: string) => {
    onUpdateFilters(
      filterDefinitions.map((f) =>
        f.id === filterId ? { ...f, label, updatedAt: new Date().toISOString() } : f
      )
    );
  };

  const startWireDrag = (headerKey: string, e: React.PointerEvent) => {
    e.preventDefault();
    const root = containerRef.current;
    const port = headerPortRefs.current[headerKey];
    if (!root || !port) return;
    const rootRect = root.getBoundingClientRect();
    const portRect = port.getBoundingClientRect();
    const start = {
      x: portRect.left - rootRect.left + portRect.width / 2,
      y: portRect.top - rootRect.top + portRect.height / 2,
    };
    setDraggingHeader(headerKey);
    setDragStartPt(start);
    setDragCursorPt(start);
  };

  const makeBezier = (x1: number, y1: number, x2: number, y2: number) => {
    const dx = Math.max(60, Math.abs(x2 - x1) * 0.5);
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-ink tracking-tight">
            Dataset Header → Filter Map
          </h1>
          <p className="text-sm text-muted mt-1">
            Drag any dataset header from the left stack onto a filter on the right to connect them visually. Click a line to disconnect.
          </p>
        </div>

        {/* Quick Add Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 bg-surface p-2 rounded-xl border border-border shadow-panel">
          <input
            type="text"
            value={newFilterName}
            onChange={(e) => setNewFilterName(e.target.value)}
            placeholder="New filter name..."
            className="rounded-lg border border-border bg-subtle px-3 py-1.5 text-xs text-ink focus:border-accent focus:bg-surface focus:outline-none w-40"
          />
          <input
            type="text"
            value={newFilterOptions}
            onChange={(e) => setNewFilterOptions(e.target.value)}
            placeholder="Values (comma-separated, optional)"
            className="rounded-lg border border-border bg-subtle px-3 py-1.5 text-xs text-ink focus:border-accent focus:bg-surface focus:outline-none w-52"
          />
          <button
            type="button"
            onClick={handleAddManualFilter}
            className="ui-btn ui-btn-primary"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Filter
          </button>
        </div>
      </div>

      {/* Visual Mapping Canvas */}
      <div
        ref={containerRef}
        className="relative rounded-2xl border border-border dotted-canvas p-6 shadow-panel min-h-[540px] select-none overflow-hidden"
      >
        {/* SVG Bezier Wires Overlay */}
        <svg className="pointer-events-none absolute inset-0 w-full h-full z-10">
          {wires.map((w) => {
            const path = makeBezier(w.x1, w.y1, w.x2, w.y2);
            const midX = (w.x1 + w.x2) / 2;
            const midY = (w.y1 + w.y2) / 2;
            return (
              <g key={w.id} className="group pointer-events-auto cursor-pointer" onClick={() => disconnectWire(w.headerKey, w.filterId)}>
                {/* Wide invisible hit stroke for easy clicking */}
                <path d={path} fill="none" stroke="transparent" strokeWidth={14} />
                <path
                  d={path}
                  fill="none"
                  stroke="#1b64be"
                  strokeOpacity={0.55}
                  strokeWidth={2.2}
                  className="transition-all group-hover:stroke-[#dc2626] group-hover:stroke-[3px]"
                />
                <circle
                  cx={midX}
                  cy={midY}
                  r={8}
                  fill="#ffffff"
                  stroke="#cbd5e1"
                  className="opacity-0 group-hover:opacity-100 transition-opacity"
                />
                <text
                  x={midX}
                  y={midY + 3.5}
                  textAnchor="middle"
                  fontSize={11}
                  fill="#dc2626"
                  className="opacity-0 group-hover:opacity-100 transition-opacity font-bold"
                >
                  ×
                </text>
              </g>
            );
          })}

          {/* Live Dragging Wire */}
          {draggingHeader && dragStartPt && dragCursorPt && (
            <path
              d={makeBezier(
                dragStartPt.x,
                dragStartPt.y,
                dragCursorPt.x,
                dragCursorPt.y
              )}
              fill="none"
              stroke="#1b64be"
              strokeWidth={2.6}
              strokeDasharray="6 4"
            />
          )}
        </svg>

        <div className="relative z-20 grid grid-cols-12 gap-6 items-start">
          {/* LEFT STACK: Extracted Dataset Headers */}
          <div className="col-span-5 sm:col-span-4 space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted px-1 mb-2">
              Dataset Headers ({dataset.extractedHeaders.length})
            </div>

            {dataset.extractedHeaders.map((hdr) => {
              const connectedCount = datasetFilters.filter((f) =>
                (f.sourceHeaders ?? []).includes(hdr.key)
              ).length;
              const isDraggingThis = draggingHeader === hdr.key;

              return (
                <div
                  key={hdr.key}
                  onPointerDown={(e) => startWireDrag(hdr.key, e)}
                  className={`group relative flex items-center justify-between rounded-xl border bg-surface px-3.5 py-2.5 shadow-panel cursor-grab active:cursor-grabbing transition-all ${
                    isDraggingThis
                      ? 'border-accent ring-2 ring-accent/25 scale-[1.01]'
                      : 'border-border hover:border-accent/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <GripHorizontal className="w-3.5 h-3.5 text-muted shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ink truncate">
                        {hdr.originalName}
                      </div>
                      <div className="text-[11px] text-muted">
                        {hdr.detectedType} · {hdr.uniqueCount} unique
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {connectedCount > 0 && (
                      <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent tabular-nums">
                        {connectedCount}
                      </span>
                    )}
                    {/* Output Wire Port */}
                    <span
                      ref={(el) => {
                        headerPortRefs.current[hdr.key] = el;
                      }}
                      className={`h-3.5 w-3.5 rounded-full border-2 transition-transform group-hover:scale-125 ${
                        connectedCount > 0
                          ? 'border-accent bg-accent'
                          : 'border-border-strong bg-surface'
                      }`}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* CENTER SPACER FOR BEZIER CURVES */}
          <div className="col-span-2 sm:col-span-4 flex flex-col items-center justify-center pt-20 pointer-events-none">
            <div className="rounded-full bg-surface/90 border border-border px-3 py-1 text-xs text-muted shadow-panel">
              {wires.length} active connections
            </div>
          </div>

          {/* RIGHT STACK: Filters */}
          <div className="col-span-5 sm:col-span-4 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted px-1 mb-2">
              Defined Filters ({datasetFilters.length})
            </div>

            {datasetFilters.map((flt) => {
              const isHoverTarget = hoverTargetFilterId === flt.id;
              return (
                <div
                  key={flt.id}
                  onPointerEnter={() => {
                    if (draggingHeader) setHoverTargetFilterId(flt.id);
                  }}
                  onPointerLeave={() => {
                    if (hoverTargetFilterId === flt.id) setHoverTargetFilterId(null);
                  }}
                  className={`relative rounded-xl border bg-surface p-3.5 shadow-panel transition-all ${
                    isHoverTarget
                      ? 'border-accent bg-accent-soft/50 ring-2 ring-accent/30 scale-[1.01]'
                      : 'border-border hover:border-border-strong'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 flex-1 min-w-0">
                      {/* Input Wire Port */}
                      <span
                        ref={(el) => {
                          filterPortRefs.current[flt.id] = el;
                        }}
                        className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                          (flt.sourceHeaders?.length ?? 0) > 0
                            ? 'border-accent bg-accent'
                            : 'border-border-strong bg-surface'
                        }`}
                      />
                      <input
                        type="text"
                        value={flt.label}
                        onChange={(e) => renameFilter(flt.id, e.target.value)}
                        className="w-full rounded border border-transparent hover:border-border focus:border-accent bg-transparent focus:bg-subtle px-1.5 py-0.5 text-sm font-semibold text-ink focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center gap-1">
                      {(flt.sourceHeaders?.length ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateFilters(
                              filterDefinitions.map((x) =>
                                x.id === flt.id ? { ...x, sourceHeaders: [] } : x
                              )
                            )
                          }
                          className="rounded-md p-1.5 text-muted hover:bg-subtle hover:text-ink"
                          title="Unlink all headers"
                        >
                          <Unlink className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => deleteFilter(flt.id)}
                        className="rounded-md p-1.5 text-muted hover:bg-semantic-danger-bg hover:text-semantic-danger transition-colors"
                        title="Delete filter"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-1 pl-6">
                    {flt.options.slice(0, 6).map((opt) => (
                      <span
                        key={opt}
                        className="rounded-md bg-subtle border border-border px-2 py-0.5 text-[11px] text-muted"
                      >
                        {opt}
                      </span>
                    ))}
                    {flt.options.length > 6 && (
                      <span className="text-[11px] text-muted px-1">
                        +{flt.options.length - 6} more
                      </span>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Drop Zone to Auto-Create a Filter from a Dragged Header */}
            <div
              onPointerEnter={() => {
                if (draggingHeader) setHoverTargetFilterId('__NEW__');
              }}
              onPointerLeave={() => {
                if (hoverTargetFilterId === '__NEW__') setHoverTargetFilterId(null);
              }}
              className={`rounded-xl border-2 border-dashed p-5 text-center transition-all ${
                hoverTargetFilterId === '__NEW__'
                  ? 'border-accent bg-accent-soft text-accent font-semibold scale-[1.02]'
                  : 'border-border-strong bg-surface/60 text-muted'
              }`}
            >
              <div className="text-xs">
                Drop any header here to create a new filter automatically
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
