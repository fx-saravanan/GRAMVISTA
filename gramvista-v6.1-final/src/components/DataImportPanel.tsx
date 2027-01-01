'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/Icon';
import type { ImportRowResult } from '@/lib/services/geo-import';

interface Preview {
  ok: boolean;
  format: string;
  total: number;
  valid: number;
  creates: number;
  updates: number;
  errors: number;
  rows: ImportRowResult[];
  warnings: string[];
  fatal?: string;
}

const ACTION_CLASS: Record<string, string> = {
  create: 'badge-moss',
  update: 'badge-saffron',
  error: 'badge-clay',
};

type DatasetKey = 'villages' | 'blocks' | 'panchayats' | 'habitations' | 'districts';
const DATASETS: { key: DatasetKey; label: string }[] = [
  { key: 'villages', label: 'Villages (needs panchayat_code)' },
  { key: 'blocks', label: 'Blocks (needs district_code)' },
  { key: 'panchayats', label: 'Panchayats (needs block_code)' },
  { key: 'habitations', label: 'Habitations (needs village_code)' },
  { key: 'districts', label: 'Districts (adds a new district)' },
];

export function DataImportPanel({ canManage }: { canManage: boolean }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [dataset, setDataset] = useState<DatasetKey>('villages');
  const [file, setFile] = useState<File | null>(null);
  const [payload, setPayload] = useState<{ filename: string; encoding: 'base64' | 'utf8'; content: string } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<'preview' | 'commit' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [committed, setCommitted] = useState<{ importId: number; created: number; updated: number } | null>(null);

  if (!canManage) {
    return (
      <div className="card p-5 text-xs leading-relaxed text-ink-600">
        <span className="font-semibold text-ink-900">View only.</span> Importing geographic master data needs the “data.manage” permission (District Officer or Super
        Administrator). You can still review the hierarchy summary and import history below.
      </div>
    );
  }

  async function onPick(f: File | null) {
    setFile(f);
    setPreview(null);
    setCommitted(null);
    setError(null);
    setPayload(null);
    if (!f) return;
    if (f.size > 3_000_000) {
      setError('File is too large. Maximum size is about 3 MB.');
      return;
    }
    const ext = (f.name.split('.').pop() ?? '').toLowerCase();
    if (!['csv', 'json', 'xlsx'].includes(ext)) {
      setError('Unsupported file type. Use .csv, .json or .xlsx.');
      return;
    }
    try {
      if (ext === 'xlsx') {
        const buf = await f.arrayBuffer();
        let binary = '';
        const bytes = new Uint8Array(buf);
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
        setPayload({ filename: f.name, encoding: 'base64', content: btoa(binary) });
      } else {
        setPayload({ filename: f.name, encoding: 'utf8', content: await f.text() });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the file.');
    }
  }

  async function run(action: 'preview' | 'commit') {
    if (!payload) return;
    setBusy(action);
    setError(null);
    setCommitted(null);
    try {
      const res = await fetch('/api/data/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, dataset, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error ?? `Request failed (HTTP ${res.status}).`);
        if (action === 'preview') setPreview(null);
      } else if (action === 'preview') {
        setPreview(data as Preview);
      } else {
        setCommitted({ importId: data.importId, created: data.created, updated: data.updated });
        setPreview(null);
        setFile(null);
        setPayload(null);
        if (fileRef.current) fileRef.current.value = '';
        router.refresh();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="card p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-ink-900">Import geographic master data</h2>
          <p className="mt-0.5 max-w-2xl text-[11.5px] leading-relaxed text-ink-600">
            Import official hierarchy files in CSV, JSON or Excel: districts, blocks, panchayats, villages and habitations. Import the parent level first. Every row is
            validated against the existing hierarchy, official codes, duplicates and WGS84 coordinate ranges before anything is written. Imported records are marked{' '}
            <span className="font-medium text-ink-800">pending verification</span> with the file name as their source. Existing codes are updated (a snapshot is kept for
            rollback).
          </p>
        </div>
        <a href={`/api/data/template?dataset=${dataset}`} className="btn-secondary btn-sm">
          <Icon name="download" className="h-3.5 w-3.5" /> CSV template
        </a>
      </div>

      <div className="flex flex-wrap items-end gap-2.5">
        <div className="min-w-[220px]">
          <label htmlFor="import-dataset" className="label">
            Dataset
          </label>
          <select
            id="import-dataset"
            className="input py-2 text-xs"
            value={dataset}
            onChange={(e) => {
              setDataset(e.target.value as DatasetKey);
              setPreview(null);
              setCommitted(null);
              setError(null);
            }}
          >
            {DATASETS.map((d) => (
              <option key={d.key} value={d.key}>
                {d.label}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-[240px] flex-1">
          <label htmlFor="import-file" className="label">
            File (.csv, .json, .xlsx) — maximum about 3 MB
          </label>
          <input
            id="import-file"
            ref={fileRef}
            type="file"
            accept=".csv,.json,.xlsx"
            className="input file:mr-3 file:rounded-md file:border-0 file:bg-saffron-400 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-night-950"
            onChange={(e) => onPick(e.target.files?.[0] ?? null)}
          />
        </div>
        <button type="button" className="btn-secondary" disabled={!payload || busy !== null} onClick={() => run('preview')}>
          <Icon name="search" className="h-4 w-4" /> {busy === 'preview' ? 'Checking…' : 'Preview and validate'}
        </button>
        <button type="button" className="btn-primary" disabled={!preview || !preview.ok || busy !== null} onClick={() => run('commit')} title={preview && !preview.ok ? 'Fix the validation errors first' : undefined}>
          <Icon name="check" className="h-4 w-4" /> {busy === 'commit' ? 'Importing…' : 'Import valid rows'}
        </button>
      </div>

      {file ? (
        <div className="mt-2 text-[11px] text-ink-600">
          Selected: <span className="font-medium text-ink-800">{file.name}</span> ({Math.ceil(file.size / 1024)} KB)
        </div>
      ) : null}

      {error ? (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-clay-500/30 bg-clay-50 px-3 py-2.5 text-xs text-clay-300">
          <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {committed ? (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-moss-500/30 bg-moss-50 px-3 py-2.5 text-xs text-moss-300">
          <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Import #{committed.importId} committed: {committed.created} {dataset} record(s) created, {committed.updated} updated. New records are marked pending verification
            and have no assessment yet. You can roll this import back from the history table below.
          </span>
        </div>
      ) : null}

      {preview ? (
        <div className="mt-4">
          {preview.fatal ? (
            <div className="rounded-xl border border-clay-500/30 bg-clay-50 px-3 py-2.5 text-xs text-clay-300">{preview.fatal}</div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                <div className="rounded-xl border border-paper-200 bg-paper-50 px-3 py-2">
                  <div className="eyebrow">Rows</div>
                  <div className="num mt-0.5 text-lg text-ink-900">{preview.total}</div>
                </div>
                <div className="rounded-xl border border-paper-200 bg-paper-50 px-3 py-2">
                  <div className="eyebrow">Valid</div>
                  <div className="num mt-0.5 text-lg text-moss-300">{preview.valid}</div>
                </div>
                <div className="rounded-xl border border-paper-200 bg-paper-50 px-3 py-2">
                  <div className="eyebrow">New villages</div>
                  <div className="num mt-0.5 text-lg text-ink-900">{preview.creates}</div>
                </div>
                <div className="rounded-xl border border-paper-200 bg-paper-50 px-3 py-2">
                  <div className="eyebrow">Updates</div>
                  <div className="num mt-0.5 text-lg text-saffron-300">{preview.updates}</div>
                </div>
                <div className="rounded-xl border border-paper-200 bg-paper-50 px-3 py-2">
                  <div className="eyebrow">Errors</div>
                  <div className="num mt-0.5 text-lg text-clay-300">{preview.errors}</div>
                </div>
              </div>
              {preview.warnings.map((w) => (
                <div key={w} className="mt-2 rounded-lg border border-saffron-400/25 bg-saffron-50 px-3 py-2 text-[11.5px] text-ink-700">
                  {w}
                </div>
              ))}
              <p className="mt-2 text-[11px] text-ink-600">
                Format detected: <span className="num">{preview.format}</span>. Nothing has been saved yet. The import button is enabled only when there are no row errors.
              </p>
              <div className="mt-3 max-h-72 overflow-auto rounded-xl border border-paper-200">
                <table className="tbl text-xs">
                  <thead>
                    <tr>
                      <th>Row</th>
                      <th>Code</th>
                      <th>Name</th>
                      <th>Action</th>
                      <th>Validation messages</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((r) => (
                      <tr key={`${r.row}-${r.code}`}>
                        <td className="num text-ink-600">{r.row}</td>
                        <td className="num">{r.code}</td>
                        <td>{r.name}</td>
                        <td>
                          <span className={ACTION_CLASS[r.action] ?? 'badge-ink'}>{r.action}</span>
                        </td>
                        <td className={r.messages.length ? 'text-clay-300' : 'text-ink-600'}>{r.messages.length ? r.messages.join(' ') : 'OK'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.total > preview.rows.length ? (
                <p className="mt-1.5 text-[11px] text-ink-600">Showing the first {preview.rows.length} of {preview.total} rows.</p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      <div className="mt-4 rounded-xl border border-paper-200 bg-paper-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-ink-600">
        <span className="font-semibold text-ink-800">Data honesty:</span> importing records does not make them official. Until an officer verifies them, they stay labelled{' '}
        <span className="num">geo_verified = false</span> (or <span className="num">verification_status = imported_unverified</span> for districts) and their source is the
        uploaded file. The bundled Kanniyakumari and Tirunelveli datasets are synthetic demonstration data.
      </div>
    </div>
  );
}
