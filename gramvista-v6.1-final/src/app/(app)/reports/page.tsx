import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { listVillages } from '@/lib/queries/villages';
import { listScenarios } from '@/lib/services/budget';
import { resolveGeoFilter } from '@/lib/geo-scope';
import { getDistrictCoverage } from '@/lib/queries/districts';
import { PageHeader } from '@/components/ui';
import { ReportCenter } from '@/components/ReportCenter';
import { num } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reports' };

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ gdistrict?: string; gblock?: string; gpanchayat?: string; gvillage?: string; ghab?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const sp = await searchParams;
  const geo = await resolveGeoFilter(user, sp);
  const district = geo.districtId != null ? await getDistrictCoverage(user, geo.districtId) : null;
  const villages = await listVillages(user, geo);
  const scenarios = await listScenarios(geo.districtId ?? (user.role === 'super_admin' ? null : user.districtId));
  const geoQuery = geo.districtId != null ? `&gdistrict=${geo.districtId}` : '';

  return (
    <>
      <PageHeader
        eyebrow="Reporting & monitoring"
        title="Reports"
        description={`Generate PDF, Excel and CSV reports from the live database: village assessments, infrastructure gaps, priority rankings, development recommendations, budget scenarios and approval records. Reports follow the geographic context: ${district ? `${district.name} District` : 'your jurisdiction'}. Every download is audited.`}
      />
      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        <a href={`/api/reports?type=district&format=pdf${geoQuery}`} className="btn-secondary btn-sm">District report (PDF)</a>
        <a href={`/api/reports?type=district&format=xlsx${geoQuery}`} className="btn-secondary btn-sm">District report (Excel)</a>
        <a href={`/api/reports?type=proposals&format=csv${geoQuery}`} className="btn-secondary btn-sm">Gap & recommendations (CSV)</a>
        <a href={`/api/reports?type=approvals&format=xlsx${geoQuery}`} className="btn-secondary btn-sm">Approvals register (Excel)</a>
      </div>
      <ReportCenter
        villages={villages.map((v) => ({ id: v.id, label: `${v.name} (${v.code}) — ${v.block}` }))}
        scenarios={scenarios.map((s) => ({ id: s.id, label: `${s.code} · ${s.name} · envelope ₹${(num(s.total_budget_inr) / 100000).toFixed(0)} lakh` }))}
      />
    </>
  );
}
