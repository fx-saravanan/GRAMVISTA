import { describe, it, expect } from 'vitest';
import {
  classifyRisk,
  computeProjectDelayRisks,
  computeVillageRisks,
  type RiskProjectInput,
  type RiskVillageInput,
} from '@/lib/engines/risk-engine';

describe('V6 predictive infrastructure risk engine (rule-based indicators)', () => {
  it('classifies risk thresholds accurately', () => {
    expect(classifyRisk(80)).toBe('critical');
    expect(classifyRisk(75)).toBe('critical');
    expect(classifyRisk(60)).toBe('high');
    expect(classifyRisk(40)).toBe('moderate');
    expect(classifyRisk(20)).toBe('low');
  });

  it('never treats missing assessments or data gaps as zero risk', () => {
    const v: RiskVillageInput = {
      villageId: 1,
      villageCode: 'TEST-01',
      villageName: 'Test Village',
      districtId: 11,
      districtName: 'Kanniyakumari',
      blockName: 'Agastheeswaram',
      population: 2000,
      scStSharePct: 18,
      literacyRate: 84,
      gaps: [
        {
          categoryCode: 'drinking_water',
          gapType: 'unverified_data',
          severity: 0,
          conditionScore: null,
          coveragePct: null,
          isDataGap: true,
          sourceRef: 'Gap #99 (Assessment #12)',
          lastAssessedAt: '2026-12-01T10:00:00Z',
        },
      ],
    };
    const risks = computeVillageRisks([v]);
    const water = risks.find((r) => r.riskType === 'water_shortage')!;
    expect(water.score).toBeNull();
    expect(water.level).toBe('insufficient_data');
    expect(water.confidence).toBe('insufficient');
    expect(water.evidence[0]).toContain('Gap #99');
    expect(water.lastAssessedAt).toBe('2026-12-01T10:00:00Z');
  });

  it('produces reproducible high/critical scores for severe damaged drinking water gaps with evidence', () => {
    const v: RiskVillageInput = {
      villageId: 2,
      villageCode: 'KKD-V01',
      villageName: 'Kottaram',
      districtId: 11,
      districtName: 'Kanniyakumari',
      blockName: 'Agastheeswaram',
      population: 5000,
      scStSharePct: 22,
      literacyRate: 78,
      gaps: [
        {
          categoryCode: 'drinking_water',
          gapType: 'damaged',
          severity: 5,
          conditionScore: 20,
          coveragePct: 30,
          isDataGap: false,
          evidence: 'Overhead tank leakage reported in Ward 3',
          sourceRef: 'Gap #10 (Assessment #1)',
          lastAssessedAt: '2026-12-15T09:00:00Z',
        },
        {
          categoryCode: 'roads',
          gapType: 'poor_maintenance',
          severity: 3,
          conditionScore: 55,
          coveragePct: 70,
          isDataGap: false,
          sourceRef: 'Gap #11 (Assessment #1)',
          lastAssessedAt: '2026-12-14T09:00:00Z',
        },
        {
          categoryCode: 'drainage',
          gapType: 'missing',
          severity: 4,
          conditionScore: 30,
          coveragePct: 25,
          isDataGap: false,
          sourceRef: 'Gap #12 (Assessment #1)',
          lastAssessedAt: '2026-12-16T09:00:00Z',
        },
      ],
    };
    const r1 = computeVillageRisks([v]);
    const r2 = computeVillageRisks([v]);
    expect(r1).toEqual(r2);

    const water = r1.find((r) => r.riskType === 'water_shortage')!;
    expect(water.score).not.toBeNull();
    expect(water.level).toBe('critical');
    expect(water.method).toBe('rule_based_indicator');
    expect(water.evidence).toContain('Gap #10 (Assessment #1)');
    expect(water.evidence.some((e) => e.includes('Overhead tank leakage'))).toBe(true);
    expect(water.lastAssessedAt).toBe('2026-12-15T09:00:00Z');

    const road = r1.find((r) => r.riskType === 'road_deterioration')!;
    expect(road.score).not.toBeNull();
    expect(road.evidence).toContain('Gap #11 (Assessment #1)');

    const drainage = r1.find((r) => r.riskType === 'drainage_deficiency')!;
    expect(drainage.score).not.toBeNull();
    expect(drainage.level).toBe('critical');

    const backlog = r1.find((r) => r.riskType === 'maintenance_backlog')!;
    expect(backlog.score).not.toBeNull();
    expect(backlog.confidence).toBe('moderate');
    expect(backlog.lastAssessedAt).toBe('2026-12-16T09:00:00Z');
  });

  it('flags overdue and spending-ahead projects with high delay risk and source metadata', () => {
    const projects: RiskProjectInput[] = [
      {
        id: 1,
        code: 'PRJ-1',
        name: 'Overdue Tank',
        districtName: 'Kanniyakumari',
        villageName: 'Kottaram',
        status: 'in_progress',
        progressPct: 30,
        approvedAmountInr: 1000000,
        spentAmountInr: 700000,
        startDate: '2025-01-01',
        expectedCompletion: '2026-06-01',
        lastUpdatedAt: '2026-12-20T00:00:00Z',
      },
      {
        id: 2,
        code: 'PRJ-2',
        name: 'Completed Road',
        districtName: 'Kanniyakumari',
        villageName: 'Kottaram',
        status: 'completed',
        progressPct: 100,
        approvedAmountInr: 1000000,
        spentAmountInr: 950000,
        startDate: '2025-01-01',
        expectedCompletion: '2025-12-01',
      },
    ];
    const risks = computeProjectDelayRisks(projects, '2026-12-31T00:00:00Z');
    expect(risks).toHaveLength(1);
    expect(risks[0].projectId).toBe(1);
    expect(risks[0].level).toBe('critical');
    expect(risks[0].method).toBe('rule_based_indicator');
    expect(risks[0].confidence).toBe('moderate');
    expect(risks[0].evidence.some((e) => e.includes('PRJ-1'))).toBe(true);
    expect(risks[0].lastUpdatedAt).toBe('2026-12-20T00:00:00Z');
  });

  it('marks on-hold projects without dates as low confidence rather than hiding risk', () => {
    const risks = computeProjectDelayRisks(
      [
        {
          id: 3,
          code: 'PRJ-HOLD',
          name: 'Stalled Drain',
          districtName: 'Tirunelveli',
          villageName: null,
          status: 'on_hold',
          progressPct: 10,
          approvedAmountInr: 0,
          spentAmountInr: 0,
          startDate: null,
          expectedCompletion: null,
        },
      ],
      '2026-12-31T00:00:00Z',
    );
    expect(risks).toHaveLength(1);
    expect(risks[0].level).toBe('high');
    expect(risks[0].confidence).toBe('low');
    expect(risks[0].factors).toContain('Project is currently on hold');
  });
});
