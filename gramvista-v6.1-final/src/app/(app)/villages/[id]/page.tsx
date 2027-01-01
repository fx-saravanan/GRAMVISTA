import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { canAccessVillage } from '@/lib/auth/scope';
import { can } from '@/lib/auth/permissions';
import { getVillageBundle } from '@/lib/queries/villages';
import { getGisData } from '@/lib/queries/gis';
import { PageHeader, BandBadge, GapTypeBadge, StatCard, SectionTitle, FactorBars, KeyValue, SeverityDots } from '@/components/ui';
import { ScoreGauge } from '@/components/charts';
import { Icon } from '@/components/Icon';
import { MapView } from '@/components/MapView';
import { GoogleMapsLinks } from '@/components/GoogleMapsLinks';
import { GenerateRecsButton } from '@/components/GenerateRecsButton';
import { VillageEditForm } from '@/components/VillageEditForm';
import { formatDate, formatDateTime, formatInr, formatInt, formatPct, formatScore, num } from '@/lib/format';
import {
  ASSESSMENT_STATUS_LABELS,
  ASSET_STATUS_LABELS,
  DECISION_LABELS,
  PROPOSAL_STATUS_LABELS,
  PRIORITY_BANDS,
  ROLE_LABELS,
  type PriorityBand,
  type Role,
} from '@/lib/constants';
import { proposalStatusBadgeClass } from '@/lib/queries/proposals';

export const dynamic = 'force-dynamic';

export default async function VillageDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const { id } = await params;
  const vid = Number(id);
  if (!Number.isInteger(vid) || vid <= 0) notFound();
  if (!(await canAccessVillage(user, vid))) notFound();
  const b = await getVillageBundle(vid);
  if (!b) notFound();

  const v = b.village;
  const gis = await getGisData(user);
  const verified = b.gaps.filter((g) => !g.isDataGap);
  const unverified = b.gaps.filter((g) => g.isDataGap);
  const bandColor = PRIORITY_BANDS.find((x) => x.key === b.priority?.band)?.color ?? '#2DD4BF';
  const canGenerate = can(user.role, 'recommendations.generate');
  const canEdit = can(user.role, 'villages.edit');
  const askQuestion = `Give me a full briefing on ${v.name} (${v.code}): its priority score, biggest gaps and top recommendations.`;
  const scStShare = v.population > 0 ? (v.scSt / v.population) * 100 : 0;

  return (
    <>
      <div className="mb-3 text-xs text-ink-600">
        <Link href="/villages" className="hover:text-teal-600">
          Village explorer
        </Link>
        <span className="mx-1.5">/</span>
        <span className="text-ink-800">{v.name}</span>
      </div>

      <PageHeader
        eyebrow={`Village profile · ${v.code}`}
        title={v.name}
        description={`${v.panchayat} Panchayat, ${v.block} Block, ${v.district}. ${v.occupation ?? ''}${v.nearestTownKm !== null ? ` · ${v.nearestTownKm} km from the nearest town` : ''}.`}
        actions={
          <>
            <Link href={`/assessments/${vid}`} className="btn-secondary">
              <Icon name="clipboard" className="h-4 w-4" /> Assessment
            </Link>
            <Link href={`/assistant?q=${encodeURIComponent(askQuestion)}`} className="btn-secondary">
              <Icon name="sparkles" className="h-4 w-4" /> Ask assistant
            </Link>
            {canGenerate ? <GenerateRecsButton villageId={vid} /> : null}
            <a href={`/api/reports?type=village&format=pdf&villageId=${vid}`} className="btn-primary">
              <Icon name="download" className="h-4 w-4" /> Village report (PDF)
            </a>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Population" value={formatInt(v.population)} sub={`${formatInt(v.households)} households`} icon="users" accent="ink" />
        <StatCard label="SC/ST population" value={formatPct(scStShare, 1)} sub={`${formatInt(v.scSt)} residents`} icon="users" accent="teal" />
        <StatCard label="Literacy" value={formatPct(v.literacy, 1)} sub={v.femaleLiteracy !== null ? `Female ${formatPct(v.femaleLiteracy, 1)}` : 'Female rate not recorded'} icon="school" accent="teal" />
        <StatCard label="Verified gaps" value={verified.length} sub={`of ${b.items.length} categories assessed`} icon="alert" accent="clay" />
        <StatCard label="Unverified categories" value={unverified.length} sub="Data gaps — survey needed" icon="info" accent="saffron" />
        <StatCard label="Assessment" value={b.assessment ? ASSESSMENT_STATUS_LABELS[b.assessment.status] ?? b.assessment.status : 'None'} sub={b.assessment ? `Round ${b.assessment.round} · ${formatDate(b.assessment.assessedAt)}` : 'Not assessed'} icon="clipboard" accent="moss" />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        {/* Priority */}
        <div className="card p-5 xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <SectionTitle icon="chart" title="Explainable priority assessment" sub="Weighted sum of six factors — deterministic and reproducible" />
            <div className="flex items-center gap-2">
              <BandBadge band={b.priority?.band} />
              {b.priority?.rank ? <span className="badge-ink">District rank #{b.priority.rank}</span> : null}
              <Link href={`/priority?village=${vid}`} className="link text-xs">
                Priority analysis →
              </Link>
            </div>
          </div>
          <div className="grid gap-6 lg:grid-cols-[auto_1fr]">
            <div className="flex flex-col items-center gap-3">
              <ScoreGauge score={b.priority?.score ?? 0} color={bandColor} size={150} />
              <div className="text-center text-[11.5px] leading-relaxed text-ink-600">
                {b.priority?.verifiedGaps ?? 0} verified gaps · {b.priority?.dataGaps ?? 0} unverified
                <br />
                Computed {formatDate(b.priority?.computedAt)} · weights v{b.priority?.configVersion ?? '—'}
              </div>
            </div>
            <div>
              <FactorBars factors={b.priority?.factorScores} weightsVersion={b.priority?.configVersion} />
            </div>
          </div>
          {b.priority?.evidence && typeof b.priority.evidence.note === 'string' ? (
            <div className="mt-4 flex items-start gap-2 rounded-xl bg-paper-50 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-ink-600">
              <Icon name="shield" className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
              <span>{String(b.priority.evidence.note)} AI never sets or changes this score.</span>
            </div>
          ) : null}
        </div>

        {/* Location */}
        <div className="card p-5">
          <SectionTitle icon="map" title="Location" sub="Coordinates: demonstration values only (WGS84)" />
          <MapView data={gis} initialVillageId={vid} compact height="230px" />
          <div className="mt-3">
            <GoogleMapsLinks lat={v.lat} lng={v.lng} compact />
          </div>
          <div className="mt-4">
            <KeyValue
              items={[
                { label: 'Coordinates', value: <span className="num">{v.lat.toFixed(5)}, {v.lng.toFixed(5)}</span> },
                { label: 'Geo source', value: v.geoVerified ? 'Verified survey point' : 'Synthetic demonstration value' },
                { label: 'Habitations', value: `${b.habitations.length}` },
                { label: 'Assets recorded', value: `${b.assets.length}` },
              ]}
            />
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-ink-600">Data source: {v.dataSource}. Habitation locations and basemap tiles are illustrative.</p>
        </div>
      </div>

      {/* Gaps */}
      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <div className="card overflow-hidden xl:col-span-2">
          <div className="flex items-center justify-between border-b border-paper-200 px-5 py-3.5">
            <SectionTitle icon="alert" title={`Verified infrastructure gaps (${verified.length})`} sub="Only verified deficiencies are scored. Each gap links to its evidence and proposal." />
            <Link href={`/assessments/${vid}`} className="link text-xs whitespace-nowrap">
              Edit assessment →
            </Link>
          </div>
          {verified.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-ink-600">No verified infrastructure gap was recorded in the latest assessment.</div>
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Category / gap</th>
                    <th>Severity</th>
                    <th>Gap priority</th>
                    <th className="text-right">Affected</th>
                    <th className="text-right">Coverage</th>
                    <th className="text-right">Proposal</th>
                  </tr>
                </thead>
                <tbody>
                  {verified.map((g) => {
                    const prop = b.proposals.find((p) => p.categoryId === g.categoryId);
                    return (
                      <tr key={g.id}>
                        <td className="max-w-[430px]">
                          <div className="flex items-center gap-2">
                            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-paper-100 text-ink-700">
                              <Icon name={g.categoryIcon} className="h-3.5 w-3.5" />
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-medium text-ink-900">{g.categoryName}</span>
                                <GapTypeBadge type={g.gapType} />
                              </div>
                              <p className="mt-1 text-[11.5px] leading-snug text-ink-600">{g.evidence}</p>
                            </div>
                          </div>
                        </td>
                        <td>
                          <SeverityDots value={g.severity} />
                        </td>
                        <td>
                          <BandBadge band={g.priorityBand} score={g.priorityScore} />
                        </td>
                        <td className="num whitespace-nowrap text-right">
                          {formatInt(g.populationAffected)}
                          <div className="text-[10.5px] text-ink-600">{formatInt(g.householdsAffected)} HH</div>
                        </td>
                        <td className="num text-right">{g.coveragePct !== null ? `${g.coveragePct}%` : '—'}</td>
                        <td className="text-right">
                          {prop ? (
                            <Link href={`/recommendations?focus=${prop.id}`} className="link text-[11.5px]">
                              {prop.code}
                            </Link>
                          ) : (
                            <span className="text-[11px] text-ink-600/60">Not generated</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="border-t border-paper-200 px-5 py-4">
            <div className="mb-2 flex items-center gap-2">
              <Icon name="info" className="h-4 w-4 text-saffron-500" />
              <h3 className="text-[13px] font-semibold text-ink-900">Unverified categories — data gaps, not verified deficiencies ({unverified.length})</h3>
            </div>
            {unverified.length === 0 ? (
              <p className="text-xs text-ink-600">Every category was surveyed and verified in the latest assessment.</p>
            ) : (
              <ul className="grid gap-2 md:grid-cols-2">
                {unverified.map((g) => (
                  <li key={g.id} className="rounded-xl border border-saffron-100 bg-saffron-50/60 px-3 py-2">
                    <div className="flex items-center gap-2 text-[12.5px] font-medium text-ink-900">
                      <Icon name={g.categoryIcon} className="h-3.5 w-3.5 text-saffron-600" />
                      {g.categoryName}
                      <span className="badge-saffron ml-auto">Survey required</span>
                    </div>
                    <p className="mt-1 text-[11.5px] leading-snug text-ink-600">{g.evidence}</p>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-ink-600">
              These categories are excluded from the priority score and from recommendations until a field survey is recorded in the assessment.
            </p>
          </div>
        </div>

        {/* Assessment & decisions */}
        <div className="space-y-5">
          <div className="card p-5">
            <SectionTitle icon="clipboard" title="Latest assessment" sub={b.assessment ? `Round ${b.assessment.round}` : undefined} />
            {b.assessment ? (
              <>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className={`badge ${b.assessment.status === 'approved' ? 'badge-moss' : b.assessment.status === 'draft' ? 'badge-ink' : 'badge-teal'}`}>
                    {ASSESSMENT_STATUS_LABELS[b.assessment.status] ?? b.assessment.status}
                  </span>
                  <span className="text-[11.5px] text-ink-600">by {b.assessment.assessedByName ?? 'unknown officer'}</span>
                </div>
                <KeyValue
                  items={[
                    { label: 'Assessed on', value: formatDate(b.assessment.assessedAt) },
                    { label: 'Submitted on', value: formatDate(b.assessment.submittedAt) },
                    { label: 'Approved on', value: b.assessment.approvedAt ? `${formatDate(b.assessment.approvedAt)} · ${b.assessment.approvedByName ?? ''}` : '—' },
                    { label: 'Categories assessed', value: `${b.items.length} of 12` },
                  ]}
                />
                {b.assessment.summary ? <p className="mt-3 text-[11.5px] leading-relaxed text-ink-600">{b.assessment.summary}</p> : null}
                <Link href={`/assessments/${vid}`} className="btn-secondary btn-sm mt-3">
                  Open assessment sheet <Icon name="arrowRight" className="h-3 w-3" />
                </Link>
              </>
            ) : (
              <p className="text-xs text-ink-600">This village has no assessment yet.</p>
            )}
          </div>

          <div className="card p-5">
            <SectionTitle icon="shield" title="Officer review history" sub={`${b.approvals.length} recorded decisions and submissions`} />
            {b.approvals.length === 0 ? (
              <p className="text-xs text-ink-600">No officer decisions are recorded for this village yet.</p>
            ) : (
              <ol className="relative space-y-3.5 border-l border-paper-200 pl-4">
                {b.approvals.map((a) => (
                  <li key={a.id} className="relative">
                    <span className={`absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ring-2 ring-night-900 ${a.toStatus === 'approved' ? 'bg-moss-500' : a.toStatus === 'rejected' ? 'bg-clay-500' : a.toStatus === 'revision_requested' ? 'bg-saffron-400' : 'bg-teal-500'}`} />
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                      <span className="text-[12.5px] font-medium text-ink-900">
                        {DECISION_LABELS[a.decision] ?? a.decision} · <span className="num font-normal text-ink-600">{a.proposalCode}</span>
                      </span>
                      <span className="num text-[10.5px] text-ink-600">{formatDateTime(a.decidedAt)}</span>
                    </div>
                    <div className="text-[11.5px] text-ink-600">
                      {a.officerName} · {ROLE_LABELS[a.officerRole as Role] ?? a.officerRole}
                      {a.approvedCostInr ? ` · ${formatInr(a.approvedCostInr)}` : ''}
                    </div>
                    {a.comment ? <p className="mt-1 rounded-lg bg-paper-50 px-2.5 py-1.5 text-[11.5px] italic leading-snug text-ink-700">“{a.comment}”</p> : null}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>

      {/* Proposals */}
      <div className="card mt-5 overflow-hidden">
        <div className="flex items-center justify-between border-b border-paper-200 px-5 py-3.5">
          <SectionTitle icon="target" title={`Development recommendations (${b.proposals.length})`} sub="Generated from verified gaps; every proposal needs officer review and a decision." />
          <Link href="/recommendations" className="link whitespace-nowrap text-xs">
            All recommendations →
          </Link>
        </div>
        {b.proposals.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-8 text-center text-xs text-ink-600">
            No recommendations have been generated for this village yet.
            {canGenerate ? <GenerateRecsButton villageId={vid} label="Generate recommendations now" /> : null}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Proposed work</th>
                  <th className="text-right">Est. cost</th>
                  <th className="text-right">Beneficiaries</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {b.proposals.map((p) => (
                  <tr key={p.id}>
                    <td className="num whitespace-nowrap text-[11.5px] text-ink-700">{p.code}</td>
                    <td className="max-w-[420px]">
                      <div className="font-medium text-ink-900">{p.title}</div>
                      <div className="text-[11px] text-ink-600">{p.categoryName}</div>
                    </td>
                    <td className="num whitespace-nowrap text-right">{formatInr(p.estimatedCostInr)}</td>
                    <td className="num whitespace-nowrap text-right">{formatInt(p.expectedBeneficiaries)}</td>
                    <td>
                      <BandBadge band={p.priorityBand} score={p.priorityScore} />
                    </td>
                    <td>
                      <span className={proposalStatusBadgeClass(p.status)}>{PROPOSAL_STATUS_LABELS[p.status] ?? p.status}</span>
                    </td>
                    <td className="text-right">
                      <Link href={`/recommendations?focus=${p.id}`} className="btn-secondary btn-sm">
                        Review <Icon name="arrowRight" className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Assets & habitations */}
      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <div className="card overflow-hidden xl:col-span-2">
          <div className="border-b border-paper-200 px-5 py-3.5">
            <SectionTitle icon="layers" title={`Asset register (${b.assets.length})`} sub="Facilities recorded during field inspection" />
          </div>
          {b.assets.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-ink-600">No infrastructure assets recorded for this village.</div>
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Asset</th>
                    <th>Category</th>
                    <th>Status</th>
                    <th className="text-right">Condition</th>
                    <th>Capacity</th>
                    <th>Last inspected</th>
                  </tr>
                </thead>
                <tbody>
                  {b.assets.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <div className="font-medium text-ink-900">{a.name}</div>
                        <div className="text-[11px] text-ink-600">{a.assetType}{a.installedYear ? ` · installed ${a.installedYear}` : ''}</div>
                        <GoogleMapsLinks lat={a.lat} lng={a.lng} compact className="mt-1.5" />
                      </td>
                      <td className="whitespace-nowrap text-[12px]">{a.categoryName}</td>
                      <td>
                        <span className={a.status === 'functional' ? 'badge-moss' : a.status === 'partially_functional' ? 'badge-saffron' : a.status === 'non_functional' ? 'badge-clay' : 'badge-ink'}>
                          {ASSET_STATUS_LABELS[a.status] ?? a.status}
                        </span>
                      </td>
                      <td className="num text-right">{a.conditionScore}/100</td>
                      <td className="text-[11.5px] text-ink-600">{a.capacity ?? '—'}</td>
                      <td className="num whitespace-nowrap text-[11.5px] text-ink-600">{formatDate(a.lastInspectedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card overflow-hidden">
          <div className="border-b border-paper-200 px-5 py-3.5">
            <SectionTitle icon="village" title={`Habitations (${b.habitations.length})`} sub="Revenue hamlets within the village" />
          </div>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Habitation</th>
                  <th className="text-right">Households</th>
                  <th className="text-right">Population</th>
                  <th className="text-right">SC/ST</th>
                </tr>
              </thead>
              <tbody>
                {b.habitations.map((h) => (
                  <tr key={h.id}>
                    <td>
                      <div className="font-medium text-ink-900">{h.name}</div>
                      <div className="num text-[10.5px] text-ink-600">{h.code} · {num(h.distanceKm).toFixed(1)} km to main road</div>
                      <GoogleMapsLinks lat={h.lat} lng={h.lng} compact className="mt-1.5" />
                    </td>
                    <td className="num text-right">{formatInt(h.households)}</td>
                    <td className="num text-right">{formatInt(h.population)}</td>
                    <td className="num text-right">{formatInt(h.scSt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {canEdit ? (
        <div className="mt-5">
          <VillageEditForm
            village={{
              id: v.id,
              population: v.population,
              households: v.households,
              scSt: v.scSt,
              literacy: v.literacy,
              femaleLiteracy: v.femaleLiteracy,
              nearestTownKm: v.nearestTownKm,
              occupation: v.occupation,
              lat: v.lat,
              lng: v.lng,
              notes: v.notes,
            }}
          />
        </div>
      ) : null}
    </>
  );
}
