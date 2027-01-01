import { query } from '@/lib/db/client';
import type { SessionUser } from '@/lib/auth/session';

export interface AuditActor {
  id: number | null;
  name: string | null;
  role: string | null;
}

export async function logAudit(
  actor: AuditActor | SessionUser | null,
  action: string,
  entityType: string | null,
  entityId: string | number | null,
  summary: string,
  details?: Record<string, unknown>,
): Promise<void> {
  const a: AuditActor | null = actor
    ? { id: (actor as SessionUser).id ?? null, name: actor.name ?? null, role: actor.role ?? null }
    : null;
  try {
    await query(
      `INSERT INTO audit_logs (user_id, user_name, user_role, action, entity_type, entity_id, summary, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
      [
        a?.id ?? null,
        a?.name ?? 'System',
        a?.role ?? 'system',
        action,
        entityType,
        entityId === null || entityId === undefined ? null : String(entityId),
        summary,
        details ? JSON.stringify(details) : null,
      ],
    );
  } catch (e) {
    // Audit failures must be visible in logs but must not crash the request.
    console.error('Audit log write failed:', e);
  }
}
