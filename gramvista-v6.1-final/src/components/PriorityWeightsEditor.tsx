'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { FACTOR_KEYS, FACTOR_META, type FactorKey } from '@/lib/constants';
import type { Weights } from '@/lib/engines/vulnerability';

export function PriorityWeightsEditor({ initialWeights, canConfigure }: { initialWeights: Weights; canConfigure: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [weights, setWeights] = useState<Record<FactorKey, string>>(() => Object.fromEntries(FACTOR_KEYS.map((k) => [k, String(initialWeights[k])])) as Record<FactorKey, string>);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  const total = useMemo(() => FACTOR_KEYS.reduce((s, k) => s + (Number(weights[k]) || 0), 0), [weights]);
  const valid = Math.abs(total - 100) < 0.001 && FACTOR_KEYS.every((k) => Number(weights[k]) >= 0 && Number(weights[k]) <= 100 && Number.isFinite(Number(weights[k])));

  function reset() {
    setWeights(Object.fromEntries(FACTOR_KEYS.map((k) => [k, String(initialWeights[k])])) as Record<FactorKey, string>);
    setNote('');
    setMsg(null);
  }

  async function save() {
    if (!valid) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/priority/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weights: Object.fromEntries(FACTOR_KEYS.map((k) => [k, Number(weights[k])])), note: note.trim() || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setMsg({ ok: false, text: data.error ?? 'Could not save the weights.' });
      else {
        setMsg({ ok: true, text: data.message ?? 'Weights saved.' });
        setOpen(false);
        router.refresh();
      }
    } catch {
      setMsg({ ok: false, text: 'Network error. Weights were not saved.' });
    } finally {
      setBusy(false);
    }
  }

  if (!canConfigure) {
    return (
      <div className="flex items-start gap-2 rounded-xl bg-paper-50 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-ink-600">
        <Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0 text-ink-600" />
        <span>Only a Super Administrator or District Officer can change the scoring weights. Every change creates a new version and recalculates all villages.</span>
      </div>
    );
  }

  return (
    <div>
      {!open ? (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-secondary btn-sm" onClick={() => setOpen(true)}>
            <Icon name="edit" className="h-3.5 w-3.5" /> Configure weights
          </button>
          {msg ? (
            <span className={`text-[11.5px] ${msg.ok ? 'text-moss-600' : 'text-clay-600'}`} role="status">
              {msg.text}
            </span>
          ) : null}
        </div>
      ) : (
        <div className="rounded-xl border border-paper-200 bg-paper-50/70 p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-[12.5px] font-semibold text-ink-900">Set factor weights (must total 100)</div>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(false)} aria-label="Close weights editor">
              <Icon name="x" className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {FACTOR_KEYS.map((k) => (
              <div key={k}>
                <label className="label" htmlFor={`w-${k}`}>
                  {FACTOR_META[k].label} (%)
                </label>
                <input
                  id={`w-${k}`}
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  className="input py-1.5 text-xs"
                  value={weights[k]}
                  onChange={(e) => {
                    setWeights((w) => ({ ...w, [k]: e.target.value }));
                    setMsg(null);
                  }}
                />
              </div>
            ))}
          </div>
          <div className="mt-3">
            <label className="label" htmlFor="w-note">Reason for the change (recorded in the audit log)</label>
            <input id="w-note" className="input py-1.5 text-xs" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Monsoon preparedness: raise urgency weight" />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span className={`badge ${valid ? 'badge-moss' : 'badge-clay'}`}>Total: {total.toFixed(2)}%</span>
            {!valid ? <span className="text-[11.5px] text-clay-600">Weights must add up to exactly 100.</span> : <span className="text-[11.5px] text-ink-600">Saving recalculates every village and gap score immediately.</span>}
            <div className="ml-auto flex gap-2">
              <button type="button" className="btn-ghost btn-sm" onClick={reset} disabled={busy}>
                Reset
              </button>
              <button type="button" className="btn-primary btn-sm" onClick={save} disabled={busy || !valid}>
                {busy ? 'Saving & recalculating…' : 'Save weights & recalculate'}
              </button>
            </div>
          </div>
          {msg && !msg.ok ? <div className="mt-2 text-[11.5px] text-clay-600">{msg.text}</div> : null}
        </div>
      )}
    </div>
  );
}
