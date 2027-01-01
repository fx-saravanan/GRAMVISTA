import { one } from '@/lib/db/client';
import { requireUser, parseId, ok, fail, serverError } from '@/lib/api';
import { issuePasswordResetToken } from '@/lib/auth/password-reset';
import { logAudit } from '@/lib/services/audit';

// POST /api/users/[id]/reset-link
// Super Administrator only: generates a cryptographically secure, single-use,
// expiring password reset link using the shared password_reset_tokens table.
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireUser('users.manage');
  if (!user) return response;

  const id = parseId((await ctx.params).id);
  if (!id) return fail('Invalid user id.', 400);

  try {
    const target = await one<{ id: number; name: string; email: string; role: string; is_active: boolean }>(
      `SELECT id, name, email, role, is_active FROM users WHERE id = $1`,
      [id],
    );
    if (!target) return fail('User not found.', 404);
    if (!target.is_active) return fail('Cannot generate a reset link for an inactive account. Activate it first.', 400);

    const issued = await issuePasswordResetToken(target.id);
    await logAudit(
      user,
      'auth.password_reset.admin_issued',
      'user',
      target.id,
      `Administrator ${user.email} issued a single-use password reset link for ${target.email} (expires in ${issued.ttlMinutes} min).`,
      { targetRole: target.role, expiresAt: issued.expiresAt.toISOString(), ttlMinutes: issued.ttlMinutes },
    );

    return ok({
      ok: true,
      userEmail: target.email,
      userName: target.name,
      resetUrl: `/reset-password?token=${encodeURIComponent(issued.rawToken)}`,
      expiresAt: issued.expiresAt.toISOString(),
      ttlMinutes: issued.ttlMinutes,
      message: `Single-use reset link generated for ${target.name} (${target.email}). It expires in ${issued.ttlMinutes} minutes.`,
    });
  } catch (e) {
    return serverError(e, 'Could not generate password reset link.');
  }
}
