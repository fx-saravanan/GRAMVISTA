import { requireUser, readJson, ok, fail, serverError } from '@/lib/api';
import { deleteProject, updateProject } from '@/lib/services/projects';

// PATCH /api/projects/[id]
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireUser('budget.manage');
  if (!user) return response;
  const { id } = await ctx.params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return fail('Invalid project ID.', 400);
  const body = await readJson<Record<string, unknown>>(req);
  if (!body) return fail('Invalid request body.', 400);
  try {
    const res = await updateProject(numId, body, user);
    if (!res.ok) return fail(res.error, res.status ?? 400);
    return ok({ ok: true, message: 'Project updated.' });
  } catch (e) {
    return serverError(e, 'Could not update project.');
  }
}

// DELETE /api/projects/[id]
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireUser('budget.manage');
  if (!user) return response;
  const { id } = await ctx.params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return fail('Invalid project ID.', 400);
  try {
    const res = await deleteProject(numId, user);
    if (!res.ok) return fail(res.error, res.status ?? 400);
    return ok({ ok: true, message: 'Project deleted.' });
  } catch (e) {
    return serverError(e, 'Could not delete project.');
  }
}
