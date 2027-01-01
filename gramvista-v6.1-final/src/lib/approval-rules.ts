import type { Permission } from '@/lib/auth/permissions';

// Client-safe approval workflow rules (no database imports).

export type DecisionAction = 'submit' | 'start_review' | 'approve' | 'reject' | 'request_revision';

export const ACTION_LABELS: Record<DecisionAction, string> = {
  submit: 'Submit for review',
  start_review: 'Take up for review',
  approve: 'Approve',
  reject: 'Reject',
  request_revision: 'Request revision',
};

export interface TransitionRule {
  from: string[];
  to: string;
  permission: Permission;
  selfDecision?: boolean;
}

export const TRANSITIONS: Record<DecisionAction, TransitionRule> = {
  submit: { from: ['proposed', 'revision_requested'], to: 'submitted', permission: 'recommendations.submit' },
  start_review: { from: ['submitted'], to: 'under_review', permission: 'approvals.decide', selfDecision: true },
  approve: { from: ['submitted', 'under_review'], to: 'approved', permission: 'approvals.decide', selfDecision: true },
  reject: { from: ['submitted', 'under_review'], to: 'rejected', permission: 'approvals.decide', selfDecision: true },
  request_revision: { from: ['submitted', 'under_review'], to: 'revision_requested', permission: 'approvals.decide', selfDecision: true },
};

export function availableActions(status: string, isGenerator: boolean, canDecide: boolean, canSubmit: boolean): DecisionAction[] {
  const out: DecisionAction[] = [];
  for (const action of Object.keys(TRANSITIONS) as DecisionAction[]) {
    const rule = TRANSITIONS[action];
    if (!rule.from.includes(status)) continue;
    if (action === 'submit') {
      if (canSubmit) out.push(action);
      continue;
    }
    if (!canDecide) continue;
    if (rule.selfDecision && isGenerator) continue;
    out.push(action);
  }
  return out;
}

export function needsComment(action: DecisionAction): boolean {
  return action === 'reject' || action === 'request_revision';
}
