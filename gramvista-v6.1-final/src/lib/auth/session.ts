import { cookies, headers } from 'next/headers';
import { createHash, randomBytes } from 'node:crypto';
import { one, query } from '@/lib/db/client';
import type { Role } from '@/lib/constants';

export const SESSION_COOKIE = 'gv_session';
export const SESSION_HOURS = 12;
export const REMEMBER_ME_DAYS = 7;

export interface SessionUser {
  id: number;
  name: string;
  email: string;
  role: Role;
  districtId: number | null;
  blockId: number | null;
  panchayatId: number | null;
  designation: string | null;
  districtName: string | null;
  blockName: string | null;
  panchayatName: string | null;
}

export interface ActiveSessionRow {
  id: number;
  token_hash: string;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
  expires_at: string;
  isCurrent: boolean;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function sessionExpiryDate(rememberMe = false): Date {
  const ms = rememberMe ? REMEMBER_ME_DAYS * 24 * 3600 * 1000 : SESSION_HOURS * 3600 * 1000;
  return new Date(Date.now() + ms);
}

interface UserRow {
  id: number;
  name: string;
  email: string;
  role: Role;
  district_id: number | null;
  block_id: number | null;
  panchayat_id: number | null;
  designation: string | null;
  district_name: string | null;
  block_name: string | null;
  panchayat_name: string | null;
}

export function mapSessionUser(r: UserRow): SessionUser {
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    role: r.role,
    districtId: r.district_id,
    blockId: r.block_id,
    panchayatId: r.panchayat_id,
    designation: r.designation,
    districtName: r.district_name,
    blockName: r.block_name,
    panchayatName: r.panchayat_name,
  };
}

export async function createSession(userId: number, opts?: { rememberMe?: boolean }): Promise<{ expiresAt: Date }> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = sessionExpiryDate(Boolean(opts?.rememberMe));
  let ip: string | null = null;
  let ua: string | null = null;
  try {
    const h = await headers();
    ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
    ua = h.get('user-agent')?.slice(0, 300) ?? null;
  } catch {
    // headers unavailable outside a request
  }
  await query(
    `INSERT INTO sessions (token_hash, user_id, expires_at, ip, user_agent) VALUES ($1, $2, $3, $4, $5)`,
    [hashToken(token), userId, expiresAt, ip, ua],
  );
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  });
  return { expiresAt };
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
  }
  jar.delete(SESSION_COOKIE);
}

export async function currentSessionTokenHash(): Promise<string | null> {
  try {
    const jar = await cookies();
    const token = jar.get(SESSION_COOKIE)?.value;
    return token ? hashToken(token) : null;
  } catch {
    return null;
  }
}

export async function listUserSessions(userId: number): Promise<ActiveSessionRow[]> {
  const currentHash = await currentSessionTokenHash();
  const rows = await query<{ id: number; token_hash: string; ip: string | null; user_agent: string | null; created_at: string; expires_at: string }>(
    `SELECT id, token_hash, ip, user_agent, created_at::text, expires_at::text
       FROM sessions
      WHERE user_id = $1 AND expires_at > now()
      ORDER BY created_at DESC`,
    [userId],
  );
  return rows.map((r) => ({
    id: r.id,
    token_hash: r.token_hash.slice(0, 8), // never expose full hash
    ip: r.ip,
    user_agent: r.user_agent,
    created_at: r.created_at,
    expires_at: r.expires_at,
    isCurrent: currentHash !== null && r.token_hash === currentHash,
  }));
}

export async function revokeUserSession(userId: number, sessionId: number): Promise<boolean> {
  const res = await query<{ id: number }>(
    `DELETE FROM sessions WHERE id = $1 AND user_id = $2 RETURNING id`,
    [sessionId, userId],
  );
  return res.length > 0;
}

export async function revokeAllOtherSessions(userId: number): Promise<number> {
  const currentHash = await currentSessionTokenHash();
  if (!currentHash) return 0;
  const res = await query<{ id: number }>(
    `DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2 RETURNING id`,
    [userId, currentHash],
  );
  return res.length;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  let token: string | undefined;
  try {
    const jar = await cookies();
    token = jar.get(SESSION_COOKIE)?.value;
  } catch {
    return null;
  }
  if (!token) return null;
  const row = await one<UserRow>(
    `SELECT u.id, u.name, u.email, u.role, u.district_id, u.block_id, u.panchayat_id, u.designation,
            d.name AS district_name, b.name AS block_name, p.name AS panchayat_name
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN districts d ON d.id = u.district_id
       LEFT JOIN blocks b ON b.id = u.block_id
       LEFT JOIN panchayats p ON p.id = u.panchayat_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.is_active = true`,
    [hashToken(token)],
  );
  return row ? mapSessionUser(row) : null;
}

export function sourceIp(h: Headers): string | null {
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
}
