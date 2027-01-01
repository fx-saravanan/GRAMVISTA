import { query, withTransaction } from '@/lib/db/client';
import { validateWeights, type Weights } from '@/lib/engines/vulnerability';
import { FACTOR_KEYS, type FactorKey } from '@/lib/constants';
import { recomputeAllVillages } from '@/lib/services/recompute';
import { logAudit } from '@/lib/services/audit';
import type { SessionUser } from '@/lib/auth/session';
import { num } from '@/lib/format';

export interface PriorityConfigRow {
  id: number;
  version: number;
  name: string;
  weights: Weights;
  isActive: boolean;
  note: string | null;
  updatedBy: number | null;
  updatedByName: string | null;
  createdAt: string;
}

export async function listPriorityConfigs(): Promise<PriorityConfigRow[]> {
  const rows = await query<{
    id: number;
    version: number;
    name: string;
    weights: Record<string, unknown>;
    is_active: boolean;
    note: string | null;
    updated_by: number | null;
    updated_by_name: string | null;
    created_at: string;
  }>(
    `SELECT pc.id, pc.version, pc.name, pc.weights, pc.is_active, pc.note, pc.updated_by,
            u.name AS updated_by_name, pc.created_at
       FROM priority_configs pc LEFT JOIN users u ON u.id = pc.updated_by
      ORDER BY pc.version DESC`,
  );
  return rows.map((r) => ({
    id: r.id,
    version: r.version,
    name: r.name,
    weights: Object.fromEntries(FACTOR_KEYS.map((k) => [k, num(r.weights?.[k], 0)])) as unknown as Weights,
    isActive: r.is_active,
    note: r.note,
    updatedBy: r.updated_by,
    updatedByName: r.updated_by_name,
    createdAt: r.created_at,
  }));
}

export async function updatePriorityWeights(
  rawWeights: unknown,
  note: string | null,
  actor: SessionUser,
): Promise<{ ok: true; version: number; villagesRecomputed: number } | { ok: false; error: string }> {
  const valid = validateWeights(rawWeights);
  if (!valid.ok) return valid;

  const version = await withTransaction(async (q) => {
    const maxRes = await q.query<{ v: number }>(`SELECT COALESCE(MAX(version), 0)::int AS v FROM priority_configs`);
    const next = num(maxRes.rows[0]?.v) + 1;
    await q.query(`UPDATE priority_configs SET is_active = false WHERE is_active = true`);
    await q.query(
      `INSERT INTO priority_configs (version, name, weights, is_active, note, updated_by)
       VALUES ($1, $2, $3::jsonb, true, $4, $5)`,
      [next, `Weights v${next}`, JSON.stringify(valid.weights), note, actor.id],
    );
    return next;
  });

  const results = await recomputeAllVillages();

  await logAudit(
    actor,
    'priority.weights.updated',
    'priority_config',
    version,
    `Priority weights updated to version ${version}; ${results.length} villages recalculated.`,
    { weights: valid.weights as unknown as Record<FactorKey, number>, note, version },
  );

  return { ok: true, version, villagesRecomputed: results.length };
}
