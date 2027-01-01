import { consumePasswordResetToken } from '@/lib/auth/password-reset';
import { logAudit } from '@/lib/services/audit';
import { readJson, ok, fail, serverError } from '@/lib/api';

// POST /api/auth/reset-password { token, password }
export async function POST(req: Request) {
  const body = await readJson<{ token?: string; password?: string }>(req);
  const rawToken = body?.token ?? '';
  const password = body?.password ?? '';

  try {
    const result = await consumePasswordResetToken(rawToken, password);
    if (!result.ok) return fail(result.error, 400);

    await logAudit(
      { id: result.user.id, name: result.user.name, role: result.user.role },
      'auth.password_reset.completed',
      'user',
      result.user.id,
      `Password reset completed for ${result.user.email}; all active sessions and remaining reset tokens invalidated.`,
    );

    return ok({ ok: true, message: 'Password updated and all previous sessions signed out. You may now sign in.' });
  } catch (e) {
    return serverError(e, 'Could not reset password.');
  }
}
