import { requireUser, readJson, ok, fail, serverError } from '@/lib/api';
import { updatePriorityWeights } from '@/lib/services/priority';

// PUT /api/priority/config  { weights: {...}, note? }
export async function PUT(req: Request) {
  const { user, response } = await requireUser('priority.configure');
  if (!user) return response;
  const body = await readJson<{ weights?: unknown; note?: string }>(req);
  if (!body || !body.weights) return fail('Weights are required.', 400);
  try {
    const res = await updatePriorityWeights(body.weights, (body.note ?? '').trim().slice(0, 300) || null, user);
    if (!res.ok) return fail(res.error, 400);
    return ok({
      ok: true,
      version: res.version,
      villagesRecomputed: res.villagesRecomputed,
      message: `Weights saved as version ${res.version}. ${res.villagesRecomputed} villages and all gap scores were recalculated.`,
    });
  } catch (e) {
    return serverError(e, 'Could not update the priority weights.');
  }
}
