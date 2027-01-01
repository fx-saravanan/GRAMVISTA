// ===========================================================================
// GRAMVISTA V6 — Predictive Infrastructure Risk Analysis Engine
// PURE deterministic module (no DB, no randomness, unit-tested).
//
// Honesty guarantee: Because multi-year historical sensor/time-series records
// are not yet present in the database, every score below is computed as a
// transparent, reproducible RULE-BASED risk indicator — never presented as an
// ML-trained forecast. Missing records reduce confidence instead of being
// treated as zero risk.
// ===========================================================================

export type RiskLevel = 'critical' | 'high' | 'moderate' | 'low' | 'insufficient_data';

export interface RiskVillageInput {
  villageId: number;
  villageCode: string;
  villageName: string;
  districtId: number;
  districtName: string;
  blockName: string;
  population: number;
  scStSharePct: number;
  literacyRate: number;
  gaps: {
    categoryCode: string;
    gapType: string;
    severity: number; // 0-5
    conditionScore: number | null; // 0-100
    coveragePct: number | null; // 0-100
    isDataGap: boolean;
    evidence?: string | null;
    sourceRef?: string | null;
    lastAssessedAt?: string | null;
  }[];
}

export interface RiskProjectInput {
  id: number;
  code: string;
  name: string;
  districtName: string;
  villageName: string | null;
  status: string;
  progressPct: number;
  approvedAmountInr: number;
  spentAmountInr: number;
  startDate: string | null;
  expectedCompletion: string | null;
  lastUpdatedAt?: string | null;
}

export interface VillageRiskItem {
  villageId: number;
  villageCode: string;
  villageName: string;
  districtName: string;
  blockName: string;
  riskType: 'water_shortage' | 'road_deterioration' | 'drainage_deficiency' | 'maintenance_backlog';
  riskLabel: string;
  score: number | null; // null when insufficient data
  level: RiskLevel;
  confidence: 'moderate' | 'low' | 'insufficient';
  method: 'rule_based_indicator';
  factors: string[];
  evidence: string[];
  lastAssessedAt: string | null;
  recommendedAction: string;
}

export interface ProjectDelayRiskItem {
  projectId: number;
  code: string;
  name: string;
  districtName: string;
  villageName: string | null;
  status: string;
  progressPct: number;
  score: number;
  level: RiskLevel;
  confidence: 'moderate' | 'low';
  method: 'rule_based_indicator';
  factors: string[];
  evidence: string[];
  lastUpdatedAt: string | null;
  recommendedAction: string;
}

export function classifyRisk(score: number): RiskLevel {
  if (score >= 75) return 'critical';
  if (score >= 55) return 'high';
  if (score >= 35) return 'moderate';
  return 'low';
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n * 10) / 10));

function latestTimestamp(dates: (string | null | undefined)[]): string | null {
  const valid = dates.filter((d): d is string => typeof d === 'string' && d.trim().length > 0);
  if (valid.length === 0) return null;
  return valid.sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0] ?? null;
}

function evalCategoryRisk(
  v: RiskVillageInput,
  categoryCode: string,
  riskType: VillageRiskItem['riskType'],
  riskLabel: string,
  action: string,
  vulnerabilityBoost = 0,
): VillageRiskItem {
  const gap = v.gaps.find((g) => g.categoryCode === categoryCode);
  if (!gap || gap.isDataGap) {
    const evidence: string[] = [];
    if (gap?.sourceRef) evidence.push(gap.sourceRef);
    if (gap?.evidence) evidence.push(gap.evidence.slice(0, 140));
    if (evidence.length === 0) evidence.push('No verified gap or survey record found.');
    return {
      villageId: v.villageId,
      villageCode: v.villageCode,
      villageName: v.villageName,
      districtName: v.districtName,
      blockName: v.blockName,
      riskType,
      riskLabel,
      score: null,
      level: 'insufficient_data',
      confidence: 'insufficient',
      method: 'rule_based_indicator',
      factors: ['No verified assessment available for this category (data gap).'],
      evidence,
      lastAssessedAt: gap?.lastAssessedAt ?? null,
      recommendedAction: `Schedule field verification survey for ${riskLabel.toLowerCase().replace(' risk', '')}.`,
    };
  }

  const sevScore = (gap.severity / 5) * 45;
  const condDeficit = gap.conditionScore !== null ? ((100 - gap.conditionScore) / 100) * 30 : 15;
  const covDeficit = gap.coveragePct !== null ? ((100 - gap.coveragePct) / 100) * 20 : 10;
  const vuln = Math.min(10, (v.scStSharePct * 0.15 + Math.max(0, 100 - v.literacyRate) * 0.1) * vulnerabilityBoost);
  const typeMod = gap.gapType === 'damaged' ? 8 : gap.gapType === 'missing' ? 6 : gap.gapType === 'poor_maintenance' ? 4 : 0;

  const total = clamp(sevScore + condDeficit + covDeficit + vuln + typeMod);
  const factors: string[] = [
    `Severity ${gap.severity}/5 (${gap.gapType.replace('_', ' ')})`,
  ];
  if (gap.conditionScore !== null) factors.push(`Condition score ${gap.conditionScore}/100`);
  if (gap.coveragePct !== null) factors.push(`Service coverage ${gap.coveragePct}%`);
  if (vuln >= 2) factors.push(`Social vulnerability uplift +${vuln.toFixed(1)}`);

  const evidence: string[] = [];
  if (gap.sourceRef) evidence.push(gap.sourceRef);
  if (gap.evidence) evidence.push(gap.evidence.slice(0, 160));
  if (evidence.length === 0) evidence.push(`${v.villageCode} · ${categoryCode.replace('_', ' ')}`);

  return {
    villageId: v.villageId,
    villageCode: v.villageCode,
    villageName: v.villageName,
    districtName: v.districtName,
    blockName: v.blockName,
    riskType,
    riskLabel,
    score: total,
    level: classifyRisk(total),
    confidence: gap.conditionScore !== null && gap.coveragePct !== null ? 'moderate' : 'low',
    method: 'rule_based_indicator',
    factors,
    evidence,
    lastAssessedAt: gap.lastAssessedAt ?? null,
    recommendedAction: action,
  };
}

export function computeVillageRisks(villages: RiskVillageInput[]): VillageRiskItem[] {
  const out: VillageRiskItem[] = [];
  for (const v of villages) {
    out.push(
      evalCategoryRisk(
        v,
        'drinking_water',
        'water_shortage',
        'Water shortage risk',
        'Prioritize borewell/OHT rehabilitation and household tap continuity checks before peak summer.',
        1.0,
      ),
    );
    out.push(
      evalCategoryRisk(
        v,
        'roads',
        'road_deterioration',
        'Road deterioration risk',
        'Schedule pre-monsoon surfacing, shoulder strengthening, and culvert inspection.',
        0.5,
      ),
    );
    out.push(
      evalCategoryRisk(
        v,
        'drainage',
        'drainage_deficiency',
        'Drainage & waterlogging risk',
        'Desilt outlets and construct covered storm-water channels along low-lying lanes.',
        0.7,
      ),
    );

    const verifiedGaps = v.gaps.filter((g) => !g.isDataGap);
    if (verifiedGaps.length === 0) {
      out.push({
        villageId: v.villageId,
        villageCode: v.villageCode,
        villageName: v.villageName,
        districtName: v.districtName,
        blockName: v.blockName,
        riskType: 'maintenance_backlog',
        riskLabel: 'Maintenance backlog risk',
        score: null,
        level: 'insufficient_data',
        confidence: 'insufficient',
        method: 'rule_based_indicator',
        factors: ['No verified gaps recorded yet for backlog analysis.'],
        evidence: ['Awaiting baseline village assessment across infrastructure categories.'],
        lastAssessedAt: latestTimestamp(v.gaps.map((g) => g.lastAssessedAt)),
        recommendedAction: 'Complete baseline village assessment across all categories.',
      });
    } else {
      const maintGaps = verifiedGaps.filter((g) => g.gapType === 'poor_maintenance' || g.gapType === 'damaged');
      const maintCount = maintGaps.length;
      const ratio = maintCount / verifiedGaps.length;
      const score = clamp(ratio * 65 + Math.min(35, maintCount * 9));
      const evidence = maintGaps
        .slice(0, 3)
        .map((g) => (g.sourceRef ? `${g.sourceRef} (${g.categoryCode.replace('_', ' ')})` : `${g.categoryCode.replace('_', ' ')}: ${g.gapType.replace('_', ' ')}`));
      if (evidence.length === 0) evidence.push(`${verifiedGaps.length} verified gaps reviewed (none damaged/poor maintenance)`);

      out.push({
        villageId: v.villageId,
        villageCode: v.villageCode,
        villageName: v.villageName,
        districtName: v.districtName,
        blockName: v.blockName,
        riskType: 'maintenance_backlog',
        riskLabel: 'Maintenance backlog risk',
        score,
        level: classifyRisk(score),
        confidence: verifiedGaps.length >= 3 ? 'moderate' : 'low',
        method: 'rule_based_indicator',
        factors: [`${maintCount} of ${verifiedGaps.length} verified gaps are damaged or poorly maintained`],
        evidence,
        lastAssessedAt: latestTimestamp(verifiedGaps.map((g) => g.lastAssessedAt)),
        recommendedAction: 'Ring-fence annual O&M funds for rapid repair before assets become non-functional.',
      });
    }
  }
  return out.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}

export function computeProjectDelayRisks(projects: RiskProjectInput[], referenceDateIso?: string): ProjectDelayRiskItem[] {
  const nowMs = referenceDateIso ? new Date(referenceDateIso).getTime() : Date.now();
  const items: ProjectDelayRiskItem[] = [];
  for (const p of projects) {
    if (p.status === 'completed' || p.status === 'cancelled') continue;
    let score = 15;
    const factors: string[] = [];
    const evidence: string[] = [`Project ${p.code} · status: ${p.status.replace('_', ' ')}`];

    if (p.status === 'on_hold') {
      score += 45;
      factors.push('Project is currently on hold');
    }
    if (p.startDate && p.expectedCompletion) {
      evidence.push(`Timeline: ${p.startDate} to ${p.expectedCompletion}`);
      const start = new Date(p.startDate).getTime();
      const end = new Date(p.expectedCompletion).getTime();
      if (end > start) {
        const elapsedPct = Math.max(0, Math.min(100, ((nowMs - start) / (end - start)) * 100));
        const scheduleGap = elapsedPct - p.progressPct;
        if (scheduleGap > 15) {
          score += Math.min(40, scheduleGap * 0.8);
          factors.push(`Progress (${p.progressPct}%) trails elapsed time (${Math.round(elapsedPct)}%)`);
        }
        if (nowMs > end && p.progressPct < 100) {
          score += 25;
          factors.push(`Past expected completion date (${p.expectedCompletion})`);
        }
      }
    }
    if (p.approvedAmountInr > 0) {
      const spendPct = (p.spentAmountInr / p.approvedAmountInr) * 100;
      evidence.push(`Financials: ${Math.round(spendPct)}% spent vs ${p.progressPct}% physical progress`);
      if (spendPct - p.progressPct > 20) {
        score += 18;
        factors.push(`Expenditure (${Math.round(spendPct)}%) ahead of physical progress (${p.progressPct}%)`);
      }
    }
    if (factors.length === 0) factors.push('Tracking within expected schedule parameters');

    const finalScore = clamp(score);
    const hasDates = Boolean(p.startDate && p.expectedCompletion);
    items.push({
      projectId: p.id,
      code: p.code,
      name: p.name,
      districtName: p.districtName,
      villageName: p.villageName,
      status: p.status,
      progressPct: p.progressPct,
      score: finalScore,
      level: classifyRisk(finalScore),
      confidence: hasDates && p.approvedAmountInr > 0 ? 'moderate' : 'low',
      method: 'rule_based_indicator',
      factors,
      evidence,
      lastUpdatedAt: p.lastUpdatedAt ?? null,
      recommendedAction:
        finalScore >= 55
          ? 'Escalate in district review meeting; inspect contractor milestones and fund release bottlenecks.'
          : 'Continue standard monthly physical & financial progress monitoring.',
    });
  }
  return items.sort((a, b) => b.score - a.score);
}
