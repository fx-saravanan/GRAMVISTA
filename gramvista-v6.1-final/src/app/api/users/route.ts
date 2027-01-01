import { one, query, withTransaction } from '@/lib/db/client';
import { requireUser, readJson, ok, fail, serverError } from '@/lib/api';
import { hashPassword, passwordProblem } from '@/lib/auth/password';
import { logAudit } from '@/lib/services/audit';
import { ROLE_LABELS, type Role } from '@/lib/constants';
import { resolveUserScope } from '@/lib/services/users';

// POST /api/users  { name, email, password, role, districtId?, blockId?, panchayatId?, designation?, phone? }
export async function POST(req: Request) {
  const { user, response } = await requireUser('users.manage');
  if (!user) return response;
  const body = await readJson<Record<string, unknown>>(req);
  if (!body) return fail('Invalid request body.', 400);

  const name = String(body.name ?? '').trim();
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  const role = String(body.role ?? '') as Role;
  const designation = String(body.designation ?? '').trim().slice(0, 120) || null;
  const phone = String(body.phone ?? '').trim().slice(0, 30) || null;

  if (name.length < 2 || name.length > 100) return fail('Name must be between 2 and 100 characters.', 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) return fail('Enter a valid email address.', 400);
  const pp = passwordProblem(password);
  if (pp) return fail(pp, 400);

  try {
    const dup = await one<{ id: number }>(`SELECT id FROM users WHERE lower(email) = $1`, [email]);
    if (dup) return fail('An account with this email already exists.', 409);

    const scope = await resolveUserScope({
      role,
      districtId: body.districtId ? Number(body.districtId) : null,
      blockId: body.blockId ? Number(body.blockId) : null,
      panchayatId: body.panchayatId ? Number(body.panchayatId) : null,
    });
    if (!scope.ok) return fail(scope.error, 400);

    const districtIds = role === 'district_officer'
      ? [...new Set([scope.districtId, ...(Array.isArray(body.districtIds) ? body.districtIds.map(Number) : [])].filter((value): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0))]
      : [];
    if (role === 'district_officer' && Array.isArray(body.districtIds) && districtIds.length !== new Set([scope.districtId, ...body.districtIds.map(Number)]).size) return fail('One or more district assignments are invalid.', 400);
    if (districtIds.length) {
      const validRows = await query<{ id: number }>(`SELECT id FROM districts WHERE id = ANY($1::int[])`, [districtIds]);
      if (validRows.length !== districtIds.length) return fail('One or more assigned districts do not exist.', 400);
    }
    const ins = await withTransaction(async (tx) => {
      const created = await tx.query<{ id: number }>(
        `INSERT INTO users (name, email, password_hash, role, district_id, block_id, panchayat_id, designation, phone)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [name, email, hashPassword(password), role, scope.districtId, scope.blockId, scope.panchayatId, designation, phone],
      );
      const newId = created.rows[0]?.id;
      if (newId && districtIds.length) await tx.query(`INSERT INTO user_districts (user_id, district_id) SELECT $1, id FROM districts WHERE id = ANY($2::int[])`, [newId, districtIds]);
      return newId;
    });
    await logAudit(user, 'user.created', 'user', ins ?? null, `User ${name} (${email}) created with role ${ROLE_LABELS[role]}.`, { email, role, districtIds, districtId: scope.districtId, blockId: scope.blockId, panchayatId: scope.panchayatId });
    return ok({ ok: true, id: ins, message: `Account created for ${name} (${ROLE_LABELS[role]}).` });
  } catch (e) {
    return serverError(e, 'Could not create the user.');
  }
}
