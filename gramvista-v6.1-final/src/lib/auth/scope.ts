import { query } from '@/lib/db/client';
import type { SessionUser } from '@/lib/auth/session';
import { DEFAULT_DISTRICT_CODE } from '@/lib/geo-master';

// Jurisdiction scoping. Super administrators see every district in Tamil Nadu.
// District officers see the districts assigned to them (users.district_id plus
// user_districts rows). Block and panchayat officers are limited to villages
// under their block / panchayat. Every server query applies this scope; the
// interface never acts as the security boundary.

const VILLAGE_SCOPE_SQL = `
  SELECT v.id FROM villages v
  JOIN panchayats p ON p.id = v.panchayat_id
  JOIN blocks b ON b.id = p.block_id
`;

/**
 * District ids the user may open.
 * Returns null for a Super Administrator (all districts in the state).
 */
export async function allowedDistrictIds(user: SessionUser): Promise<number[] | null> {
  if (user.role === 'super_admin') return null;
  if (user.role === 'district_officer') {
    const rows = await query<{ district_id: number }>(`SELECT district_id FROM user_districts WHERE user_id = $1`, [user.id]);
    const ids = new Set(rows.map((r) => Number(r.district_id)));
    if (user.districtId != null) ids.add(user.districtId);
    return [...ids];
  }
  if (user.role === 'block_officer') {
    if (user.blockId == null) return [];
    const rows = await query<{ district_id: number }>(`SELECT district_id FROM blocks WHERE id = $1`, [user.blockId]);
    return rows.map((r) => Number(r.district_id));
  }
  if (user.role === 'panchayat_officer') {
    if (user.panchayatId == null) return [];
    const rows = await query<{ district_id: number }>(
      `SELECT b.district_id FROM panchayats p JOIN blocks b ON b.id = p.block_id WHERE p.id = $1`,
      [user.panchayatId],
    );
    return rows.map((r) => Number(r.district_id));
  }
  return [];
}

/** True when the user is allowed to open this district. */
export async function isDistrictAllowed(user: SessionUser, districtId: number): Promise<boolean> {
  const allowed = await allowedDistrictIds(user);
  return allowed === null || allowed.includes(districtId);
}

/** Returns null when the user can see all villages, otherwise the allowed village ids. */
export async function scopedVillageIds(user: SessionUser): Promise<number[] | null> {
  if (user.role === 'super_admin') return null;
  let rows: { id: number }[] = [];
  if (user.role === 'district_officer') {
    const ids = await allowedDistrictIds(user);
    if (!ids || ids.length === 0) return [];
    rows = await query<{ id: number }>(`${VILLAGE_SCOPE_SQL} WHERE b.district_id = ANY($1::int[])`, [ids]);
  } else if (user.role === 'block_officer') {
    if (user.blockId == null) return [];
    rows = await query<{ id: number }>(`${VILLAGE_SCOPE_SQL} WHERE p.block_id = $1`, [user.blockId]);
  } else if (user.role === 'panchayat_officer') {
    if (user.panchayatId == null) return [];
    rows = await query<{ id: number }>(`${VILLAGE_SCOPE_SQL} WHERE v.panchayat_id = $1`, [user.panchayatId]);
  }
  return rows.map((r) => r.id);
}

export async function canAccessVillage(user: SessionUser, villageId: number): Promise<boolean> {
  const ids = await scopedVillageIds(user);
  return ids === null || ids.includes(villageId);
}

/** SQL predicate that restricts `column` to the user's villages. */
export async function villageScopePredicate(user: SessionUser, column: string, params: unknown[]): Promise<string> {
  const ids = await scopedVillageIds(user);
  if (ids === null) return 'TRUE';
  if (ids.length === 0) return 'FALSE';
  const ph = ids.map((id) => {
    params.push(id);
    return `$${params.length}`;
  });
  return `${column} IN (${ph.join(',')})`;
}

export interface GeoFilter {
  districtId?: number | null;
  blockId?: number | null;
  panchayatId?: number | null;
  villageId?: number | null;
  habitationId?: number | null;
}

/**
 * SQL predicate that restricts a village-id `column` to the officer's
 * jurisdiction AND the selected geographic context. The context can only
 * narrow the jurisdiction; it can never widen it.
 */
export async function geoVillagePredicate(
  user: SessionUser,
  geo: GeoFilter | null | undefined,
  column: string,
  params: unknown[],
): Promise<string> {
  let sql = await villageScopePredicate(user, column, params);
  if (!geo) return sql;
  const add = (clause: string) => {
    sql += ` AND ${clause}`;
  };
  if (geo.districtId != null) {
    params.push(geo.districtId);
    add(
      `${column} IN (SELECT gv.id FROM villages gv JOIN panchayats gp ON gp.id = gv.panchayat_id JOIN blocks gb ON gb.id = gp.block_id WHERE gb.district_id = $${params.length})`,
    );
  }
  if (geo.blockId != null) {
    params.push(geo.blockId);
    add(`${column} IN (SELECT gv.id FROM villages gv JOIN panchayats gp ON gp.id = gv.panchayat_id WHERE gp.block_id = $${params.length})`);
  }
  if (geo.panchayatId != null) {
    params.push(geo.panchayatId);
    add(`${column} IN (SELECT gv.id FROM villages gv WHERE gv.panchayat_id = $${params.length})`);
  }
  if (geo.villageId != null) {
    params.push(geo.villageId);
    add(`${column} = $${params.length}`);
  }
  if (geo.habitationId != null) {
    params.push(geo.habitationId);
    add(`${column} = (SELECT village_id FROM habitations WHERE id = $${params.length})`);
  }
  return sql;
}

/** Default demonstration district (Kanniyakumari), or the first district in the master registry. */
export async function defaultDistrictId(): Promise<number | null> {
  const preferred = await query<{ id: number }>(`SELECT id FROM districts WHERE code = $1 LIMIT 1`, [DEFAULT_DISTRICT_CODE]);
  if (preferred[0]) return preferred[0].id;
  const any = await query<{ id: number }>(`SELECT id FROM districts ORDER BY id LIMIT 1`);
  return any[0]?.id ?? null;
}

/**
 * District used for district-level records (budget scenarios, reports) created
 * or read by this user. `preferred` wins only when the user may access it.
 */
export async function resolveDistrictId(user: SessionUser, preferred?: number | null): Promise<number | null> {
  if (preferred != null && (await isDistrictAllowed(user, preferred))) return preferred;
  if (user.districtId != null) return user.districtId;
  if (user.role === 'super_admin') return defaultDistrictId();
  const allowed = await allowedDistrictIds(user);
  return allowed && allowed.length > 0 ? allowed[0] : null;
}
