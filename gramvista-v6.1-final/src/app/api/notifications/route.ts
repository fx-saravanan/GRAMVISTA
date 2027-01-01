import { requireUser, readJson, ok, fail, serverError } from '@/lib/api';
import { listNotifications, markNotificationsRead } from '@/lib/services/notifications';

// GET /api/notifications — list current user's notifications & unread count
export async function GET() {
  const { user, response } = await requireUser('dashboard.view');
  if (!user) return response;
  try {
    const data = await listNotifications(user.id, 25);
    return ok(data);
  } catch (e) {
    return serverError(e, 'Could not load notifications.');
  }
}

// PATCH /api/notifications  { ids?: number[], all?: boolean }
export async function PATCH(req: Request) {
  const { user, response } = await requireUser('dashboard.view');
  if (!user) return response;
  const body = await readJson<{ ids?: number[]; all?: boolean }>(req);
  if (!body) return fail('Invalid request body.', 400);
  try {
    if (body.all) {
      await markNotificationsRead(user.id);
    } else if (Array.isArray(body.ids)) {
      await markNotificationsRead(user.id, body.ids.map(Number));
    }
    const data = await listNotifications(user.id, 25);
    return ok({ ok: true, ...data });
  } catch (e) {
    return serverError(e, 'Could not update notifications.');
  }
}
