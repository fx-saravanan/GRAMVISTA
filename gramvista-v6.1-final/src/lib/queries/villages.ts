import { query } from '@/lib/db/client';
import { geoVillagePredicate, type GeoFilter } from '@/lib/auth/scope';
import type { SessionUser } from '@/lib/auth/session';
import { num } from '@/lib/format';
import type { FactorBreakdown } from '@/lib/engines/vulnerability';
import type { PriorityBand } from '@/lib/constants';

// ---------------------------------------------------------------------------
// Village list (scoped to the user's jurisdiction)
// ---------------------------------------------------------------------------

export interface VillageListItem {
  id: number;
  code: string;
  name: string;
  lat: number;
  lng: number;
  households: number;
  population: number;
  scSt: number;
  literacy: number;
  panchayatId: number;
  panchayat: string;
  blockId: number;
  block: string;
  districtId: number;
  district: string;
  score: number | null;
  band: PriorityBand | null;
  rank: number | null;
  verifiedGaps: number;
  dataGaps: number;
  assessmentId: number | null;
  assessmentStatus: string | null;
  assessmentRound: number | null;
}

export async function listVillages(user: SessionUser, geo?: GeoFilter): Promise<VillageListItem[]> {
  const params: unknown[] = [];
  const scope = await geoVillagePredicate(user, geo, 'v.id', params);
  const rows = await query<Record<string, unknown>>(
    `SELECT v.id, v.code, v.name, v.lat, v.lng, v.households, v.population, v.sc_st_population, v.literacy_rate,
            v.panchayat_id, p.name AS panchayat_name, b.id AS block_id, b.name AS block_name, d.id AS district_id, d.name AS district_name,
            vp.score, vp.band, vp.rank, vp.verified_gaps, vp.data_gaps,
            a.id AS assessment_id, a.status AS assessment_status, a.round AS assessment_round
       FROM villages v
       JOIN panchayats p ON p.id = v.panchayat_id
       JOIN blocks b ON b.id = p.block_id
       JOIN districts d ON d.id = b.district_id
       LEFT JOIN village_priorities vp ON vp.village_id = v.id
       LEFT JOIN assessments a ON a.id = (SELECT id FROM assessments WHERE village_id = v.id ORDER BY round DESC, id DESC LIMIT 1)
      WHERE ${scope}
      ORDER BY vp.score DESC NULLS LAST, v.name ASC`,
    params,
  );
  return rows.map((r) => ({
    id: num(r.id),
    code: String(r.code),
    name: String(r.name),
    lat: num(r.lat),
    lng: num(r.lng),
    households: num(r.households),
    population: num(r.population),
    scSt: num(r.sc_st_population),
    literacy: num(r.literacy_rate),
    panchayatId: num(r.panchayat_id),
    panchayat: String(r.panchayat_name),
    blockId: num(r.block_id),
    block: String(r.block_name),
    districtId: num(r.district_id),
    district: String(r.district_name),
    score: r.score === null || r.score === undefined ? null : num(r.score),
    band: (r.band as PriorityBand | null) ?? null,
    rank: r.rank === null || r.rank === undefined ? null : num(r.rank),
    verifiedGaps: num(r.verified_gaps),
    dataGaps: num(r.data_gaps),
    assessmentId: r.assessment_id === null || r.assessment_id === undefined ? null : num(r.assessment_id),
    assessmentStatus: (r.assessment_status as string | null) ?? null,
    assessmentRound: r.assessment_round === null || r.assessment_round === undefined ? null : num(r.assessment_round),
  }));
}

// ---------------------------------------------------------------------------
// Full village bundle: profile, assessment, gaps, proposals, approvals, assets
// ---------------------------------------------------------------------------

export interface CategoryRow {
  id: number;
  code: string;
  name: string;
  icon: string;
  description: string;
  unit: string;
  baseUrgency: number;
  defaultCostInr: number;
  standardNote: string;
  sortOrder: number;
}

export interface AssessmentItemRow {
  id: number;
  categoryId: number;
  categoryCode: string;
  categoryName: string;
  categoryIcon: string;
  categoryUnit: string;
  baseUrgency: number;
  defaultCostInr: number;
  availability: string;
  serviceStatus: string;
  severity: number;
  coveragePct: number | null;
  conditionScore: number | null;
  householdsAffected: number | null;
  populationAffected: number | null;
  evidenceNote: string | null;
  proposedIntervention: string | null;
  estimatedCostInr: number | null;
  costBasis: string | null;
  updatedAt: string;
}

export interface GapRow {
  id: number;
  categoryId: number;
  categoryCode: string;
  categoryName: string;
  categoryIcon: string;
  baseUrgency: number;
  gapType: string;
  isDataGap: boolean;
  severity: number;
  coveragePct: number | null;
  conditionScore: number | null;
  householdsAffected: number;
  populationAffected: number;
  evidence: string;
  status: string;
  priorityScore: number | null;
  priorityBand: PriorityBand | null;
  factorScores: FactorBreakdown | null;
  detectedAt: string;
  updatedAt: string;
}

export interface ProposalRow {
  id: number;
  code: string;
  villageId: number;
  villageName?: string;
  categoryId: number;
  categoryCode: string;
  categoryName: string;
  title: string;
  problemStatement: string;
  evidence: string;
  intervention: string;
  expectedBeneficiaries: number;
  householdsBenefited: number;
  estimatedCostInr: number;
  priorityScore: number;
  priorityBand: PriorityBand;
  expectedImpact: string;
  explanation: string;
  status: string;
  generatedBy: number | null;
  generatedByName: string | null;
  generatedAt: string;
  updatedAt: string;
  gapType: string | null;
  gapId: number | null;
}

export interface ApprovalRecordRow {
  id: number;
  proposalId: number;
  proposalCode: string;
  proposalTitle: string;
  officerId: number;
  officerName: string;
  officerRole: string;
  decision: string;
  fromStatus: string | null;
  toStatus: string;
  comment: string | null;
  approvedCostInr: number | null;
  decidedAt: string;
}

export interface VillageBundle {
  village: {
    id: number;
    code: string;
    name: string;
    lat: number;
    lng: number;
    households: number;
    population: number;
    scSt: number;
    literacy: number;
    femaleLiteracy: number | null;
    occupation: string | null;
    nearestTownKm: number | null;
    geoSource: string;
    geoVerified: boolean;
    dataSource: string;
    notes: string | null;
    panchayatId: number;
    panchayat: string;
    blockId: number;
    block: string;
    districtId: number;
    district: string;
    districtCode: string;
  };
  priority: {
    score: number;
    band: PriorityBand;
    rank: number | null;
    factorScores: FactorBreakdown | null;
    evidence: Record<string, unknown> | null;
    verifiedGaps: number;
    dataGaps: number;
    computedAt: string;
    configVersion: number | null;
  } | null;
  assessment: {
    id: number;
    round: number;
    status: string;
    assessedAt: string | null;
    submittedAt: string | null;
    approvedAt: string | null;
    summary: string | null;
    assessedByName: string | null;
    approvedByName: string | null;
  } | null;
  items: AssessmentItemRow[];
  gaps: GapRow[];
  proposals: ProposalRow[];
  approvals: ApprovalRecordRow[];
  habitations: {
    id: number;
    code: string;
    name: string;
    lat: number;
    lng: number;
    households: number;
    population: number;
    scSt: number;
    distanceKm: number | null;
  }[];
  assets: {
    id: number;
    name: string;
    assetType: string;
    categoryCode: string;
    categoryName: string;
    categoryIcon: string;
    status: string;
    conditionScore: number;
    capacity: string | null;
    installedYear: number | null;
    lastInspectedAt: string | null;
    lat: number | null;
    lng: number | null;
    notes: string | null;
    dataStatus: string;
    habitationName: string | null;
  }[];
  categories: CategoryRow[];
}

export async function listCategories(): Promise<CategoryRow[]> {
  const rows = await query<Record<string, unknown>>(`SELECT * FROM infrastructure_categories ORDER BY sort_order`);
  return rows.map((r) => ({
    id: num(r.id),
    code: String(r.code),
    name: String(r.name),
    icon: String(r.icon),
    description: String(r.description),
    unit: String(r.unit),
    baseUrgency: num(r.base_urgency),
    defaultCostInr: num(r.default_cost_inr),
    standardNote: String(r.standard_note ?? ''),
    sortOrder: num(r.sort_order),
  }));
}

export function mapProposal(r: Record<string, unknown>): ProposalRow {
  return {
    id: num(r.id),
    code: String(r.code),
    villageId: num(r.village_id),
    villageName: r.village_name ? String(r.village_name) : undefined,
    categoryId: num(r.category_id),
    categoryCode: String(r.category_code ?? ''),
    categoryName: String(r.category_name ?? ''),
    title: String(r.title),
    problemStatement: String(r.problem_statement),
    evidence: String(r.evidence),
    intervention: String(r.intervention),
    expectedBeneficiaries: num(r.expected_beneficiaries),
    householdsBenefited: num(r.households_benefited),
    estimatedCostInr: num(r.estimated_cost_inr),
    priorityScore: num(r.priority_score),
    priorityBand: (r.priority_band as PriorityBand) ?? 'low',
    expectedImpact: String(r.expected_impact),
    explanation: String(r.explanation),
    status: String(r.status),
    generatedBy: r.generated_by === null || r.generated_by === undefined ? null : num(r.generated_by),
    generatedByName: r.generated_by_name ? String(r.generated_by_name) : null,
    generatedAt: String(r.generated_at),
    updatedAt: String(r.updated_at),
    gapType: r.gap_type ? String(r.gap_type) : null,
    gapId: r.gap_id === null || r.gap_id === undefined ? null : num(r.gap_id),
  };
}

export async function getVillageBundle(villageId: number): Promise<VillageBundle | null> {
  const vRows = await query<Record<string, unknown>>(
    `SELECT v.*, p.name AS panchayat_name, b.id AS block_id, b.name AS block_name, d.id AS district_id, d.name AS district_name, d.code AS district_code
       FROM villages v
       JOIN panchayats p ON p.id = v.panchayat_id
       JOIN blocks b ON b.id = p.block_id
       JOIN districts d ON d.id = b.district_id
      WHERE v.id = $1`,
    [villageId],
  );
  const v = vRows[0];
  if (!v) return null;

  const [prRows, aRows, hRows, cRows, pRows, apRows] = await Promise.all([
    query<Record<string, unknown>>(
      `SELECT vp.*, pc.version AS config_version FROM village_priorities vp LEFT JOIN priority_configs pc ON pc.id = vp.config_id WHERE vp.village_id = $1`,
      [villageId],
    ),
    query<Record<string, unknown>>(
      `SELECT a.*, u.name AS assessed_by_name, ap.name AS approved_by_name
         FROM assessments a LEFT JOIN users u ON u.id = a.assessed_by LEFT JOIN users ap ON ap.id = a.approved_by
        WHERE a.village_id = $1 ORDER BY a.round DESC, a.id DESC LIMIT 1`,
      [villageId],
    ),
    query<Record<string, unknown>>(`SELECT * FROM habitations WHERE village_id = $1 ORDER BY id`, [villageId]),
    listCategories(),
    query<Record<string, unknown>>(
      `SELECT pr.*, c.name AS category_name, c.code AS category_code, g.gap_type, u.name AS generated_by_name
         FROM development_proposals pr
         JOIN infrastructure_categories c ON c.id = pr.category_id
         LEFT JOIN infrastructure_gaps g ON g.id = pr.gap_id
         LEFT JOIN users u ON u.id = pr.generated_by
        WHERE pr.village_id = $1
        ORDER BY pr.priority_score DESC, pr.id ASC`,
      [villageId],
    ),
    query<Record<string, unknown>>(
      `SELECT ar.*, u.name AS officer_name, u.role AS officer_role, pr.code AS proposal_code, pr.title AS proposal_title
         FROM approval_records ar
         JOIN users u ON u.id = ar.officer_id
         JOIN development_proposals pr ON pr.id = ar.proposal_id
        WHERE pr.village_id = $1
        ORDER BY ar.decided_at DESC, ar.id DESC`,
      [villageId],
    ),
  ]);

  const assessment = aRows[0] ?? null;
  let items: AssessmentItemRow[] = [];
  let gaps: GapRow[] = [];
  if (assessment) {
    const aid = num(assessment.id);
    const [iRows, gRows] = await Promise.all([
      query<Record<string, unknown>>(
        `SELECT ai.*, c.code AS category_code, c.name AS category_name, c.icon AS category_icon, c.unit AS category_unit,
                c.base_urgency, c.default_cost_inr
           FROM assessment_items ai JOIN infrastructure_categories c ON c.id = ai.category_id
          WHERE ai.assessment_id = $1 ORDER BY c.sort_order`,
        [aid],
      ),
      query<Record<string, unknown>>(
        `SELECT g.*, c.code AS category_code, c.name AS category_name, c.icon AS category_icon, c.base_urgency
           FROM infrastructure_gaps g JOIN infrastructure_categories c ON c.id = g.category_id
          WHERE g.assessment_id = $1
          ORDER BY g.is_data_gap ASC, g.priority_score DESC NULLS LAST, c.sort_order`,
        [aid],
      ),
    ]);
    items = iRows.map((r) => ({
      id: num(r.id),
      categoryId: num(r.category_id),
      categoryCode: String(r.category_code),
      categoryName: String(r.category_name),
      categoryIcon: String(r.category_icon),
      categoryUnit: String(r.category_unit),
      baseUrgency: num(r.base_urgency),
      defaultCostInr: num(r.default_cost_inr),
      availability: String(r.availability),
      serviceStatus: String(r.service_status),
      severity: num(r.severity),
      coveragePct: r.coverage_pct === null ? null : num(r.coverage_pct),
      conditionScore: r.condition_score === null ? null : num(r.condition_score),
      householdsAffected: r.households_affected === null ? null : num(r.households_affected),
      populationAffected: r.population_affected === null ? null : num(r.population_affected),
      evidenceNote: (r.evidence_note as string | null) ?? null,
      proposedIntervention: (r.proposed_intervention as string | null) ?? null,
      estimatedCostInr: r.estimated_cost_inr === null ? null : num(r.estimated_cost_inr),
      costBasis: (r.cost_basis as string | null) ?? null,
      updatedAt: String(r.updated_at),
    }));
    gaps = gRows.map((r) => ({
      id: num(r.id),
      categoryId: num(r.category_id),
      categoryCode: String(r.category_code),
      categoryName: String(r.category_name),
      categoryIcon: String(r.category_icon),
      baseUrgency: num(r.base_urgency),
      gapType: String(r.gap_type),
      isDataGap: Boolean(r.is_data_gap),
      severity: num(r.severity),
      coveragePct: r.coverage_pct === null ? null : num(r.coverage_pct),
      conditionScore: r.condition_score === null ? null : num(r.condition_score),
      householdsAffected: num(r.households_affected),
      populationAffected: num(r.population_affected),
      evidence: String(r.evidence),
      status: String(r.status),
      priorityScore: r.priority_score === null ? null : num(r.priority_score),
      priorityBand: (r.priority_band as PriorityBand | null) ?? null,
      factorScores: (r.factor_scores as FactorBreakdown | null) ?? null,
      detectedAt: String(r.detected_at),
      updatedAt: String(r.updated_at),
    }));
  }

  const assetRows = await query<Record<string, unknown>>(
    `SELECT ia.*, c.code AS category_code, c.name AS category_name, c.icon AS category_icon, h.name AS habitation_name
       FROM infrastructure_assets ia
       JOIN infrastructure_categories c ON c.id = ia.category_id
       LEFT JOIN habitations h ON h.id = ia.habitation_id
      WHERE ia.village_id = $1 ORDER BY c.sort_order, ia.id`,
    [villageId],
  );

  const pRow = prRows[0];
  return {
    village: {
      id: num(v.id),
      code: String(v.code),
      name: String(v.name),
      lat: num(v.lat),
      lng: num(v.lng),
      households: num(v.households),
      population: num(v.population),
      scSt: num(v.sc_st_population),
      literacy: num(v.literacy_rate),
      femaleLiteracy: v.female_literacy_rate === null ? null : num(v.female_literacy_rate),
      occupation: (v.primary_occupation as string | null) ?? null,
      nearestTownKm: v.nearest_town_km === null ? null : num(v.nearest_town_km),
      geoSource: String(v.geo_source),
      geoVerified: Boolean(v.geo_verified),
      dataSource: String(v.data_source),
      notes: (v.notes as string | null) ?? null,
      panchayatId: num(v.panchayat_id),
      panchayat: String(v.panchayat_name),
      blockId: num(v.block_id),
      block: String(v.block_name),
      districtId: num(v.district_id),
      district: String(v.district_name),
      districtCode: String(v.district_code),
    },
    priority: pRow
      ? {
          score: num(pRow.score),
          band: (pRow.band as PriorityBand) ?? 'low',
          rank: pRow.rank === null ? null : num(pRow.rank),
          factorScores: (pRow.factor_scores as FactorBreakdown | null) ?? null,
          evidence: (pRow.evidence as Record<string, unknown> | null) ?? null,
          verifiedGaps: num(pRow.verified_gaps),
          dataGaps: num(pRow.data_gaps),
          computedAt: String(pRow.computed_at),
          configVersion: pRow.config_version === null || pRow.config_version === undefined ? null : num(pRow.config_version),
        }
      : null,
    assessment: assessment
      ? {
          id: num(assessment.id),
          round: num(assessment.round),
          status: String(assessment.status),
          assessedAt: (assessment.assessed_at as string | null) ?? null,
          submittedAt: (assessment.submitted_at as string | null) ?? null,
          approvedAt: (assessment.approved_at as string | null) ?? null,
          summary: (assessment.summary as string | null) ?? null,
          assessedByName: (assessment.assessed_by_name as string | null) ?? null,
          approvedByName: (assessment.approved_by_name as string | null) ?? null,
        }
      : null,
    items,
    gaps,
    proposals: pRows.map(mapProposal),
    approvals: apRows.map((r) => ({
      id: num(r.id),
      proposalId: num(r.proposal_id),
      proposalCode: String(r.proposal_code),
      proposalTitle: String(r.proposal_title),
      officerId: num(r.officer_id),
      officerName: String(r.officer_name),
      officerRole: String(r.officer_role),
      decision: String(r.decision),
      fromStatus: (r.from_status as string | null) ?? null,
      toStatus: String(r.to_status),
      comment: (r.comment as string | null) ?? null,
      approvedCostInr: r.approved_cost_inr === null ? null : num(r.approved_cost_inr),
      decidedAt: String(r.decided_at),
    })),
    habitations: hRows.map((r) => ({
      id: num(r.id),
      code: String(r.code),
      name: String(r.name),
      lat: num(r.lat),
      lng: num(r.lng),
      households: num(r.households),
      population: num(r.population),
      scSt: num(r.sc_st_population),
      distanceKm: r.distance_to_main_road_km === null ? null : num(r.distance_to_main_road_km),
    })),
    assets: assetRows.map((r) => ({
      id: num(r.id),
      name: String(r.name),
      assetType: String(r.asset_type),
      categoryCode: String(r.category_code),
      categoryName: String(r.category_name),
      categoryIcon: String(r.category_icon),
      status: String(r.status),
      conditionScore: num(r.condition_score),
      capacity: (r.capacity as string | null) ?? null,
      installedYear: r.installed_year === null ? null : num(r.installed_year),
      lastInspectedAt: (r.last_inspected_at as string | null) ?? null,
      lat: r.lat === null ? null : num(r.lat),
      lng: r.lng === null ? null : num(r.lng),
      notes: (r.notes as string | null) ?? null,
      dataStatus: String(r.data_status),
      habitationName: (r.habitation_name as string | null) ?? null,
    })),
    categories: cRows,
  };
}
