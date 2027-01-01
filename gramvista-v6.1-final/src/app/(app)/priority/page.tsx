import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/permissions';
import { listVillages, getVillageBundle } from '@/lib/queries/villages';
import { listPriorityConfigs } from '@/lib/services/priority';
import { getActiveConfig } from '@/lib/services/recompute';
import { resolveGeoFilter } from '@/lib/geo-scope';
import { PageHeader, BandBadge, SectionTitle, FactorBars, GapTypeBadge, SeverityDots, EmptyState } from '@/components/ui';
import { ScoreGauge } from '@/components/charts';
import { PriorityWeightsEditor } from '@/components/PriorityWeightsEditor';
import { RecomputeButton } from '@/components/RecomputeButton';
import { Icon } from '@/components/Icon';
import { FACTOR_KEYS, FACTOR_META, PRIORITY_BANDS, ROLE_LABELS, type PriorityBand, type Role } from '@/lib/constants';
import { formatDate, formatDateTime, formatInt, formatScore } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Priority analysis' };

export default async function PriorityPage({
  searchParams,
}: {
  searchParams: Promise<{ village?: string; gdistrict?: string; gblock?: string; gpanchayat?: string; gvillage?: string; ghab?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const sp = await searchParams;
  const geo = await resolveGeoFilter(user, sp);
  const villages = await listVillages(user, geo);
  if (villages.length === 0) {
    return (
      <>
        <PageHeader
          eyebrow="Explainable AI priority engine"
          title="Priority analysis"
          description="Village and gap scores for the selected geographic context."
        />
        <div className="card p-5">
          <EmptyState
            title="No villages in this geographic scope"
            text="The selected district has no village records yet, or the selected block, panchayat, village or habitation has no villages. Choose another district in the location selector or import data in Settings → Data Management."
          />
        </div>
      </>
    );
  }
  const selectedId = sp.village && /^\d+$/.test(sp.village) ? Number(sp.village) : villages.find((v) => v.id)?.id;
  const selected = selectedId && villages.some((v) => v.id === selectedId) ? villages.find((v) => v.id === selectedId)! : villages[0];
  const bundle = selected ? await getVillageBundle(selected.id) : null;
  const active = await getActiveConfig();
  const versions = await listPriorityConfigs();
  const canConfigure = can(user.role, 'priority.configure');
  const verified = bundle?.gaps.filter((g) => !g.isDataGap) ?? [];
  const unverified = bundle?.gaps.filter((g) => g.isDataGap) ?? [];
  const maxScore = Math.max(1, ...villages.map((v) => v.score ?? 0));
  const bandColor = PRIORITY_BANDS.find((b) => b.key === bundle?.priority?.band)?.color ?? '#2DD4BF';

  return (
    <>
      <PageHeader
        eyebrow="Explainable AI priority engine"
        title="Priority analysis"
        description="Every village and every verified gap is scored 0–100 by a deterministic weighted engine. No language model sets, guesses or changes a score. Change the weights to see how priorities move — each change is versioned, audited and recalculated."
        actions={
          <>
            {canConfigure ? <RecomputeButton /> : null}
            <a href="/api/reports?type=district&format=csv" className="btn-primary">
              <Icon name="download" className="h-4 w-4" /> Ranking (CSV)
            </a>
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[1.15fr_1fr]">
        {/* Ranking */}
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-paper-200 px-5 py-3.5">
            <SectionTitle icon="chart" title="Village priority ranking" sub={`${villages.length} villages · active weights v${active.version}`} />
            <span className="badge-ink">Score 0–100</span>
          </div>
          <div className="table-wrap max-h-[720px] overflow-y-auto">
            <table className="tbl">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th>#</th>
                  <th>Village</th>
                  <th>Priority score</th>
                  <th>Band</th>
                  <th className="text-right">Gaps</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {villages.map((v) => (
                  <tr key={v.id} className={selected?.id === v.id ? 'bg-teal-50/50' : undefined}>
                    <td className="num text-ink-600">{v.rank ?? '—'}</td>
                    <td>
                      <Link href={`/villages/${v.id}`} className="font-medium text-ink-900 hover:text-teal-600">
                        {v.name}
                      </Link>
                      <div className="text-[10.5px] text-ink-600">
                        {v.block} · {formatInt(v.population)} people
                      </div>
                    </td>
                    <td className="w-[150px]">
                      <div className="flex items-center gap-2">
                        <span className="num w-10 text-right text-[12.5px] font-medium">{v.score !== null ? formatScore(v.score) : '—'}</span>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper-100">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${v.score !== null ? Math.max(2, (v.score / maxScore) * 100) : 0}%`, background: PRIORITY_BANDS.find((b) => b.key === v.band)?.color ?? '#3a3a3a' }}
                          />
                        </div>
                      </div>
                    </td>
                    <td>
                      <BandBadge band={v.band} />
                    </td>
                    <td className="num text-right text-[11.5px]">
                      {v.verifiedGaps}
                      {v.dataGaps > 0 ? <span className="block text-[10px] text-saffron-600">{v.dataGaps} unverified</span> : null}
                    </td>
                    <td className="text-right">
                      <Link href={`/priority?village=${v.id}`} className={`btn-sm ${selected?.id === v.id ? 'btn-primary' : 'btn-ghost'}`} scroll={false}>
                        Explain
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Explanation */}
        <div className="space-y-5">
          {selected && bundle ? (
            <div className="card p-5">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="eyebrow">Score explanation</div>
                  <h2 className="h-display mt-0.5 text-[22px]">{selected.name}</h2>
                  <div className="text-xs text-ink-600">
                    {selected.code} · {selected.panchayat} Panchayat, {selected.block} Block
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <BandBadge band={bundle.priority?.band} />
                  <Link href={`/villages/${selected.id}`} className="btn-secondary btn-sm">
                    Village profile <Icon name="arrowRight" className="h-3 w-3" />
                  </Link>
                </div>
              </div>

              <div className="grid gap-5 sm:grid-cols-[auto_1fr]">
                <div className="flex flex-col items-center gap-2">
                  <ScoreGauge score={bundle.priority?.score ?? 0} color={bandColor} size={140} />
                  <div className="text-center text-[11px] text-ink-600">
                    District rank <span className="num font-medium text-ink-900">#{bundle.priority?.rank ?? '—'}</span> of {villages.length}
                    <br />
                    {verified.length} verified gaps · {unverified.length} unverified
                  </div>
                </div>
                <FactorBars factors={bundle.priority?.factorScores} weightsVersion={bundle.priority?.configVersion} />
              </div>

              <div className="mt-4 overflow-hidden rounded-xl border border-paper-200">
                <table className="tbl text-xs">
                  <thead>
                    <tr>
                      <th>Factor</th>
                      <th className="text-right">Raw value</th>
                      <th className="text-right">Weight</th>
                      <th className="text-right">Points</th>
                    </tr>
                  </thead>
                  <tbody>
                    {FACTOR_KEYS.map((k) => {
                      const f = bundle.priority?.factorScores?.[k];
                      return (
                        <tr key={k}>
                          <td>
                            <div className="font-medium text-ink-900">{FACTOR_META[k].label}</div>
                            <div className="text-[10.5px] leading-snug text-ink-600">{FACTOR_META[k].description}</div>
                          </td>
                          <td className="num text-right">{f ? f.raw.toFixed(1) : '—'}</td>
                          <td className="num text-right">{f ? `${f.weight}%` : '—'}</td>
                          <td className="num text-right font-medium">{f ? f.contribution.toFixed(1) : '—'}</td>
                        </tr>
                      );
                    })}
                    <tr className="bg-paper-50">
                      <td colSpan={3} className="text-right text-[11.5px] font-medium text-ink-700">Total priority score</td>
                      <td className="num text-right text-sm font-semibold text-ink-900">{bundle.priority ? formatScore(bundle.priority.score) : '—'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-ink-600">
                Computed {formatDate(bundle.priority?.computedAt)} by engine <span className="num">pv-1.0</span> from assessment round {bundle.assessment?.round ?? '—'}. Population
                impact at village level = people affected by verified gaps ÷ village population (capped at 100). Same inputs always give the same score.
              </p>
            </div>
          ) : null}

          {/* Weights */}
          <div className="card p-5">
            <SectionTitle icon="settings" title="Scoring weights" sub={`Active: version ${active.version} · ${active.name}`} />
            <div className="mb-4 grid gap-2 sm:grid-cols-2">
              {FACTOR_KEYS.map((k) => (
                <div key={k} className="flex items-center justify-between gap-2 rounded-lg bg-paper-50 px-3 py-2 text-xs">
                  <span className="text-ink-700">{FACTOR_META[k].short}</span>
                  <span className="num font-medium text-ink-900">{active.weights[k]}%</span>
                </div>
              ))}
            </div>
            <PriorityWeightsEditor
              initialWeights={active.weights}
              canConfigure={canConfigure}
            />
            <div className="mt-4">
              <div className="eyebrow mb-2">Weight history</div>
              <div className="table-wrap">
                <table className="tbl text-xs">
                  <thead>
                    <tr>
                      <th>Version</th>
                      <th>Changed by</th>
                      <th>When</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {versions.slice(0, 5).map((v) => (
                      <tr key={v.id}>
                        <td className="num">
                          v{v.version} {v.isActive ? <span className="badge-moss ml-1">active</span> : null}
                        </td>
                        <td className="text-[11.5px]">{v.updatedByName ?? 'System'}</td>
                        <td className="num whitespace-nowrap text-[11px] text-ink-600">{formatDateTime(v.createdAt)}</td>
                        <td className="max-w-[220px] text-[11px] text-ink-600">{v.note ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Gap-level scores for the selected village */}
      {selected && bundle ? (
        <div className="card mt-5 overflow-hidden">
          <div className="flex items-center justify-between border-b border-paper-200 px-5 py-3.5">
            <SectionTitle icon="alert" title={`Gap-level scores — ${selected.name}`} sub="Each verified gap is scored with the same six factors; recommendations inherit its score" />
            <Link href={`/recommendations?village=${selected.id}`} className="link whitespace-nowrap text-xs">
              Recommendations →
            </Link>
          </div>
          {verified.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-ink-600">No verified gaps in the latest assessment.</div>
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Gap type</th>
                    <th>Severity</th>
                    <th>Factor contributions (points)</th>
                    <th className="text-right">Gap score</th>
                    <th className="text-right">Affected</th>
                  </tr>
                </thead>
                <tbody>
                  {verified.map((g) => (
                    <tr key={g.id}>
                      <td>
                        <div className="flex items-center gap-2 font-medium text-ink-900">
                          <Icon name={g.categoryIcon} className="h-3.5 w-3.5 text-ink-600" />
                          {g.categoryName}
                        </div>
                      </td>
                      <td>
                        <GapTypeBadge type={g.gapType} />
                      </td>
                      <td>
                        <SeverityDots value={g.severity} />
                      </td>
                      <td>
                        {g.factorScores ? (
                          <div className="flex flex-wrap gap-1">
                            {FACTOR_KEYS.map((k) => (
                              <span key={k} className="rounded bg-paper-100 px-1.5 py-0.5 text-[10.5px] text-ink-700" title={`${FACTOR_META[k].label}: raw ${g.factorScores![k].raw.toFixed(1)} × ${g.factorScores![k].weight}%`}>
                                {FACTOR_META[k].short.split(' ')[0]} <span className="num font-medium">{g.factorScores![k].contribution.toFixed(1)}</span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="text-right">
                        <BandBadge band={g.priorityBand as PriorityBand | null} score={g.priorityScore} />
                      </td>
                      <td className="num text-right">{formatInt(g.populationAffected)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {unverified.length > 0 ? (
            <div className="border-t border-paper-200 bg-saffron-50/40 px-5 py-3 text-[11.5px] leading-relaxed text-ink-600">
              <span className="font-medium text-saffron-600">Excluded from scoring — unverified categories ({unverified.length}):</span>{' '}
              {unverified.map((g) => g.categoryName).join(', ')}. These are data gaps, not confirmed deficiencies.
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
