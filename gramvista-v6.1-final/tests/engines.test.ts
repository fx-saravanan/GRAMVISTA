import { describe, expect, it } from 'vitest';
import {
  bandFor,
  conditionFactor,
  coverageDeficitFactor,
  normalizeWeights,
  scoreGap,
  scoreVillage,
  urgencyFactor,
  validateWeights,
  vulnerabilityIndex,
  type GapForScoring,
  type VillageContext,
  type Weights,
} from '@/lib/engines/vulnerability';
import { detectGaps, unservedShare, type GapItemInput } from '@/lib/engines/gap-engine';
import { allocateBudget, compareScenarios, type BudgetCandidate } from '@/lib/engines/budget-engine';
import { buildProposal, estimateCost } from '@/lib/engines/recommendation-engine';
import { CATEGORY_BY_CODE, CATEGORY_SEED, DEFAULT_WEIGHTS } from '@/lib/constants';

const village: VillageContext = { population: 2000, households: 400, sc_st_population: 600, literacy_rate: 60 };

function item(over: Partial<GapItemInput> = {}): GapItemInput {
  return {
    categoryId: 1,
    categoryCode: 'drinking_water',
    categoryName: 'Drinking Water',
    baseUrgency: 88,
    availability: 'verified',
    serviceStatus: 'deficient',
    severity: 0,
    coveragePct: null,
    conditionScore: null,
    householdsAffected: null,
    populationAffected: null,
    evidenceNote: null,
    ...over,
  };
}

describe('priority engine — factor definitions', () => {
  it('computes the vulnerability index from SC/ST share and literacy', () => {
    // sc share 30% * 1.2 = 36; 100 - 60 = 40; total 76
    expect(vulnerabilityIndex(village)).toBe(76);
    expect(vulnerabilityIndex({ population: 0, households: 0, sc_st_population: 0, literacy_rate: 100 })).toBe(0);
    expect(vulnerabilityIndex({ population: 100, households: 20, sc_st_population: 100, literacy_rate: 0 })).toBe(100);
  });

  it('applies gap-type urgency modifiers and caps at 100', () => {
    expect(urgencyFactor(88, 'missing')).toBe(96);
    expect(urgencyFactor(88, 'damaged')).toBe(100);
    expect(urgencyFactor(88, 'insufficient')).toBe(92);
    expect(urgencyFactor(88, 'poor_maintenance')).toBe(88);
  });

  it('treats a missing facility as worst condition and zero coverage', () => {
    expect(conditionFactor({ gapType: 'missing', conditionScore: null })).toBe(100);
    expect(conditionFactor({ gapType: 'insufficient', conditionScore: 70 })).toBe(30);
    expect(conditionFactor({ gapType: 'insufficient', conditionScore: null })).toBe(50);
    expect(coverageDeficitFactor({ coveragePct: null })).toBe(100);
    expect(coverageDeficitFactor({ coveragePct: 35 })).toBe(65);
  });

  it('validates weights strictly', () => {
    expect(validateWeights({ ...DEFAULT_WEIGHTS })).toMatchObject({ ok: true });
    expect(validateWeights(DEFAULT_WEIGHTS).ok).toBe(true);
    const bad = validateWeights({ ...DEFAULT_WEIGHTS, gap_severity: 31 });
    expect(bad).toEqual({ ok: false, error: expect.stringContaining('add up to 100') });
    expect(validateWeights({ ...DEFAULT_WEIGHTS, gap_severity: -1 }).ok).toBe(false);
    expect(validateWeights({ ...DEFAULT_WEIGHTS, gap_severity: 30.555 }).ok).toBe(false);
    expect(validateWeights({ ...DEFAULT_WEIGHTS, gap_severity: '30' }).ok).toBe(true);
    expect(validateWeights(null).ok).toBe(false);
    expect(validateWeights({ ...DEFAULT_WEIGHTS, urgency: 'abc' }).ok).toBe(false);
    // moving weight between factors keeps the total at 100
    expect(validateWeights({ ...DEFAULT_WEIGHTS, gap_severity: 25, urgency: 20 }).ok).toBe(true);
  });

  it('normalizes partial weights with safe defaults', () => {
    expect(normalizeWeights({ urgency: 40 })).toEqual({ ...DEFAULT_WEIGHTS, urgency: 40 });
    expect(normalizeWeights(null)).toEqual(DEFAULT_WEIGHTS);
  });

  it('assigns bands at the documented thresholds', () => {
    expect(bandFor(80)).toBe('critical');
    expect(bandFor(79.9)).toBe('high');
    expect(bandFor(65)).toBe('high');
    expect(bandFor(64.9)).toBe('moderate');
    expect(bandFor(50)).toBe('moderate');
    expect(bandFor(49.9)).toBe('low');
    expect(bandFor(0)).toBe('low');
  });
});

describe('priority engine — gap scoring', () => {
  const gap: GapForScoring = {
    gapType: 'missing',
    isDataGap: false,
    severity: 5,
    populationAffected: 2000,
    householdsAffected: 400,
    conditionScore: null,
    coveragePct: null,
    baseUrgency: 88,
  };

  it('computes the exact weighted score and factor contributions', () => {
    const res = scoreGap(gap, village, DEFAULT_WEIGHTS);
    // severity 100*30% = 30; population 100*20% = 20; vulnerability 76*15% = 11.4;
    // urgency 96*15% = 14.4; condition 100*10% = 10; coverage deficit 100*10% = 10
    expect(res.score).toBe(95.8);
    expect(res.band).toBe('critical');
    expect(res.factors.gap_severity).toEqual({ raw: 100, weight: 30, contribution: 30 });
    expect(res.factors.vulnerability).toEqual({ raw: 76, weight: 15, contribution: 11.4 });
    expect(res.factors.urgency).toEqual({ raw: 96, weight: 15, contribution: 14.4 });
    const sum = Object.values(res.factors).reduce((s, f) => s + f.contribution, 0);
    expect(Math.round(sum * 10) / 10).toBe(res.score);
  });

  it('is deterministic: identical inputs give identical output', () => {
    const a = scoreGap(gap, village, DEFAULT_WEIGHTS);
    const b = scoreGap({ ...gap }, { ...village }, { ...DEFAULT_WEIGHTS });
    expect(a).toEqual(b);
  });

  it('responds to configured weights', () => {
    const onlySeverity: Weights = { gap_severity: 100, population_impact: 0, vulnerability: 0, urgency: 0, condition: 0, coverage_deficit: 0 };
    const res = scoreGap(gap, village, onlySeverity);
    expect(res.score).toBe(100);
    expect(res.factors.gap_severity.contribution).toBe(100);
    expect(res.factors.urgency.contribution).toBe(0);

    const onlyPop: Weights = { gap_severity: 0, population_impact: 100, vulnerability: 0, urgency: 0, condition: 0, coverage_deficit: 0 };
    const res2 = scoreGap({ ...gap, populationAffected: 250 }, village, onlyPop);
    expect(res2.score).toBe(25); // 250 / 10 = 25
  });

  it('refuses to score a data gap', () => {
    expect(() => scoreGap({ ...gap, isDataGap: true, gapType: 'unverified_data' }, village, DEFAULT_WEIGHTS)).toThrow(/Data gaps are not scored/);
  });
});

describe('priority engine — village scoring', () => {
  it('scores a village with no verified gaps as 0 (low), even when data gaps exist', () => {
    const dataGap: GapForScoring = { gapType: 'unverified_data', isDataGap: true, severity: 0, populationAffected: 0, householdsAffected: 0, conditionScore: null, coveragePct: null, baseUrgency: 90 };
    const res = scoreVillage(village, [dataGap], DEFAULT_WEIGHTS);
    expect(res.score).toBe(0);
    expect(res.band).toBe('low');
  });

  it('combines verified gaps into the village composite score', () => {
    const gaps: GapForScoring[] = [
      { gapType: 'missing', isDataGap: false, severity: 5, populationAffected: 1500, householdsAffected: 300, conditionScore: null, coveragePct: null, baseUrgency: 88 },
      { gapType: 'damaged', isDataGap: false, severity: 2, populationAffected: 500, householdsAffected: 100, conditionScore: 40, coveragePct: 50, baseUrgency: 88 },
    ];
    const res = scoreVillage(village, gaps, DEFAULT_WEIGHTS);
    // severity max 5 -> 100*30% = 30
    // population (1500+500)/2000 = 100 -> 20
    // vulnerability 76 -> 11.4
    // urgency max(96, min(100, 88+15)=100) -> 15
    // condition mean(100, 60) = 80 -> 8
    // coverage deficit mean(100, 50) = 75 -> 7.5
    expect(res.score).toBe(91.9);
    expect(res.band).toBe('critical');
    expect(res.factors.population_impact.raw).toBe(100);
    expect(res.factors.condition.raw).toBe(80);
    expect(res.factors.coverage_deficit.raw).toBe(75);
  });

  it('caps population impact at 100 when summed gaps exceed the population', () => {
    const g: GapForScoring = { gapType: 'insufficient', isDataGap: false, severity: 3, populationAffected: 1800, householdsAffected: 360, conditionScore: 50, coveragePct: 40, baseUrgency: 70 };
    const res = scoreVillage(village, [g, { ...g }, { ...g }], DEFAULT_WEIGHTS);
    expect(res.factors.population_impact.raw).toBe(100);
  });
});

describe('gap engine', () => {
  it('marks unavailable information as a data gap, never as a deficiency', () => {
    const gaps = detectGaps(village, [item({ availability: 'unavailable', serviceStatus: 'unknown' })]);
    expect(gaps).toHaveLength(1);
    expect(gaps[0].isDataGap).toBe(true);
    expect(gaps[0].gapType).toBe('unverified_data');
    expect(gaps[0].severity).toBe(0);
    expect(gaps[0].populationAffected).toBe(0);
    expect(gaps[0].evidence).toMatch(/Field survey required/);
  });

  it('treats an unknown service status as a data gap', () => {
    const gaps = detectGaps(village, [item({ serviceStatus: 'unknown' })]);
    expect(gaps[0].isDataGap).toBe(true);
  });

  it('detects missing, insufficient and damaged gaps with default severities', () => {
    const gaps = detectGaps(village, [
      item({ categoryId: 1, serviceStatus: 'deficient', coveragePct: 0 }),
      item({ categoryId: 2, serviceStatus: 'insufficient', coveragePct: 40 }),
      item({ categoryId: 3, serviceStatus: 'damaged', coveragePct: null }),
    ]);
    expect(gaps.map((g) => g.gapType)).toEqual(['missing', 'insufficient', 'damaged']);
    expect(gaps.map((g) => g.severity)).toEqual([4, 3, 4]);
    // coverage 0% -> everyone affected; 40% coverage -> 60% affected; null damaged -> 60% affected
    expect(gaps[0].populationAffected).toBe(2000);
    expect(gaps[1].populationAffected).toBe(1200);
    expect(gaps[1].householdsAffected).toBe(240);
    expect(gaps[2].populationAffected).toBe(1200);
  });

  it('keeps a recorded severity instead of the default', () => {
    const gaps = detectGaps(village, [item({ serviceStatus: 'deficient', severity: 2, coveragePct: 50 })]);
    expect(gaps[0].severity).toBe(2);
    expect(gaps[0].populationAffected).toBe(1000);
  });

  it('flags poor maintenance only when an adequate facility is in poor condition', () => {
    const noGap = detectGaps(village, [item({ serviceStatus: 'adequate', conditionScore: 65, coveragePct: 90 })]);
    expect(noGap).toHaveLength(0);
    const poor = detectGaps(village, [item({ serviceStatus: 'adequate', conditionScore: 30, coveragePct: 90 })]);
    expect(poor).toHaveLength(1);
    expect(poor[0].gapType).toBe('poor_maintenance');
    expect(poor[0].severity).toBe(2);
    expect(poor[0].populationAffected).toBe(200);
  });

  it('respects explicit affected counts and clamps them to the village population', () => {
    const gaps = detectGaps(village, [item({ serviceStatus: 'deficient', populationAffected: 9999, householdsAffected: 9999 })]);
    expect(gaps[0].populationAffected).toBe(2000);
    expect(gaps[0].householdsAffected).toBe(400);
  });

  it('uses the evidence note when provided', () => {
    const gaps = detectGaps(village, [item({ evidenceNote: 'No hand pump works in the habitation.' })]);
    expect(gaps[0].evidence).toBe('No hand pump works in the habitation.');
  });

  it('derives unserved share deterministically', () => {
    expect(unservedShare('missing', null)).toBe(1);
    expect(unservedShare('damaged', null)).toBe(0.6);
    expect(unservedShare('insufficient', 25)).toBe(0.75);
  });
});

describe('budget engine', () => {
  const c = (id: number, score: number, cost: number, over: Partial<BudgetCandidate> = {}): BudgetCandidate => ({
    proposalId: id,
    villageId: id,
    code: `GV-P${id}`,
    title: `Work ${id}`,
    status: 'proposed',
    priorityScore: score,
    estimatedCostInr: cost,
    expectedBeneficiaries: 100 * id,
    householdsBenefited: 20 * id,
    ...over,
  });

  it('funds proposals strictly by priority score, then lower cost, then id', () => {
    const res = allocateBudget([c(1, 60, 500_000), c(2, 90, 1_000_000), c(3, 75, 800_000), c(4, 90, 400_000)], 2_000_000);
    // order: 4 (90, cheap), 2 (90, costlier), 3 (75), 1 (60)
    expect(res.items.map((i) => i.proposalId)).toEqual([4, 2, 3, 1]);
    // 4 + 2 funded (1.4M); 3 (800k) does not fit the remaining 600k so it is deferred; 1 (500k) still fits.
    expect(res.items.map((i) => i.decision)).toEqual(['funded', 'funded', 'deferred', 'funded']);
    expect(res.allocatedInr).toBe(1_900_000);
    expect(res.unallocatedInr).toBe(100_000);
    expect(res.fundedCount).toBe(3);
    expect(res.deferredCount).toBe(1);
    expect(res.beneficiariesCovered).toBe(100 * 4 + 100 * 2 + 100 * 1);
    expect(res.budgetUtilisationPct).toBe(95);
  });

  it('never partially funds: a work that does not fit is deferred and the next cheaper work can still fit', () => {
    const res = allocateBudget([c(1, 95, 1_500_000), c(2, 80, 400_000), c(3, 70, 300_000)], 1_000_000);
    expect(res.items.map((i) => [i.proposalId, i.decision])).toEqual([
      [1, 'deferred'],
      [2, 'funded'],
      [3, 'funded'],
    ]);
    expect(res.allocatedInr).toBe(700_000);
    expect(res.deferredInr).toBe(1_500_000);
  });

  it('excludes ineligible statuses (rejected) from allocation', () => {
    const res = allocateBudget([c(1, 99, 100_000, { status: 'rejected' }), c(2, 50, 100_000, { status: 'submitted' })], 500_000);
    expect(res.eligibleCount).toBe(1);
    expect(res.items).toHaveLength(1);
    expect(res.items[0].proposalId).toBe(2);
  });

  it('handles a zero budget and an exact fit', () => {
    const zero = allocateBudget([c(1, 90, 500_000)], 0);
    expect(zero.fundedCount).toBe(0);
    expect(zero.allocatedInr).toBe(0);
    expect(zero.unallocatedInr).toBe(0);
    const exact = allocateBudget([c(1, 90, 500_000)], 500_000);
    expect(exact.fundedCount).toBe(1);
    expect(exact.unallocatedInr).toBe(0);
    expect(exact.budgetUtilisationPct).toBe(100);
  });

  it('handles an empty candidate list', () => {
    const res = allocateBudget([], 1_000_000);
    expect(res.eligibleCount).toBe(0);
    expect(res.items).toEqual([]);
    expect(res.allocatedInr).toBe(0);
  });

  it('compares two scenarios: newly funded and dropped works', () => {
    const base = allocateBudget([c(1, 90, 1_000_000), c(2, 80, 1_000_000), c(3, 70, 1_000_000)], 2_000_000);
    const alt = allocateBudget([c(1, 90, 1_000_000), c(2, 80, 1_000_000), c(3, 70, 1_000_000)], 3_000_000);
    const cmp = compareScenarios(base, alt);
    expect(cmp.newlyFunded).toEqual([3]);
    expect(cmp.newlyDeferred).toEqual([]);
    expect(cmp.fundedDelta).toBe(1);
    expect(cmp.beneficiariesDelta).toBe(300);
    const down = compareScenarios(alt, base);
    expect(down.newlyDeferred).toEqual([3]);
    expect(down.fundedDelta).toBe(-1);
  });
});

describe('recommendation engine', () => {
  it('builds a proposal from a verified gap without inventing data', () => {
    const cat = CATEGORY_BY_CODE.drinking_water;
    const draft = buildProposal(
      { id: 1, name: 'Amarwada', code: 'VNR-V01', population: 2000, households: 400 },
      'Amarkantak Panchayat, Sagar Block, Vindhya District (Demo)',
      {
        gapType: 'missing',
        isDataGap: false,
        severity: 5,
        populationAffected: 1800,
        householdsAffected: 360,
        evidence: 'No functional drinking water source.',
        priorityScore: 95.8,
        priorityBand: 'critical',
        factors: scoreGap({ gapType: 'missing', isDataGap: false, severity: 5, populationAffected: 1800, householdsAffected: 360, conditionScore: null, coveragePct: null, baseUrgency: 88 }, village, DEFAULT_WEIGHTS).factors,
      },
      cat,
      { proposedIntervention: null, estimatedCostInr: null, costBasis: null },
    );
    expect(draft.title).toBe(cat.works.missing);
    expect(draft.problemStatement).toContain('Amarwada');
    expect(draft.problemStatement).toContain('No functional drinking water source.');
    expect(draft.expectedBeneficiaries).toBe(1800);
    expect(draft.householdsBenefited).toBe(360);
    expect(draft.estimatedCostInr).toBe(cat.defaultCost);
    expect(draft.explanation).toContain('95.8/100');
    expect(draft.explanation).toContain('not generated by an AI model');
    expect(draft.evidence).toContain('severity 5/5');
  });

  it('uses recorded cost and intervention text when present', () => {
    const cat = CATEGORY_BY_CODE.roads;
    const cost = estimateCost(cat, 'damaged', 1200000);
    expect(cost).toBe(1200000);
    expect(estimateCost(cat, 'damaged', null)).toBe(Math.round((cat.defaultCost * 0.35) / 1000) * 1000);
    const draft = buildProposal(
      { id: 1, name: 'Test', code: 'T1', population: 500, households: 100 },
      'Loc',
      { gapType: 'damaged', isDataGap: false, severity: 4, populationAffected: 300, householdsAffected: 60, evidence: 'Culvert collapsed.', priorityScore: 80, priorityBand: 'critical', factors: null },
      cat,
      { proposedIntervention: 'Rebuild the culvert and resurface 800 m.', estimatedCostInr: 1200000, costBasis: 'SOR 2025-26' },
    );
    expect(draft.intervention).toBe('Rebuild the culvert and resurface 800 m.');
    expect(draft.estimatedCostInr).toBe(1200000);
    expect(draft.evidence).toContain('SOR 2025-26');
  });

  it('covers all 12 categories with work types and default costs', () => {
    expect(CATEGORY_SEED).toHaveLength(12);
    for (const c of CATEGORY_SEED) {
      for (const t of ['missing', 'insufficient', 'damaged', 'poor_maintenance'] as const) {
        expect(c.works[t].length).toBeGreaterThan(10);
      }
      expect(c.defaultCost).toBeGreaterThan(0);
    }
  });
});
