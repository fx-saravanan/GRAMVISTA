import { requireUser, readJson, ok, fail, serverError } from '@/lib/api';
import { createScenario } from '@/lib/services/budget';
import { canAccessDistrict } from '@/lib/geo-scope';
import { BUDGET_STRATEGIES, type BudgetStrategy } from '@/lib/engines/budget-engine';

// POST /api/budget/scenarios  { name, description?, totalBudgetInr, strategy?, baselineScenarioId?, districtId? }
export async function POST(req: Request) {
  const { user, response } = await requireUser('budget.manage');
  if (!user) return response;
  const body = await readJson<{
    name?: string;
    description?: string;
    totalBudgetInr?: number;
    strategy?: string;
    baselineScenarioId?: number | null;
    districtId?: number | null;
  }>(req);
  if (!body) return fail('Invalid request body.', 400);
  try {
    const districtId = body.districtId ? Number(body.districtId) : null;
    if (districtId != null && !(await canAccessDistrict(user, districtId))) {
      return fail('This district is outside your jurisdiction.', 403);
    }
    const strategy: BudgetStrategy =
      body.strategy && (BUDGET_STRATEGIES as readonly string[]).includes(body.strategy)
        ? (body.strategy as BudgetStrategy)
        : 'balanced';
    const res = await createScenario(
      {
        name: body.name ?? '',
        description: body.description ?? null,
        totalBudgetInr: Number(body.totalBudgetInr),
        strategy,
        baselineScenarioId: body.baselineScenarioId ? Number(body.baselineScenarioId) : null,
        districtId,
      },
      user,
    );
    if (!res.ok) return fail(res.error, 400);
    return ok({
      ok: true,
      id: res.id,
      code: res.code,
      strategy: res.strategy,
      message: `Scenario ${res.code} (${res.strategy}) created: ${res.funded} works funded (${res.allocatedInr.toLocaleString('en-IN')} INR), ${res.deferred} deferred.`,
    });
  } catch (e) {
    return serverError(e, 'Could not create the budget scenario.');
  }
}
