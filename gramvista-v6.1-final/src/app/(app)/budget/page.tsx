import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/permissions';
import { listScenarios, getScenarioDetail } from '@/lib/services/budget';
import { allowedDistrictIds } from '@/lib/auth/scope';
import { resolveGeoFilter } from '@/lib/geo-scope';
import { compareScenarios, type BudgetResult } from '@/lib/engines/budget-engine';
import { PageHeader, SectionTitle, StatCard, EmptyState } from '@/components/ui';
import { DeleteScenarioButton, ScenarioCompareForm, ScenarioForm } from '@/components/BudgetForms';
import { Icon } from '@/components/Icon';
import { formatDate, formatInr, formatInt, formatScore, num } from '@/lib/format';
import { PROPOSAL_STATUS_LABELS } from '@/lib/constants';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Budget intelligence' };

function toResult(s: { total_budget_inr: string }, items: { proposal_id: number; rank: number; decision: string; allocated_inr: string; beneficiary_share: number; priority_score: string }[]): BudgetResult {
  const funded = items.filter((i) => i.decision === 'funded');
  const allocated = funded.reduce((sum, i) => sum + num(i.allocated_inr), 0);
  const total = num(s.total_budget_inr);
  return {
    strategy: 'balanced',
    totalBudgetInr: total,
    requestedInr: items.reduce((sum, i) => sum + num(i.allocated_inr), 0),
    allocatedInr: allocated,
    unallocatedInr: Math.max(0, total - allocated),
    deferredInr: 0,
    eligibleCount: items.length,
    fundedCount: funded.length,
    deferredCount: items.length - funded.length,
    beneficiariesCovered: funded.reduce((sum, i) => sum + num(i.beneficiary_share), 0),
    householdsCovered: 0,
    totalBeneficiariesRequested: items.reduce((sum, i) => sum + num(i.beneficiary_share), 0),
    budgetUtilisationPct: total > 0 ? Math.round((allocated / total) * 1000) / 10 : 0,
    items: items.map((i) => ({
      proposalId: i.proposal_id,
      rank: i.rank,
      decision: i.decision as 'funded' | 'deferred',
      allocatedInr: num(i.allocated_inr),
      priorityScore: num(i.priority_score),
      expectedBeneficiaries: num(i.beneficiary_share),
      householdsBenefited: 0,
    })),
  };
}

export default async function BudgetPage({
  searchParams,
}: {
  searchParams: Promise<{ scenario?: string; compare?: string; gdistrict?: string; gblock?: string; gpanchayat?: string; gvillage?: string; ghab?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const sp = await searchParams;
  const geo = await resolveGeoFilter(user, sp);
  // Scenarios belong to a district. They follow the selected district, and a
  // scenario from a district outside the officer's jurisdiction is not shown.
  const districtFilter = geo.districtId ?? (user.role === 'super_admin' ? null : user.districtId);
  const scenarios = await listScenarios(districtFilter);
  const options = scenarios.map((s) => ({ id: s.id, code: s.code, name: s.name, totalBudgetInr: num(s.total_budget_inr) }));
  const allowedIds = await allowedDistrictIds(user);
  const districtAllowed = (d: number | null | undefined) => d == null || allowedIds === null || allowedIds.includes(d);

  const requestedId = sp.scenario && /^\d+$/.test(sp.scenario) ? Number(sp.scenario) : scenarios[0]?.id;
  const rawDetail = requestedId ? await getScenarioDetail(requestedId) : null;
  const detail = rawDetail && districtAllowed(rawDetail.scenario.district_id ?? null) ? rawDetail : null;
  const compareId = sp.compare && /^\d+$/.test(sp.compare) && Number(sp.compare) !== requestedId ? Number(sp.compare) : null;
  const rawCompare = compareId ? await getScenarioDetail(compareId) : null;
  const compareDetail = rawCompare && districtAllowed(rawCompare.scenario.district_id ?? null) ? rawCompare : null;
  const canManage = can(user.role, 'budget.manage');

  const result = detail ? toResult(detail.scenario, detail.items) : null;
  const compareResult = compareDetail ? toResult(compareDetail.scenario, compareDetail.items) : null;
  const comparison = result && compareResult ? compareScenarios(result, compareResult) : null;
  const titleByProposal = new Map<number, { code: string; title: string; village: string }>();
  if (detail) for (const i of detail.items) titleByProposal.set(i.proposal_id, { code: i.code, title: i.title, village: i.village_name });
  if (compareDetail) for (const i of compareDetail.items) if (!titleByProposal.has(i.proposal_id)) titleByProposal.set(i.proposal_id, { code: i.code, title: i.title, village: i.village_name });

  return (
    <>
      <PageHeader
        eyebrow="Budget intelligence & what-if planning"
        title="Budget scenarios"
        description="Set a demonstration envelope and see which recommended works fit. The allocator is deterministic and transparent: priority score first, then lower cost, then proposal id; full funding or deferral. These are simulations — never actual government funding decisions."
        actions={
          detail ? (
            <>
              <a href={`/api/reports?type=budget&format=xlsx&scenarioId=${detail.scenario.id}`} className="btn-secondary">
                <Icon name="download" className="h-4 w-4" /> Scenario (Excel)
              </a>
              <a href={`/api/reports?type=budget&format=csv&scenarioId=${detail.scenario.id}`} className="btn-primary">
                <Icon name="download" className="h-4 w-4" /> Scenario (CSV)
              </a>
            </>
          ) : null
        }
      />

      <div className="notice mb-5">
        <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          <span className="font-semibold">Simulation only.</span> Scenario allocations are planning exercises built from indicative costs. They do not sanction, commit or
          represent any government budget. Final decisions rest with authorised officers through the approval workflow.
        </span>
      </div>

      {scenarios.length === 0 ? (
        <div className="card p-6">
          <EmptyState icon="wallet" title="No budget scenarios yet" text="Create recommendations first, then simulate a budget envelope below." />
        </div>
      ) : null}

      {/* Scenario list */}
      {scenarios.length > 0 ? (
        <div className="card mb-5 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-paper-200 px-5 py-3.5">
            <SectionTitle icon="layers" title="Scenarios" sub={`${scenarios.length} simulations · newest first`} />
            <ScenarioCompareForm scenarios={options} scenarioId={requestedId ?? options[0].id} compareId={compareId} />
          </div>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Scenario</th>
                  <th className="text-right">Envelope</th>
                  <th className="text-right">Allocated</th>
                  <th className="text-right">Utilisation</th>
                  <th className="text-right">Funded</th>
                  <th className="text-right">Deferred</th>
                  <th className="text-right">Beneficiaries</th>
                  <th>Created</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {scenarios.map((s) => {
                  const util = num(s.total_budget_inr) > 0 ? (num(s.allocated_inr) / num(s.total_budget_inr)) * 100 : 0;
                  const active = s.id === requestedId;
                  return (
                    <tr key={s.id} className={active ? 'bg-teal-50/50' : undefined}>
                      <td>
                        <Link href={`/budget?scenario=${s.id}`} className="font-medium text-ink-900 hover:text-teal-600">
                          {s.name}
                        </Link>
                        <div className="num text-[10.5px] text-ink-600">
                          {s.code}
                          {s.baseline_scenario_id ? ' · has baseline' : ''}
                        </div>
                      </td>
                      <td className="num text-right">{formatInr(s.total_budget_inr)}</td>
                      <td className="num text-right">{formatInr(s.allocated_inr)}</td>
                      <td className="num text-right">{util.toFixed(1)}%</td>
                      <td className="num text-right text-moss-600">{s.funded_count}</td>
                      <td className="num text-right text-clay-600">{s.deferred_count}</td>
                      <td className="num text-right">{formatInt(s.beneficiaries)}</td>
                      <td className="text-[11.5px] text-ink-600">
                        {s.created_by_name ?? 'System'}
                        <div className="num text-[10.5px]">{formatDate(s.created_at)}</div>
                      </td>
                      <td className="whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <Link href={`/budget?scenario=${s.id}${compareId && compareId !== s.id ? `&compare=${compareId}` : ''}`} className="btn-secondary btn-sm">
                            View
                          </Link>
                          {canManage ? <DeleteScenarioButton id={s.id} code={s.code} /> : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {detail && result ? (
        <>
          {/* KPIs */}
          <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Budget envelope" value={formatInr(result.totalBudgetInr)} sub={detail.scenario.code} icon="wallet" accent="ink" />
            <StatCard label="Allocated" value={formatInr(result.allocatedInr)} sub={`${result.budgetUtilisationPct}% of envelope`} icon="check" accent="teal" />
            <StatCard label="Unallocated" value={formatInr(result.unallocatedInr)} sub="Remaining after greedy pass" icon="info" accent="ink" />
            <StatCard label="Works funded" value={result.fundedCount} sub={`of ${result.eligibleCount} eligible proposals`} icon="target" accent="moss" />
            <StatCard label="Works deferred" value={result.deferredCount} sub="Do not fit the envelope" icon="alert" accent="clay" />
            <StatCard label="Beneficiaries covered" value={formatInt(result.beneficiariesCovered)} sub={`${result.totalBeneficiariesRequested > 0 ? Math.round((result.beneficiariesCovered / result.totalBeneficiariesRequested) * 100) : 0}% of requested beneficiary touchpoints`} icon="users" accent="saffron" />
          </div>

          {/* Comparison */}
          {comparison && compareDetail && compareResult ? (
            <div className="card mb-5 p-5">
              <SectionTitle
                icon="chart"
                title={`Comparison: ${detail.scenario.code} vs ${compareDetail.scenario.code}`}
                sub={`“${compareDetail.scenario.name}” compared against “${detail.scenario.name}”. Positive numbers mean the compared scenario is higher.`}
              />
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {[
                  { label: 'Envelope change', value: formatInr(comparison.budgetDeltaInr) },
                  { label: 'Allocated change', value: formatInr(comparison.allocatedDeltaInr) },
                  { label: 'Funded works', value: `${comparison.fundedDelta >= 0 ? '+' : ''}${comparison.fundedDelta}` },
                  { label: 'Deferred works', value: `${comparison.deferredDelta >= 0 ? '+' : ''}${comparison.deferredDelta}` },
                  { label: 'Beneficiaries covered', value: `${comparison.beneficiariesDelta >= 0 ? '+' : ''}${formatInt(comparison.beneficiariesDelta)}` },
                ].map((c) => (
                  <div key={c.label} className="rounded-xl bg-paper-50 px-3 py-2.5">
                    <div className="eyebrow">{c.label}</div>
                    <div className="num mt-1 text-base font-medium text-ink-900">{c.value}</div>
                  </div>
                ))}
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div>
                  <div className="eyebrow mb-1.5">Newly funded in {compareDetail.scenario.code} ({comparison.newlyFunded.length})</div>
                  {comparison.newlyFunded.length === 0 ? (
                    <p className="text-xs text-ink-600">No additional works fit the compared envelope.</p>
                  ) : (
                    <ul className="space-y-1.5 text-[11.5px]">
                      {comparison.newlyFunded.slice(0, 8).map((id) => {
                        const p = titleByProposal.get(id);
                        return p ? (
                          <li key={id} className="flex items-start gap-1.5">
                            <span className="mt-0.5 rounded bg-moss-50 px-1.5 py-0.5 font-mono text-[10px] text-moss-600">{p.code}</span>
                            <span className="text-ink-700">{p.title} · {p.village}</span>
                          </li>
                        ) : null;
                      })}
                    </ul>
                  )}
                </div>
                <div>
                  <div className="eyebrow mb-1.5">Dropped (deferred) in {compareDetail.scenario.code} ({comparison.newlyDeferred.length})</div>
                  {comparison.newlyDeferred.length === 0 ? (
                    <p className="text-xs text-ink-600">No works funded in {detail.scenario.code} are lost in the compared scenario.</p>
                  ) : (
                    <ul className="space-y-1.5 text-[11.5px]">
                      {comparison.newlyDeferred.slice(0, 8).map((id) => {
                        const p = titleByProposal.get(id);
                        return p ? (
                          <li key={id} className="flex items-start gap-1.5">
                            <span className="mt-0.5 rounded bg-clay-50 px-1.5 py-0.5 font-mono text-[10px] text-clay-600">{p.code}</span>
                            <span className="text-ink-700">{p.title} · {p.village}</span>
                          </li>
                        ) : null;
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {/* Allocation detail */}
          <div className="card mb-5 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-paper-200 px-5 py-3.5">
              <SectionTitle
                icon="wallet"
                title={`${detail.scenario.code} — ${detail.scenario.name}`}
                sub={`${detail.scenario.description ?? ''}${detail.scenario.description ? ' · ' : ''}Envelope ${formatInr(num(detail.scenario.total_budget_inr))} · created by ${detail.scenario.created_by_name ?? 'system'} on ${formatDate(detail.scenario.created_at)}`}
              />
              <span className="badge-saffron">Simulation — not a funding decision</span>
            </div>
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Priority rank</th>
                    <th>Decision</th>
                    <th>Proposed work</th>
                    <th className="text-right">Priority</th>
                    <th className="text-right">Est. cost</th>
                    <th className="text-right">Allocated</th>
                    <th className="text-right">Beneficiaries covered</th>
                    <th>Proposal status</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.items.map((i) => (
                    <tr key={i.proposal_id} className={i.decision === 'deferred' ? 'bg-paper-50/40' : undefined}>
                      <td className="num text-ink-600">#{i.rank}</td>
                      <td>
                        <span className={i.decision === 'funded' ? 'badge-moss' : 'badge-clay'}>{i.decision === 'funded' ? 'Funded' : 'Deferred'}</span>
                      </td>
                      <td className="max-w-[380px]">
                        <div className="font-medium text-ink-900">{i.title}</div>
                        <div className="text-[11px] text-ink-600">
                          <span className="num">{i.code}</span> · {i.village_name} · {i.category_name}
                        </div>
                      </td>
                      <td className="num text-right">{formatScore(i.priority_score)}</td>
                      <td className="num whitespace-nowrap text-right">{formatInr(i.estimated_cost_inr)}</td>
                      <td className="num whitespace-nowrap text-right font-medium">{i.decision === 'funded' ? formatInr(i.allocated_inr) : '—'}</td>
                      <td className="num text-right">{i.decision === 'funded' ? formatInt(i.beneficiary_share) : '—'}</td>
                      <td>
                        <Link href={`/recommendations?focus=${i.proposal_id}`} className="link text-[11.5px]">
                          {PROPOSAL_STATUS_LABELS[i.status] ?? i.status}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-paper-200 bg-paper-50/50 px-5 py-3 text-[11.5px] leading-relaxed text-ink-600">
              <span className="font-medium text-ink-800">Allocation rule.</span> Eligible proposals = status Proposed, Submitted, Under review or Approved. Rank by priority
              score (desc), then estimated cost (asc), then proposal id. A work is funded only if its full estimated cost fits the remaining envelope; otherwise it is
              deferred. Deferred works are not lost — they remain proposals that can be submitted in the next plan cycle.
            </div>
          </div>
        </>
      ) : null}

      {canManage ? (
        <div className="grid gap-5 xl:grid-cols-[1.2fr_1fr]">
          <ScenarioForm scenarios={options} districtId={districtFilter} />
          <div className="card p-5">
            <SectionTitle icon="info" title="What-if prompts for the demonstration" />
            <ul className="space-y-2 text-[12px] leading-relaxed text-ink-600">
              <li>• Cut the envelope by 40% and look at which works are deferred first — they are the lowest-scoring or most expensive ones, not an arbitrary list.</li>
              <li>• Compare the constrained and expanded envelopes to see the marginal beneficiary gain of each extra crore.</li>
              <li>• Send a deferred high-priority work back through assessment or ask the assistant to explain why it was deferred.</li>
              <li>• Remember: a funded line in a scenario is still only a proposal until an officer approves it.</li>
            </ul>
          </div>
        </div>
      ) : null}
    </>
  );
}
