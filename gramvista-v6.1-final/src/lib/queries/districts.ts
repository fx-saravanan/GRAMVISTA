import { query } from '@/lib/db/client';
import type { SessionUser } from '@/lib/auth/session';
import { allowedDistrictIds } from '@/lib/auth/scope';
import { coverageStatus, DISTRICT_MASTER_BY_CODE, STATE_NAME, type CoverageStatus } from '@/lib/geo-master';
import { getLgdDistrictStats, type LgdDistrictStats } from '@/lib/lgd-reference';
import { num } from '@/lib/format';

// District-wise geographic coverage. Counts come only from records that exist
// in the database; LGD snapshot counts are attached separately as reference
// denominators and never conflated with loaded/verified operational records.

export interface DistrictCoverageRow {
  id: number;
  code: string;
  name: string;
  nameTa: string | null;
  state: string;
  stateCode: string;
  headquarters: string | null;
  lat: number;
  lng: number;
  isSynthetic: boolean;
  verificationStatus: string;
  dataStatus: CoverageStatus;
  happens: boolean;
  blocks: number;
  panchayats: number;
  villages: number;
  habitations: number;
  assessedVillages: number;
  incompleteAssessments: number;
  verifiedGaps: number;
  proposedWorks: number;
  indicativeBudgetInr: number;
  hasOfficialImport: boolean;
  lastUpdated: string | null;
  lgdRef: LgdDistrictStats | null;
}

const COVERAGE_SQL = `
  WITH village_roll AS (
    SELECT b.district_id,
           COUNT(*)::int AS villages,
           COUNT(*) FILTER (WHERE la.id IS NOT NULL AND la.status IN ('submitted','under_review','approved'))::int AS assessed,
           COUNT(*) FILTER (WHERE la.id IS NOT NULL AND la.status IN ('draft','submitted','under_review'))::int AS incomplete
      FROM villages v
      JOIN panchayats p ON p.id = v.panchayat_id
      JOIN blocks b ON b.id = p.block_id
      LEFT JOIN LATERAL (
        SELECT a.id, a.status FROM assessments a WHERE a.village_id = v.id ORDER BY a.round DESC, a.id DESC LIMIT 1
      ) la ON TRUE
     GROUP BY b.district_id
  ),
  hab_roll AS (
    SELECT b.district_id, COUNT(*)::int AS habitations
      FROM habitations h
      JOIN villages v ON v.id = h.village_id
      JOIN panchayats p ON p.id = v.panchayat_id
      JOIN blocks b ON b.id = p.block_id
     GROUP BY b.district_id
  ),
  gap_roll AS (
    SELECT b.district_id, COUNT(*)::int AS verified_gaps
      FROM infrastructure_gaps g
      JOIN villages v ON v.id = g.village_id
      JOIN panchayats p ON p.id = v.panchayat_id
      JOIN blocks b ON b.id = p.block_id
     WHERE g.status = 'open' AND g.is_data_gap = false
     GROUP BY b.district_id
  ),
  work_roll AS (
    SELECT b.district_id, COUNT(*)::int AS works, COALESCE(SUM(pr.estimated_cost_inr), 0)::text AS budget
      FROM development_proposals pr
      JOIN villages v ON v.id = pr.village_id
      JOIN panchayats p ON p.id = v.panchayat_id
      JOIN blocks b ON b.id = p.block_id
     GROUP BY b.district_id
  ),
  import_roll AS (
    SELECT district_id, COUNT(*)::int AS imports, MAX(created_at) AS last_import
      FROM data_imports WHERE status = 'committed' AND district_id IS NOT NULL GROUP BY district_id
  )
  SELECT d.id, d.code, d.name, d.state, d.state_code, d.headquarters, d.lat, d.lng, d.is_synthetic, d.verification_status, d.updated_at,
         (SELECT COUNT(*)::int FROM blocks b WHERE b.district_id = d.id) AS blocks,
         (SELECT COUNT(*)::int FROM panchayats p JOIN blocks b ON b.id = p.block_id WHERE b.district_id = d.id) AS panchayats,
         COALESCE(vr.villages, 0) AS villages,
         COALESCE(hr.habitations, 0) AS habitations,
         COALESCE(vr.assessed, 0) AS assessed_villages,
         COALESCE(vr.incomplete, 0) AS incomplete_assessments,
         COALESCE(gr.verified_gaps, 0) AS verified_gaps,
         COALESCE(wr.works, 0) AS proposed_works,
         COALESCE(wr.budget, '0') AS indicative_budget,
         COALESCE(ir.imports, 0) AS imports,
         GREATEST((SELECT MAX(v.updated_at) FROM villages v JOIN panchayats p ON p.id = v.panchayat_id JOIN blocks b ON b.id = p.block_id WHERE b.district_id = d.id), ir.last_import) AS last_update
    FROM districts d
    LEFT JOIN village_roll vr ON vr.district_id = d.id
    LEFT JOIN hab_roll hr ON hr.district_id = d.id
    LEFT JOIN gap_roll gr ON gr.district_id = d.id
    LEFT JOIN work_roll wr ON wr.district_id = d.id
    LEFT JOIN import_roll ir ON ir.district_id = d.id
`;

interface RawRow {
  id: number;
  code: string;
  name: string;
  state: string;
  state_code: string;
  headquarters: string | null;
  lat: number;
  lng: number;
  is_synthetic: boolean;
  verification_status: string;
  updated_at: string;
  blocks: number;
  panchayats: number;
  villages: number;
  habitations: number;
  assessed_villages: number;
  incomplete_assessments: number;
  verified_gaps: number;
  proposed_works: number;
  indicative_budget: string;
  imports: number;
  last_update: string | null;
}

function mapRow(r: RawRow): DistrictCoverageRow {
  const imports = num(r.imports);
  const code = String(r.code);
  const name = String(r.name);
  const dataStatus = coverageStatus({
    villages: num(r.villages),
    blocks: num(r.blocks),
    panchayats: num(r.panchayats),
    isSynthetic: Boolean(r.is_synthetic),
    hasImportedRows: imports > 0,
  });
  return {
    id: num(r.id),
    code,
    name,
    nameTa: DISTRICT_MASTER_BY_CODE[code]?.nameTa ?? null,
    state: String(r.state || STATE_NAME),
    stateCode: String(r.state_code || 'TN'),
    headquarters: r.headquarters ?? null,
    lat: num(r.lat),
    lng: num(r.lng),
    isSynthetic: Boolean(r.is_synthetic),
    verificationStatus: String(r.verification_status ?? 'synthetic_demo'),
    dataStatus,
    happens: true,
    blocks: num(r.blocks),
    panchayats: num(r.panchayats),
    villages: num(r.villages),
    habitations: num(r.habitations),
    assessedVillages: num(r.assessed_villages),
    incompleteAssessments: num(r.incomplete_assessments),
    verifiedGaps: num(r.verified_gaps),
    proposedWorks: num(r.proposed_works),
    indicativeBudgetInr: num(r.indicative_budget),
    hasOfficialImport: imports > 0,
    lastUpdated: r.last_update ? String(r.last_update) : null,
    lgdRef: getLgdDistrictStats(name),
  };
}

/** Districts visible to the officer, with coverage counts + LGD reference stats. */
export async function listDistrictCoverage(user: SessionUser): Promise<DistrictCoverageRow[]> {
  const allowed = await allowedDistrictIds(user);
  if (allowed !== null && allowed.length === 0) return [];
  const params: unknown[] = [];
  let where = `WHERE d.state_code = 'TN'`;
  if (allowed !== null) {
    params.push(allowed);
    where += ` AND d.id = ANY($1::int[])`;
  }
  const rows = await query<RawRow>(`${COVERAGE_SQL} ${where} ORDER BY d.name`, params);
  return rows.map(mapRow);
}

export async function getDistrictCoverage(user: SessionUser, districtId: number): Promise<DistrictCoverageRow | null> {
  const allowed = await allowedDistrictIds(user);
  if (allowed !== null && !allowed.includes(districtId)) return null;
  const rows = await query<RawRow>(`${COVERAGE_SQL} WHERE d.id = $1`, [districtId]);
  return rows[0] ? mapRow(rows[0]) : null;
}

/** Total districts in the Tamil Nadu master registry (state-wide visibility rule). */
export async function districtMasterCount(): Promise<number> {
  const rows = await query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM districts WHERE state_code = 'TN'`);
  return num(rows[0]?.c);
}
