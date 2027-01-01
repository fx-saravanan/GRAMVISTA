import { describe, it, expect } from 'vitest';
import { TN_DISTRICTS } from '@/lib/geo-master';
import { getLgdDistrictStats, getAllLgdDistrictStats } from '@/lib/lgd-reference';
import { allocateBudget, BUDGET_STRATEGIES, type BudgetCandidate } from '@/lib/engines/budget-engine';
import { projectInputSchema, PROJECT_STATUSES } from '@/lib/services/projects';

describe('v4 Tamil Nadu districts & LGD reference integration', () => {
  it('defines Tamil script names for all 38 districts', () => {
    expect(TN_DISTRICTS).toHaveLength(38);
    for (const d of TN_DISTRICTS) {
      expect(d.nameTa.trim().length).toBeGreaterThan(1);
      expect(d.headquarters.trim().length).toBeGreaterThan(1);
      expect(d.lat).toBeGreaterThan(7);
      expect(d.lng).toBeGreaterThan(75);
    }
  });

  it('maps every TN district to the bundled LGD snapshot including alias names', () => {
    const all = getAllLgdDistrictStats();
    expect(Object.keys(all).length).toBe(38);
    const kkd = getLgdDistrictStats('Kanniyakumari');
    expect(kkd).not.toBeNull();
    expect(kkd!.blocks).toBe(9);
    const tut = getLgdDistrictStats('Thoothukudi');
    expect(tut).not.toBeNull();
    expect(tut!.blocks).toBe(12);
    const nil = getLgdDistrictStats('Nilgiris');
    expect(nil).not.toBeNull();
    expect(nil!.blocks).toBe(6);
    const chn = getLgdDistrictStats('Chennai');
    expect(chn).not.toBeNull();
    expect(chn!.blocks).toBe(0);
  });
});

describe('v4 multi-strategy budget engine', () => {
  const candidates: BudgetCandidate[] = [
    { proposalId: 1, villageId: 1, code: 'P-1', title: 'Community Hall', status: 'proposed', categoryCode: 'community_infrastructure', priorityScore: 88, estimatedCostInr: 3000000, expectedBeneficiaries: 400, householdsBenefited: 100 },
    { proposalId: 2, villageId: 2, code: 'P-2', title: 'Drinking Water Tap', status: 'proposed', categoryCode: 'drinking_water', priorityScore: 76, estimatedCostInr: 1000000, expectedBeneficiaries: 1200, householdsBenefited: 300 },
    { proposalId: 3, villageId: 3, code: 'P-3', title: 'Streetlights', status: 'proposed', categoryCode: 'streetlights', priorityScore: 72, estimatedCostInr: 500000, expectedBeneficiaries: 900, householdsBenefited: 220 },
  ];

  it('supports all 6 deterministic allocation strategies', () => {
    expect(BUDGET_STRATEGIES).toHaveLength(6);
    for (const s of BUDGET_STRATEGIES) {
      const r1 = allocateBudget(candidates, 2000000, s);
      const r2 = allocateBudget(candidates, 2000000, s);
      expect(r1).toEqual(r2);
      expect(r1.allocatedInr).toBeLessThanOrEqual(2000000);
      expect(r1.strategy).toBe(s);
    }
  });

  it('basic_services strategy ranks drinking_water ahead of higher-scored community_infrastructure', () => {
    const res = allocateBudget(candidates, 1500000, 'basic_services');
    expect(res.items[0]?.proposalId).toBe(2);
    expect(res.items[0]?.decision).toBe('funded');
  });

  it('population strategy ranks highest beneficiary count first', () => {
    const res = allocateBudget(candidates, 1500000, 'population');
    expect(res.items[0]?.proposalId).toBe(2);
  });

  it('cost_efficient strategy stretches constrained budgets for max impact per rupee', () => {
    const res = allocateBudget(candidates, 1600000, 'cost_efficient');
    expect(res.fundedCount).toBe(2);
    expect(res.beneficiariesCovered).toBe(2100);
  });
});

describe('v4 development project validation schema', () => {
  it('accepts valid project payloads and rejects invalid progress/cost', () => {
    const ok = projectInputSchema.safeParse({
      name: 'Borewell & Pipe Scheme',
      districtId: 11,
      estimatedCostInr: 1450000,
      approvedAmountInr: 1450000,
      spentAmountInr: 500000,
      progressPct: 40,
      status: 'in_progress',
    });
    expect(ok.success).toBe(true);
    expect(PROJECT_STATUSES).toContain('completed');

    const bad = projectInputSchema.safeParse({
      name: 'X',
      districtId: 11,
      progressPct: 140,
    });
    expect(bad.success).toBe(false);
  });
});
