import { one } from '@/lib/db/client';
import { issuePasswordResetToken, RESET_TTL_MINUTES } from '@/lib/auth/password-reset';
import { logAudit } from '@/lib/services/audit';
import { readJson, ok, fail } from '@/lib/api';

const GENERIC_MESSAGE =
  `If an active account matches that email address, a password reset instruction has been generated. Reset links expire after ${RESET_TTL_MINUTES} minutes.`;

// POST /api/auth/forgot-password { email }
// Always returns HTTP 200 with a generic message so account existence is never exposed.
export async function POST(req: Request) {
  const body = await readJson<{ email?: string }>(req);
  const email = (body?.email ?? '').trim().toLowerCase();
  if (!email || !email.includes('@') || email.length > 200) {
    return fail('Enter a valid official email address.', 400);
  }

  const user = await one<{ id: number; name: string; role: string; is_active: boolean }>(
    `SELECT id, name, role, is_active FROM users WHERE lower(email) = $1`,
    [email],
  );

  if (user && user.is_active) {
    const issued = await issuePasswordResetToken(user.id);
    await logAudit(
      { id: user.id, name: user.name, role: user.role },
      'auth.password_reset.requested',
      'user',
      user.id,
      `Self-service password reset token issued for ${email} (expires in ${issued.ttlMinutes} min).`,
    );

    // In local non-production demo mode (no SMTP server configured), return the token preview
    // only when explicitly NOT in production. Production always hides token existence.
    if (process.env.NODE_ENV !== 'production') {
      return ok({ ok: true, message: GENERIC_MESSAGE, devResetToken: issued.rawToken });
    }
  }

  return ok({ ok: true, message: GENERIC_MESSAGE });
}
