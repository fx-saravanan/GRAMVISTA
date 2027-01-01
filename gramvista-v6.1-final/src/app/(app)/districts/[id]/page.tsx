import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { getDistrictCoverage } from '@/lib/queries/districts';
import { getDashboardData } from '@/lib/queries/proposals';
import { listProjects, PROJECT_STATUS_LABELS } from '@/lib/services/projects';
import { COVERAGE_STATUS_LABEL, COVERAGE_STATUS_NOTE, STATE_NAME } from '@/lib/geo-master';
import { LGD_SOURCE_NOTE } from '@/lib/lgd-reference';
import { PageHeader, StatCard, SectionTitle, BandBadge, EmptyState } from '@/components/ui';
import { BandStack, HBarList } from '@/components/charts';
import { Icon } from '@/components/Icon';
import { formatInr, formatInt, formatScore, formatDate } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'District Intelligence Profile' };

export default async function DistrictProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const { id } = await params;
  const districtId = Number(id);
  if (!Number.isInteger(districtId) || districtId <= 0) notFound();

  const district = await getDistrictCoverage(user, districtId);
  if (!district) notFound();

  const [dash, projects] = await Promise.all([
    getDashboardData(user, { districtId }),
    listProjects(user, { districtId }),
  ]);

  const lgd = district.lgdRef;
  const k = dash.kpis;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={`${STATE_NAME} · District Intelligence Profile · ${district.code}`}
        title={district.nameTa ? `${district.name} (${district.nameTa})` : district.name}
        description={`Headquarters: ${district.headquarters ?? '—'} · Coordinates: ${district.lat.toFixed(4)}, ${district.lng.toFixed(4)} · Status: ${COVERAGE_STATUS_LABEL[district.dataStatus]}`}
        actions={
          <>
            <Link href="/districts" className="btn-secondary">← All districts</Link>
            <Link href={`/dashboard?gdistrict=${district.id}`} className="btn-secondary">Open dashboard</Link>
            <a href={`/api/reports?type=district&format=pdf&gdistrict=${district.id}`} className="btn-primary">
              <Icon name="download" className="h-4 w-4" /> District PDF
            </a>
          </>
        }
      />

      {/* LGD Reference vs Operational DB banner */}
      <div className="card grid gap-4 p-5 md:grid-cols-4">
        <div>
          <div className="eyebrow">Operational DB blocks</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="kpi-value">{district.blocks}</span>
            <span className="text-xs text-ink-600">/ {lgd ? lgd.blocks : '—'} LGD ref</span>
          </div>
        </div>
        <div>
          <div className="eyebrow">Operational DB panchayats</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="kpi-value">{formatInt(district.panchayats)}</span>
            <span className="text-xs text-ink-600">/ {lgd ? formatInt(lgd.panchayats) : '—'} LGD ref</span>
          </div>
        </div>
        <div>
          <div className="eyebrow">Villages in operational DB</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="kpi-value">{formatInt(district.villages)}</span>
            <span className="text-xs text-ink-600">{lgd ? `${formatInt(lgd.revenueVillages)} rev. villages in LGD` : '—'}</span>
          </div>
        </div>
        <div>
          <div className="eyebrow">Habitations</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="kpi-value">{formatInt(district.habitations)}</span>
            <span className="text-xs text-ink-600">{district.habitations > 0 ? 'Loaded' : 'Awaiting official data'}</span>
          </div>
        </div>
        <div className="md:col-span-4 border-t border-paper-200 pt-3 text-[11px] leading-relaxed text-ink-600">
          <span className="font-semibold text-ink-800">{COVERAGE_STATUS_LABEL[district.dataStatus]}:</span> {COVERAGE_STATUS_NOTE[district.dataStatus]}{' '}
          <span>{LGD_SOURCE_NOTE}</span>
        </div>
      </div>

      {district.villages === 0 ? (
        <div className="card p-8 text-center">
          <EmptyState
            title={`No operational village assessments in ${district.name}`}
            text={`This district has ${lgd ? `${lgd.blocks} blocks, ${formatInt(lgd.panchayats)} panchayats, and ${formatInt(lgd.revenueVillages)} revenue villages` : 'reference records'} in the LGD snapshot. Browse the directory or import verified datasets in Data Management to enable scoring and project planning.`}
          />
          <div className="mt-4 flex justify-center gap-3">
            <Link href={`/directory?d=${encodeURIComponent(lgd?.lgdName ?? district.name)}`} className="btn-secondary btn-sm">Browse LGD directory</Link>
            <Link href={`/data?gdistrict=${district.id}`} className="btn-primary btn-sm">Import district data</Link>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Assessed villages" value={formatInt(k.assessedVillages)} sub={`${k.assessmentCoveragePct}% coverage`} icon="clipboard" accent="teal" />
            <StatCard label="Verified gaps" value={formatInt(k.verifiedGaps)} sub={`${k.dataGaps} unverified categories`} icon="alert" accent="clay" />
            <StatCard label="Critical villages" value={formatInt(k.criticalVillages)} sub={`Avg priority ${formatScore(k.avgScore)}`} icon="target" accent="saffron" />
            <StatCard label="Indicative budget" value={formatInr(k.estimatedBudgetInr)} sub={`${k.proposals} proposed works`} icon="wallet" accent="moss" />
          </div>

          <div className="grid gap-5 xl:grid-cols-3">
            <div className="card p-5 xl:col-span-2">
              <SectionTitle icon="layers" title="Infrastructure gap breakdown" sub="Verified gaps by sector in this district" />
              <HBarList
                items={dash.categoryGaps.slice(0, 12).map((c) => ({
                  label: c.name,
                  value: c.verified,
                  display: `${c.verified} villages`,
                  sub: `· ${formatInt(c.affected)} people`,
                  icon: c.icon,
                  color: c.maxScore >= 80 ? '#F87171' : c.maxScore >= 65 ? '#F5C451' : c.maxScore >= 50 ? '#2DD4BF' : '#4ADE80',
                }))}
                max={Math.max(1, k.villages)}
              />
            </div>
            <div className="card p-5">
              <SectionTitle icon="chart" title="Priority distribution" sub={`${k.villages} villages in operational DB`} />
              <BandStack counts={dash.bandCounts} total={k.villages} />
              <div className="mt-5 border-t border-paper-200 pt-4">
                <div className="eyebrow mb-2">Development projects</div>
                <div className="text-2xl font-mono font-semibold text-ink-950">{projects.summary.total}</div>
                <div className="mt-1 text-xs text-ink-600">
                  {projects.summary.inProgress} in progress · {projects.summary.completed} completed · Avg {projects.summary.avgProgressPct}%
                </div>
                <Link href={`/projects?gdistrict=${district.id}`} className="link mt-2 inline-block text-xs">
                  Manage district projects →
                </Link>
              </div>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-paper-200 px-5 py-3.5">
              <SectionTitle icon="target" title="Top priority villages" sub="Deterministic weighted score ranking" />
              <Link href={`/priority?gdistrict=${district.id}`} className="link text-xs">Full ranking →</Link>
            </div>
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr><th>#</th><th>Village</th><th>Score</th><th>Band</th><th className="text-right">Gaps</th><th className="text-right">Population</th></tr>
                </thead>
                <tbody>
                  {dash.topVillages.map((v) => (
                    <tr key={v.id}>
                      <td className="num text-ink-600">{v.rank ?? '—'}</td>
                      <td>
                        <Link href={`/villages/${v.id}`} className="font-medium text-ink-900 hover:text-saffron-300">{v.name}</Link>
                        <div className="text-[11px] text-ink-600">{v.code} · {v.panchayat}, {v.block}</div>
                      </td>
                      <td className="num font-medium">{v.score !== null ? formatScore(v.score) : '—'}</td>
                      <td><BandBadge band={v.band} /></td>
                      <td className="num text-right">{v.verifiedGaps}</td>
                      <td className="num text-right">{formatInt(v.population)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {projects.rows.length > 0 ? (
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between border-b border-paper-200 px-5 py-3.5">
                <SectionTitle icon="check" title="Active & tracked projects" sub="Latest project progress in this district" />
                <Link href={`/projects?gdistrict=${district.id}`} className="link text-xs">All projects →</Link>
              </div>
              <div className="table-wrap">
                <table className="tbl">
                  <thead>
                    <tr><th>Project</th><th>Status</th><th>Progress</th><th className="text-right">Approved</th><th>Expected</th></tr>
                  </thead>
                  <tbody>
                    {projects.rows.slice(0, 6).map((p) => (
                      <tr key={p.id}>
                        <td className="font-medium text-ink-900">{p.name} <span className="num text-[10.5px] font-normal text-ink-600">· {p.code}</span></td>
                        <td><span className="badge-saffron">{PROJECT_STATUS_LABELS[p.status]}</span></td>
                        <td className="num">{p.progress_pct}%</td>
                        <td className="num text-right">{formatInr(Number(p.approved_amount_inr))}</td>
                        <td className="num text-xs text-ink-600">{p.expected_completion ? formatDate(p.expected_completion) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
