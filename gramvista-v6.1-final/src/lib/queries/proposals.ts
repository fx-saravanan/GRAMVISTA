import { query } from '@/lib/db/client';
import { villageScopePredicate, geoVillagePredicate, type GeoFilter } from '@/lib/auth/scope';
import type { SessionUser } from '@/lib/auth/session';
import { listVillages, mapProposal, type ProposalRow, type ApprovalRecordRow } from '@/lib/queries/villages';
import { num } from '@/lib/format';
import type { PriorityBand } from '@/lib/constants';

export async function listProposals(
  user: SessionUser,
  opts: { villageId?: number; status?: string; band?: string; geo?: GeoFilter } = {},
): Promise<ProposalRow[]> {
  const params: unknown[] = [];
  let where = await geoVillagePredicate(user, opts.geo, 'pr.village_id', params);
  if (opts.villageId) {
    params.push(opts.villageId);
    where += ` AND pr.village_id = $${params.length}`;
  }
  if (opts.status) {
    params.push(opts.status);
    where += ` AND pr.status = $${params.length}`;
  }
  if (opts.band) {
    params.push(opts.band);
    where += ` AND pr.priority_band = $${params.length}`;
  }
  const rows = await query<Record<string, unknown>>(
    `SELECT pr.*, v.name AS village_name, c.name AS category_name, c.code AS category_code, g.gap_type, u.name AS generated_by_name
       FROM development_proposals pr
       JOIN villages v ON v.id = pr.village_id
       JOIN infrastructure_categories c ON c.id = pr.category_id
       LEFT JOIN infrastructure_gaps g ON g.id = pr.gap_id
       LEFT JOIN users u ON u.id = pr.generated_by
      WHERE ${where}
      ORDER BY pr.priority_score DESC, pr.estimated_cost_inr ASC, pr.id ASC`,
    params,
  );
  return rows.map(mapProposal);
}

export async function getProposalWithHistory(id: number): Promise<{ proposal: ProposalRow; approvals: ApprovalRecordRow[] } | null> {
  const rows = await query<Record<string, unknown>>(
    `SELECT pr.*, v.name AS village_name, c.name AS category_name, c.code AS category_code, g.gap_type, u.name AS generated_by_name
       FROM development_proposals pr
       JOIN villages v ON v.id = pr.village_id
       JOIN infrastructure_categories c ON c.id = pr.category_id
       LEFT JOIN infrastructure_gaps g ON g.id = pr.gap_id
       LEFT JOIN users u ON u.id = pr.generated_by
      WHERE pr.id = $1`,
    [id],
  );
  const p = rows[0];
  if (!p) return null;
  const approvals = await query<Record<string, unknown>>(
    `SELECT ar.*, u.name AS officer_name, u.role AS officer_role, pr.code AS proposal_code, pr.title AS proposal_title
       FROM approval_records ar JOIN users u ON u.id = ar.officer_id JOIN development_proposals pr ON pr.id = ar.proposal_id
      WHERE ar.proposal_id = $1 ORDER BY ar.decided_at DESC, ar.id DESC`,
    [id],
  );
  return {
    proposal: mapProposal(p),
    approvals: approvals.map((r) => ({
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
  };
}

export interface ApprovalQueueItem extends ProposalRow {
  lastComment: string | null;
  lastOfficer: string | null;
  lastDecisionAt: string | null;
}

export async function listApprovalQueue(user: SessionUser, geo?: GeoFilter): Promise<ApprovalQueueItem[]> {
  const params: unknown[] = [];
  const where = await geoVillagePredicate(user, geo, 'pr.village_id', params);
  const rows = await query<Record<string, unknown>>(
    `SELECT pr.*, v.name AS village_name, c.name AS category_name, c.code AS category_code, g.gap_type, u.name AS generated_by_name,
            lr.comment AS last_comment, lu.name AS last_officer, lr.decided_at AS last_decision_at
       FROM development_proposals pr
       JOIN villages v ON v.id = pr.village_id
       JOIN infrastructure_categories c ON c.id = pr.category_id
       LEFT JOIN infrastructure_gaps g ON g.id = pr.gap_id
       LEFT JOIN users u ON u.id = pr.generated_by
       LEFT JOIN LATERAL (
         SELECT comment, officer_id, decided_at FROM approval_records ar WHERE ar.proposal_id = pr.id ORDER BY ar.decided_at DESC, ar.id DESC LIMIT 1
       ) lr ON TRUE
       LEFT JOIN users lu ON lu.id = lr.officer_id
      WHERE ${where} AND pr.status IN ('submitted','under_review','proposed','revision_requested','approved','rejected')
      ORDER BY CASE pr.status WHEN 'submitted' THEN 0 WHEN 'under_review' THEN 1 WHEN 'revision_requested' THEN 2 WHEN 'proposed' THEN 3 ELSE 4 END,
               pr.priority_score DESC, pr.id ASC`,
    params,
  );
  return rows.map((r) => ({
    ...mapProposal(r),
    lastComment: (r.last_comment as string | null) ?? null,
    lastOfficer: (r.last_officer as string | null) ?? null,
    lastDecisionAt: (r.last_decision_at as string | null) ?? null,
  }));
}

export async function listRecentApprovals(user: SessionUser, limit = 30, villageIds?: number[], geo?: GeoFilter): Promise<ApprovalRecordRow[]> {
  const params: unknown[] = [];
  let where = await geoVillagePredicate(user, geo, 'pr.village_id', params);
  if (villageIds) {
    if (villageIds.length === 0) where += ' AND FALSE';
    else {
      params.push(villageIds);
      where += ` AND pr.village_id = ANY($${params.length}::int[])`;
    }
  }
  params.push(limit);
  const rows = await query<Record<string, unknown>>(
    `SELECT ar.*, u.name AS officer_name, u.role AS officer_role, pr.code AS proposal_code, pr.title AS proposal_title
       FROM approval_records ar
       JOIN users u ON u.id = ar.officer_id
       JOIN development_proposals pr ON pr.id = ar.proposal_id
      WHERE ${where}
      ORDER BY ar.decided_at DESC, ar.id DESC
      LIMIT $${params.length}`,
    params,
  );
  return rows.map((r) => ({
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
  }));
}

export interface DashboardData {
  kpis: {
    villages: number;
    population: number;
    households: number;
    scStShare: number;
    verifiedGaps: number;
    dataGaps: number;
    criticalVillages: number;
    highVillages: number;
    avgScore: number;
    proposals: number;
    pendingReview: number;
    approvedProposals: number;
    approvedValueInr: number;
    estimatedBudgetInr: number;
    beneficiaries: number;
    assessedVillages: number;
    assessmentCoveragePct: number;
    categoriesMonitored: number;
  };
  bandCounts: { critical: number; high: number; moderate: number; low: number; none: number };
  topVillages: Awaited<ReturnType<typeof listVillages>>;
  categoryGaps: { code: string; name: string; icon: string; verified: number; dataGaps: number; affected: number; maxScore: number }[];
  blockSummary: { name: string; villages: number; population: number; avgScore: number; verifiedGaps: number; critical: number }[];
  recentApprovals: ApprovalRecordRow[];
  baseline: { id: number; code: string; name: string; totalBudgetInr: number; allocatedInr: number; funded: number; deferred: number; beneficiaries: number } | null;
  dataGapHotspots: { id: number; name: string; dataGaps: number }[];
}

export interface GeoScopeFilter extends GeoFilter {}

export async function getDashboardData(user: SessionUser, filter: GeoFilter = {}): Promise<DashboardData> {
  const allVillages = await listVillages(user);
  // The geographic context (district, block, panchayat, village, habitation) can
  // only narrow the officer's own jurisdiction. The filter runs in SQL.
  const villages = await listVillages(user, filter);
  const geoActive = filter.districtId != null || filter.blockId != null || filter.panchayatId != null || filter.villageId != null || filter.habitationId != null;
  const narrowedIds = geoActive ? villages.map((v) => v.id) : undefined;
  const scopeFor = async (col: string, params: unknown[]): Promise<string> => {
    if (geoActive) return geoVillagePredicate(user, filter, col, params);
    return villageScopePredicate(user, col, params);
  };
  const params: unknown[] = [];
  const scope = await scopeFor('g.village_id', params);

  const gapRows = await query<Record<string, unknown>>(
    `SELECT c.code, c.name, c.icon, g.is_data_gap, COUNT(*)::int AS c, COALESCE(SUM(g.population_affected), 0)::int AS affected,
            COALESCE(MAX(g.priority_score), 0)::float AS max_score
       FROM infrastructure_gaps g JOIN infrastructure_categories c ON c.id = g.category_id
      WHERE ${scope} AND g.status = 'open'
      GROUP BY c.code, c.name, c.icon, c.sort_order, g.is_data_gap
      ORDER BY c.sort_order`,
    params,
  );
  const catMap = new Map<string, { code: string; name: string; icon: string; verified: number; dataGaps: number; affected: number; maxScore: number }>();
  for (const r of gapRows) {
    const code = String(r.code);
    const entry = catMap.get(code) ?? { code, name: String(r.name), icon: String(r.icon), verified: 0, dataGaps: 0, affected: 0, maxScore: 0 };
    if (r.is_data_gap) entry.dataGaps += num(r.c);
    else {
      entry.verified += num(r.c);
      entry.affected += num(r.affected);
      entry.maxScore = Math.max(entry.maxScore, num(r.max_score));
    }
    catMap.set(code, entry);
  }
  const categoryGaps = [...catMap.values()].sort((a, b) => b.maxScore - a.maxScore || b.verified - a.verified);

  const pParams: unknown[] = [];
  const pScope = await scopeFor('pr.village_id', pParams);
  const pRow = await query<Record<string, unknown>>(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE status = 'submitted')::int AS submitted,
            COUNT(*) FILTER (WHERE status = 'under_review')::int AS under_review,
            COUNT(*) FILTER (WHERE status = 'approved')::int AS approved,
            COALESCE(SUM(estimated_cost_inr) FILTER (WHERE status = 'approved'), 0)::text AS approved_value,
            COALESCE(SUM(estimated_cost_inr), 0)::text AS total_value,
            COALESCE(SUM(expected_beneficiaries), 0)::text AS beneficiaries
       FROM development_proposals pr WHERE ${pScope}`,
    pParams,
  );
  const pr = pRow[0] ?? {};

  const recentApprovals = await listRecentApprovals(user, 6, geoActive ? narrowedIds : undefined);

  const sParams: unknown[] = [];
  const sScope = await scopeFor('pr.village_id', sParams);
  const baseRows = await query<Record<string, unknown>>(
    `SELECT s.id, s.code, s.name, s.total_budget_inr,
            COALESCE(SUM(i.allocated_inr), 0)::text AS allocated,
            COUNT(*) FILTER (WHERE i.decision = 'funded')::int AS funded,
            COUNT(*) FILTER (WHERE i.decision = 'deferred')::int AS deferred,
            COALESCE(SUM(i.beneficiary_share), 0)::text AS beneficiaries
       FROM budget_scenarios s
       JOIN budget_scenario_items i ON i.scenario_id = s.id
       JOIN development_proposals pr ON pr.id = i.proposal_id
      WHERE ${sScope}
      GROUP BY s.id
      ORDER BY s.created_at DESC, s.id DESC LIMIT 1`,
    sParams,
  );
  const b = baseRows[0];

  const bandCounts = { critical: 0, high: 0, moderate: 0, low: 0, none: 0 };
  let pop = 0;
  let hh = 0;
  let scSt = 0;
  let scoreSum = 0;
  let scored = 0;
  let assessed = 0;
  for (const v of villages) {
    pop += v.population;
    hh += v.households;
    scSt += v.scSt;
    if (v.band) {
      bandCounts[v.band] += 1;
      scoreSum += v.score ?? 0;
      scored += 1;
    } else bandCounts.none += 1;
    if (v.assessmentStatus && v.assessmentStatus !== 'draft') assessed += 1;
  }
  const blocks = new Map<string, { name: string; villages: number; population: number; scoreSum: number; scored: number; verifiedGaps: number; critical: number }>();
  for (const v of villages) {
    const e = blocks.get(v.block) ?? { name: v.block, villages: 0, population: 0, scoreSum: 0, scored: 0, verifiedGaps: 0, critical: 0 };
    e.villages += 1;
    e.population += v.population;
    if (v.band) {
      e.scoreSum += v.score ?? 0;
      e.scored += 1;
      if (v.band === 'critical') e.critical += 1;
    }
    e.verifiedGaps += v.verifiedGaps;
    blocks.set(v.block, e);
  }

  const categoriesCount = await query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM infrastructure_categories`);

  return {
    kpis: {
      villages: villages.length,
      population: pop,
      households: hh,
      scStShare: pop > 0 ? Math.round((scSt / pop) * 1000) / 10 : 0,
      verifiedGaps: villages.reduce((s, v) => s + v.verifiedGaps, 0),
      dataGaps: villages.reduce((s, v) => s + v.dataGaps, 0),
      criticalVillages: bandCounts.critical,
      highVillages: bandCounts.high,
      avgScore: scored > 0 ? Math.round((scoreSum / scored) * 10) / 10 : 0,
      proposals: num(pr.total),
      pendingReview: num(pr.submitted) + num(pr.under_review),
      approvedProposals: num(pr.approved),
      approvedValueInr: num(pr.approved_value),
      estimatedBudgetInr: num(pr.total_value),
      beneficiaries: num(pr.beneficiaries),
      assessedVillages: assessed,
      assessmentCoveragePct: villages.length > 0 ? Math.round((assessed / villages.length) * 100) : 0,
      categoriesMonitored: num(categoriesCount[0]?.c),
    },
    bandCounts,
    topVillages: villages.slice(0, 6),
    categoryGaps,
    blockSummary: [...blocks.values()]
      .map((e) => ({ name: e.name, villages: e.villages, population: e.population, avgScore: e.scored ? Math.round((e.scoreSum / e.scored) * 10) / 10 : 0, verifiedGaps: e.verifiedGaps, critical: e.critical }))
      .sort((a, b) => b.avgScore - a.avgScore),
    recentApprovals,
    baseline: b
      ? {
          id: num(b.id),
          code: String(b.code),
          name: String(b.name),
          totalBudgetInr: num(b.total_budget_inr),
          allocatedInr: num(b.allocated),
          funded: num(b.funded),
          deferred: num(b.deferred),
          beneficiaries: num(b.beneficiaries),
        }
      : null,
    dataGapHotspots: villages
      .filter((v) => v.dataGaps > 0)
      .sort((a, b) => b.dataGaps - a.dataGaps)
      .slice(0, 5)
      .map((v) => ({ id: v.id, name: v.name, dataGaps: v.dataGaps })),
  };
}

export function proposalStatusBadgeClass(status: string): string {
  switch (status) {
    case 'approved':
      return 'badge-moss';
    case 'rejected':
      return 'badge-clay';
    case 'revision_requested':
      return 'badge-saffron';
    case 'submitted':
    case 'under_review':
      return 'badge-teal';
    default:
      return 'badge-ink';
  }
}

export function bandBadgeClass(band: PriorityBand | string | null | undefined): string {
  switch (band) {
    case 'critical':
      return 'badge-clay';
    case 'high':
      return 'badge-saffron';
    case 'moderate':
      return 'badge-teal';
    default:
      return 'badge-moss';
  }
}
