// ===========================================================================
// Budget intelligence engine. Deterministic greedy allocation across 6 planning
// strategies. Fund each proposal in ranked order when the remaining budget can
// cover its full estimated cost; otherwise defer it. No partial funding.
// Simulated allocations are planning scenarios, never official sanctions.
// ===========================================================================

export const ELIGIBLE_PROPOSAL_STATUSES = ['proposed', 'submitted', 'under_review', 'approved'] as const;

export const BUDGET_STRATEGIES = [
  'balanced',
  'urgency',
  'population',
  'equity',
  'basic_services',
  'cost_efficient',
] as const;

export type BudgetStrategy = (typeof BUDGET_STRATEGIES)[number];

export const BUDGET_STRATEGY_META: Record<BudgetStrategy, { label: string; description: string }> = {
  balanced: {
    label: 'Balanced (Priority Score)',
    description: 'Ranks works by the deterministic composite priority score, then lowest cost.',
  },
  urgency: {
    label: 'Urgency-First',
    description: 'Prioritizes highest severity/priority works first, breaking ties by beneficiaries impacted.',
  },
  population: {
    label: 'Population Impact',
    description: 'Maximizes residents reached early by ranking by expected beneficiaries descending.',
  },
  equity: {
    label: 'Equity-Focused',
    description: 'Boosts high-priority works serving smaller or underserved habitations (priority weighted against population bias).',
  },
  basic_services: {
    label: 'Basic Services First',
    description: 'Funds drinking water, sanitation, healthcare, electricity, and roads before secondary categories.',
  },
  cost_efficient: {
    label: 'Cost-Efficient',
    description: 'Ranks by priority-adjusted beneficiaries per rupee to stretch constrained envelopes.',
  },
};

const BASIC_SERVICE_CODES = new Set([
  'drinking_water',
  'sanitation',
  'healthcare',
  'electricity',
  'roads',
  'drainage',
]);

export interface BudgetCandidate {
  proposalId: number;
  villageId: number;
  code: string;
  title: string;
  status: string;
  categoryCode?: string;
  priorityScore: number;
  estimatedCostInr: number;
  expectedBeneficiaries: number;
  householdsBenefited: number;
}

export interface BudgetAllocationItem {
  proposalId: number;
  rank: number;
  decision: 'funded' | 'deferred';
  allocatedInr: number;
  priorityScore: number;
  expectedBeneficiaries: number;
  householdsBenefited: number;
}

export interface BudgetResult {
  strategy: BudgetStrategy;
  totalBudgetInr: number;
  requestedInr: number;
  allocatedInr: number;
  unallocatedInr: number;
  deferredInr: number;
  eligibleCount: number;
  fundedCount: number;
  deferredCount: number;
  beneficiariesCovered: number;
  householdsCovered: number;
  totalBeneficiariesRequested: number;
  budgetUtilisationPct: number;
  items: BudgetAllocationItem[];
}

const paise = (n: number) => Math.round(n * 100);

function rankCandidates(eligible: BudgetCandidate[], strategy: BudgetStrategy): BudgetCandidate[] {
  return [...eligible].sort((a, b) => {
    if (strategy === 'urgency') {
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      if (b.expectedBeneficiaries !== a.expectedBeneficiaries) return b.expectedBeneficiaries - a.expectedBeneficiaries;
      return a.proposalId - b.proposalId;
    }
    if (strategy === 'population') {
      if (b.expectedBeneficiaries !== a.expectedBeneficiaries) return b.expectedBeneficiaries - a.expectedBeneficiaries;
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      return a.proposalId - b.proposalId;
    }
    if (strategy === 'equity') {
      const aEq = a.priorityScore * 1.15 - Math.min(15, a.expectedBeneficiaries / 400);
      const bEq = b.priorityScore * 1.15 - Math.min(15, b.expectedBeneficiaries / 400);
      if (bEq !== aEq) return bEq - aEq;
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      return a.proposalId - b.proposalId;
    }
    if (strategy === 'basic_services') {
      const aBasic = a.categoryCode && BASIC_SERVICE_CODES.has(a.categoryCode) ? 1 : 0;
      const bBasic = b.categoryCode && BASIC_SERVICE_CODES.has(b.categoryCode) ? 1 : 0;
      if (bBasic !== aBasic) return bBasic - aBasic;
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      return a.estimatedCostInr - b.estimatedCostInr || a.proposalId - b.proposalId;
    }
    if (strategy === 'cost_efficient') {
      const aEff = (Math.max(1, a.expectedBeneficiaries) * (a.priorityScore / 50)) / Math.max(1, a.estimatedCostInr);
      const bEff = (Math.max(1, b.expectedBeneficiaries) * (b.priorityScore / 50)) / Math.max(1, b.estimatedCostInr);
      if (bEff !== aEff) return bEff - aEff;
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      return a.proposalId - b.proposalId;
    }
    // balanced (default — exact backward-compatible ranking)
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    if (a.estimatedCostInr !== b.estimatedCostInr) return a.estimatedCostInr - b.estimatedCostInr;
    return a.proposalId - b.proposalId;
  });
}

export function allocateBudget(
  candidates: BudgetCandidate[],
  totalBudgetInr: number,
  strategy: BudgetStrategy = 'balanced',
): BudgetResult {
  const budget = Math.max(0, Math.round(totalBudgetInr));
  const safeStrategy: BudgetStrategy = (BUDGET_STRATEGIES as readonly string[]).includes(strategy) ? strategy : 'balanced';
  const eligible = candidates.filter((c) => (ELIGIBLE_PROPOSAL_STATUSES as readonly string[]).includes(c.status));
  const ranked = rankCandidates(eligible, safeStrategy);

  let remaining = paise(budget);
  const items: BudgetAllocationItem[] = [];
  let allocated = 0;
  let deferred = 0;
  let fundedCount = 0;
  let deferredCount = 0;
  let beneficiaries = 0;
  let households = 0;
  let requestedBeneficiaries = 0;

  ranked.forEach((c, idx) => {
    const cost = Math.max(0, Math.round(c.estimatedCostInr));
    const costPaise = paise(cost);
    requestedBeneficiaries += Math.max(0, Math.round(c.expectedBeneficiaries));
    if (costPaise <= remaining) {
      remaining -= costPaise;
      allocated += cost;
      fundedCount += 1;
      beneficiaries += Math.max(0, Math.round(c.expectedBeneficiaries));
      households += Math.max(0, Math.round(c.householdsBenefited));
      items.push({
        proposalId: c.proposalId,
        rank: idx + 1,
        decision: 'funded',
        allocatedInr: cost,
        priorityScore: c.priorityScore,
        expectedBeneficiaries: Math.max(0, Math.round(c.expectedBeneficiaries)),
        householdsBenefited: Math.max(0, Math.round(c.householdsBenefited)),
      });
    } else {
      deferred += cost;
      deferredCount += 1;
      items.push({
        proposalId: c.proposalId,
        rank: idx + 1,
        decision: 'deferred',
        allocatedInr: 0,
        priorityScore: c.priorityScore,
        expectedBeneficiaries: Math.max(0, Math.round(c.expectedBeneficiaries)),
        householdsBenefited: 0,
      });
    }
  });

  const requested = eligible.reduce((s, c) => s + Math.max(0, Math.round(c.estimatedCostInr)), 0);

  return {
    strategy: safeStrategy,
    totalBudgetInr: budget,
    requestedInr: requested,
    allocatedInr: allocated,
    unallocatedInr: Math.round(remaining / 100),
    deferredInr: deferred,
    eligibleCount: eligible.length,
    fundedCount,
    deferredCount,
    beneficiariesCovered: beneficiaries,
    householdsCovered: households,
    totalBeneficiariesRequested: requestedBeneficiaries,
    budgetUtilisationPct: budget > 0 ? Math.round((allocated / budget) * 1000) / 10 : 0,
    items,
  };
}

export interface ScenarioComparison {
  budgetDeltaInr: number;
  allocatedDeltaInr: number;
  fundedDelta: number;
  deferredDelta: number;
  beneficiariesDelta: number;
  newlyFunded: number[];
  newlyDeferred: number[];
  codeDelta: number;
}

/** Compare a base scenario against an alternative. Positive numbers mean the alternative is higher. */
export function compareScenarios(
  base: { totalBudgetInr: number; allocatedInr: number; fundedCount: number; deferredCount: number; beneficiariesCovered: number; items: BudgetAllocationItem[] },
  alt: { totalBudgetInr: number; allocatedInr: number; fundedCount: number; deferredCount: number; beneficiariesCovered: number; items: BudgetAllocationItem[] },
): ScenarioComparison {
  const baseFunded = new Set(base.items.filter((i) => i.decision === 'funded').map((i) => i.proposalId));
  const altFunded = new Set(alt.items.filter((i) => i.decision === 'funded').map((i) => i.proposalId));
  return {
    budgetDeltaInr: alt.totalBudgetInr - base.totalBudgetInr,
    allocatedDeltaInr: alt.allocatedInr - base.allocatedInr,
    fundedDelta: alt.fundedCount - base.fundedCount,
    deferredDelta: alt.deferredCount - base.deferredCount,
    beneficiariesDelta: alt.beneficiariesCovered - base.beneficiariesCovered,
    newlyFunded: [...altFunded].filter((id) => !baseFunded.has(id)),
    newlyDeferred: [...baseFunded].filter((id) => !altFunded.has(id)),
    codeDelta: 0,
  };
}
