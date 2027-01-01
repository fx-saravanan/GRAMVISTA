import { requireUser, parseId, ok, fail, serverError } from '@/lib/api';
import { deleteScenario } from '@/lib/services/budget';

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireUser('budget.manage');
  if (!user) return response;
  const id = parseId((await ctx.params).id);
  if (!id) return fail('Invalid scenario id.', 400);
  try {
    const res = await deleteScenario(id, user);
    if (!res.ok) return fail(res.error, 404);
    return ok({ ok: true, message: 'Scenario deleted.' });
  } catch (e) {
    return serverError(e, 'Could not delete the scenario.');
  }
}
