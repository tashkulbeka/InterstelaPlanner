'use client';

import React, { useRef, useState } from 'react';
import { Check, Download, RefreshCw, Upload } from 'lucide-react';
import { parseUploadedDatasetBuffer } from '@/lib/datasetEngine';
import type { CanonicalDataset, PlannerRuntimeSettings } from '@/types/studio';

interface AdminDatasetsPageProps {
  activeDataset: CanonicalDataset;
  datasets: CanonicalDataset[];
  settings: PlannerRuntimeSettings;
  onSelectDataset: (id: string) => void;
  onRegisterDataset: (ds: CanonicalDataset, rawFile?: { buffer: ArrayBuffer; fileName: string }) => void;
  onSync: () => Promise<void>;
  onImportConfiguration: (file: File) => Promise<void>;
}

export function AdminDatasetsPage({
  activeDataset,
  datasets,
  settings,
  onSelectDataset,
  onRegisterDataset,
  onSync,
  onImportConfiguration,
}: AdminDatasetsPageProps) {
  const [syncing, setSyncing] = useState(false);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const datasetFileRef = useRef<HTMLInputElement>(null);
  const configImportRef = useRef<HTMLInputElement>(null);

  const handleDatasetUpload = async (file: File) => {
    setUploadErr(null);
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseUploadedDatasetBuffer(
        buf,
        file.name,
        settings.missingDataHandling,
        settings.referencePriceRule,
        settings.promoThresholdPct
      );
      onRegisterDataset(parsed, { buffer: buf, fileName: file.name });
    } catch (e) {
      setUploadErr(e instanceof Error ? e.message : 'Failed to parse file.');
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header + Simplified Sync / Export / Import Bar (Req #5) */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-ink tracking-tight">
            Datasets & Workspace
          </h1>
          <p className="text-sm text-muted mt-1">
            Upload datasets for analysis and sync, export, or import your saved view configurations.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={async () => {
              setSyncing(true);
              try {
                await onSync();
              } finally {
                setSyncing(false);
              }
            }}
            className="ui-btn ui-btn-primary"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing…' : 'Sync'}
          </button>

          <a
            href="/api/backend/xlsx"
            download="studio_configuration.xlsx"
            className="ui-btn ui-btn-secondary"
          >
            <Download className="w-3.5 h-3.5 text-muted" />
            Export
          </a>

          <button
            type="button"
            onClick={() => configImportRef.current?.click()}
            className="ui-btn ui-btn-secondary"
          >
            <Upload className="w-3.5 h-3.5 text-muted" />
            Import
          </button>
          <input
            ref={configImportRef}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportConfiguration(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {uploadErr && (
        <div className="rounded-xl border border-semantic-danger/30 bg-semantic-danger-bg px-4 py-3 text-sm text-semantic-danger">
          {uploadErr}
        </div>
      )}

      {/* Upload Dropzone */}
      <div
        onClick={() => datasetFileRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) handleDatasetUpload(f);
        }}
        className="rounded-2xl border-2 border-dashed border-border-strong bg-surface p-8 text-center hover:border-accent hover:bg-accent-soft/30 transition-all cursor-pointer shadow-panel"
      >
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent mb-3">
          <Upload className="w-5 h-5" />
        </div>
        <div className="text-sm font-semibold text-ink">
          Click to upload a dataset, or drag and drop a file here
        </div>
        <div className="text-xs text-muted mt-1">
          Supports CSV, XLS, and XLSX tables (headers are extracted automatically for the Filter Map)
        </div>
        <input
          ref={datasetFileRef}
          type="file"
          accept=".csv,.xlsx,.xls"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleDatasetUpload(f);
            e.target.value = '';
          }}
        />
      </div>

      {/* Active Datasets List */}
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">Available Datasets</h2>
          <div className="flex items-center gap-3 text-xs">
            <a
              href="/samples/hamburg_berlin_cutlery.xlsx"
              download="hamburg_berlin_cutlery.xlsx"
              className="font-medium text-accent hover:underline"
            >
              Download Hamburg & Berlin Test (.xlsx)
            </a>
            <span className="text-border-strong">·</span>
            <a
              href="/samples/hamburg_berlin_cutlery.csv"
              download="hamburg_berlin_cutlery.csv"
              className="font-medium text-accent hover:underline"
            >
              Download Test (.csv)
            </a>
            <span className="text-border-strong">·</span>
            <button
              type="button"
              onClick={async () => {
                const resp = await fetch('/samples/hamburg_berlin_cutlery.csv');
                if (resp.ok) {
                  const buf = await resp.arrayBuffer();
                  const parsed = parseUploadedDatasetBuffer(
                    buf,
                    'Hamburg & Berlin — Cutlery Collection.csv',
                    settings.missingDataHandling,
                    settings.referencePriceRule,
                    settings.promoThresholdPct,
                    'hamburg-berlin-cutlery'
                  );
                  onRegisterDataset(parsed, {
                    buffer: buf,
                    fileName: 'Hamburg & Berlin — Cutlery Collection.csv',
                  });
                }
              }}
              className="font-semibold text-accent hover:underline cursor-pointer"
            >
              Load Hamburg & Berlin Cutlery
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {datasets.map((ds) => {
            const selected = ds.id === activeDataset.id;
            return (
              <div
                key={ds.id}
                onClick={() => onSelectDataset(ds.id)}
                className={`flex items-center justify-between rounded-xl border p-4 cursor-pointer transition-all ${
                  selected
                    ? 'border-accent bg-accent-soft/50 ring-1 ring-accent/20'
                    : 'border-border hover:border-border-strong hover:bg-subtle/60'
                }`}
              >
                <div className="min-w-0 pr-3">
                  <div className="text-sm font-semibold text-ink truncate">
                    {ds.name}
                  </div>
                  <div className="text-xs text-muted mt-1 tabular-nums">
                    {ds.historicalWeeks.length} time periods · {ds.entities.length} series ·{' '}
                    {ds.extractedHeaders.length} columns
                  </div>
                </div>
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                    selected
                      ? 'border-accent bg-accent text-white'
                      : 'border-border-strong bg-surface'
                  }`}
                >
                  {selected && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
