import { requireUser, readJson, parseId, ok, fail, serverError } from '@/lib/api';
import { decideProposal, type DecisionAction } from '@/lib/services/approvals';
import { getProposalWithHistory } from '@/lib/queries/proposals';
import { canAccessVillage } from '@/lib/auth/scope';

const ACTIONS: DecisionAction[] = ['submit', 'start_review', 'approve', 'reject', 'request_revision'];

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireUser('recommendations.submit');
  if (!user) return response;
  const id = parseId((await ctx.params).id);
  if (!id) return fail('Invalid proposal id.', 400);
  const data = await getProposalWithHistory(id);
  if (!data) return fail('Proposal not found.', 404);
  if (!(await canAccessVillage(user, data.proposal.villageId))) return fail('This proposal is outside your jurisdiction.', 403);
  return ok(data);
}

// POST /api/proposals/[id]/decision  { action, comment? }
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireUser();
  if (!user) return response;
  const id = parseId((await ctx.params).id);
  if (!id) return fail('Invalid proposal id.', 400);
  const body = await readJson<{ action?: string; comment?: string }>(req);
  if (!body || !ACTIONS.includes(body.action as DecisionAction)) return fail('Unknown decision action.', 400);
  try {
    const res = await decideProposal(id, body.action as DecisionAction, body.comment, user);
    if (!res.ok) return fail(res.error, res.status);
    return ok({ ok: true, status: res.status, message: res.message });
  } catch (e) {
    return serverError(e, 'Could not record the decision.');
  }
}
