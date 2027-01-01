'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { BUDGET_STRATEGIES, BUDGET_STRATEGY_META, type BudgetStrategy } from '@/lib/engines/budget-engine';

export interface ScenarioOption {
  id: number;
  code: string;
  name: string;
  totalBudgetInr: number;
}

export function ScenarioForm({ scenarios, districtId }: { scenarios: ScenarioOption[]; districtId?: number | null }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [lakh, setLakh] = useState('400');
  const [strategy, setStrategy] = useState<BudgetStrategy>('balanced');
  const [baselineId, setBaselineId] = useState<string>(scenarios[0] ? String(scenarios[0].id) : '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/budget/scenarios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description: description || null,
          totalBudgetInr: Math.round(Number(lakh) * 100000),
          strategy,
          baselineScenarioId: baselineId ? Number(baselineId) : null,
          districtId: districtId ?? null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setMsg({ ok: false, text: data.error ?? 'Could not create the scenario.' });
      else {
        setMsg({ ok: true, text: data.message ?? 'Scenario created.' });
        setName('');
        setDescription('');
        if (data.id) router.push(`/budget?scenario=${data.id}${districtId ? `&gdistrict=${districtId}` : ''}`);
        router.refresh();
      }
    } catch {
      setMsg({ ok: false, text: 'Network error. Try again.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card p-5">
      <div className="mb-3 flex items-center gap-2">
        <Icon name="wallet" className="h-4 w-4 text-saffron-300" />
        <h2 className="text-sm font-semibold text-ink-900">Simulate a new budget scenario</h2>
      </div>
      <p className="mb-4 text-[11.5px] leading-relaxed text-ink-600">
        {BUDGET_STRATEGY_META[strategy].description} Each work is funded in full or deferred — no partial funding. This is a planning simulation, not an official sanction.
      </p>
      <div className="space-y-3">
        <div>
          <label className="label" htmlFor="sc-name">Scenario name</label>
          <input id="sc-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="e.g. Basic services priority envelope" required />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="sc-strategy">Allocation strategy</label>
            <select id="sc-strategy" className="input" value={strategy} onChange={(e) => setStrategy(e.target.value as BudgetStrategy)}>
              {BUDGET_STRATEGIES.map((s) => (
                <option key={s} value={s}>{BUDGET_STRATEGY_META[s].label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="sc-desc">Description (optional)</label>
            <input id="sc-desc" className="input" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} placeholder="What question does this answer?" />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="sc-lakh">Budget envelope (₹ lakh)</label>
            <input id="sc-lakh" className="input" type="number" min={0} step="5" value={lakh} onChange={(e) => setLakh(e.target.value)} required />
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {[100, 250, 400, 600, 1000].map((v) => (
                <button key={v} type="button" onClick={() => setLakh(String(v))} className={`rounded-full border px-2 py-0.5 text-[10.5px] ${lakh === String(v) ? 'border-saffron-400 bg-saffron-400 font-semibold text-night-950' : 'border-paper-300 bg-surface text-ink-600 hover:bg-paper-100'}`}>
                  ₹{v} L
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="label" htmlFor="sc-base">Compare against (baseline)</label>
            <select id="sc-base" className="input" value={baselineId} onChange={(e) => setBaselineId(e.target.value)}>
              <option value="">No baseline</option>
              {scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy ? 'Running allocation…' : 'Create scenario'}
        </button>
        {msg ? (
          <span className={`text-xs ${msg.ok ? 'text-moss-300' : 'text-clay-300'}`} role="status">
            {msg.text}
          </span>
        ) : null}
      </div>
    </form>
  );
}

export function ScenarioCompareForm({ scenarios, scenarioId, compareId }: { scenarios: ScenarioOption[]; scenarioId: number; compareId: number | null }) {
  const router = useRouter();
  const [base, setBase] = useState(String(scenarioId));
  const [cmp, setCmp] = useState(compareId ? String(compareId) : '');

  function go(e: React.FormEvent) {
    e.preventDefault();
    if (!base) return;
    router.push(cmp && cmp !== base ? `/budget?scenario=${base}&compare=${cmp}` : `/budget?scenario=${base}`);
  }

  return (
    <form onSubmit={go} className="flex flex-wrap items-end gap-2">
      <div>
        <label className="label" htmlFor="cmp-base">Scenario</label>
        <select id="cmp-base" className="input py-1.5 text-xs" value={base} onChange={(e) => setBase(e.target.value)}>
          {scenarios.map((s) => (
            <option key={s.id} value={s.id}>
              {s.code} · {s.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="cmp-to">Compare with</label>
        <select id="cmp-to" className="input py-1.5 text-xs" value={cmp} onChange={(e) => setCmp(e.target.value)}>
          <option value="">None</option>
          {scenarios
            .filter((s) => String(s.id) !== base)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
        </select>
      </div>
      <button type="submit" className="btn-secondary btn-sm">
        Compare
      </button>
    </form>
  );
}

export function DeleteScenarioButton({ id, code }: { id: number; code: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function del() {
    setBusy(true);
    try {
      const res = await fetch(`/api/budget/scenarios/${id}`, { method: 'DELETE' });
      if (res.ok) {
        router.push('/budget');
        router.refresh();
      }
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  if (!confirming) {
    return (
      <button type="button" className="btn-ghost btn-sm text-clay-300" onClick={() => setConfirming(true)}>
        <Icon name="x" className="h-3.5 w-3.5" /> Delete
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px]">
      <span className="text-ink-600">Delete {code}?</span>
      <button type="button" className="btn-danger btn-sm" onClick={del} disabled={busy}>
        {busy ? 'Deleting…' : 'Yes, delete'}
      </button>
      <button type="button" className="btn-ghost btn-sm" onClick={() => setConfirming(false)}>
        Cancel
      </button>
    </span>
  );
}
