import { destroySession, getSessionUser } from '@/lib/auth/session';
import { logAudit } from '@/lib/services/audit';
import { ok } from '@/lib/api';

export async function POST() {
  const user = await getSessionUser();
  await destroySession();
  if (user) await logAudit(user, 'auth.logout', 'user', user.id, `${user.name} signed out.`);
  return ok();
}
