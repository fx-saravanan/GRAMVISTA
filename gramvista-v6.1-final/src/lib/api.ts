import { NextResponse } from 'next/server';
import { getSessionUser, type SessionUser } from '@/lib/auth/session';
import { can, type Permission } from '@/lib/auth/permissions';

export function ok(data: unknown = { ok: true }, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

export function fail(error: string, status = 400, extra?: Record<string, unknown>): NextResponse {
  return NextResponse.json({ error, ...(extra ?? {}) }, { status });
}

export async function requireUser(permission?: Permission): Promise<{ user: SessionUser; response?: undefined } | { user?: undefined; response: NextResponse }> {
  const user = await getSessionUser();
  if (!user) return { response: fail('You must sign in to continue.', 401) };
  if (permission && !can(user.role, permission)) {
    return { response: fail('Your role does not have permission to perform this action.', 403) };
  }
  return { user };
}

export async function readJson<T>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}

export function parseId(v: string | undefined): number | null {
  if (!v || !/^\d+$/.test(v)) return null;
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function serverError(e: unknown, fallback = 'Unexpected server error.'): NextResponse {
  console.error(fallback, e);
  const msg = e instanceof Error ? e.message : '';
  return fail(msg ? `${fallback} (${msg.slice(0, 200)})` : fallback, 500);
}
