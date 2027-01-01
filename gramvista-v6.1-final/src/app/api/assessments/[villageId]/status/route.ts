import { one, query } from '@/lib/db/client';
import { requireUser, readJson, ok, fail, serverError } from '@/lib/api';
import { canAccessVillage } from '@/lib/auth/scope';
import { recomputeVillage } from '@/lib/services/recompute';
import { logAudit } from '@/lib/services/audit';
import { can } from '@/lib/auth/permissions';

// POST /api/assessments/[villageId]/status  { action: 'submit' | 'approve' | 'reopen', comment? }
export async function POST(req: Request, ctx: { params: Promise<{ villageId: string }> }) {
  const { user, response } = await requireUser();
  if (!user) return response;
  const villageId = Number((await ctx.params).villageId);
  if (!Number.isInteger(villageId) || villageId <= 0) return fail('Invalid village id.', 400);
  if (!(await canAccessVillage(user, villageId))) return fail('This village is outside your jurisdiction.', 403);

  const body = await readJson<{ action?: string; comment?: string }>(req);
  const action = body?.action;
  if (action !== 'submit' && action !== 'approve' && action !== 'reopen') return fail('Unknown action.', 400);

  try {
    const a = await one<{ id: number; status: string; round: number }>(
      `SELECT id, status, round FROM assessments WHERE village_id = $1 ORDER BY round DESC, id DESC LIMIT 1`,
      [villageId],
    );
    if (!a) return fail('No assessment exists yet for this village.', 400);
    const village = await one<{ name: string }>(`SELECT name FROM villages WHERE id = $1`, [villageId]);

    if (action === 'submit') {
      if (!can(user.role, 'assessments.submit')) return fail('Your role cannot submit assessments.', 403);
      if (a.status !== 'draft' && a.status !== 'submitted') return fail(`Assessment is already "${a.status}" and cannot be submitted again.`, 409);
      await query(`UPDATE assessments SET status = 'submitted', submitted_at = now(), assessed_by = $2, updated_at = now() WHERE id = $1`, [a.id, user.id]);
      const rec = await recomputeVillage(villageId);
      await logAudit(user, 'assessment.submitted', 'assessment', a.id, `Assessment round ${a.round} for ${village?.name} submitted for review. Priority ${rec.score} (${rec.band}).`, { villageId, verifiedGaps: rec.verifiedGaps, dataGaps: rec.dataGaps });
      return ok({ ok: true, status: 'submitted', recompute: rec, message: 'Assessment submitted. Gaps and priority scores were recalculated.' });
    }

    if (action === 'approve') {
      if (!can(user.role, 'approvals.decide')) return fail('Your role cannot approve assessments.', 403);
      if (a.status !== 'submitted' && a.status !== 'under_review') return fail(`Only a submitted assessment can be approved (current status: ${a.status}).`, 409);
      await query(`UPDATE assessments SET status = 'approved', approved_at = now(), approved_by = $2, updated_at = now() WHERE id = $1`, [a.id, user.id]);
      await logAudit(user, 'assessment.approved', 'assessment', a.id, `Assessment round ${a.round} for ${village?.name} approved by ${user.name}.`, { villageId });
      return ok({ ok: true, status: 'approved', message: 'Assessment approved.' });
    }

    // reopen
    if (!can(user.role, 'assessments.edit')) return fail('Your role cannot reopen assessments.', 403);
    if (a.status === 'draft') return fail('Assessment is already a draft.', 409);
    await query(`UPDATE assessments SET status = 'draft', approved_at = NULL, approved_by = NULL, updated_at = now() WHERE id = $1`, [a.id]);
    await logAudit(user, 'assessment.reopened', 'assessment', a.id, `Assessment round ${a.round} for ${village?.name} reopened for editing by ${user.name}.`, { villageId });
    return ok({ ok: true, status: 'draft', message: 'Assessment reopened for editing.' });
  } catch (e) {
    return serverError(e, 'Could not update the assessment status.');
  }
}
