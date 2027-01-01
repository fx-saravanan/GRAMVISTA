import { query, withTransaction } from '@/lib/db/client';
import { allocateBudget, BUDGET_STRATEGIES, type BudgetCandidate, type BudgetStrategy } from '@/lib/engines/budget-engine';
import { logAudit } from '@/lib/services/audit';
import type { SessionUser } from '@/lib/auth/session';
import { resolveDistrictId, geoVillagePredicate, type GeoFilter } from '@/lib/auth/scope';
import { num } from '@/lib/format';

export interface ScenarioInput {
  name: string;
  description?: string | null;
  totalBudgetInr: number;
  strategy?: BudgetStrategy;
  baselineScenarioId?: number | null;
  /** District selected in the geographic context. Must be inside the actor's jurisdiction. */
  districtId?: number | null;
}

export async function loadEligibleCandidates(user: SessionUser, geo?: GeoFilter): Promise<BudgetCandidate[]> {
  const params: unknown[] = [];
  const scope = await geoVillagePredicate(user, geo, 'pr.village_id', params);
  const rows = await query<{
    id: number;
    village_id: number;
    code: string;
    title: string;
    status: string;
    category_code: string;
    priority_score: string | number;
    estimated_cost_inr: string | number;
    expected_beneficiaries: number;
    households_benefited: number;
  }>(
    `SELECT pr.id, pr.village_id, pr.code, pr.title, pr.status, c.code AS category_code,
            pr.priority_score, pr.estimated_cost_inr,
            pr.expected_beneficiaries, pr.households_benefited
       FROM development_proposals pr
       JOIN infrastructure_categories c ON c.id = pr.category_id
      WHERE pr.status IN ('proposed','submitted','under_review','approved') AND ${scope}
      ORDER BY pr.priority_score DESC, pr.estimated_cost_inr ASC, pr.id ASC`,
    params,
  );
  return rows.map((r) => ({
    proposalId: r.id,
    villageId: r.village_id,
    code: r.code,
    title: r.title,
    status: r.status,
    categoryCode: r.category_code,
    priorityScore: num(r.priority_score),
    estimatedCostInr: num(r.estimated_cost_inr),
    expectedBeneficiaries: num(r.expected_beneficiaries),
    householdsBenefited: num(r.households_benefited),
  }));
}

export async function createScenario(
  input: ScenarioInput,
  actor: SessionUser,
): Promise<{ ok: true; id: number; code: string; strategy: BudgetStrategy; funded: number; deferred: number; allocatedInr: number } | { ok: false; error: string }> {
  const name = (input.name ?? '').trim();
  if (name.length < 3) return { ok: false, error: 'Scenario name must be at least 3 characters.' };
  if (name.length > 120) return { ok: false, error: 'Scenario name must be 120 characters or fewer.' };
  const budget = Number(input.totalBudgetInr);
  if (!Number.isFinite(budget) || budget < 0) return { ok: false, error: 'Budget must be a non-negative number.' };
  if (budget > 1e13) return { ok: false, error: 'Budget is unrealistically large.' };
  const strategy: BudgetStrategy =
    input.strategy && (BUDGET_STRATEGIES as readonly string[]).includes(input.strategy) ? input.strategy : 'balanced';

  const districtId = await resolveDistrictId(actor, input.districtId ?? null);
  const candidates = await loadEligibleCandidates(actor, { districtId });
  if (candidates.length === 0) {
    return { ok: false, error: 'There are no eligible proposals yet for this district. Generate development recommendations first.' };
  }
  const result = allocateBudget(candidates, Math.round(budget), strategy);

  let baselineId: number | null = null;
  if (input.baselineScenarioId) {
    const base = await query<{ id: number }>(`SELECT id FROM budget_scenarios WHERE id = $1`, [input.baselineScenarioId]);
    if (base.length === 0) return { ok: false, error: 'Baseline scenario not found.' };
    baselineId = base[0].id;
  }

  const created = await withTransaction(async (q) => {
    const countRes = await q.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM budget_scenarios`);
    const seq = num(countRes.rows[0]?.c) + 1;
    const code = `BUD-${new Date().getFullYear()}-${String(seq).padStart(3, '0')}`;
    const ins = await q.query<{ id: number }>(
      `INSERT INTO budget_scenarios (code, name, description, district_id, total_budget_inr, strategy, baseline_scenario_id, is_synthetic, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8) RETURNING id`,
      [code, name, input.description?.trim() || null, districtId, result.totalBudgetInr, strategy, baselineId, actor.id],
    );
    const id = ins.rows[0].id;
    for (const item of result.items) {
      await q.query(
        `INSERT INTO budget_scenario_items (scenario_id, proposal_id, rank, allocated_inr, decision, beneficiary_share, priority_score)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [id, item.proposalId, item.rank, item.allocatedInr, item.decision, item.decision === 'funded' ? item.expectedBeneficiaries : 0, item.priorityScore],
      );
    }
    return { id, code };
  });

  await logAudit(
    actor,
    'budget.scenario.created',
    'budget_scenario',
    created.id,
    `Budget scenario ${created.code} "${name}" (${strategy}) created with ${result.totalBudgetInr.toLocaleString('en-IN')} INR: ${result.fundedCount} funded, ${result.deferredCount} deferred.`,
    {
      scenarioId: created.id,
      strategy,
      budget: result.totalBudgetInr,
      funded: result.fundedCount,
      deferred: result.deferredCount,
      allocated: result.allocatedInr,
      baselineScenarioId: baselineId,
    },
  );

  return { ok: true, id: created.id, code: created.code, strategy, funded: result.fundedCount, deferred: result.deferredCount, allocatedInr: result.allocatedInr };
}

export async function listScenarios(districtId: number | null) {
  const params: unknown[] = [];
  let where = 'TRUE';
  if (districtId !== null) {
    params.push(districtId);
    where = 's.district_id = $1';
  }
  return query<{
    id: number;
    code: string;
    name: string;
    description: string | null;
    strategy: string;
    total_budget_inr: string;
    baseline_scenario_id: number | null;
    created_at: string;
    created_by_name: string | null;
    funded_count: number;
    deferred_count: number;
    allocated_inr: string;
    beneficiaries: string;
    eligible_count: number;
  }>(
    `SELECT s.id, s.code, s.name, s.description, COALESCE(s.strategy, 'balanced') AS strategy,
            s.total_budget_inr, s.baseline_scenario_id, s.created_at,
            u.name AS created_by_name,
            COUNT(*) FILTER (WHERE i.decision = 'funded')::int AS funded_count,
            COUNT(*) FILTER (WHERE i.decision = 'deferred')::int AS deferred_count,
            COALESCE(SUM(i.allocated_inr), 0)::text AS allocated_inr,
            COALESCE(SUM(i.beneficiary_share), 0)::text AS beneficiaries,
            COUNT(i.id)::int AS eligible_count
       FROM budget_scenarios s
       LEFT JOIN users u ON u.id = s.created_by
       LEFT JOIN budget_scenario_items i ON i.scenario_id = s.id
      WHERE ${where}
      GROUP BY s.id, u.name
      ORDER BY s.created_at DESC, s.id DESC`,
    params,
  );
}

export interface ScenarioItemRow {
  proposal_id: number;
  rank: number;
  decision: 'funded' | 'deferred';
  allocated_inr: string;
  beneficiary_share: number;
  priority_score: string;
  priority_band: string;
  code: string;
  title: string;
  status: string;
  estimated_cost_inr: string;
  expected_beneficiaries: number;
  households_benefited: number;
  village_id: number;
  village_name: string;
  category_name: string;
}

export async function getScenarioDetail(id: number) {
  const rows = await query<{
    id: number;
    code: string;
    name: string;
    description: string | null;
    strategy: string;
    total_budget_inr: string;
    baseline_scenario_id: number | null;
    created_at: string;
    created_by_name: string | null;
    is_synthetic: boolean;
    district_id: number | null;
  }>(
    `SELECT s.id, s.code, s.name, s.description, COALESCE(s.strategy, 'balanced') AS strategy,
            s.total_budget_inr, s.baseline_scenario_id, s.created_at,
            s.is_synthetic, s.district_id, u.name AS created_by_name
       FROM budget_scenarios s LEFT JOIN users u ON u.id = s.created_by WHERE s.id = $1`,
    [id],
  );
  const scenario = rows[0];
  if (!scenario) return null;
  const items = await query<ScenarioItemRow>(
    `SELECT i.proposal_id, i.rank, i.decision, i.allocated_inr, i.beneficiary_share, i.priority_score,
            pr.priority_band, pr.code, pr.title, pr.status, pr.estimated_cost_inr, pr.expected_beneficiaries,
            pr.households_benefited, pr.village_id, v.name AS village_name, c.name AS category_name
       FROM budget_scenario_items i
       JOIN development_proposals pr ON pr.id = i.proposal_id
       JOIN villages v ON v.id = pr.village_id
       JOIN infrastructure_categories c ON c.id = pr.category_id
      WHERE i.scenario_id = $1
      ORDER BY i.rank ASC`,
    [id],
  );
  return { scenario, items };
}

/** District that owns a scenario (null when unassigned or not found). */
export async function getScenarioDetailDistrict(id: number): Promise<number | null> {
  const rows = await query<{ district_id: number | null }>(`SELECT district_id FROM budget_scenarios WHERE id = $1`, [id]);
  return rows[0] ? (rows[0].district_id == null ? null : num(rows[0].district_id)) : null;
}

export async function deleteScenario(id: number, actor: SessionUser): Promise<{ ok: true } | { ok: false; error: string }> {
  const rows = await query<{ id: number; code: string; name: string }>(`SELECT id, code, name FROM budget_scenarios WHERE id = $1`, [id]);
  if (rows.length === 0) return { ok: false, error: 'Scenario not found.' };
  await query(`DELETE FROM budget_scenarios WHERE id = $1`, [id]);
  await logAudit(actor, 'budget.scenario.deleted', 'budget_scenario', id, `Budget scenario ${rows[0].code} deleted.`, { id });
  return { ok: true };
}
