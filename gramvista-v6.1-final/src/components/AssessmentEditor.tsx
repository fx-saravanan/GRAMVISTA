'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { AVAILABILITY_OPTIONS, SERVICE_STATUS_OPTIONS } from '@/lib/constants';

export interface EditorItem {
  categoryId: number;
  categoryCode: string;
  categoryName: string;
  categoryIcon: string;
  categoryUnit: string;
  baseUrgency: number;
  availability: string;
  serviceStatus: string;
  severity: string;
  coveragePct: string;
  conditionScore: string;
  householdsAffected: string;
  populationAffected: string;
  evidenceNote: string;
  proposedIntervention: string;
  estimatedCostInr: string;
  costBasis: string;
}

type Preview = { label: string; cls: string; kind: 'gap' | 'data' | 'none' };

function previewGap(it: Pick<EditorItem, 'availability' | 'serviceStatus' | 'severity' | 'conditionScore'>): Preview {
  if (it.availability === 'unavailable') return { label: 'Data gap — excluded from scoring', cls: 'badge-saffron', kind: 'data' };
  if (it.serviceStatus === 'unknown') return { label: 'Status unknown — treated as data gap', cls: 'badge-saffron', kind: 'data' };
  if (it.serviceStatus === 'deficient') return { label: 'Will flag: missing infrastructure gap', cls: 'badge-clay', kind: 'gap' };
  if (it.serviceStatus === 'damaged') return { label: 'Will flag: damaged / non-functional gap', cls: 'badge-clay', kind: 'gap' };
  if (it.serviceStatus === 'insufficient') return { label: 'Will flag: insufficient capacity gap', cls: 'badge-teal', kind: 'gap' };
  const c = Number(it.conditionScore);
  if (it.conditionScore.trim() !== '' && Number.isFinite(c) && c < 40) return { label: 'Will flag: poor maintenance gap', cls: 'badge-ink', kind: 'gap' };
  return { label: 'No gap (adequate, fair condition)', cls: 'badge-moss', kind: 'none' };
}

const numOrNull = (v: string): number | null => (v.trim() === '' ? null : Number(v));

export function AssessmentEditor({
  villageId,
  villageName,
  canEdit,
  initialItems,
  initialSummary,
}: {
  villageId: number;
  villageName: string;
  canEdit: boolean;
  initialItems: EditorItem[];
  initialSummary: string;
}) {
  const router = useRouter();
  const [items, setItems] = useState<EditorItem[]>(initialItems);
  const [summary, setSummary] = useState(initialSummary);
  const [filter, setFilter] = useState<'all' | 'gap' | 'data' | 'none'>('all');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean; details?: string[] } | null>(null);

  const previews = useMemo(() => items.map((it) => previewGap(it)), [items]);
  const counts = useMemo(
    () => ({
      gap: previews.filter((p) => p.kind === 'gap').length,
      data: previews.filter((p) => p.kind === 'data').length,
      none: previews.filter((p) => p.kind === 'none').length,
    }),
    [previews],
  );
  const visible = items.filter((_, i) => filter === 'all' || previews[i].kind === filter);

  function update(categoryId: number, patch: Partial<EditorItem>) {
    setItems((list) => list.map((it) => (it.categoryId === categoryId ? { ...it, ...patch } : it)));
    setDirty(true);
    setMsg(null);
  }

  async function save() {
    if (!canEdit) return;
    setBusy(true);
    setMsg(null);
    const problems: string[] = [];
    for (const it of items) {
      if (it.availability !== 'unavailable' && it.serviceStatus !== 'unknown' && it.serviceStatus !== 'adequate' && Number(it.severity) < 1) {
        problems.push(`${it.categoryName}: set a severity of 1–5, or set service status to "Unknown" / availability to "Unavailable".`);
      }
    }
    if (problems.length > 0) {
      setMsg({ ok: false, text: 'Fix these points before saving:', details: problems.slice(0, 6) });
      setBusy(false);
      return;
    }
    const payload = {
      summary: summary.trim() || null,
      items: items.map((it) => ({
        categoryId: it.categoryId,
        availability: it.availability,
        serviceStatus: it.serviceStatus,
        severity: Number(it.severity) || 0,
        coveragePct: numOrNull(it.coveragePct),
        conditionScore: numOrNull(it.conditionScore),
        householdsAffected: numOrNull(it.householdsAffected),
        populationAffected: numOrNull(it.populationAffected),
        evidenceNote: it.evidenceNote.trim() || null,
        proposedIntervention: it.proposedIntervention.trim() || null,
        estimatedCostInr: numOrNull(it.estimatedCostInr),
        costBasis: it.costBasis.trim() || null,
      })),
    };
    try {
      const res = await fetch(`/api/assessments/${villageId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg({ ok: false, text: data.error ?? 'Could not save the assessment.' });
      } else {
        const rec = data.recompute ?? {};
        const advisory: string[] = Array.isArray(data.advisory) ? data.advisory.map((a: { message?: string }) => a.message ?? '') : [];
        setMsg({
          ok: true,
          text: `Saved. Gap engine found ${rec.verifiedGaps ?? 0} verified gaps and ${rec.dataGaps ?? 0} unverified categories. ${villageName} priority is now ${rec.score ?? '—'} (${rec.band ?? '—'}), district rank #${rec.rank ?? '—'}.`,
          details: advisory,
        });
        setDirty(false);
        router.refresh();
      }
    } catch {
      setMsg({ ok: false, text: 'Network error. The assessment was not saved.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {/* Summary bar */}
      <div className="card mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 p-4">
        <div className="flex items-center gap-1.5 text-xs">
          <span className="badge-clay">{counts.gap} verified gaps</span>
          <span className="badge-saffron">{counts.data} unverified (data gaps)</span>
          <span className="badge-moss">{counts.none} adequate</span>
        </div>
        <div className="flex items-center gap-1.5">
          {(
            [
              ['all', `All ${items.length}`],
              ['gap', 'Gaps only'],
              ['data', 'Unverified'],
              ['none', 'Adequate'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${filter === key ? 'border-ink-900 bg-night-900 text-night-50' : 'border-paper-300 bg-surface text-ink-600 hover:bg-paper-100'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-3">
          {dirty ? <span className="text-[11.5px] font-medium text-saffron-600">● Unsaved changes</span> : <span className="text-[11.5px] text-ink-600">All changes saved</span>}
          {canEdit ? (
            <button type="button" onClick={save} disabled={busy} className="btn-primary">
              <Icon name="check" className="h-4 w-4" /> {busy ? 'Saving…' : 'Save assessment'}
            </button>
          ) : (
            <span className="badge-ink">Read-only for your role</span>
          )}
        </div>
      </div>

      {msg ? (
        <div className={`mb-4 rounded-xl border px-4 py-3 text-xs leading-relaxed ${msg.ok ? 'border-moss-100 bg-moss-50 text-moss-600' : 'border-clay-100 bg-clay-50 text-clay-600'}`} role="alert">
          <div className="flex items-start gap-2">
            <Icon name={msg.ok ? 'check' : 'alert'} className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <div className="font-medium">{msg.text}</div>
              {msg.details && msg.details.length > 0 ? (
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {msg.details.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <div className="space-y-3">
        {visible.map((it) => {
          const idx = items.findIndex((x) => x.categoryId === it.categoryId);
          const pv = previews[idx];
          const unavailable = it.availability === 'unavailable';
          return (
            <div key={it.categoryId} className="card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-paper-200 bg-paper-50/60 px-4 py-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-surface text-ink-700 ring-1 ring-paper-200">
                    <Icon name={it.categoryIcon} className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="text-[13px] font-semibold text-ink-900">{it.categoryName}</div>
                    <div className="text-[10.5px] text-ink-600">
                      Standard: <span className="text-ink-700">{it.categoryUnit}</span> · base urgency {it.baseUrgency}
                    </div>
                  </div>
                </div>
                <span className={pv.cls}>{pv.label}</span>
              </div>

              <div className="grid gap-3 p-4 md:grid-cols-5">
                <div>
                  <label className="label" htmlFor={`av-${it.categoryId}`}>Information availability</label>
                  <select
                    id={`av-${it.categoryId}`}
                    className="input py-1.5 text-xs"
                    value={it.availability}
                    disabled={!canEdit}
                    onChange={(e) => {
                      const av = e.target.value;
                      if (av === 'unavailable') update(it.categoryId, { availability: av, serviceStatus: 'unknown', severity: '0', coveragePct: '', conditionScore: '' });
                      else update(it.categoryId, { availability: av });
                    }}
                  >
                    {AVAILABILITY_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor={`st-${it.categoryId}`}>Service status</label>
                  <select
                    id={`st-${it.categoryId}`}
                    className="input py-1.5 text-xs"
                    value={it.serviceStatus}
                    disabled={!canEdit || unavailable}
                    onChange={(e) => {
                      const st = e.target.value;
                      update(it.categoryId, { serviceStatus: st, ...(st === 'unknown' ? { severity: '0' } : {}) });
                    }}
                  >
                    {SERVICE_STATUS_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor={`sev-${it.categoryId}`}>Severity (0–5)</label>
                  <select
                    id={`sev-${it.categoryId}`}
                    className="input py-1.5 text-xs"
                    value={it.severity}
                    disabled={!canEdit || unavailable || it.serviceStatus === 'unknown'}
                    onChange={(e) => update(it.categoryId, { severity: e.target.value })}
                  >
                    {['0', '1', '2', '3', '4', '5'].map((s) => (
                      <option key={s} value={s}>{s}{s === '0' ? ' (none)' : s === '5' ? ' (critical)' : ''}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor={`cov-${it.categoryId}`}>Coverage %</label>
                  <input
                    id={`cov-${it.categoryId}`}
                    className="input py-1.5 text-xs"
                    type="number"
                    min={0}
                    max={100}
                    step="0.1"
                    placeholder="e.g. 45"
                    value={it.coveragePct}
                    disabled={!canEdit || unavailable || it.serviceStatus === 'unknown'}
                    onChange={(e) => update(it.categoryId, { coveragePct: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label" htmlFor={`cond-${it.categoryId}`}>Asset condition (0–100)</label>
                  <input
                    id={`cond-${it.categoryId}`}
                    className="input py-1.5 text-xs"
                    type="number"
                    min={0}
                    max={100}
                    placeholder="blank if no asset"
                    value={it.conditionScore}
                    disabled={!canEdit || unavailable || it.serviceStatus === 'unknown'}
                    onChange={(e) => update(it.categoryId, { conditionScore: e.target.value })}
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="label" htmlFor={`ev-${it.categoryId}`}>Evidence note (field observation, numbers, location)</label>
                  <textarea
                    id={`ev-${it.categoryId}`}
                    className="input text-xs"
                    rows={2}
                    maxLength={1200}
                    disabled={!canEdit}
                    value={it.evidenceNote}
                    placeholder="What did the assessor see? Numbers, distance, condition, who is affected."
                    onChange={(e) => update(it.categoryId, { evidenceNote: e.target.value })}
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="label" htmlFor={`pi-${it.categoryId}`}>Proposed intervention (optional — default from catalogue)</label>
                  <input
                    id={`pi-${it.categoryId}`}
                    className="input text-xs"
                    maxLength={600}
                    disabled={!canEdit}
                    value={it.proposedIntervention}
                    placeholder="Leave blank to use the standard work type"
                    onChange={(e) => update(it.categoryId, { proposedIntervention: e.target.value })}
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="label" htmlFor={`cost-${it.categoryId}`}>Indicative cost (₹)</label>
                  <input
                    id={`cost-${it.categoryId}`}
                    className="input py-1.5 text-xs"
                    type="number"
                    min={0}
                    step="1000"
                    disabled={!canEdit}
                    value={it.estimatedCostInr}
                    placeholder="Blank = catalogue estimate"
                    onChange={(e) => update(it.categoryId, { estimatedCostInr: e.target.value })}
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="label" htmlFor={`cb-${it.categoryId}`}>Cost basis</label>
                  <input
                    id={`cb-${it.categoryId}`}
                    className="input py-1.5 text-xs"
                    maxLength={300}
                    disabled={!canEdit}
                    value={it.costBasis}
                    placeholder="e.g. District Schedule of Rates 2025-26"
                    onChange={(e) => update(it.categoryId, { costBasis: e.target.value })}
                  />
                </div>
                <details className="md:col-span-5">
                  <summary className="cursor-pointer text-[11.5px] font-medium text-teal-600">Affected households / population override (optional — otherwise derived from coverage)</summary>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="label" htmlFor={`hh-${it.categoryId}`}>Households affected</label>
                      <input
                        id={`hh-${it.categoryId}`}
                        className="input py-1.5 text-xs"
                        type="number"
                        min={0}
                        disabled={!canEdit}
                        value={it.householdsAffected}
                        onChange={(e) => update(it.categoryId, { householdsAffected: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="label" htmlFor={`pop-${it.categoryId}`}>Population affected</label>
                      <input
                        id={`pop-${it.categoryId}`}
                        className="input py-1.5 text-xs"
                        type="number"
                        min={0}
                        disabled={!canEdit}
                        value={it.populationAffected}
                        onChange={(e) => update(it.categoryId, { populationAffected: e.target.value })}
                      />
                    </div>
                  </div>
                </details>
              </div>
            </div>
          );
        })}
        {visible.length === 0 ? (
          <div className="card p-8 text-center text-xs text-ink-600">No categories in this filter.</div>
        ) : null}
      </div>

      {/* Summary notes + bottom save */}
      <div className="card mt-4 p-4">
        <label className="label" htmlFor="assess-summary">Assessment summary note</label>
        <textarea
          id="assess-summary"
          className="input text-xs"
          rows={2}
          maxLength={2000}
          disabled={!canEdit}
          value={summary}
          placeholder="Overall observation of the assessment team (scope, dates, limitations)."
          onChange={(e) => {
            setSummary(e.target.value);
            setDirty(true);
          }}
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] leading-relaxed text-ink-600">
            Saving runs the gap engine and the priority engine. Verified gaps become scoreable; unverified categories are listed as data gaps and excluded from scoring.
          </p>
          {canEdit ? (
            <button type="button" onClick={save} disabled={busy} className="btn-primary">
              <Icon name="check" className="h-4 w-4" /> {busy ? 'Saving…' : 'Save assessment'}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
