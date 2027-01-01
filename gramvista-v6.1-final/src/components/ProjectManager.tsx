'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Icon } from '@/components/Icon';
import { formatInr, formatDate } from '@/lib/format';
import { PROJECT_STATUSES, PROJECT_STATUS_LABELS, type ProjectStatus } from '@/lib/project-constants';
import type { ProjectRow, ProjectSummary } from '@/lib/services/projects';

interface DistrictOption {
  id: number;
  name: string;
  code: string;
}

interface CategoryOption {
  id: number;
  name: string;
}

const STATUS_BADGE: Record<ProjectStatus, string> = {
  planned: 'badge-ink',
  tendered: 'badge-teal',
  in_progress: 'badge-saffron',
  on_hold: 'badge-clay',
  completed: 'badge-moss',
  cancelled: 'badge-ink',
};

export function ProjectManager({
  initialRows,
  summary,
  districts,
  categories,
  defaultDistrictId,
  canManage,
}: {
  initialRows: ProjectRow[];
  summary: ProjectSummary;
  districts: DistrictOption[];
  categories: CategoryOption[];
  defaultDistrictId: number | null;
  canManage: boolean;
}) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ProjectRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [form, setForm] = useState({
    name: '',
    districtId: String(defaultDistrictId ?? districts[0]?.id ?? ''),
    categoryId: '',
    implementingAgency: '',
    fundingSource: '',
    estimatedCostInr: '1500000',
    approvedAmountInr: '1200000',
    spentAmountInr: '0',
    progressPct: '0',
    status: 'planned' as ProjectStatus,
    startDate: '',
    expectedCompletion: '',
    notes: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialRows.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return `${r.code} ${r.name} ${r.district_name} ${r.village_name ?? ''} ${r.category_name ?? ''} ${r.implementing_agency ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [initialRows, search, statusFilter]);

  function openCreate() {
    setEditing(null);
    setForm({
      name: '',
      districtId: String(defaultDistrictId ?? districts[0]?.id ?? ''),
      categoryId: categories[0] ? String(categories[0].id) : '',
      implementingAgency: 'DRDA Tamil Nadu',
      fundingSource: 'State Infrastructure Fund',
      estimatedCostInr: '1500000',
      approvedAmountInr: '1500000',
      spentAmountInr: '0',
      progressPct: '0',
      status: 'planned',
      startDate: '',
      expectedCompletion: '',
      notes: '',
    });
    setMsg(null);
    setShowForm(true);
  }

  function openEdit(r: ProjectRow) {
    setEditing(r);
    setForm({
      name: r.name,
      districtId: String(r.district_id),
      categoryId: r.category_id ? String(r.category_id) : '',
      implementingAgency: r.implementing_agency ?? '',
      fundingSource: r.funding_source ?? '',
      estimatedCostInr: String(Math.round(Number(r.estimated_cost_inr))),
      approvedAmountInr: String(Math.round(Number(r.approved_amount_inr))),
      spentAmountInr: String(Math.round(Number(r.spent_amount_inr))),
      progressPct: String(r.progress_pct),
      status: r.status,
      startDate: r.start_date ?? '',
      expectedCompletion: r.expected_completion ?? '',
      notes: r.notes ?? '',
    });
    setMsg(null);
    setShowForm(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const payload = {
        name: form.name,
        districtId: Number(form.districtId),
        categoryId: form.categoryId ? Number(form.categoryId) : null,
        implementingAgency: form.implementingAgency || null,
        fundingSource: form.fundingSource || null,
        estimatedCostInr: Number(form.estimatedCostInr),
        approvedAmountInr: Number(form.approvedAmountInr),
        spentAmountInr: Number(form.spentAmountInr),
        progressPct: Number(form.progressPct),
        status: form.status,
        startDate: form.startDate || null,
        expectedCompletion: form.expectedCompletion || null,
        notes: form.notes || null,
      };
      const url = editing ? `/api/projects/${editing.id}` : '/api/projects';
      const method = editing ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg({ ok: false, text: data.error ?? 'Could not save project.' });
      } else {
        setShowForm(false);
        setMsg({ ok: true, text: data.message ?? 'Project saved.' });
        router.refresh();
      }
    } catch {
      setMsg({ ok: false, text: 'Network error. Try again.' });
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number, code: string) {
    if (!window.confirm(`Delete project ${code}?`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${id}`, { method: 'DELETE' });
      if (res.ok) router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="card p-4">
          <div className="eyebrow">Total projects</div>
          <div className="kpi-value mt-1">{summary.total}</div>
          <div className="mt-1 text-[11px] text-ink-600">{summary.inProgress} in progress · {summary.completed} completed</div>
        </div>
        <div className="card p-4">
          <div className="eyebrow">Average progress</div>
          <div className="kpi-value mt-1 text-saffron-300">{summary.avgProgressPct}%</div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper-100">
            <div className="h-full rounded-full bg-saffron-400" style={{ width: `${summary.avgProgressPct}%` }} />
          </div>
        </div>
        <div className="card p-4">
          <div className="eyebrow">Approved outlay</div>
          <div className="kpi-value mt-1 text-teal-300">{formatInr(summary.approvedInr)}</div>
          <div className="mt-1 text-[11px] text-ink-600">Est. {formatInr(summary.estimatedInr)}</div>
        </div>
        <div className="card p-4">
          <div className="eyebrow">Actual expenditure</div>
          <div className="kpi-value mt-1 text-moss-300">{formatInr(summary.spentInr)}</div>
          <div className="mt-1 text-[11px] text-ink-600">
            {summary.approvedInr > 0 ? `${Math.round((summary.spentInr / summary.approvedInr) * 100)}% utilised` : 'No outlay recorded'}
          </div>
        </div>
      </div>

      {/* Filters + Add button */}
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="input h-9 w-[240px] py-1 text-xs"
            placeholder="Search project, code, village, agency…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select className="input h-9 w-auto py-1 text-xs" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All statuses</option>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>{PROJECT_STATUS_LABELS[s]}</option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          {msg ? <span className={`text-xs ${msg.ok ? 'text-moss-300' : 'text-clay-300'}`}>{msg.text}</span> : null}
          {canManage ? (
            <button type="button" onClick={openCreate} className="btn-primary btn-sm">
              + New project
            </button>
          ) : null}
        </div>
      </div>

      {/* Create / Edit panel */}
      {showForm ? (
        <form onSubmit={submit} className="card space-y-4 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink-900">{editing ? `Edit ${editing.code}` : 'Register new development project'}</h2>
            <button type="button" onClick={() => setShowForm(false)} className="btn-ghost btn-sm">Close</button>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="md:col-span-2">
              <label className="label">Project name</label>
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div>
              <label className="label">District</label>
              <select className="input" value={form.districtId} onChange={(e) => setForm({ ...form, districtId: e.target.value })} required>
                {districts.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.code})</option>)}
              </select>
            </div>
            <div>
              <label className="label">Category</label>
              <select className="input" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                <option value="">General</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Implementing agency</label>
              <input className="input" value={form.implementingAgency} onChange={(e) => setForm({ ...form, implementingAgency: e.target.value })} />
            </div>
            <div>
              <label className="label">Funding source</label>
              <input className="input" value={form.fundingSource} onChange={(e) => setForm({ ...form, fundingSource: e.target.value })} />
            </div>
            <div>
              <label className="label">Estimated cost (₹)</label>
              <input className="input" type="number" min={0} value={form.estimatedCostInr} onChange={(e) => setForm({ ...form, estimatedCostInr: e.target.value })} />
            </div>
            <div>
              <label className="label">Approved amount (₹)</label>
              <input className="input" type="number" min={0} value={form.approvedAmountInr} onChange={(e) => setForm({ ...form, approvedAmountInr: e.target.value })} />
            </div>
            <div>
              <label className="label">Actual spending (₹)</label>
              <input className="input" type="number" min={0} value={form.spentAmountInr} onChange={(e) => setForm({ ...form, spentAmountInr: e.target.value })} />
            </div>
            <div>
              <label className="label">Status</label>
              <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ProjectStatus })}>
                {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{PROJECT_STATUS_LABELS[s]}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Progress (%)</label>
              <input className="input" type="number" min={0} max={100} value={form.progressPct} onChange={(e) => setForm({ ...form, progressPct: e.target.value })} />
            </div>
            <div>
              <label className="label">Start date</label>
              <input className="input" type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </div>
            <div>
              <label className="label">Expected completion</label>
              <input className="input" type="date" value={form.expectedCompletion} onChange={(e) => setForm({ ...form, expectedCompletion: e.target.value })} />
            </div>
            <div className="md:col-span-2">
              <label className="label">Notes</label>
              <input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Milestones, contractor notes, or field observations…" />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button type="submit" className="btn-primary btn-sm" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Create project'}</button>
            <button type="button" onClick={() => setShowForm(false)} className="btn-secondary btn-sm">Cancel</button>
          </div>
        </form>
      ) : null}

      {/* Table */}
      <div className="card table-wrap p-2">
        <table className="tbl">
          <thead>
            <tr>
              <th>Project</th>
              <th>Location</th>
              <th>Category</th>
              <th>Status</th>
              <th>Progress</th>
              <th className="text-right">Approved</th>
              <th className="text-right">Spent</th>
              <th>Timeline</th>
              {canManage ? <th className="text-right">Actions</th> : null}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={canManage ? 9 : 8} className="py-8 text-center text-xs text-ink-600">
                  No development projects match the current filters.
                </td>
              </tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div className="font-medium text-ink-900">{r.name}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-600">
                      <span className="num">{r.code}</span>
                      {r.implementing_agency ? <span>· {r.implementing_agency}</span> : null}
                      {r.is_synthetic ? <span className="badge-saffron text-[9px]">Demo</span> : null}
                    </div>
                  </td>
                  <td className="text-xs">
                    <div className="text-ink-900">{r.village_name ?? r.district_name}</div>
                    <div className="text-[11px] text-ink-600">
                      {r.block_name ? `${r.block_name}, ` : ''}{r.district_name}
                    </div>
                  </td>
                  <td className="text-xs text-ink-700">{r.category_name ?? '—'}</td>
                  <td><span className={STATUS_BADGE[r.status]}>{PROJECT_STATUS_LABELS[r.status]}</span></td>
                  <td className="min-w-[110px]">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="num font-semibold text-ink-900">{r.progress_pct}%</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-paper-100">
                      <div
                        className={`h-full rounded-full ${r.status === 'completed' ? 'bg-moss-400' : r.status === 'on_hold' ? 'bg-clay-400' : 'bg-saffron-400'}`}
                        style={{ width: `${r.progress_pct}%` }}
                      />
                    </div>
                  </td>
                  <td className="num text-right text-xs">{formatInr(Number(r.approved_amount_inr))}</td>
                  <td className="num text-right text-xs">{formatInr(Number(r.spent_amount_inr))}</td>
                  <td className="text-[11px] text-ink-600 whitespace-nowrap">
                    {r.start_date ? formatDate(r.start_date) : '—'} → {r.expected_completion ? formatDate(r.expected_completion) : '—'}
                  </td>
                  {canManage ? (
                    <td className="text-right whitespace-nowrap">
                      <button type="button" onClick={() => openEdit(r)} className="btn-ghost btn-sm" title="Edit project">
                        <Icon name="settings" className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => remove(r.id, r.code)} className="btn-ghost btn-sm text-clay-300" title="Delete project">
                        <Icon name="x" className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
