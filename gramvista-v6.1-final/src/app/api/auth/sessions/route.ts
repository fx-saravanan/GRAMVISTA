import { requireUser, readJson, ok, fail, serverError } from '@/lib/api';
import { listUserSessions, revokeAllOtherSessions, revokeUserSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/services/audit';

// GET /api/auth/sessions — list active sessions for the current user
export async function GET() {
  const { user, response } = await requireUser('dashboard.view');
  if (!user) return response;
  try {
    const sessions = await listUserSessions(user.id);
    return ok({ sessions });
  } catch (e) {
    return serverError(e, 'Could not load active sessions.');
  }
}

// DELETE /api/auth/sessions  { sessionId?: number, othersOnly?: boolean }
export async function DELETE(req: Request) {
  const { user, response } = await requireUser('dashboard.view');
  if (!user) return response;
  const body = await readJson<{ sessionId?: number; othersOnly?: boolean }>(req);
  if (!body) return fail('Invalid request body.', 400);
  try {
    if (body.othersOnly) {
      const removed = await revokeAllOtherSessions(user.id);
      await logAudit(user, 'auth.sessions.revoked_others', 'user', user.id, `Revoked ${removed} other active session(s).`);
      return ok({ ok: true, removed, sessions: await listUserSessions(user.id) });
    }
    const id = Number(body.sessionId);
    if (!Number.isInteger(id) || id <= 0) return fail('Provide a valid session ID.', 400);
    const removed = await revokeUserSession(user.id, id);
    if (!removed) return fail('Session not found.', 404);
    await logAudit(user, 'auth.session.revoked', 'user', user.id, `Revoked session #${id}.`);
    return ok({ ok: true, sessions: await listUserSessions(user.id) });
  } catch (e) {
    return serverError(e, 'Could not revoke session.');
  }
}
