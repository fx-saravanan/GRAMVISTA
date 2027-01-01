import { one, query } from '@/lib/db/client';
import { verifyPassword } from '@/lib/auth/password';
import { createSession, sourceIp } from '@/lib/auth/session';
import { logAudit } from '@/lib/services/audit';
import { ROLE_LABELS, type Role } from '@/lib/constants';
import { readJson, ok, fail } from '@/lib/api';
import { headers } from 'next/headers';

// Simple in-memory login throttle (per email + IP). Resets on process restart.
const g = globalThis as unknown as { __gvLoginAttempts?: Map<string, { count: number; first: number }> };
function attempts(): Map<string, { count: number; first: number }> {
  if (!g.__gvLoginAttempts) g.__gvLoginAttempts = new Map();
  return g.__gvLoginAttempts;
}

export async function POST(req: Request) {
  const body = await readJson<{ email?: string; password?: string; rememberMe?: boolean }>(req);
  const email = (body?.email ?? '').trim().toLowerCase();
  const password = body?.password ?? '';
  const rememberMe = Boolean(body?.rememberMe);
  if (!email || !password) return fail('Email and password are required.', 400);
  if (email.length > 200 || password.length > 200) return fail('Invalid credentials.', 400);

  const h = await headers();
  const ip = sourceIp(h) ?? 'unknown';
  const key = `${email}|${ip}`;
  const now = Date.now();
  const rec = attempts().get(key);
  if (rec && now - rec.first < 10 * 60 * 1000 && rec.count >= 8) {
    return fail('Too many failed sign-in attempts. Try again in a few minutes.', 429);
  }

  const user = await one<{
    id: number;
    name: string;
    email: string;
    password_hash: string;
    role: Role;
    is_active: boolean;
  }>(`SELECT id, name, email, password_hash, role, is_active FROM users WHERE lower(email) = $1`, [email]);

  const valid = user ? verifyPassword(password, user.password_hash) : false;
  if (!user || !valid || !user.is_active) {
    const prev = attempts().get(key);
    attempts().set(key, { count: prev && now - prev.first < 10 * 60 * 1000 ? prev.count + 1 : 1, first: prev && now - prev.first < 10 * 60 * 1000 ? prev.first : now });
    await logAudit({ id: user?.id ?? null, name: user?.name ?? email, role: user?.role ?? 'unknown' }, 'auth.login.failed', 'user', user?.id ?? null, `Failed sign-in attempt for ${email}.`);
    return fail(user && !user.is_active ? 'This account is inactive. Contact the Super Administrator.' : 'Incorrect email or password.', 401);
  }

  attempts().delete(key);
  const session = await createSession(user.id, { rememberMe });
  await query(`UPDATE users SET last_login_at = now() WHERE id = $1`, [user.id]);
  await logAudit(
    { id: user.id, name: user.name, role: user.role },
    'auth.login',
    'user',
    user.id,
    `${user.name} signed in as ${ROLE_LABELS[user.role]}${rememberMe ? ' (persistent 7-day session)' : ''}.`,
  );

  return ok({ ok: true, expiresAt: session.expiresAt.toISOString(), user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}
