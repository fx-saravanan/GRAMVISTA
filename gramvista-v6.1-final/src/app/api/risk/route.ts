import { requireUser, ok, fail, serverError } from '@/lib/api';
import { canAccessDistrict } from '@/lib/geo-scope';
import { query } from '@/lib/db/client';
import { allowedDistrictIds } from '@/lib/auth/scope';
import { computeProjectDelayRisks, computeVillageRisks, type RiskVillageInput } from '@/lib/engines/risk-engine';
import { num } from '@/lib/format';

// GET /api/risk?gdistrict=
export async function GET(req: Request) {
  const { user, response } = await requireUser('dashboard.view');
  if (!user) return response;
  try {
    const url = new URL(req.url);
    const dRaw = url.searchParams.get('gdistrict');
    const districtId = dRaw ? Number(dRaw) : null;
    if (districtId != null && Number.isInteger(districtId) && districtId > 0) {
      if (!(await canAccessDistrict(user, districtId))) {
        return fail('This district is outside your jurisdiction.', 403);
      }
    }

    const allowed = await allowedDistrictIds(user);
    const params: unknown[] = [];
    let where = 'TRUE';
    if (districtId != null && districtId > 0) {
      params.push(districtId);
      where = 'd.id = $1';
    } else if (allowed !== null) {
      if (allowed.length === 0) return ok({ villageRisks: [], projectRisks: [], method: 'rule_based_indicator' });
      params.push(allowed);
      where = 'd.id = ANY($1::int[])';
    }

    const vRows = await query<{
      id: number; code: string; name: string; district_id: number; district_name: string; block_name: string;
      population: number; sc_st_population: number; literacy_rate: string;
    }>(
      `SELECT v.id, v.code, v.name, d.id AS district_id, d.name AS district_name, b.name AS block_name,
              v.population, v.sc_st_population, v.literacy_rate
         FROM villages v
         JOIN panchayats p ON p.id = v.panchayat_id
         JOIN blocks b ON b.id = p.block_id
         JOIN districts d ON d.id = b.district_id
        WHERE ${where}`,
      params,
    );

    const gRows = await query<{
      id: number; assessment_id: number; village_id: number; category_code: string; gap_type: string; severity: number;
      condition_score: number | null; coverage_pct: string | null; is_data_gap: boolean;
      evidence: string; updated_at: string;
    }>(
      `SELECT g.id, g.assessment_id, g.village_id, c.code AS category_code, g.gap_type, g.severity,
              g.condition_score, g.coverage_pct, g.is_data_gap, g.evidence, g.updated_at::text
         FROM infrastructure_gaps g
         JOIN infrastructure_categories c ON c.id = g.category_id
         JOIN villages v ON v.id = g.village_id
         JOIN panchayats p ON p.id = v.panchayat_id
         JOIN blocks b ON b.id = p.block_id
         JOIN districts d ON d.id = b.district_id
        WHERE g.status = 'open' AND ${where}`,
      params,
    );

    const gapsByVillage = new Map<number, RiskVillageInput['gaps']>();
    for (const g of gRows) {
      const list = gapsByVillage.get(g.village_id) ?? [];
      list.push({
        categoryCode: g.category_code,
        gapType: g.gap_type,
        severity: num(g.severity),
        conditionScore: g.condition_score === null ? null : num(g.condition_score),
        coveragePct: g.coverage_pct === null ? null : num(g.coverage_pct),
        isDataGap: Boolean(g.is_data_gap),
        evidence: g.evidence,
        sourceRef: `Gap #${g.id} (Assessment #${g.assessment_id})`,
        lastAssessedAt: g.updated_at,
      });
      gapsByVillage.set(g.village_id, list);
    }

    const villageInputs: RiskVillageInput[] = vRows.map((v) => ({
      villageId: v.id,
      villageCode: v.code,
      villageName: v.name,
      districtId: v.district_id,
      districtName: v.district_name,
      blockName: v.block_name,
      population: num(v.population),
      scStSharePct: v.population > 0 ? (num(v.sc_st_population) / num(v.population)) * 100 : 0,
      literacyRate: num(v.literacy_rate),
      gaps: gapsByVillage.get(v.id) ?? [],
    }));

    const pRows = await query<{
      id: number; code: string; name: string; district_name: string; village_name: string | null;
      status: string; progress_pct: number; approved_amount_inr: string; spent_amount_inr: string;
      start_date: string | null; expected_completion: string | null; updated_at: string;
    }>(
      `SELECT pr.id, pr.code, pr.name, d.name AS district_name, v.name AS village_name,
              pr.status, pr.progress_pct, pr.approved_amount_inr, pr.spent_amount_inr,
              pr.start_date::text, pr.expected_completion::text, pr.updated_at::text
         FROM development_projects pr
         JOIN districts d ON d.id = pr.district_id
         LEFT JOIN villages v ON v.id = pr.village_id
        WHERE ${where}`,
      params,
    );

    const villageRisks = computeVillageRisks(villageInputs);
    const projectRisks = computeProjectDelayRisks(
      pRows.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        districtName: p.district_name,
        villageName: p.village_name,
        status: p.status,
        progressPct: num(p.progress_pct),
        approvedAmountInr: num(p.approved_amount_inr),
        spentAmountInr: num(p.spent_amount_inr),
        startDate: p.start_date,
        expectedCompletion: p.expected_completion,
        lastUpdatedAt: p.updated_at,
      })),
    );

    return ok({ method: 'rule_based_indicator', villageRisks, projectRisks });
  } catch (e) {
    return serverError(e, 'Could not compute infrastructure risk analysis.');
  }
}
