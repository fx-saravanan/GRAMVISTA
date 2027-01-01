import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { resolveGeoFilter } from '@/lib/geo-scope';
import { allowedDistrictIds } from '@/lib/auth/scope';
import { query } from '@/lib/db/client';
import {
  computeProjectDelayRisks,
  computeVillageRisks,
  type RiskLevel,
  type RiskVillageInput,
} from '@/lib/engines/risk-engine';
import { PageHeader, StatCard, SectionTitle } from '@/components/ui';
import { num } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Predictive Risk Radar' };

const LEVEL_BADGE: Record<RiskLevel, string> = {
  critical: 'badge-clay',
  high: 'badge-saffron',
  moderate: 'badge-teal',
  low: 'badge-moss',
  insufficient_data: 'badge-ink',
};

const LEVEL_LABEL: Record<RiskLevel, string> = {
  critical: 'Critical',
  high: 'High',
  moderate: 'Moderate',
  low: 'Low',
  insufficient_data: 'Insufficient data',
};

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toISOString().slice(0, 10);
}

export default async function RiskPage({
  searchParams,
}: {
  searchParams: Promise<{ gdistrict?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const sp = await searchParams;
  const filter = await resolveGeoFilter(user, sp);

  const allowed = await allowedDistrictIds(user);
  const params: unknown[] = [];
  let where = 'TRUE';
  if (filter.districtId != null) {
    params.push(filter.districtId);
    where = 'd.id = $1';
  } else if (allowed !== null) {
    if (allowed.length === 0) where = 'FALSE';
    else {
      params.push(allowed);
      where = 'd.id = ANY($1::int[])';
    }
  }

  const [vRows, gRows, pRows] = await Promise.all([
    query<{
      id: number; code: string; name: string; district_id: number; district_name: string; block_name: string;
      population: number; sc_st_population: number; literacy_rate: string;
    }>(
      `SELECT v.id, v.code, v.name, d.id AS district_id, d.name AS district_name, b.name AS block_name,
              v.population, v.sc_st_population, v.literacy_rate
         FROM villages v
         JOIN panchayats p ON p.id = v.panchayat_id
         JOIN blocks b ON b.id = p.block_id
         JOIN districts d ON d.id = b.district_id
        WHERE ${where}`,
      params,
    ),
    query<{
      id: number; assessment_id: number; village_id: number; category_code: string; gap_type: string; severity: number;
      condition_score: number | null; coverage_pct: string | null; is_data_gap: boolean;
      evidence: string; updated_at: string;
    }>(
      `SELECT g.id, g.assessment_id, g.village_id, c.code AS category_code, g.gap_type, g.severity,
              g.condition_score, g.coverage_pct, g.is_data_gap, g.evidence, g.updated_at::text
         FROM infrastructure_gaps g
         JOIN infrastructure_categories c ON c.id = g.category_id
         JOIN villages v ON v.id = g.village_id
         JOIN panchayats p ON p.id = v.panchayat_id
         JOIN blocks b ON b.id = p.block_id
         JOIN districts d ON d.id = b.district_id
        WHERE g.status = 'open' AND ${where}`,
      params,
    ),
    query<{
      id: number; code: string; name: string; district_name: string; village_name: string | null;
      status: string; progress_pct: number; approved_amount_inr: string; spent_amount_inr: string;
      start_date: string | null; expected_completion: string | null; updated_at: string;
    }>(
      `SELECT pr.id, pr.code, pr.name, d.name AS district_name, v.name AS village_name,
              pr.status, pr.progress_pct, pr.approved_amount_inr, pr.spent_amount_inr,
              pr.start_date::text, pr.expected_completion::text, pr.updated_at::text
         FROM development_projects pr
         JOIN districts d ON d.id = pr.district_id
         LEFT JOIN villages v ON v.id = pr.village_id
        WHERE ${where}`,
      params,
    ),
  ]);

  const gapsByVillage = new Map<number, RiskVillageInput['gaps']>();
  for (const g of gRows) {
    const list = gapsByVillage.get(g.village_id) ?? [];
    list.push({
      categoryCode: g.category_code,
      gapType: g.gap_type,
      severity: num(g.severity),
      conditionScore: g.condition_score === null ? null : num(g.condition_score),
      coveragePct: g.coverage_pct === null ? null : num(g.coverage_pct),
      isDataGap: Boolean(g.is_data_gap),
      evidence: g.evidence,
      sourceRef: `Gap #${g.id} (Assessment #${g.assessment_id})`,
      lastAssessedAt: g.updated_at,
    });
    gapsByVillage.set(g.village_id, list);
  }

  const villageRisks = computeVillageRisks(
    vRows.map((v) => ({
      villageId: v.id,
      villageCode: v.code,
      villageName: v.name,
      districtId: v.district_id,
      districtName: v.district_name,
      blockName: v.block_name,
      population: num(v.population),
      scStSharePct: v.population > 0 ? (num(v.sc_st_population) / num(v.population)) * 100 : 0,
      literacyRate: num(v.literacy_rate),
      gaps: gapsByVillage.get(v.id) ?? [],
    })),
  );

  const projectRisks = computeProjectDelayRisks(
    pRows.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      districtName: p.district_name,
      villageName: p.village_name,
      status: p.status,
      progressPct: num(p.progress_pct),
      approvedAmountInr: num(p.approved_amount_inr),
      spentAmountInr: num(p.spent_amount_inr),
      startDate: p.start_date,
      expectedCompletion: p.expected_completion,
      lastUpdatedAt: p.updated_at,
    })),
  );

  const criticalCount = villageRisks.filter((r) => r.level === 'critical').length;
  const highCount = villageRisks.filter((r) => r.level === 'high').length;
  const unknownCount = villageRisks.filter((r) => r.level === 'insufficient_data').length;
  const delayedProjects = projectRisks.filter((p) => p.level === 'critical' || p.level === 'high').length;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="V6 Preventive Analytics · Rule-Based Indicators"
        title="Predictive infrastructure risk radar"
        description="Deterministic, explainable risk indicators for water shortages, road deterioration, drainage deficiencies, maintenance backlogs, and project delays."
        actions={<Link href="/priority" className="btn-secondary">Priority engine →</Link>}
      />

      <div className="notice">
        <span>
          <span className="font-semibold text-ink-900">Analytical transparency:</span> Because multi-year historical sensor time-series are not yet loaded, these are{' '}
          <span className="font-semibold text-saffron-300">reproducible rule-based risk indicators</span> — not ML-trained forecasts. Missing assessments are shown as{' '}
          <span className="badge-ink">Insufficient data</span> rather than treated as zero risk.
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Critical risks" value={String(criticalCount)} sub="Score ≥ 75 · immediate attention" icon="alert" accent="clay" />
        <StatCard label="High risks" value={String(highCount)} sub="Score 55–74 · preventive plan" icon="target" accent="saffron" />
        <StatCard label="Insufficient data" value={String(unknownCount)} sub="Categories awaiting field survey" icon="info" accent="ink" />
        <StatCard label="Projects at delay risk" value={String(delayedProjects)} sub={`of ${projectRisks.length} active projects`} icon="check" accent="teal" />
      </div>

      <div className="card overflow-hidden">
        <div className="border-b border-paper-200 px-5 py-3.5">
          <SectionTitle icon="alert" title="Project schedule & spend delay risk" sub="Compares elapsed timeline, physical progress, and expenditure pace" />
        </div>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Project</th>
                <th className="text-right">Risk score</th>
                <th>Level</th>
                <th>Confidence</th>
                <th>Contributing factors &amp; evidence</th>
                <th>Preventive action</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {projectRisks.length === 0 ? (
                <tr><td colSpan={7} className="py-6 text-center text-xs text-ink-600">No active projects in the selected scope.</td></tr>
              ) : (
                projectRisks.map((p) => (
                  <tr key={p.projectId}>
                    <td>
                      <div className="font-medium text-ink-900">{p.name}</div>
                      <div className="text-[11px] text-ink-600"><span className="num">{p.code}</span> · {p.districtName}{p.villageName ? `, ${p.villageName}` : ''}</div>
                    </td>
                    <td className="num text-right font-semibold">{p.score}</td>
                    <td><span className={LEVEL_BADGE[p.level]}>{LEVEL_LABEL[p.level]}</span></td>
                    <td className="text-[11px] uppercase tracking-wider text-ink-600">{p.confidence}</td>
                    <td className="text-xs text-ink-700">
                      <div>{p.factors.join('; ')}</div>
                      <div className="mt-0.5 text-[11px] text-ink-500">Evidence: {p.evidence.join(' · ')}</div>
                    </td>
                    <td className="text-xs text-ink-600">{p.recommendedAction}</td>
                    <td className="num whitespace-nowrap text-[11px] text-ink-600">{fmtDate(p.lastUpdatedAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="border-b border-paper-200 px-5 py-3.5">
          <SectionTitle icon="chart" title="Village infrastructure risk indicators" sub="Top risk signals ranked across water, roads, drainage, and maintenance backlog" />
        </div>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Village</th>
                <th>Risk category</th>
                <th className="text-right">Score</th>
                <th>Level</th>
                <th>Confidence</th>
                <th>Contributing factors &amp; evidence</th>
                <th>Recommended action</th>
                <th>Assessed</th>
              </tr>
            </thead>
            <tbody>
              {villageRisks.length === 0 ? (
                <tr><td colSpan={8} className="py-6 text-center text-xs text-ink-600">No village records in this scope.</td></tr>
              ) : (
                villageRisks.slice(0, 60).map((r, i) => (
                  <tr key={`${r.villageId}-${r.riskType}-${i}`}>
                    <td>
                      <Link href={`/villages/${r.villageId}`} className="font-medium text-ink-900 hover:text-saffron-300">{r.villageName}</Link>
                      <div className="text-[10.5px] text-ink-600">{r.villageCode} · {r.blockName}, {r.districtName}</div>
                    </td>
                    <td className="text-xs font-medium text-ink-800">{r.riskLabel}</td>
                    <td className="num text-right font-semibold">{r.score !== null ? r.score.toFixed(1) : '—'}</td>
                    <td><span className={LEVEL_BADGE[r.level]}>{LEVEL_LABEL[r.level]}</span></td>
                    <td className="text-[11px] uppercase tracking-wider text-ink-600">{r.confidence}</td>
                    <td className="text-xs text-ink-700">
                      <div>{r.factors.join(' · ')}</div>
                      <div className="mt-0.5 text-[11px] text-ink-500">Evidence: {r.evidence.join(' · ')}</div>
                    </td>
                    <td className="text-xs text-ink-600">{r.recommendedAction}</td>
                    <td className="num whitespace-nowrap text-[11px] text-ink-600">{fmtDate(r.lastAssessedAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
