import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { getDashboardData } from '@/lib/queries/proposals';
import { resolveGeoFilter } from '@/lib/geo-scope';
import { getDistrictCoverage } from '@/lib/queries/districts';
import { COVERAGE_STATUS_LABEL, COVERAGE_STATUS_NOTE, STATE_NAME } from '@/lib/geo-master';
import { PageHeader, StatCard, BandBadge, SectionTitle, EmptyState } from '@/components/ui';
import { BandStack, HBarList } from '@/components/charts';
import { Icon } from '@/components/Icon';
import { formatInr, formatInt, formatScore, formatPct, formatDate } from '@/lib/format';
import { ROLE_LABELS, DECISION_LABELS, PROPOSAL_STATUS_LABELS, type Role } from '@/lib/constants';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Dashboard' };

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ gdistrict?: string; gblock?: string; gpanchayat?: string; gvillage?: string; ghab?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const sp = await searchParams;
  const filter = await resolveGeoFilter(user, sp);
  const d = await getDashboardData(user, filter);
  const k = d.kpis;
  const district = filter.districtId != null ? await getDistrictCoverage(user, filter.districtId) : null;
  const districtName = district ? district.name : STATE_NAME;
  const districtLabel = district ? `${districtName} District` : STATE_NAME;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const scopeText = [
    filter.habitationId ? 'one habitation' : filter.villageId ? 'one village' : filter.panchayatId ? 'one panchayat' : filter.blockId ? 'one block' : 'all blocks',
  ][0];
  const budgetPct = d.baseline && d.baseline.totalBudgetInr > 0 ? Math.min(100, (d.baseline.allocatedInr / d.baseline.totalBudgetInr) * 100) : 0;
  const approvedPct = k.proposals > 0 ? Math.round((k.approvedProposals / k.proposals) * 100) : 0;
  const geoQuery = filter.districtId != null ? `gdistrict=${filter.districtId}` : '';
  const demoOnly = district ? district.dataStatus === 'demo_only' || district.dataStatus === 'partial' || district.dataStatus === 'awaiting_import' : false;

  return (
    <>
      <PageHeader
        eyebrow={`${ROLE_LABELS[user.role]} · ${districtName} District intelligence · ${STATE_NAME}`}
        title={`${greeting}, ${user.name.split(' ')[0]}`}
        description={`Infrastructure gaps, village priorities, development works and officer decisions for your jurisdiction — recalculated from the latest field assessments. Current view: ${districtLabel}, ${scopeText}.`}
        actions={
          <>
            <Link href="/map" className="btn-secondary">
              <Icon name="map" className="h-4 w-4" /> Open GIS map
            </Link>
            <a href={`/api/reports?type=district&format=pdf${geoQuery ? `&${geoQuery}` : ''}`} className="btn-primary">
              <Icon name="download" className="h-4 w-4" /> District report
            </a>
          </>
        }
      />

      {/* District overview — every number comes from records in the selected district */}
      {district ? (
        <div className="card mb-4 px-4 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="eyebrow">District overview · {STATE_NAME}</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <span className="text-[15px] font-semibold text-ink-900">{district.name} District</span>
                <span className="num text-[11px] text-ink-600">· {district.code}{district.headquarters ? ` · HQ ${district.headquarters}` : ''}</span>
                <span className={`badge-${district.dataStatus === 'available' ? 'moss' : district.dataStatus === 'demo_only' ? 'saffron' : district.dataStatus === 'partial' ? 'teal' : 'ink'}`}>
                  {COVERAGE_STATUS_LABEL[district.dataStatus]}
                </span>
              </div>
            </div>
            <Link href="/districts" className="link text-xs">
              District coverage →
            </Link>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[11.5px] text-ink-600">
            <span><span className="num font-semibold text-ink-900">{district.blocks}</span> blocks available</span>
            <span><span className="num font-semibold text-ink-900">{formatInt(district.villages)}</span> villages in master</span>
            <span><span className="num font-semibold text-ink-900">{formatInt(district.assessedVillages)}</span> assessed</span>
            <span><span className="num font-semibold text-ink-900">{formatInt(district.verifiedGaps)}</span> verified gaps</span>
            <span><span className="num font-semibold text-ink-900">{formatInt(district.proposedWorks)}</span> proposed works</span>
            <span>Indicative budget <span className="num font-semibold text-ink-900">{formatInr(district.indicativeBudgetInr)}</span></span>
          </div>
        </div>
      ) : null}

      {district && district.villages === 0 ? (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-paper-300 bg-surface/70 px-3.5 py-3 text-xs leading-relaxed text-ink-700">
          <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0 text-saffron-300" />
          <span>
            <span className="font-semibold text-ink-900">Geographic master data is not yet available for {district.name} District.</span>{' '}
            {COVERAGE_STATUS_NOTE[district.dataStatus]} Use the location selector to switch to a district with data, or import records in Settings → Data Management. No village list is
            generated automatically.
          </span>
        </div>
      ) : (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-paper-200 bg-surface/70 px-3.5 py-2.5 text-xs leading-relaxed text-ink-600">
          <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0 text-saffron-300" />
          <span>
            <span className="font-semibold text-ink-800">
              {!district
                ? `${STATE_NAME}: all districts in your jurisdiction.`
                : demoOnly
                  ? `Demonstration dataset for ${districtName} District.`
                  : `Records for ${districtName} District from imported geographic data.`}
            </span>{' '}
            {demoOnly ? 'Figures are illustrative and are not government statistics. ' : 'Imported records stay marked pending verification until an officer checks them. '}
            Priority scores come from a deterministic weighted engine; officers keep final decision authority. Use the location selector in the top bar to change district, block,
            panchayat, village or habitation.
          </span>
        </div>
      )}

      {/* KPI cards — 8 headline measures */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Total villages" value={formatInt(k.villages)} sub={`${formatInt(k.population)} residents · ${formatInt(k.households)} households`} icon="village" accent="teal" href="/villages" />
        <StatCard label="Assessed villages" value={formatInt(k.assessedVillages)} sub={`${k.assessmentCoveragePct}% of villages assessed`} icon="clipboard" accent="ink" href="/assessments" />
        <StatCard label="Identified infrastructure gaps" value={formatInt(k.verifiedGaps)} sub={`${formatInt(k.dataGaps)} unverified categories (data gaps)`} icon="alert" accent="clay" href="/priority" />
        <StatCard label="Critical priority villages" value={formatInt(k.criticalVillages)} sub={`High priority: ${k.highVillages} · Avg score ${formatScore(k.avgScore)}`} icon="target" accent="clay" href="/priority" />
        <StatCard label="Proposed development works" value={formatInt(k.proposals)} sub={`${k.pendingReview} waiting for officer review`} icon="layers" accent="teal" href="/recommendations" />
        <StatCard label="Approved works" value={formatInt(k.approvedProposals)} sub={`${approvedPct}% of proposals · ${formatInr(k.approvedValueInr)}`} icon="shield" accent="moss" href="/approvals" />
        <StatCard label="Estimated development budget" value={formatInr(k.estimatedBudgetInr)} sub="Indicative cost of all proposed works" icon="wallet" accent="saffron" href="/budget" />
        <StatCard label="Estimated beneficiaries impacted" value={formatInt(k.beneficiaries)} sub="Residents expected to benefit from proposed works" icon="users" accent="teal" href="/recommendations" />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        {/* Priority hotspots */}
        <div className="card overflow-hidden xl:col-span-2">
          <div className="flex items-center justify-between gap-3 border-b border-paper-200 px-5 py-3.5">
            <SectionTitle icon="target" title="Priority hotspots" sub="Villages ranked by the weighted priority engine" />
            <Link href="/priority" className="link whitespace-nowrap text-xs">
              Full ranking →
            </Link>
          </div>
          {d.topVillages.length === 0 ? (
            <div className="p-5">
              <EmptyState title="No villages in this geographic scope" text="Clear the location filter in the top bar to see all villages." />
            </div>
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Village</th>
                    <th>Score</th>
                    <th>Priority</th>
                    <th className="text-right">Gaps</th>
                    <th className="text-right">Unverified</th>
                    <th className="text-right">Population</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {d.topVillages.map((v) => (
                    <tr key={v.id}>
                      <td className="num text-ink-600">{v.rank ?? '—'}</td>
                      <td>
                        <Link href={`/villages/${v.id}`} className="font-medium text-ink-900 hover:text-saffron-300">
                          {v.name}
                        </Link>
                        <div className="text-[11px] text-ink-600">
                          {v.code} · {v.panchayat} Panchayat, {v.block}
                        </div>
                      </td>
                      <td className="num font-medium">{v.score !== null ? formatScore(v.score) : '—'}</td>
                      <td>
                        <BandBadge band={v.band} />
                      </td>
                      <td className="num text-right">{v.verifiedGaps}</td>
                      <td className="num text-right">{v.dataGaps > 0 ? <span className="text-saffron-300">{v.dataGaps}</span> : 0}</td>
                      <td className="num text-right">{formatInt(v.population)}</td>
                      <td className="text-right">
                        <Link href={`/villages/${v.id}`} className="btn-ghost btn-sm" aria-label={`Open ${v.name}`}>
                          <Icon name="arrowUpRight" className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right column */}
        <div className="space-y-5">
          <div className="card p-5">
            <SectionTitle icon="chart" title="Village priority distribution" sub={`${k.villages} villages scored on six weighted factors`} />
            <BandStack counts={d.bandCounts} total={k.villages} />
          </div>

          <div className="card p-5">
            <SectionTitle
              icon="wallet"
              title="Budget utilisation"
              sub="Latest scenario — deterministic simulation, not a funding decision"
              action={
                <Link href="/budget" className="link text-xs">
                  Open →
                </Link>
              }
            />
            {d.baseline ? (
              <div>
                <div className="text-[13px] font-semibold text-ink-900">{d.baseline.name}</div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div>
                    <div className="eyebrow">Envelope</div>
                    <div className="num mt-0.5 text-lg font-medium text-ink-900">{formatInr(d.baseline.totalBudgetInr)}</div>
                  </div>
                  <div>
                    <div className="eyebrow">Allocated</div>
                    <div className="num mt-0.5 text-lg font-medium text-teal-300">{formatInr(d.baseline.allocatedInr)}</div>
                  </div>
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-paper-100">
                  <div className="h-full rounded-full bg-gradient-to-r from-saffron-500 to-saffron-300" style={{ width: `${budgetPct}%` }} />
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-ink-600">
                  <span>
                    <span className="num font-medium text-moss-300">{d.baseline.funded}</span> works funded
                  </span>
                  <span>
                    <span className="num font-medium text-clay-300">{d.baseline.deferred}</span> deferred
                  </span>
                  <span>
                    <span className="num font-medium text-ink-900">{formatInt(d.baseline.beneficiaries)}</span> beneficiaries
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-ink-600">No budget scenario has been created yet.</p>
            )}
          </div>

          <div className="card p-5">
            <SectionTitle icon="check" title="Development progress" sub="Proposed works by workflow stage" />
            <HBarList
              items={[
                { label: 'Waiting for review', value: k.pendingReview, display: `${k.pendingReview}`, color: '#2DD4BF' },
                { label: 'Approved by officers', value: k.approvedProposals, display: `${k.approvedProposals}`, color: '#4ADE80' },
                { label: 'Other stages', value: Math.max(0, k.proposals - k.pendingReview - k.approvedProposals), display: `${Math.max(0, k.proposals - k.pendingReview - k.approvedProposals)}`, color: '#6b6b6b' },
              ]}
              max={Math.max(1, k.proposals)}
            />
          </div>

          <div className="card p-5">
            <SectionTitle icon="info" title="Assessment completeness" sub="Categories surveyed and unverified gaps" />
            <div className="flex items-end justify-between gap-3">
              <div>
                <div className="kpi-value">{k.assessmentCoveragePct}%</div>
                <div className="text-[11.5px] text-ink-600">
                  {k.assessedVillages} of {k.villages} villages have a submitted or approved assessment
                </div>
              </div>
              <span className="badge-saffron">{k.dataGaps} unverified</span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-paper-100">
              <div className="h-full rounded-full bg-teal-400" style={{ width: `${k.assessmentCoveragePct}%` }} />
            </div>
            {d.dataGapHotspots.length > 0 ? (
              <ul className="mt-3 space-y-1.5">
                {d.dataGapHotspots.slice(0, 3).map((v) => (
                  <li key={v.id} className="flex items-center justify-between gap-2 text-xs">
                    <Link href={`/assessments/${v.id}`} className="font-medium text-ink-800 hover:text-saffron-300">
                      {v.name}
                    </Link>
                    <span className="badge-saffron">{v.dataGaps} unverified</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        {/* Category gap profile */}
        <div className="card p-5 xl:col-span-2">
          <SectionTitle icon="layers" title="Infrastructure category comparison" sub="Verified gaps and people affected, by category" />
          {d.categoryGaps.length === 0 ? (
            <EmptyState title="No verified gaps recorded" text="Complete and submit assessments to detect gaps." />
          ) : (
            <HBarList
              items={d.categoryGaps.slice(0, 12).map((c) => ({
                label: c.name,
                value: c.verified,
                display: `${c.verified} villages`,
                sub: `· ${formatInt(c.affected)} people · top score ${formatScore(c.maxScore)}`,
                icon: c.icon,
                color: c.maxScore >= 80 ? '#F87171' : c.maxScore >= 65 ? '#F5C451' : c.maxScore >= 50 ? '#2DD4BF' : '#4ADE80',
              }))}
              max={Math.max(1, k.villages)}
            />
          )}
        </div>

        {/* Blocks + recent decisions */}
        <div className="space-y-5">
          <div className="card p-5">
            <SectionTitle icon="grid" title="Block-wise comparison" sub="Average village priority score" />
            <div className="table-wrap">
              <table className="tbl text-xs">
                <thead>
                  <tr>
                    <th>Block</th>
                    <th className="text-right">Villages</th>
                    <th className="text-right">Avg score</th>
                    <th className="text-right">Critical</th>
                  </tr>
                </thead>
                <tbody>
                  {d.blockSummary.map((b) => (
                    <tr key={b.name}>
                      <td className="font-medium">{b.name}</td>
                      <td className="num text-right">{b.villages}</td>
                      <td className="num text-right font-medium">{formatScore(b.avgScore)}</td>
                      <td className="num text-right">{b.critical}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card p-5">
            <SectionTitle
              icon="shield"
              title="Recent officer decisions"
              action={
                <Link href="/approvals" className="link text-xs">
                  Queue →
                </Link>
              }
            />
            {d.recentApprovals.length === 0 ? (
              <p className="text-xs text-ink-600">No decisions recorded yet.</p>
            ) : (
              <ul className="space-y-3">
                {d.recentApprovals.map((a) => (
                  <li key={a.id} className="text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-ink-900">{DECISION_LABELS[a.decision] ?? PROPOSAL_STATUS_LABELS[a.decision] ?? a.decision}</span>
                      <span className="num shrink-0 text-[10.5px] text-ink-600">{formatDate(a.decidedAt)}</span>
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-ink-600">
                      <span className="num">{a.proposalCode}</span> · {a.officerName} ({ROLE_LABELS[a.officerRole as Role] ?? a.officerRole})
                    </div>
                    {a.comment ? <div className="mt-1 line-clamp-2 text-[11px] italic text-ink-600">“{a.comment}”</div> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
