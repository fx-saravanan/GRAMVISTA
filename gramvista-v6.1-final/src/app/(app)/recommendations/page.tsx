import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/permissions';
import { listProposals, listRecentApprovals } from '@/lib/queries/proposals';
import { resolveGeoFilter } from '@/lib/geo-scope';
import { PageHeader } from '@/components/ui';
import { RecommendationsBoard } from '@/components/RecommendationsBoard';
import { GenerateRecsButton } from '@/components/GenerateRecsButton';
import { Icon } from '@/components/Icon';
import { formatInr } from '@/lib/format';
import { num } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Development recommendations' };

export default async function RecommendationsPage({
  searchParams,
}: {
  searchParams: Promise<{ focus?: string; village?: string; gdistrict?: string; gblock?: string; gpanchayat?: string; gvillage?: string; ghab?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const sp = await searchParams;
  const focusId = sp.focus && /^\d+$/.test(sp.focus) ? Number(sp.focus) : undefined;
  const villageId = sp.village && /^\d+$/.test(sp.village) ? Number(sp.village) : undefined;
  const geo = await resolveGeoFilter(user, sp);
  const geoQuery = geo.districtId != null ? `&gdistrict=${geo.districtId}` : '';

  const proposals = await listProposals(user, { geo });
  const approvals = await listRecentApprovals(user, 300, undefined, geo);
  const totalValue = proposals.reduce((s, p) => s + p.estimatedCostInr, 0);
  const approvedValue = proposals.filter((p) => p.status === 'approved').reduce((s, p) => s + p.estimatedCostInr, 0);
  const pending = proposals.filter((p) => p.status === 'submitted' || p.status === 'under_review').length;

  return (
    <>
      <PageHeader
        eyebrow="Development recommendation engine"
        title="Development recommendations"
        description="Every recommendation comes from a verified gap: the problem, its evidence, the proposed work, expected beneficiaries, indicative cost, priority score and expected impact. Officers review and decide each proposal; nothing is approved automatically."
        actions={
          <>
            {can(user.role, 'recommendations.generate') ? <GenerateRecsButton label="Generate for all villages" className="btn-accent" /> : null}
            <a href={`/api/reports?type=proposals&format=xlsx${villageId ? `&villageId=${villageId}` : ''}${geoQuery}`} className="btn-secondary">
              <Icon name="download" className="h-4 w-4" /> Register (Excel)
            </a>
            <a href={`/api/reports?type=proposals&format=csv${villageId ? `&villageId=${villageId}` : ''}${geoQuery}`} className="btn-primary">
              <Icon name="download" className="h-4 w-4" /> Register (CSV)
            </a>
          </>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="card p-4">
          <div className="eyebrow">Proposals</div>
          <div className="kpi-value mt-1.5">{proposals.length}</div>
          <div className="text-[11.5px] text-ink-600">{num(pending)} awaiting review</div>
        </div>
        <div className="card p-4">
          <div className="eyebrow">Total indicative cost</div>
          <div className="kpi-value mt-1.5">{formatInr(totalValue)}</div>
          <div className="text-[11.5px] text-ink-600">Estimates only — not sanctioned</div>
        </div>
        <div className="card p-4">
          <div className="eyebrow">Approved value</div>
          <div className="kpi-value mt-1.5 text-moss-600">{formatInr(approvedValue)}</div>
          <div className="text-[11.5px] text-ink-600">{proposals.filter((p) => p.status === 'approved').length} works approved by officers</div>
        </div>
        <div className="card p-4">
          <div className="eyebrow">Deferred by budget?</div>
          <div className="kpi-value mt-1.5">—</div>
          <div className="text-[11.5px] text-ink-600">
            Check the <a className="link" href="/budget">budget scenarios</a> to see what fits the envelope.
          </div>
        </div>
      </div>

      <RecommendationsBoard
        proposals={proposals}
        approvals={approvals}
        focusId={focusId}
        villageFilter={villageId}
        canGenerate={can(user.role, 'recommendations.generate')}
        canSubmit={can(user.role, 'recommendations.submit')}
        canDecide={can(user.role, 'approvals.decide')}
        currentUserId={user.id}
        role={user.role}
      />
    </>
  );
}
