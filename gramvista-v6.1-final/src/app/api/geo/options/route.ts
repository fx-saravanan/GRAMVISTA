import { query } from '@/lib/db/client';
import { requireUser, ok, fail, serverError, parseId } from '@/lib/api';
import { listVillages } from '@/lib/queries/villages';
import { allowedDistrictIds, defaultDistrictId, isDistrictAllowed } from '@/lib/auth/scope';
import { coverageStatus, STATE_NAME, type CoverageStatus } from '@/lib/geo-master';
import { num } from '@/lib/format';

export const dynamic = 'force-dynamic';

interface DistrictRow {
  id: number;
  code: string;
  name: string;
  state: string;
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
  verified_gaps: number;
  imports: number;
  last_update: string | null;
}

export interface GeoDistrictOption {
  id: number;
  code: string;
  name: string;
  state: string;
  headquarters: string | null;
  lat: number;
  lng: number;
  isSynthetic: boolean;
  verificationStatus: string;
  dataStatus: CoverageStatus;
  blocks: number;
  panchayats: number;
  villages: number;
  habitations: number;
  assessedVillages: number;
  verifiedGaps: number;
  hasOfficialImport: boolean;
  lastUpdated: string | null;
}

function mapDistrict(r: DistrictRow): GeoDistrictOption {
  const imports = num(r.imports);
  const dataStatus = coverageStatus({
    villages: num(r.villages),
    blocks: num(r.blocks),
    panchayats: num(r.panchayats),
    isSynthetic: Boolean(r.is_synthetic),
    hasImportedRows: imports > 0,
  });
  return {
    id: num(r.id),
    code: String(r.code),
    name: String(r.name),
    state: String(r.state),
    headquarters: r.headquarters ?? null,
    lat: num(r.lat),
    lng: num(r.lng),
    isSynthetic: Boolean(r.is_synthetic),
    verificationStatus: String(r.verification_status ?? 'synthetic_demo'),
    dataStatus,
    blocks: num(r.blocks),
    panchayats: num(r.panchayats),
    villages: num(r.villages),
    habitations: num(r.habitations),
    assessedVillages: num(r.assessed_villages),
    verifiedGaps: num(r.verified_gaps),
    hasOfficialImport: imports > 0,
    lastUpdated: r.last_update ? String(r.last_update) : null,
  };
}

const DISTRICT_SQL = `
  SELECT d.id, d.code, d.name, d.state, d.headquarters, d.lat, d.lng, d.is_synthetic, d.verification_status, d.updated_at,
         (SELECT COUNT(*)::int FROM blocks b WHERE b.district_id = d.id) AS blocks,
         (SELECT COUNT(*)::int FROM panchayats p JOIN blocks b ON b.id = p.block_id WHERE b.district_id = d.id) AS panchayats,
         (SELECT COUNT(*)::int FROM villages v JOIN panchayats p ON p.id = v.panchayat_id JOIN blocks b ON b.id = p.block_id WHERE b.district_id = d.id) AS villages,
         (SELECT COUNT(*)::int FROM habitations h JOIN villages v ON v.id = h.village_id JOIN panchayats p ON p.id = v.panchayat_id JOIN blocks b ON b.id = p.block_id WHERE b.district_id = d.id) AS habitations,
         (SELECT COUNT(DISTINCT a.village_id)::int FROM assessments a JOIN villages v ON v.id = a.village_id JOIN panchayats p ON p.id = v.panchayat_id JOIN blocks b ON b.id = p.block_id
           WHERE b.district_id = d.id AND a.status IN ('submitted','under_review','approved')) AS assessed_villages,
         (SELECT COUNT(*)::int FROM infrastructure_gaps g JOIN villages v ON v.id = g.village_id JOIN panchayats p ON p.id = v.panchayat_id JOIN blocks b ON b.id = p.block_id
           WHERE b.district_id = d.id AND g.status = 'open' AND g.is_data_gap = false) AS verified_gaps,
         (SELECT COUNT(*)::int FROM data_imports di WHERE di.district_id = d.id AND di.status = 'committed') AS imports,
         GREATEST(
           (SELECT MAX(v.updated_at) FROM villages v JOIN panchayats p ON p.id = v.panchayat_id JOIN blocks b ON b.id = p.block_id WHERE b.district_id = d.id),
           (SELECT MAX(di.created_at) FROM data_imports di WHERE di.district_id = d.id)
         ) AS last_update
    FROM districts d
`;

/**
 * Cascading location options for the signed-in officer.
 * ?districtId= returns the blocks, panchayats, villages and habitations of one
 * district. Only districts and records inside the officer's jurisdiction are
 * returned. Requesting a district outside the jurisdiction is refused (403).
 */
export async function GET(req: Request) {
  try {
    const { user, response } = await requireUser('villages.view');
    if (!user) return response;

    const url = new URL(req.url);
    const requested = parseId(url.searchParams.get('districtId') ?? undefined);
    const allowed = await allowedDistrictIds(user);
    const params: unknown[] = [];

    if (requested != null && !(await isDistrictAllowed(user, requested))) {
      return fail('This district is outside your jurisdiction.', 403);
    }
    if (allowed !== null && allowed.length === 0) {
      return ok({ state: STATE_NAME, districts: [], district: null, blocks: [], panchayats: [], villages: [], habitations: [] });
    }

    // The district list always holds every district the officer may open, so the
    // selector can switch back after choosing a district.
    let where = `WHERE d.state_code = 'TN'`;
    if (allowed !== null) {
      params.push(allowed);
      where += ` AND d.id = ANY($1::int[])`;
    }
    const allRows = await query<DistrictRow>(`${DISTRICT_SQL} ${where} ORDER BY d.name`, params);

    // Pick the district: the requested one, else Kanniyakumari, else the officer's primary, else the first.
    const defaultId = await defaultDistrictId();
    let selectedId: number | null = null;
    if (requested != null) selectedId = requested;
    else if (allRows.some((r) => num(r.id) === defaultId)) selectedId = defaultId;
    else if (user.districtId != null && allRows.some((r) => num(r.id) === user.districtId)) selectedId = user.districtId;
    else selectedId = allRows[0] ? num(allRows[0].id) : null;

    const selectedRow = selectedId != null ? allRows.find((r) => num(r.id) === selectedId) : undefined;

    let blocks: { id: number; name: string; code: string }[] = [];
    let panchayats: { id: number; name: string; code: string; blockId: number }[] = [];
    let habitations: { id: number; name: string; villageId: number; lat: number; lng: number }[] = [];
    let villages: { id: number; name: string; code: string; panchayatId: number; blockId: number; districtId: number; lat: number; lng: number }[] = [];

    if (selectedRow) {
      const did = num(selectedRow.id);
      // Hierarchy rows limited to the officer's jurisdiction.
      const bParams: unknown[] = [did];
      let blockRestrict = '';
      if (user.role === 'block_officer' && user.blockId != null) {
        bParams.push(user.blockId);
        blockRestrict = ` AND b.id = $${bParams.length}`;
      } else if (user.role === 'panchayat_officer' && user.panchayatId != null) {
        bParams.push(user.panchayatId);
        blockRestrict = ` AND b.id = (SELECT block_id FROM panchayats WHERE id = $${bParams.length})`;
      }
      blocks = (
        await query<{ id: number; name: string; code: string }>(
          `SELECT b.id, b.name, b.code FROM blocks b WHERE b.district_id = $1${blockRestrict} ORDER BY b.name`,
          bParams,
        )
      ).map((b) => ({ id: num(b.id), name: b.name, code: b.code }));

      const pParams: unknown[] = [did];
      let panchRestrict = '';
      if (user.role === 'block_officer' && user.blockId != null) {
        pParams.push(user.blockId);
        panchRestrict = ` AND p.block_id = $${pParams.length}`;
      } else if (user.role === 'panchayat_officer' && user.panchayatId != null) {
        pParams.push(user.panchayatId);
        panchRestrict = ` AND p.id = $${pParams.length}`;
      }
      panchayats = (
        await query<{ id: number; name: string; code: string; block_id: number }>(
          `SELECT p.id, p.name, p.code, p.block_id FROM panchayats p JOIN blocks b ON b.id = p.block_id
            WHERE b.district_id = $1${panchRestrict} ORDER BY p.name`,
          pParams,
        )
      ).map((p) => ({ id: num(p.id), name: p.name, code: p.code, blockId: num(p.block_id) }));

      const scopedVillages = await listVillages(user, { districtId: did });
      villages = scopedVillages
        .map((v) => ({ id: v.id, name: v.name, code: v.code, panchayatId: v.panchayatId, blockId: v.blockId, districtId: v.districtId, lat: v.lat, lng: v.lng }))
        .sort((a, b) => a.name.localeCompare(b.name));

      const villageIds = villages.map((v) => v.id);
      if (villageIds.length > 0) {
        const habRows = await query<{ id: number; name: string; village_id: number; lat: number; lng: number }>(
          `SELECT id, name, village_id, lat, lng FROM habitations WHERE village_id = ANY($1::int[]) ORDER BY name`,
          [villageIds],
        );
        habitations = habRows.map((h) => ({ id: num(h.id), name: h.name, villageId: num(h.village_id), lat: num(h.lat), lng: num(h.lng) }));
      }
    }

    const districts = allRows.map(mapDistrict);
    const selected = selectedRow ? districts.find((d) => d.id === num(selectedRow.id)) : null;

    return ok({
      state: STATE_NAME,
      districts,
      district: selected ?? null,
      blocks,
      panchayats,
      villages,
      habitations,
    });
  } catch (e) {
    return serverError(e, 'Could not load location options.');
  }
}
