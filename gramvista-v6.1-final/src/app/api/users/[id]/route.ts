import { one, query, withTransaction } from '@/lib/db/client';
import { requireUser, readJson, parseId, ok, fail, serverError } from '@/lib/api';
import { hashPassword, passwordProblem } from '@/lib/auth/password';
import { logAudit } from '@/lib/services/audit';
import { ROLE_LABELS, type Role } from '@/lib/constants';
import { resolveUserScope } from '@/lib/services/users';

// PATCH /api/users/[id]  { name?, designation?, role?, districtId?, blockId?, panchayatId?, is_active?, password? }
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireUser('users.manage');
  if (!user) return response;
  const id = parseId((await ctx.params).id);
  if (!id) return fail('Invalid user id.', 400);
  const body = await readJson<Record<string, unknown>>(req);
  if (!body) return fail('Invalid request body.', 400);

  try {
    const target = await one<{ id: number; name: string; email: string; role: Role; district_id: number | null; block_id: number | null; panchayat_id: number | null; is_active: boolean }>(
      `SELECT id, name, email, role, district_id, block_id, panchayat_id, is_active FROM users WHERE id = $1`,
      [id],
    );
    if (!target) return fail('User not found.', 404);

    const name = body.name !== undefined ? String(body.name).trim() : target.name;
    if (name.length < 2 || name.length > 100) return fail('Name must be between 2 and 100 characters.', 400);
    const role = (body.role !== undefined ? String(body.role) : target.role) as Role;
    const isActive = body.is_active !== undefined ? Boolean(body.is_active) : target.is_active;
    const designation = body.designation !== undefined ? (String(body.designation).trim().slice(0, 120) || null) : undefined;

    if (id === user.id && !isActive) return fail('You cannot deactivate your own account.', 400);
    if (target.role === 'super_admin' && (role !== 'super_admin' || !isActive)) {
      const others = await query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM users WHERE role = 'super_admin' AND is_active = true AND id <> $1`, [id]);
      if (Number(others[0]?.c ?? 0) === 0) return fail('At least one active Super Administrator must remain.', 400);
    }

    const scope = await resolveUserScope({
      role,
      districtId: body.districtId !== undefined ? (body.districtId ? Number(body.districtId) : null) : target.district_id,
      blockId: body.blockId !== undefined ? (body.blockId ? Number(body.blockId) : null) : target.block_id,
      panchayatId: body.panchayatId !== undefined ? (body.panchayatId ? Number(body.panchayatId) : null) : target.panchayat_id,
    });
    if (!scope.ok) return fail(scope.error, 400);

    let passwordHash: string | null = null;
    if (body.password !== undefined && String(body.password).length > 0) {
      const pp = passwordProblem(String(body.password));
      if (pp) return fail(pp, 400);
      passwordHash = hashPassword(String(body.password));
    }

    let districtIds: number[] = [];
    if (role === 'district_officer') {
      const requested = Array.isArray(body.districtIds) ? body.districtIds : (target.role === role ? [] : []);
      const parsed = requested.map(Number);
      if (parsed.some((value) => !Number.isInteger(value) || value <= 0)) return fail('One or more district assignments are invalid.', 400);
      districtIds = [...new Set([scope.districtId, ...parsed].filter((value): value is number => value !== null))];
      const validRows = await query<{ id: number }>(`SELECT id FROM districts WHERE id = ANY($1::int[])`, [districtIds]);
      if (validRows.length !== districtIds.length) return fail('One or more assigned districts do not exist.', 400);
    }
    await withTransaction(async (tx) => {
      await tx.query(
        `UPDATE users SET name = $2, role = $3, district_id = $4, block_id = $5, panchayat_id = $6, is_active = $7,
                designation = COALESCE($8, designation), password_hash = COALESCE($9, password_hash), updated_at = now() WHERE id = $1`,
        [id, name, role, scope.districtId, scope.blockId, scope.panchayatId, isActive, designation ?? null, passwordHash],
      );
      await tx.query(`DELETE FROM user_districts WHERE user_id = $1`, [id]);
      if (districtIds.length) {
        await tx.query(`INSERT INTO user_districts (user_id, district_id) SELECT $1, id FROM districts WHERE id = ANY($2::int[])`, [id, districtIds]);
      }
      if (!isActive || passwordHash) await tx.query(`DELETE FROM sessions WHERE user_id = $1`, [id]);
    });
    await logAudit(
      user,
      'user.updated',
      'user',
      id,
      `User ${name} (${target.email}) updated: role ${ROLE_LABELS[role]}, ${isActive ? 'active' : 'inactive'}${passwordHash ? ', password reset' : ''}.`,
      { role, isActive, scope, districtIds, passwordReset: Boolean(passwordHash) },
    );
    return ok({ ok: true, message: `Account for ${name} updated.${passwordHash || !isActive ? ' Existing sessions were signed out.' : ''}` });
  } catch (e) {
    return serverError(e, 'Could not update the user.');
  }
}
