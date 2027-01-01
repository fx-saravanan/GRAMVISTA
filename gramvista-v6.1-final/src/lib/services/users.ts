import { one, query } from '@/lib/db/client';
import { ROLES, type Role } from '@/lib/constants';

export interface UserScopeInput {
  role: Role;
  districtId: number | null;
  blockId: number | null;
  panchayatId: number | null;
}

/**
 * Resolve and validate the jurisdiction of a user account.
 * - super_admin: no scope
 * - district_officer: district
 * - block_officer: block (district derived)
 * - panchayat_officer: panchayat (block and district derived)
 */
export async function resolveUserScope(
  input: UserScopeInput,
): Promise<{ ok: true; districtId: number | null; blockId: number | null; panchayatId: number | null } | { ok: false; error: string }> {
  if (!ROLES.includes(input.role)) return { ok: false, error: 'Invalid role.' };

  if (input.role === 'super_admin') {
    return { ok: true, districtId: null, blockId: null, panchayatId: null };
  }
  if (input.role === 'district_officer') {
    if (!input.districtId) return { ok: false, error: 'Select the district for this District Officer.' };
    const row = await one<{ id: number }>(`SELECT id FROM districts WHERE id = $1`, [input.districtId]);
    if (!row) return { ok: false, error: 'District not found.' };
    return { ok: true, districtId: row.id, blockId: null, panchayatId: null };
  }
  if (input.role === 'block_officer') {
    if (!input.blockId) return { ok: false, error: 'Select the block for this Block Development Officer.' };
    const row = await one<{ id: number; district_id: number }>(`SELECT id, district_id FROM blocks WHERE id = $1`, [input.blockId]);
    if (!row) return { ok: false, error: 'Block not found.' };
    return { ok: true, districtId: row.district_id, blockId: row.id, panchayatId: null };
  }
  if (!input.panchayatId) return { ok: false, error: 'Select the panchayat for this Panchayat Officer.' };
  const row = await one<{ id: number; block_id: number; district_id: number }>(
    `SELECT p.id, p.block_id, b.district_id FROM panchayats p JOIN blocks b ON b.id = p.block_id WHERE p.id = $1`,
    [input.panchayatId],
  );
  if (!row) return { ok: false, error: 'Panchayat not found.' };
  return { ok: true, districtId: row.district_id, blockId: row.block_id, panchayatId: row.id };
}

export async function defaultDistrictId(): Promise<number | null> {
  const d = await query<{ id: number }>(`SELECT id FROM districts ORDER BY id LIMIT 1`);
  return d[0]?.id ?? null;
}

/** Replace a user's district assignments. An empty list removes them all. Unknown ids are ignored. */
export async function setUserDistricts(userId: number, ids: unknown[]): Promise<void> {
  const clean = [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  await query(`DELETE FROM user_districts WHERE user_id = $1`, [userId]);
  if (clean.length) {
    await query(`INSERT INTO user_districts (user_id, district_id) SELECT $1, id FROM districts WHERE id = ANY($2::int[])`, [userId, clean]);
  }
}
