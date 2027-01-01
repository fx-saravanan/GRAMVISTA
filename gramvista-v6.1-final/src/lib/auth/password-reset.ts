import { randomBytes } from 'node:crypto';
import { one, query, withTransaction } from '@/lib/db/client';
import { hashToken } from '@/lib/auth/session';
import { hashPassword, passwordProblem } from '@/lib/auth/password';

export const RESET_TTL_MINUTES = 30;

export interface IssuedResetToken {
  rawToken: string;
  expiresAt: Date;
  ttlMinutes: number;
}

/**
 * Generates a cryptographically secure, single-use password reset token.
 * Only the SHA-256 hash is persisted in the database.
 */
export async function issuePasswordResetToken(
  userId: number,
  ttlMinutes = RESET_TTL_MINUTES,
): Promise<IssuedResetToken> {
  const rawToken = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);
  await query(
    `INSERT INTO password_reset_tokens (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`,
    [hashToken(rawToken), userId, expiresAt],
  );
  return { rawToken, expiresAt, ttlMinutes };
}

export type ConsumeResetResult =
  | { ok: true; user: { id: number; email: string; name: string; role: string } }
  | { ok: false; error: string };

/**
 * Validates and consumes a single-use reset token inside a transaction.
 * - Rejects malformed, expired, already-used, or inactive-account tokens.
 * - Updates password hash, marks the token used, invalidates all other unused
 *   tokens for the user, and revokes all active sessions.
 */
export async function consumePasswordResetToken(
  rawToken: string,
  newPassword: string,
): Promise<ConsumeResetResult> {
  const token = rawToken.trim();
  if (!token || token.length < 20) {
    return { ok: false, error: 'A valid reset token is required.' };
  }
  const policyError = passwordProblem(newPassword);
  if (policyError) {
    return { ok: false, error: policyError };
  }

  const tokenHash = hashToken(token);
  const rec = await one<{ id: number; user_id: number; email: string; name: string; role: string }>(
    `SELECT t.id, t.user_id, u.email, u.name, u.role
       FROM password_reset_tokens t
       JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = $1
        AND t.used_at IS NULL
        AND t.expires_at > now()
        AND u.is_active = true`,
    [tokenHash],
  );

  if (!rec) {
    return { ok: false, error: 'This password reset token is invalid or has expired.' };
  }

  const newHash = hashPassword(newPassword);
  await withTransaction(async (tx) => {
    await tx.query(`UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2`, [newHash, rec.user_id]);
    await tx.query(
      `UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`,
      [rec.user_id],
    );
    await tx.query(`DELETE FROM sessions WHERE user_id = $1`, [rec.user_id]);
  });

  return { ok: true, user: { id: rec.user_id, email: rec.email, name: rec.name, role: rec.role } };
}
