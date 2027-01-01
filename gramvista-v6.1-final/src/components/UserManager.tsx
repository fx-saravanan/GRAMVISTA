'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { ROLE_LABELS, ROLES, type Role } from '@/lib/constants';
import { formatDateTime } from '@/lib/format';

export interface ManagedUser {
  districtIds: number[];
  id: number;
  name: string;
  email: string;
  role: Role;
  districtId: number | null;
  blockId: number | null;
  panchayatId: number | null;
  districtName: string | null;
  blockName: string | null;
  panchayatName: string | null;
  designation: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface Hierarchy {
  districts: { id: number; name: string }[];
  blocks: { id: number; name: string; districtId: number; districtName: string }[];
  panchayats: { id: number; name: string; blockId: number; blockName: string; districtName: string }[];
}

interface FormState {
  districtIds: number[];
  name: string;
  email: string;
  password: string;
  role: Role;
  districtId: string;
  blockId: string;
  panchayatId: string;
  designation: string;
  isActive: boolean;
}

function emptyForm(role: Role, h: Hierarchy): FormState {
  return {
    name: '',
    email: '',
    password: '',
    role,
    districtIds: [],
    districtId: h.districts[0] ? String(h.districts[0].id) : '',
    blockId: h.blocks[0] ? String(h.blocks[0].id) : '',
    panchayatId: h.panchayats[0] ? String(h.panchayats[0].id) : '',
    designation: '',
    isActive: true,
  };
}

function scopeText(u: { role: Role; districtName: string | null; blockName: string | null; panchayatName: string | null }): string {
  if (u.role === 'super_admin') return 'All villages (demonstration district)';
  if (u.role === 'district_officer') return u.districtName ?? 'District not set';
  if (u.role === 'block_officer') return `${u.blockName ?? 'Block not set'} Block`;
  return `${u.panchayatName ?? 'Panchayat not set'} Panchayat${u.blockName ? `, ${u.blockName} Block` : ''}`;
}

export function UserManager({ users, hierarchy, currentUserId }: { users: ManagedUser[]; hierarchy: Hierarchy; currentUserId: number }) {
  const router = useRouter();
  const [panel, setPanel] = useState<{ mode: 'new' } | { mode: 'edit'; id: number } | null>(null);
  const [form, setForm] = useState<FormState>(() => emptyForm('panchayat_officer', hierarchy));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | Role>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [districtSearch, setDistrictSearch] = useState('');
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [resetBusyId, setResetBusyId] = useState<number | null>(null);
  const [resetLink, setResetLink] = useState<{ email: string; url: string; expiresAt: string } | null>(null);
  const districtNameById = useMemo(() => new Map(hierarchy.districts.map((d) => [d.id, d.name])), [hierarchy.districts]);

  const filteredUsers = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return users.filter((u) => {
      const extraDistrictNames = u.districtIds.map((id) => districtNameById.get(id) ?? '');
      const allDistrictIds = [u.districtId, ...u.districtIds].filter((v): v is number => typeof v === 'number');
      const matchesSearch = !needle || [u.name, u.email, u.designation ?? '', u.districtName ?? '', u.blockName ?? '', u.panchayatName ?? '', ...extraDistrictNames].some((v) => v.toLowerCase().includes(needle));
      const matchesRole = roleFilter === 'all' || u.role === roleFilter;
      const matchesStatus = statusFilter === 'all' || (statusFilter === 'active' ? u.isActive : !u.isActive);
      const matchesDistrict = districtFilter === 'all' || u.role === 'super_admin' || allDistrictIds.includes(Number(districtFilter));
      return matchesSearch && matchesRole && matchesStatus && matchesDistrict;
    });
  }, [users, search, roleFilter, statusFilter, districtFilter, districtNameById]);

  const activeCount = users.filter((u) => u.isActive).length;
  const districtOfficerCount = users.filter((u) => u.role === 'district_officer').length;
  const assignedDistrictCount = new Set(users.filter((u) => u.role === 'district_officer').flatMap((u) => [u.districtId, ...u.districtIds]).filter((v): v is number => typeof v === 'number')).size;

  const editing = panel?.mode === 'edit' ? users.find((u) => u.id === panel.id) ?? null : null;

  function openNew() {
    setForm(emptyForm('panchayat_officer', hierarchy));
    setDistrictSearch('');
    setPanel({ mode: 'new' });
    setMsg(null);
  }

  function openEdit(u: ManagedUser) {
    setForm({
      name: u.name,
      email: u.email,
      password: '',
      role: u.role,
      districtIds: u.districtIds,
      districtId: u.districtId ? String(u.districtId) : hierarchy.districts[0] ? String(hierarchy.districts[0].id) : '',
      blockId: u.blockId ? String(u.blockId) : hierarchy.blocks[0] ? String(hierarchy.blocks[0].id) : '',
      panchayatId: u.panchayatId ? String(u.panchayatId) : hierarchy.panchayats[0] ? String(hierarchy.panchayats[0].id) : '',
      designation: u.designation ?? '',
      isActive: u.isActive,
    });
    setDistrictSearch('');
    setPanel({ mode: 'edit', id: u.id });
    setMsg(null);
  }

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const payload: Record<string, unknown> = {
      name: form.name,
      role: form.role,
      designation: form.designation || null,
      districtIds: form.role === 'district_officer' ? form.districtIds : [],
      districtId: form.role === 'district_officer' ? Number(form.districtId) || null : null,
      blockId: form.role === 'block_officer' ? Number(form.blockId) || null : null,
      panchayatId: form.role === 'panchayat_officer' ? Number(form.panchayatId) || null : null,
    };
    try {
      let res: Response;
      if (panel?.mode === 'edit') {
        payload.is_active = form.isActive;
        if (form.password) payload.password = form.password;
        res = await fetch(`/api/users/${panel.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      } else {
        payload.email = form.email;
        payload.password = form.password;
        res = await fetch('/api/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setMsg({ ok: false, text: data.error ?? 'Could not save the account.' });
      else {
        setMsg({ ok: true, text: data.message ?? 'Account saved.' });
        setPanel(null);
        router.refresh();
      }
    } catch {
      setMsg({ ok: false, text: 'Network error. Try again.' });
    } finally {
      setBusy(false);
    }
  }

  async function generateResetLink(u: ManagedUser) {
    setResetBusyId(u.id);
    setMsg(null);
    setResetLink(null);
    try {
      const res = await fetch(`/api/users/${u.id}/reset-link`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg({ ok: false, text: data.error ?? 'Could not generate reset link.' });
      } else {
        const absUrl = `${window.location.origin}${data.resetUrl}`;
        setResetLink({ email: data.userEmail, url: absUrl, expiresAt: data.expiresAt });
        setMsg({ ok: true, text: data.message ?? 'Single-use password reset link generated.' });
      }
    } catch {
      setMsg({ ok: false, text: 'Network error while generating reset link.' });
    } finally {
      setResetBusyId(null);
    }
  }

  return (
    <>
      {resetLink ? (
        <div className="mb-4 rounded-xl border border-saffron-400/40 bg-saffron-50/40 px-4 py-3 text-xs text-ink-900" role="region" aria-label="Generated password reset link">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-saffron-300">Single-use reset link for {resetLink.email}</span>
              <span className="ml-2 text-ink-600">(expires {formatDateTime(resetLink.expiresAt)})</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => navigator.clipboard?.writeText(resetLink.url)}
              >
                Copy link
              </button>
              <button type="button" className="btn-ghost btn-sm" onClick={() => setResetLink(null)} aria-label="Dismiss reset link">
                <Icon name="x" className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="mt-2 break-all rounded-lg border border-paper-300 bg-surface px-3 py-2 font-mono text-[11px] text-ink-800 select-all">
            {resetLink.url}
          </div>
        </div>
      ) : null}
      {msg ? (
        <div className={`mb-4 rounded-xl border px-4 py-2.5 text-xs ${msg.ok ? 'border-moss-100 bg-moss-50 text-moss-600' : 'border-clay-100 bg-clay-50 text-clay-600'}`} role="status">
          {msg.text}
        </div>
      ) : null}

      {panel ? (
        <form onSubmit={submit} className="card mb-5 p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-ink-900">{panel.mode === 'new' ? 'Create a government user account' : `Edit account — ${editing?.name ?? ''}`}</h2>
              <p className="text-[11.5px] text-ink-600">Role determines permissions; the scope determines which villages the officer can see and act on.</p>
            </div>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setPanel(null)} aria-label="Close form">
              <Icon name="x" className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="label" htmlFor="u-name">Full name</label>
              <input id="u-name" className="input" value={form.name} onChange={(e) => set('name', e.target.value)} required minLength={2} maxLength={100} />
            </div>
            <div>
              <label className="label" htmlFor="u-email">Official email</label>
              <input id="u-email" type="email" className="input" value={form.email} onChange={(e) => set('email', e.target.value)} required disabled={panel.mode === 'edit'} placeholder="name@department.gov.in" />
              {panel.mode === 'edit' ? <p className="mt-1 text-[10.5px] text-ink-600">Email cannot be changed after creation.</p> : null}
            </div>
            <div>
              <label className="label" htmlFor="u-designation">Designation</label>
              <input id="u-designation" className="input" value={form.designation} onChange={(e) => set('designation', e.target.value)} maxLength={120} placeholder="e.g. Block Development Officer" />
            </div>
            <div>
              <label className="label" htmlFor="u-role">Role</label>
              <select id="u-role" className="input" value={form.role} onChange={(e) => set('role', e.target.value as Role)}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                ))}
              </select>
            </div>
            {form.role === 'district_officer' ? (
              <fieldset>
                <legend className="label">Additional districts <span className="text-ink-600">({form.districtIds.length} selected)</span></legend>
                <input className="input mb-2" value={districtSearch} onChange={(e) => setDistrictSearch(e.target.value)} placeholder="Find a district…" aria-label="Search assignable districts" />
                <div className="mb-2 flex gap-2">
                  <button type="button" className="btn-secondary btn-sm" onClick={() => setForm((f) => ({ ...f, districtIds: hierarchy.districts.filter((d) => String(d.id) !== f.districtId).map((d) => d.id) }))}>Select all</button>
                  <button type="button" className="btn-ghost btn-sm" onClick={() => set('districtIds', [])}>Clear additional</button>
                </div>
                <div className="max-h-44 overflow-y-auto rounded-lg border border-paper-300 p-2">
                  {hierarchy.districts.filter((d) => String(d.id) !== form.districtId && d.name.toLowerCase().includes(districtSearch.trim().toLowerCase())).map((d) => (
                    <label key={d.id} className="flex items-center gap-2 py-0.5 text-sm text-ink-800">
                      <input
                        type="checkbox"
                        checked={form.districtIds.includes(d.id)}
                        onChange={(e) => setForm((f) => (f ? { ...f, districtIds: e.target.checked ? [...f.districtIds, d.id] : f.districtIds.filter((x) => x !== d.id) } : f))}
                      />
                      {d.name}
                    </label>
                  ))}
                  {hierarchy.districts.filter((d) => String(d.id) !== form.districtId && d.name.toLowerCase().includes(districtSearch.trim().toLowerCase())).length === 0 ? <p className="px-2 py-3 text-xs text-ink-600">No districts found.</p> : null}
                </div>
              </fieldset>
            ) : null}
            {form.role === 'district_officer' ? (
              <div>
                <label className="label" htmlFor="u-district">District</label>
                <select id="u-district" className="input" value={form.districtId} onChange={(e) => set('districtId', e.target.value)} required>
                  {hierarchy.districts.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
            ) : null}
            {form.role === 'block_officer' ? (
              <div>
                <label className="label" htmlFor="u-block">Block</label>
                <select id="u-block" className="input" value={form.blockId} onChange={(e) => set('blockId', e.target.value)} required>
                  {hierarchy.blocks.map((b) => (
                    <option key={b.id} value={b.id}>{b.name} — {b.districtName}</option>
                  ))}
                </select>
              </div>
            ) : null}
            {form.role === 'panchayat_officer' ? (
              <div>
                <label className="label" htmlFor="u-panchayat">Panchayat</label>
                <select id="u-panchayat" className="input" value={form.panchayatId} onChange={(e) => set('panchayatId', e.target.value)} required>
                  {hierarchy.panchayats.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} — {p.blockName} Block, {p.districtName}</option>
                  ))}
                </select>
              </div>
            ) : null}
            <div>
              <label className="label" htmlFor="u-pass">{panel.mode === 'new' ? 'Password' : 'Reset password (optional)'}</label>
              <input id="u-pass" type="password" className="input" value={form.password} onChange={(e) => set('password', e.target.value)} required={panel.mode === 'new'} minLength={8} autoComplete="new-password" placeholder="At least 8 characters with a letter and a number" />
            </div>
            {panel.mode === 'edit' ? (
              <div className="flex items-end">
                <label className="flex items-center gap-2 text-xs font-medium text-ink-800">
                  <input type="checkbox" checked={form.isActive} onChange={(e) => set('isActive', e.target.checked)} className="h-4 w-4 rounded border-paper-300 text-teal-600" />
                  Account is active (inactive accounts are signed out immediately)
                </label>
              </div>
            ) : null}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? 'Saving…' : panel.mode === 'new' ? 'Create account' : 'Save changes'}
            </button>
            <button type="button" className="btn-ghost" onClick={() => setPanel(null)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[{ label: 'Total accounts', value: users.length, detail: 'Registered platform users' }, { label: 'Active accounts', value: activeCount, detail: `${users.length - activeCount} inactive accounts` }, { label: 'Districts assigned', value: assignedDistrictCount, detail: `${districtOfficerCount} district officers` }].map((item) => (
          <div key={item.label} className="card p-4">
            <div className="eyebrow">{item.label}</div>
            <div className="mt-1 font-display text-2xl font-semibold text-ink-950">{item.value}</div>
            <div className="mt-1 text-[11px] text-ink-600">{item.detail}</div>
          </div>
        ))}
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-paper-200 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-ink-900">Government user accounts ({filteredUsers.length} of {users.length})</h2>
            <p className="text-[11.5px] text-ink-600">Passwords are stored as scrypt hashes. Sessions expire after 12 hours. Every account change is audited.</p>
          </div>
          <button type="button" className="btn-primary btn-sm" onClick={openNew}>
            <Icon name="plus" className="h-3.5 w-3.5" /> Add user
          </button>
        </div>
        <div className="grid gap-2 border-b border-paper-200 p-4 md:grid-cols-[minmax(200px,1fr)_170px_180px_130px]">
          <input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email, designation or district…" aria-label="Search users" />
          <select className="input" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as 'all' | Role)} aria-label="Filter by role">
            <option value="all">All roles</option>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
          <select className="input" value={districtFilter} onChange={(e) => setDistrictFilter(e.target.value)} aria-label="Filter by assigned district">
            <option value="all">All districts</option>
            {hierarchy.districts.map((d) => <option key={d.id} value={String(d.id)}>{d.name}</option>)}
          </select>
          <select className="input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')} aria-label="Filter by status">
            <option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
          </select>
        </div>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Officer</th>
                <th>Role</th>
                <th>Jurisdiction</th>
                <th>Status</th>
                <th>Last sign-in</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((u) => (
                <tr key={u.id} className={u.isActive ? undefined : 'opacity-60'}>
                  <td>
                    <div className="font-medium text-ink-900">
                      {u.name}
                      {u.id === currentUserId ? <span className="badge-teal ml-2">you</span> : null}
                    </div>
                    <div className="text-[11px] text-ink-600">{u.email}</div>
                    {u.designation ? <div className="text-[10.5px] text-ink-600">{u.designation}</div> : null}
                  </td>
                  <td>
                    <span className={u.role === 'super_admin' ? 'badge-clay' : u.role === 'district_officer' ? 'badge-saffron' : u.role === 'block_officer' ? 'badge-teal' : 'badge-ink'}>{ROLE_LABELS[u.role]}</span>
                  </td>
                  <td className="text-[12px] text-ink-700">
                    {u.role === 'district_officer' ? (
                      <div className="flex flex-wrap gap-1">
                        {u.districtName ? (
                          <span className="badge-saffron" title="Primary district">{u.districtName} · Primary</span>
                        ) : (
                          <span className="text-ink-600">Primary not set</span>
                        )}
                        {u.districtIds
                          .filter((id) => id !== u.districtId)
                          .map((id) => (
                            <span key={id} className="badge-teal" title="Additional assigned district">
                              +{districtNameById.get(id) ?? `District #${id}`}
                            </span>
                          ))}
                      </div>
                    ) : (
                      scopeText(u)
                    )}
                  </td>
                  <td>
                    <span className={u.isActive ? 'badge-moss' : 'badge-clay'}>{u.isActive ? 'Active' : 'Inactive'}</span>
                  </td>
                  <td className="num whitespace-nowrap text-[11px] text-ink-600">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'}</td>
                  <td className="text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {u.isActive ? (
                        <button
                          type="button"
                          className="btn-ghost btn-sm"
                          disabled={resetBusyId === u.id}
                          onClick={() => generateResetLink(u)}
                          title="Generate a single-use 30-minute password reset link"
                        >
                          <Icon name="lock" className="h-3.5 w-3.5" /> {resetBusyId === u.id ? 'Issuing…' : 'Reset link'}
                        </button>
                      ) : null}
                      <button type="button" className="btn-secondary btn-sm" onClick={() => openEdit(u)}>
                        <Icon name="edit" className="h-3.5 w-3.5" /> Edit
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredUsers.length === 0 ? <tr><td colSpan={6} className="py-10 text-center text-xs text-ink-600">No accounts match these filters.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
