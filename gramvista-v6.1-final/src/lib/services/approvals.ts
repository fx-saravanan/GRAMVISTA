import { query, withTransaction } from '@/lib/db/client';
import { can } from '@/lib/auth/permissions';
import { canAccessVillage } from '@/lib/auth/scope';
import { logAudit } from '@/lib/services/audit';
import type { SessionUser } from '@/lib/auth/session';
import { DECISION_LABELS } from '@/lib/constants';
import { num } from '@/lib/format';
import { ACTION_LABELS, TRANSITIONS, availableActions, type DecisionAction, type TransitionRule } from '@/lib/approval-rules';

export { ACTION_LABELS, TRANSITIONS, availableActions };
export type { DecisionAction, TransitionRule };

// ===========================================================================
// Officer review and approval workflow.
//   proposed -> submitted -> under_review -> approved | rejected | revision_requested
//   revision_requested -> submitted (after the proposer reworks the draft)
// Human officers keep final authority. A proposal cannot be decided by the
// officer who generated it, and rejection / revision need a written comment.
// ===========================================================================

export async function decideProposal(
  proposalId: number,
  action: DecisionAction,
  rawComment: string | null | undefined,
  actor: SessionUser,
): Promise<{ ok: true; status: string; message: string } | { ok: false; error: string; status: number }> {
  const rule = TRANSITIONS[action];
  if (!rule) return { ok: false, error: 'Unknown decision.', status: 400 };
  if (!can(actor.role, rule.permission)) {
    return { ok: false, error: 'Your role is not allowed to perform this action.', status: 403 };
  }
  const comment = (rawComment ?? '').trim();
  if ((action === 'reject' || action === 'request_revision') && comment.length < 5) {
    return { ok: false, error: 'A written comment of at least 5 characters is required for this decision.', status: 400 };
  }
  if (comment.length > 2000) return { ok: false, error: 'Comment must be 2000 characters or fewer.', status: 400 };

  const rows = await query<{
    id: number;
    village_id: number;
    code: string;
    status: string;
    generated_by: number | null;
    estimated_cost_inr: string;
    title: string;
  }>(`SELECT id, village_id, code, status, generated_by, estimated_cost_inr, title FROM development_proposals WHERE id = $1`, [proposalId]);
  const p = rows[0];
  if (!p) return { ok: false, error: 'Proposal not found.', status: 404 };
  if (!(await canAccessVillage(actor, p.village_id))) {
    return { ok: false, error: 'This proposal is outside your jurisdiction.', status: 403 };
  }
  if (!rule.from.includes(p.status)) {
    return { ok: false, error: `Cannot ${ACTION_LABELS[action].toLowerCase()} a proposal that is currently "${p.status}".`, status: 409 };
  }
  if (rule.selfDecision && p.generated_by === actor.id) {
    return { ok: false, error: 'You generated this proposal. Another authorised officer must review and decide it.', status: 403 };
  }

  await withTransaction(async (q) => {
    await q.query(`UPDATE development_proposals SET status = $2, updated_at = now() WHERE id = $1`, [proposalId, rule.to]);
    await q.query(
      `INSERT INTO approval_records (proposal_id, officer_id, decision, from_status, to_status, comment, approved_cost_inr)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        proposalId,
        actor.id,
        rule.to,
        p.status,
        rule.to,
        comment || null,
        rule.to === 'approved' ? num(p.estimated_cost_inr) : null,
      ],
    );
  });

  await logAudit(
    actor,
    `proposal.${rule.to}`,
    'development_proposal',
    proposalId,
    `${p.code}: ${DECISION_LABELS[rule.to]} by ${actor.name}.`,
    { from: p.status, to: rule.to, comment: comment || null },
  );

  return { ok: true, status: rule.to, message: `${p.code}: ${DECISION_LABELS[rule.to]}.` };
}
