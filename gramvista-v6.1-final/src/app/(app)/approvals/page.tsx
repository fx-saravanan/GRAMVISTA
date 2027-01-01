import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/permissions';
import { listApprovalQueue, listRecentApprovals } from '@/lib/queries/proposals';
import { resolveGeoFilter } from '@/lib/geo-scope';
import { PageHeader, SectionTitle, StatCard } from '@/components/ui';
import { RecommendationsBoard } from '@/components/RecommendationsBoard';
import { Icon } from '@/components/Icon';
import { DECISION_LABELS, ROLE_LABELS, type Role } from '@/lib/constants';
import { formatDate, formatInr } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Approvals' };

export default async function ApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<{ gdistrict?: string; gblock?: string; gpanchayat?: string; gvillage?: string; ghab?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const geo = await resolveGeoFilter(user, await searchParams);
  const queue = await listApprovalQueue(user, geo);
  const decisions = await listRecentApprovals(user, 300, undefined, geo);
  const geoQuery = geo.districtId != null ? `&gdistrict=${geo.districtId}` : '';

  const submitted = queue.filter((p) => p.status === 'submitted').length;
  const underReview = queue.filter((p) => p.status === 'under_review').length;
  const revision = queue.filter((p) => p.status === 'revision_requested').length;
  const approved = queue.filter((p) => p.status === 'approved');
  const rejected = queue.filter((p) => p.status === 'rejected').length;
  const approvedValue = approved.reduce((s, p) => s + p.estimatedCostInr, 0);

  return (
    <>
      <PageHeader
        eyebrow="Officer review & approval"
        title="Approval management"
        description="Review proposals submitted by field officers, record your decision with a written reason, and keep a full audit trail. Approve, reject or request revision — human officers keep final authority and an officer cannot decide a proposal they generated."
        actions={
          <>
            <a href={`/api/reports?type=approvals&format=xlsx${geoQuery}`} className="btn-secondary">
              <Icon name="download" className="h-4 w-4" /> Register (Excel)
            </a>
            <a href={`/api/reports?type=approvals&format=csv${geoQuery}`} className="btn-primary">
              <Icon name="download" className="h-4 w-4" /> Register (CSV)
            </a>
          </>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Awaiting review" value={submitted} sub="Submitted, not yet taken up" icon="shield" accent="teal" />
        <StatCard label="Under review" value={underReview} sub="Taken up by an officer" icon="clipboard" accent="teal" />
        <StatCard label="Revision requested" value={revision} sub="Waiting for the proposer" icon="edit" accent="saffron" />
        <StatCard label="Approved" value={approved.length} sub={`${formatInr(approvedValue)} indicative value`} icon="check" accent="moss" />
        <StatCard label="Rejected" value={rejected} sub="With recorded reasons" icon="x" accent="clay" />
      </div>

      <div className="card mb-5 p-5">
        <SectionTitle icon="info" title="How the workflow works" sub="Assessment → Gap identification → Priority calculation → Recommendation → Officer review → Decision → Report" />
        <div className="grid gap-3 text-[11.5px] leading-relaxed text-ink-600 md:grid-cols-3">
          <div className="rounded-xl bg-paper-50 p-3">
            <div className="font-semibold text-ink-800">1. Submit</div>
            Any officer in whose jurisdiction the village lies can submit a proposed recommendation for review. Proposals are generated from verified gaps and can be refreshed until they enter review.
          </div>
          <div className="rounded-xl bg-paper-50 p-3">
            <div className="font-semibold text-ink-800">2. Review & decide</div>
            A District Officer, Block Development Officer or Super Administrator takes up the proposal. Reject and Request revision need a written comment. The officer who generated a proposal cannot decide it.
          </div>
          <div className="rounded-xl bg-paper-50 p-3">
            <div className="font-semibold text-ink-800">3. Record</div>
            Every action is stored with officer identity, role, comment and timestamp, written to the audit log and included in the district, village and approval reports.
          </div>
        </div>
      </div>

      <RecommendationsBoard
        proposals={queue}
        approvals={decisions}
        canGenerate={can(user.role, 'recommendations.generate')}
        canSubmit={can(user.role, 'recommendations.submit')}
        canDecide={can(user.role, 'approvals.decide')}
        currentUserId={user.id}
        role={user.role}
      />

      <div className="card mt-5 overflow-hidden">
        <div className="border-b border-paper-200 px-5 py-3.5">
          <SectionTitle icon="file" title="Decision register" sub={`${decisions.length} recorded actions (newest first)`} />
        </div>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Date</th>
                <th>Proposal</th>
                <th>Decision</th>
                <th>Officer</th>
                <th>Comment</th>
              </tr>
            </thead>
            <tbody>
              {decisions.map((d) => (
                <tr key={d.id}>
                  <td className="num whitespace-nowrap text-[11.5px] text-ink-600">{formatDate(d.decidedAt)}</td>
                  <td className="max-w-[320px]">
                    <div className="num text-[10.5px] text-ink-600">{d.proposalCode}</div>
                    <div className="text-[12px] font-medium text-ink-900">{d.proposalTitle}</div>
                  </td>
                  <td>
                    <span className={d.toStatus === 'approved' ? 'badge-moss' : d.toStatus === 'rejected' ? 'badge-clay' : d.toStatus === 'revision_requested' ? 'badge-saffron' : 'badge-teal'}>
                      {DECISION_LABELS[d.decision] ?? d.decision}
                    </span>
                  </td>
                  <td className="text-[11.5px]">
                    {d.officerName}
                    <div className="text-[10.5px] text-ink-600">{ROLE_LABELS[d.officerRole as Role] ?? d.officerRole}</div>
                  </td>
                  <td className="max-w-[360px] text-[11.5px] leading-snug text-ink-600">{d.comment ?? '—'}</td>
                </tr>
              ))}
              {decisions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-xs text-ink-600">
                    No decisions have been recorded yet.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
