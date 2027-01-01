import { query } from '@/lib/db/client';

export type NotificationType = 'info' | 'assignment' | 'proposal' | 'approval' | 'import' | 'project' | 'security';

export interface NotificationRow {
  id: number;
  type: NotificationType;
  title: string;
  message: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export async function createNotification(input: {
  userId: number;
  type?: NotificationType;
  title: string;
  message: string;
  link?: string | null;
}): Promise<void> {
  try {
    await query(
      `INSERT INTO notifications (user_id, type, title, message, link) VALUES ($1,$2,$3,$4,$5)`,
      [input.userId, input.type ?? 'info', input.title.slice(0, 160), input.message.slice(0, 500), input.link ?? null],
    );
  } catch {
    // Notifications must never break primary mutations.
  }
}

export async function listNotifications(userId: number, limit = 20): Promise<{ items: NotificationRow[]; unreadCount: number }> {
  const items = await query<NotificationRow>(
    `SELECT id, type, title, message, link, is_read, created_at
       FROM notifications
      WHERE user_id = $1
      ORDER BY created_at DESC, id DESC
      LIMIT $2`,
    [userId, Math.max(1, Math.min(100, limit))],
  );
  const unreadRows = await query<{ c: number }>(
    `SELECT COUNT(*)::int AS c FROM notifications WHERE user_id = $1 AND is_read = false`,
    [userId],
  );
  return { items, unreadCount: unreadRows[0]?.c ?? 0 };
}

export async function markNotificationsRead(userId: number, ids?: number[]): Promise<void> {
  if (ids && ids.length > 0) {
    const clean = ids.filter((n) => Number.isInteger(n) && n > 0);
    if (clean.length === 0) return;
    await query(`UPDATE notifications SET is_read = true WHERE user_id = $1 AND id = ANY($2::int[])`, [userId, clean]);
  } else {
    await query(`UPDATE notifications SET is_read = true WHERE user_id = $1 AND is_read = false`, [userId]);
  }
}
