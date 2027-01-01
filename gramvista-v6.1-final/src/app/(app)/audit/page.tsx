import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/permissions';
import { query } from '@/lib/db/client';
import { num, formatDateTime } from '@/lib/format';
import { ROLE_LABELS, type Role } from '@/lib/constants';
import { PageHeader, SectionTitle } from '@/components/ui';
import { Icon } from '@/components/Icon';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Audit logs' };

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  if (!can(user.role, 'audit.view')) {
    return (
      <>
        <PageHeader eyebrow="Settings · Audit trail" title="Audit logs" />
        <div className="card p-5 text-xs leading-relaxed text-ink-600">
          <span className="font-semibold text-ink-900">Not available for your role.</span> Audit logs are visible to District Officers and Super Administrators. Every action you
          take is still recorded in the audit trail.
        </div>
      </>
    );
  }

  const sp = await searchParams;
  const q = (sp.q ?? '').trim().slice(0, 80);
  const params: unknown[] = [];
  let where = 'TRUE';
  if (q) {
    params.push(`%${q}%`);
    where = `(action ILIKE $${params.length} OR summary ILIKE $${params.length} OR user_name ILIKE $${params.length} OR entity_type ILIKE $${params.length})`;
  }
  params.push(150);
  const rows = await query<Record<string, unknown>>(
    `SELECT id, user_name, user_role, action, entity_type, entity_id, summary, details, created_at
       FROM audit_logs WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT $${params.length}`,
    params,
  );
  const countRows = await query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM audit_logs`);
  const total = num(countRows[0]?.c);

  return (
    <>
      <PageHeader
        eyebrow="Settings · Audit trail"
        title="Audit logs"
        description="Every sign-in, assessment change, score recomputation, recommendation, approval decision, budget scenario, AI setting change and data import is recorded here with the officer, role, time and details."
        actions={
          <a href="/api/reports?type=approvals&format=xlsx" className="btn-secondary">
            <Icon name="download" className="h-4 w-4" /> Approval decisions (Excel)
          </a>
        }
      />

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-paper-200 px-5 py-3.5">
          <SectionTitle icon="lock" title={`Latest ${rows.length} of ${total} recorded events`} sub="Newest first" />
          <form method="get" className="flex items-center gap-2">
            <div className="relative">
              <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-600" />
              <input name="q" defaultValue={q} placeholder="Filter action, officer, summary…" className="input w-[240px] py-1.5 pl-8 text-xs" aria-label="Filter audit logs" />
            </div>
            <button type="submit" className="btn-secondary btn-sm">
              Filter
            </button>
            {q ? (
              <a href="/audit" className="btn-ghost btn-sm">
                Clear
              </a>
            ) : null}
          </form>
        </div>
        {rows.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-ink-600">No audit events match this filter.</div>
        ) : (
          <div className="table-wrap">
            <table className="tbl text-xs">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Officer</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Summary</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={num(r.id)}>
                    <td className="num whitespace-nowrap text-[11.5px] text-ink-600">{formatDateTime(r.created_at)}</td>
                    <td>
                      <div className="font-medium text-ink-900">{String(r.user_name ?? 'System')}</div>
                      <div className="text-[10.5px] text-ink-600">{ROLE_LABELS[r.user_role as Role] ?? String(r.user_role ?? 'system')}</div>
                    </td>
                    <td>
                      <span className="badge-ink num">{String(r.action)}</span>
                    </td>
                    <td className="text-[11.5px] text-ink-600">
                      {String(r.entity_type ?? '—')}
                      {r.entity_id ? <span className="num"> #{String(r.entity_id)}</span> : null}
                    </td>
                    <td className="max-w-[560px] text-[11.5px] leading-snug text-ink-700">{String(r.summary ?? '')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
