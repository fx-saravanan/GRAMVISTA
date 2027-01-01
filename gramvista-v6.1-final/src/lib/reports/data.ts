import { getVillageBundle } from '@/lib/queries/villages';
import { listVillages } from '@/lib/queries/villages';
import { listProposals, listRecentApprovals, listApprovalQueue, getDashboardData } from '@/lib/queries/proposals';
import { getScenarioDetail, listScenarios } from '@/lib/services/budget';
import { GAP_TYPE_LABELS, PROPOSAL_STATUS_LABELS, DECISION_LABELS, ROLE_LABELS, ASSET_STATUS_LABELS, SYNTHETIC_DATA_NOTICE, type Role } from '@/lib/constants';
import type { SessionUser } from '@/lib/auth/session';
import type { GeoFilter } from '@/lib/auth/scope';
import { getDistrictCoverage } from '@/lib/queries/districts';
import { num } from '@/lib/format';

export interface SheetColumn {
  key: string;
  header: string;
  width?: number;
}

export type CellValue = string | number | null;

export interface Sheet {
  name: string;
  columns: SheetColumn[];
  rows: CellValue[][];
}

export interface ReportDoc {
  title: string;
  subtitle: string;
  filenameBase: string;
  sheets: Sheet[];
}

function stamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function slug(s: string): string {
  return s.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
}

export async function buildVillageReport(villageId: number): Promise<ReportDoc | null> {
  const b = await getVillageBundle(villageId);
  if (!b) return null;
  const v = b.village;
  const verified = b.gaps.filter((g) => !g.isDataGap);
  const unverified = b.gaps.filter((g) => g.isDataGap);

  const sheets: Sheet[] = [];

  sheets.push({
    name: 'Village Profile',
    columns: [
      { key: 'field', header: 'Field', width: 28 },
      { key: 'value', header: 'Value', width: 70 },
    ],
    rows: [
      ['Village', `${v.name} (${v.code})`],
      ['Panchayat', v.panchayat],
      ['Block', v.block],
      ['District', v.district],
      ['Population', v.population],
      ['Households', v.households],
      ['SC/ST population', v.scSt],
      ['Literacy rate (%)', v.literacy],
      ['Female literacy rate (%)', v.femaleLiteracy],
      ['Primary occupation', v.occupation],
      ['Nearest town (km)', v.nearestTownKm],
      ['Coordinates (lat, lng)', `${v.lat.toFixed(5)}, ${v.lng.toFixed(5)}`],
      ['Coordinate source', `${v.geoSource}${v.geoVerified ? ' (verified)' : ' (synthetic demonstration, not survey-grade)'}`],
      ['Priority score', b.priority ? b.priority.score : null],
      ['Priority band', b.priority ? b.priority.band : null],
      ['District rank', b.priority ? b.priority.rank : null],
      ['Verified gaps', verified.length],
      ['Unverified categories (data gaps)', unverified.length],
      ['Assessment status', b.assessment ? b.assessment.status : 'not assessed'],
      ['Assessed by', b.assessment ? b.assessment.assessedByName : null],
      ['Data source', v.dataSource],
    ],
  });

  if (b.priority && b.priority.factorScores) {
    sheets.push({
      name: 'Priority Factors',
      columns: [
        { key: 'factor', header: 'Factor', width: 32 },
        { key: 'raw', header: 'Factor value (0-100)', width: 18 },
        { key: 'weight', header: 'Weight (%)', width: 12 },
        { key: 'contribution', header: 'Contribution (points)', width: 18 },
      ],
      rows: (Object.keys(b.priority.factorScores) as (keyof typeof b.priority.factorScores)[]).map((k) => {
        const f = b.priority!.factorScores![k];
        return [k, f.raw, f.weight, f.contribution];
      }),
    });
  }

  sheets.push({
    name: 'Verified Gaps',
    columns: [
      { key: 'category', header: 'Category', width: 26 },
      { key: 'gapType', header: 'Gap type', width: 22 },
      { key: 'severity', header: 'Severity (1-5)', width: 12 },
      { key: 'score', header: 'Gap priority score', width: 16 },
      { key: 'band', header: 'Band', width: 10 },
      { key: 'affected', header: 'People affected', width: 14 },
      { key: 'households', header: 'Households affected', width: 16 },
      { key: 'coverage', header: 'Coverage (%)', width: 12 },
      { key: 'evidence', header: 'Evidence', width: 70 },
    ],
    rows: verified.map((g) => [
      g.categoryName,
      GAP_TYPE_LABELS[g.gapType as keyof typeof GAP_TYPE_LABELS] ?? g.gapType,
      g.severity,
      g.priorityScore,
      g.priorityBand,
      g.populationAffected,
      g.householdsAffected,
      g.coveragePct,
      g.evidence,
    ]),
  });

  sheets.push({
    name: 'Data Gaps',
    columns: [
      { key: 'category', header: 'Category', width: 28 },
      { key: 'status', header: 'Status', width: 26 },
      { key: 'note', header: 'Note', width: 80 },
    ],
    rows: unverified.map((g) => [g.categoryName, 'Unverified — survey required', g.evidence]),
  });

  sheets.push({
    name: 'Recommendations',
    columns: [
      { key: 'code', header: 'Proposal code', width: 22 },
      { key: 'title', header: 'Proposed work', width: 60 },
      { key: 'category', header: 'Category', width: 22 },
      { key: 'cost', header: 'Estimated cost (INR)', width: 18 },
      { key: 'beneficiaries', header: 'Expected beneficiaries', width: 16 },
      { key: 'households', header: 'Households', width: 12 },
      { key: 'score', header: 'Priority score', width: 12 },
      { key: 'band', header: 'Band', width: 10 },
      { key: 'status', header: 'Status', width: 22 },
      { key: 'evidence', header: 'Evidence', width: 70 },
      { key: 'impact', header: 'Expected impact', width: 70 },
    ],
    rows: b.proposals.map((p) => [
      p.code,
      p.title,
      p.categoryName,
      p.estimatedCostInr,
      p.expectedBeneficiaries,
      p.householdsBenefited,
      p.priorityScore,
      p.priorityBand,
      PROPOSAL_STATUS_LABELS[p.status] ?? p.status,
      p.evidence,
      p.expectedImpact,
    ]),
  });

  sheets.push({
    name: 'Approval Records',
    columns: [
      { key: 'date', header: 'Date', width: 20 },
      { key: 'proposal', header: 'Proposal', width: 40 },
      { key: 'officer', header: 'Officer', width: 22 },
      { key: 'role', header: 'Role', width: 24 },
      { key: 'decision', header: 'Decision', width: 20 },
      { key: 'comment', header: 'Comment', width: 70 },
    ],
    rows: b.approvals.map((a) => [
      String(a.decidedAt).slice(0, 16).replace('T', ' '),
      `${a.proposalCode} — ${a.proposalTitle}`,
      a.officerName,
      ROLE_LABELS[a.officerRole as Role] ?? a.officerRole,
      DECISION_LABELS[a.decision] ?? a.decision,
      a.comment,
    ]),
  });

  sheets.push({
    name: 'Assets & Habitations',
    columns: [
      { key: 'type', header: 'Record type', width: 14 },
      { key: 'name', header: 'Name', width: 46 },
      { key: 'category', header: 'Category / type', width: 26 },
      { key: 'status', header: 'Status', width: 20 },
      { key: 'condition', header: 'Condition score', width: 14 },
      { key: 'capacity', header: 'Capacity / households', width: 24 },
      { key: 'coordinates', header: 'Coordinates', width: 26 },
    ],
    rows: [
      ...b.assets.map((a) => [
        'Asset',
        a.name,
        `${a.categoryName} / ${a.assetType}`,
        ASSET_STATUS_LABELS[a.status] ?? a.status,
        a.conditionScore,
        a.capacity,
        a.lat !== null && a.lng !== null ? `${a.lat.toFixed(5)}, ${a.lng.toFixed(5)}` : null,
      ]),
      ...b.habitations.map((h) => ['Habitation', h.name, h.code, 'Synthetic demo', null, `${h.households} households / ${h.population} people`, `${h.lat.toFixed(5)}, ${h.lng.toFixed(5)}`]),
    ],
  });

  return {
    title: `Village Development Report — ${v.name}`,
    subtitle: `${v.panchayat} Panchayat, ${v.block} Block, ${v.district}`,
    filenameBase: `GRAMVISTA_Village_${slug(v.name)}_${slug(v.code)}_${stamp()}`,
    sheets,
  };
}

export async function buildDistrictReport(user: SessionUser, geo: GeoFilter = {}): Promise<ReportDoc> {
  const district = geo.districtId != null ? await getDistrictCoverage(user, geo.districtId) : null;
  const dash = await getDashboardData(user, geo);
  const villages = await listVillages(user, geo);
  const proposals = await listProposals(user, { geo });
  const scenarios = await listScenarios(geo.districtId ?? (user.role === 'super_admin' ? null : user.districtId));
  const decisions = await listRecentApprovals(user, 25, undefined, geo);

  const sheets: Sheet[] = [];
  sheets.push({
    name: 'District Summary',
    columns: [
      { key: 'metric', header: 'Metric', width: 40 },
      { key: 'value', header: 'Value', width: 30 },
    ],
    rows: [
      ['Jurisdiction', district ? `${district.name} District, Tamil Nadu` : user.role === 'super_admin' ? 'All demonstration villages' : `${ROLE_LABELS[user.role]} — ${user.blockName ?? user.panchayatName ?? user.districtName ?? ''}`],
      ['District', district ? `${district.name} (${district.code})` : '—'],
      ['District data coverage', district ? district.dataStatus.replace(/_/g, ' ') : '—'],
      ['Villages', dash.kpis.villages],
      ['Population', dash.kpis.population],
      ['Households', dash.kpis.households],
      ['SC/ST share (%)', dash.kpis.scStShare],
      ['Verified infrastructure gaps', dash.kpis.verifiedGaps],
      ['Unverified categories (data gaps)', dash.kpis.dataGaps],
      ['Critical villages', dash.kpis.criticalVillages],
      ['High priority villages', dash.kpis.highVillages],
      ['Average priority score', dash.kpis.avgScore],
      ['Development proposals', dash.kpis.proposals],
      ['Proposals pending review', dash.kpis.pendingReview],
      ['Approved proposals', dash.kpis.approvedProposals],
      ['Approved value (INR)', dash.kpis.approvedValueInr],
      ['Assessment coverage (%)', dash.kpis.assessmentCoveragePct],
      ['Data notice', SYNTHETIC_DATA_NOTICE],
    ],
  });

  sheets.push({
    name: 'Priority Ranking',
    columns: [
      { key: 'rank', header: 'Rank', width: 8 },
      { key: 'code', header: 'Village code', width: 14 },
      { key: 'village', header: 'Village', width: 24 },
      { key: 'panchayat', header: 'Panchayat', width: 18 },
      { key: 'block', header: 'Block', width: 18 },
      { key: 'population', header: 'Population', width: 12 },
      { key: 'score', header: 'Priority score', width: 12 },
      { key: 'band', header: 'Band', width: 10 },
      { key: 'verified', header: 'Verified gaps', width: 12 },
      { key: 'dataGaps', header: 'Data gaps', width: 10 },
      { key: 'status', header: 'Assessment', width: 12 },
    ],
    rows: villages.map((v) => [v.rank, v.code, v.name, v.panchayat, v.block, v.population, v.score, v.band, v.verifiedGaps, v.dataGaps, v.assessmentStatus]),
  });

  sheets.push({
    name: 'Category Gaps',
    columns: [
      { key: 'category', header: 'Category', width: 30 },
      { key: 'verified', header: 'Villages with verified gap', width: 20 },
      { key: 'unverified', header: 'Unverified villages (data gap)', width: 20 },
      { key: 'affected', header: 'People affected (verified)', width: 20 },
      { key: 'maxScore', header: 'Highest gap score', width: 16 },
    ],
    rows: dash.categoryGaps.map((c) => [c.name, c.verified, c.dataGaps, c.affected, c.maxScore]),
  });

  sheets.push({
    name: 'Block Summary',
    columns: [
      { key: 'block', header: 'Block', width: 24 },
      { key: 'villages', header: 'Villages', width: 12 },
      { key: 'population', header: 'Population', width: 14 },
      { key: 'avgScore', header: 'Average score', width: 14 },
      { key: 'verifiedGaps', header: 'Verified gaps', width: 14 },
      { key: 'critical', header: 'Critical villages', width: 14 },
    ],
    rows: dash.blockSummary.map((b) => [b.name, b.villages, b.population, b.avgScore, b.verifiedGaps, b.critical]),
  });

  sheets.push({
    name: 'Recommendations',
    columns: [
      { key: 'code', header: 'Proposal code', width: 22 },
      { key: 'village', header: 'Village', width: 20 },
      { key: 'title', header: 'Proposed work', width: 56 },
      { key: 'category', header: 'Category', width: 22 },
      { key: 'cost', header: 'Estimated cost (INR)', width: 18 },
      { key: 'beneficiaries', header: 'Beneficiaries', width: 14 },
      { key: 'score', header: 'Priority score', width: 12 },
      { key: 'band', header: 'Band', width: 10 },
      { key: 'status', header: 'Status', width: 20 },
    ],
    rows: proposals.map((p) => [p.code, p.villageName ?? '', p.title, p.categoryName, p.estimatedCostInr, p.expectedBeneficiaries, p.priorityScore, p.priorityBand, PROPOSAL_STATUS_LABELS[p.status] ?? p.status]),
  });

  sheets.push({
    name: 'Budget Scenarios',
    columns: [
      { key: 'code', header: 'Scenario code', width: 16 },
      { key: 'name', header: 'Scenario name', width: 44 },
      { key: 'budget', header: 'Envelope (INR)', width: 18 },
      { key: 'allocated', header: 'Allocated (INR)', width: 18 },
      { key: 'funded', header: 'Funded works', width: 12 },
      { key: 'deferred', header: 'Deferred works', width: 12 },
      { key: 'beneficiaries', header: 'Beneficiaries covered', width: 20 },
      { key: 'created', header: 'Created by', width: 22 },
    ],
    rows: scenarios.map((s) => [s.code, s.name, num(s.total_budget_inr), num(s.allocated_inr), s.funded_count, s.deferred_count, num(s.beneficiaries), s.created_by_name]),
  });

  sheets.push({
    name: 'Approval Register',
    columns: [
      { key: 'date', header: 'Date', width: 20 },
      { key: 'proposal', header: 'Proposal', width: 46 },
      { key: 'officer', header: 'Officer', width: 22 },
      { key: 'role', header: 'Role', width: 24 },
      { key: 'decision', header: 'Decision', width: 20 },
      { key: 'comment', header: 'Comment', width: 70 },
    ],
    rows: decisions.map((a) => [
      String(a.decidedAt).slice(0, 16).replace('T', ' '),
      `${a.proposalCode} — ${a.proposalTitle}`,
      a.officerName,
      ROLE_LABELS[a.officerRole as Role] ?? a.officerRole,
      DECISION_LABELS[a.decision] ?? a.decision,
      a.comment,
    ]),
  });

  return {
    title: district ? `District Intelligence Report — ${district.name}` : 'District Intelligence Report',
    subtitle: 'Villages, infrastructure gaps, priorities, recommendations, budget scenarios and decisions. Synthetic demonstration records are labelled; imported records stay pending verification until an officer verifies them.',
    filenameBase: `GRAMVISTA_District_${slug(district ? district.name : 'Report')}_${stamp()}`,
    sheets,
  };
}

export async function buildProposalsReport(user: SessionUser, villageId?: number, geo: GeoFilter = {}): Promise<ReportDoc> {
  const proposals = await listProposals(user, { villageId, geo });
  return {
    title: 'Development Recommendations Register',
    subtitle: 'Proposals generated from verified infrastructure gaps. All proposals require officer review.',
    filenameBase: `GRAMVISTA_Recommendations_${stamp()}`,
    sheets: [
      {
        name: 'Recommendations',
        columns: [
          { key: 'code', header: 'Proposal code', width: 22 },
          { key: 'village', header: 'Village', width: 20 },
          { key: 'category', header: 'Category', width: 22 },
          { key: 'title', header: 'Proposed work', width: 56 },
          { key: 'gapType', header: 'Gap type', width: 20 },
          { key: 'cost', header: 'Estimated cost (INR)', width: 18 },
          { key: 'beneficiaries', header: 'Expected beneficiaries', width: 16 },
          { key: 'households', header: 'Households', width: 12 },
          { key: 'score', header: 'Priority score', width: 12 },
          { key: 'band', header: 'Band', width: 10 },
          { key: 'status', header: 'Status', width: 22 },
          { key: 'problem', header: 'Problem statement', width: 70 },
          { key: 'intervention', header: 'Proposed intervention', width: 70 },
          { key: 'impact', header: 'Expected impact', width: 70 },
          { key: 'explanation', header: 'Priority explanation', width: 80 },
        ],
        rows: proposals.map((p) => [
          p.code,
          p.villageName ?? '',
          p.categoryName,
          p.title,
          p.gapType ? GAP_TYPE_LABELS[p.gapType as keyof typeof GAP_TYPE_LABELS] ?? p.gapType : null,
          p.estimatedCostInr,
          p.expectedBeneficiaries,
          p.householdsBenefited,
          p.priorityScore,
          p.priorityBand,
          PROPOSAL_STATUS_LABELS[p.status] ?? p.status,
          p.problemStatement,
          p.intervention,
          p.expectedImpact,
          p.explanation,
        ]),
      },
    ],
  };
}

export async function buildBudgetReport(scenarioId: number): Promise<ReportDoc | null> {
  const detail = await getScenarioDetail(scenarioId);
  if (!detail) return null;
  const s = detail.scenario;
  return {
    title: `Budget Scenario — ${s.name}`,
    subtitle: `${s.code} · Envelope INR ${num(s.total_budget_inr).toLocaleString('en-IN')} · Deterministic simulation, not a funding decision`,
    filenameBase: `GRAMVISTA_Budget_${slug(s.code)}_${stamp()}`,
    sheets: [
      {
        name: 'Scenario',
        columns: [
          { key: 'field', header: 'Field', width: 28 },
          { key: 'value', header: 'Value', width: 70 },
        ],
        rows: [
          ['Scenario code', s.code],
          ['Name', s.name],
          ['Description', s.description],
          ['Total envelope (INR)', num(s.total_budget_inr)],
          ['Created by', s.created_by_name],
          ['Baseline scenario id', s.baseline_scenario_id],
          ['Notice', 'Simulated allocation only. Not a government funding decision.'],
        ],
      },
      {
        name: 'Allocations',
        columns: [
          { key: 'rank', header: 'Rank', width: 8 },
          { key: 'decision', header: 'Decision', width: 12 },
          { key: 'code', header: 'Proposal code', width: 22 },
          { key: 'village', header: 'Village', width: 20 },
          { key: 'category', header: 'Category', width: 22 },
          { key: 'title', header: 'Proposed work', width: 56 },
          { key: 'score', header: 'Priority score', width: 12 },
          { key: 'cost', header: 'Estimated cost (INR)', width: 18 },
          { key: 'allocated', header: 'Allocated (INR)', width: 18 },
          { key: 'beneficiaries', header: 'Beneficiaries covered', width: 16 },
          { key: 'status', header: 'Proposal status', width: 20 },
        ],
        rows: detail.items.map((i) => [i.rank, i.decision, i.code, i.village_name, i.category_name, i.title, num(i.priority_score), num(i.estimated_cost_inr), num(i.allocated_inr), i.beneficiary_share, PROPOSAL_STATUS_LABELS[i.status] ?? i.status]),
      },
    ],
  };
}

export async function buildApprovalsReport(user: SessionUser, geo: GeoFilter = {}): Promise<ReportDoc> {
  const queue = await listApprovalQueue(user, geo);
  return {
    title: 'Officer Review & Approval Register',
    subtitle: 'Every decision is recorded with officer identity, comment and timestamp. Officers keep final authority.',
    filenameBase: `GRAMVISTA_Approvals_${stamp()}`,
    sheets: [
      {
        name: 'Approvals',
        columns: [
          { key: 'code', header: 'Proposal code', width: 22 },
          { key: 'village', header: 'Village', width: 20 },
          { key: 'title', header: 'Proposed work', width: 54 },
          { key: 'cost', header: 'Estimated cost (INR)', width: 18 },
          { key: 'score', header: 'Priority score', width: 12 },
          { key: 'status', header: 'Current status', width: 22 },
          { key: 'lastOfficer', header: 'Last officer', width: 22 },
          { key: 'lastComment', header: 'Last comment', width: 70 },
          { key: 'lastDecisionAt', header: 'Last decision at', width: 20 },
        ],
        rows: queue.map((p) => [p.code, p.villageName ?? '', p.title, p.estimatedCostInr, p.priorityScore, PROPOSAL_STATUS_LABELS[p.status] ?? p.status, p.lastOfficer, p.lastComment, p.lastDecisionAt ? String(p.lastDecisionAt).slice(0, 16).replace('T', ' ') : null]),
      },
    ],
  };
}
