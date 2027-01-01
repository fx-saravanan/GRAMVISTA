import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { permissionsFor } from '@/lib/auth/permissions';
import { allowedDistrictIds } from '@/lib/auth/scope';
import { query } from '@/lib/db/client';
import { ROLE_LABELS } from '@/lib/constants';
import { DISTRICT_MASTER_BY_CODE } from '@/lib/geo-master';
import { PageHeader, SectionTitle } from '@/components/ui';
import { SessionList } from '@/components/SessionList';
import { formatDateTime } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'My Profile' };

export default async function ProfilePage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const perms = permissionsFor(user.role);
  const allowed = await allowedDistrictIds(user);
  const assignedDistricts =
    allowed === null
      ? await query<{ id: number; name: string; code: string }>(`SELECT id, name, code FROM districts ORDER BY name`)
      : allowed.length
        ? await query<{ id: number; name: string; code: string }>(`SELECT id, name, code FROM districts WHERE id = ANY($1::int[]) ORDER BY name`, [allowed])
        : [];

  const recentAudit = await query<{ id: number; action: string; summary: string | null; created_at: string }>(
    `SELECT id, action, summary, created_at::text FROM audit_logs WHERE user_id = $1 ORDER BY created_at DESC LIMIT 12`,
    [user.id],
  );

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Account & Jurisdiction"
        title={user.name}
        description={`${ROLE_LABELS[user.role]} · ${user.email}`}
        actions={<Link href="/dashboard" className="btn-secondary">← Back to dashboard</Link>}
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="card p-5 space-y-3">
          <SectionTitle icon="users" title="Account details" sub="Verified session identity" />
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between gap-2"><dt className="text-ink-600">Role</dt><dd className="font-semibold text-ink-900">{ROLE_LABELS[user.role]}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-600">Email</dt><dd className="num text-ink-900">{user.email}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-600">Designation</dt><dd className="text-ink-900">{user.designation ?? '—'}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-600">Primary block</dt><dd className="text-ink-900">{user.blockName ?? 'All blocks in scope'}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-600">Primary panchayat</dt><dd className="text-ink-900">{user.panchayatName ?? 'All panchayats in scope'}</dd></div>
          </dl>
        </div>

        <div className="card p-5 lg:col-span-2">
          <SectionTitle
            icon="map"
            title={allowed === null ? 'Jurisdiction: All 38 Tamil Nadu districts' : `Assigned districts (${assignedDistricts.length})`}
            sub="Enforced server-side on every API call and page loader"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            {assignedDistricts.map((d) => (
              <Link
                key={d.id}
                href={`/districts/${d.id}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-paper-300 bg-paper-50 px-3 py-1 text-xs text-ink-800 transition hover:border-saffron-400/50 hover:text-saffron-300"
              >
                <span className="font-medium">{d.name}</span>
                {DISTRICT_MASTER_BY_CODE[d.code]?.nameTa ? <span className="text-[10.5px] text-ink-600">{DISTRICT_MASTER_BY_CODE[d.code].nameTa}</span> : null}
                <span className="num text-[10px] text-ink-600">({d.code})</span>
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card p-5">
          <SectionTitle icon="shield" title="Active permissions" sub="Server-enforced RBAC matrix" />
          <div className="mt-3 flex flex-wrap gap-1.5">
            {perms.map((p) => (
              <span key={p} className="badge-teal num">{p}</span>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <SectionTitle icon="lock" title="Recent account activity" sub="Latest audit entries recorded for your account" />
          {recentAudit.length === 0 ? (
            <p className="mt-3 text-xs text-ink-600">No recorded activity yet.</p>
          ) : (
            <ul className="mt-3 space-y-2.5 text-xs">
              {recentAudit.map((a) => (
                <li key={a.id} className="border-b border-paper-200/70 pb-2 last:border-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="num font-medium text-saffron-300">{a.action}</span>
                    <span className="num text-[10.5px] text-ink-600">{formatDateTime(a.created_at)}</span>
                  </div>
                  {a.summary ? <div className="mt-0.5 text-ink-700">{a.summary}</div> : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="card p-5">
        <SectionTitle icon="lock" title="Active sessions & device security" sub="Inspect and revoke signed-in sessions across devices" />
        <div className="mt-3">
          <SessionList />
        </div>
      </div>
    </div>
  );
}
