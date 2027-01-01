import { one, query, withTransaction } from '@/lib/db/client';
import { requireUser, readJson, ok, fail, serverError } from '@/lib/api';
import { canAccessVillage } from '@/lib/auth/scope';
import { recomputeVillage } from '@/lib/services/recompute';
import { logAudit } from '@/lib/services/audit';
import { scanForInjection, type Finding } from '@/lib/services/safety';

// ===========================================================================
// PUT /api/assessments/[villageId] — save a full assessment sheet.
// POST /api/assessments/[villageId] — request gap detection + recompute.
// ===========================================================================

interface ItemInput {
  categoryId: number;
  availability: string;
  serviceStatus: string;
  severity: number;
  coveragePct: number | null;
  conditionScore: number | null;
  householdsAffected: number | null;
  populationAffected: number | null;
  evidenceNote: string | null;
  proposedIntervention: string | null;
  estimatedCostInr: number | null;
  costBasis: string | null;
}

const AVAILABILITY = ['verified', 'field_reported', 'unavailable'];
const STATUSES = ['adequate', 'insufficient', 'deficient', 'damaged', 'unknown'];

function optNum(v: unknown, min: number, max: number): { ok: true; value: number | null } | { ok: false } {
  if (v === null || v === undefined || v === '') return { ok: true, value: null };
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) return { ok: false };
  return { ok: true, value: n };
}

function validateItem(raw: ItemInput, categoryName: string): { ok: true; item: ItemInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'Invalid assessment item.' };
  const categoryId = Number(raw.categoryId);
  if (!Number.isInteger(categoryId) || categoryId <= 0) return { ok: false, error: 'Invalid category id.' };
  if (!AVAILABILITY.includes(raw.availability)) return { ok: false, error: `${categoryName}: invalid availability.` };
  if (!STATUSES.includes(raw.serviceStatus)) return { ok: false, error: `${categoryName}: invalid service status.` };
  const severity = Number(raw.severity ?? 0);
  if (!Number.isInteger(severity) || severity < 0 || severity > 5) return { ok: false, error: `${categoryName}: severity must be a whole number from 0 to 5.` };
  const cov = optNum(raw.coveragePct, 0, 100);
  if (!cov.ok) return { ok: false, error: `${categoryName}: coverage must be between 0 and 100.` };
  const cond = optNum(raw.conditionScore, 0, 100);
  if (!cond.ok) return { ok: false, error: `${categoryName}: condition score must be between 0 and 100.` };
  const hh = optNum(raw.householdsAffected, 0, 1_000_000);
  if (!hh.ok) return { ok: false, error: `${categoryName}: affected households must be a non-negative number.` };
  const pop = optNum(raw.populationAffected, 0, 5_000_000);
  if (!pop.ok) return { ok: false, error: `${categoryName}: affected population must be a non-negative number.` };
  const cost = optNum(raw.estimatedCostInr, 0, 1e13);
  if (!cost.ok) return { ok: false, error: `${categoryName}: estimated cost must be a non-negative number.` };

  if (raw.availability === 'unavailable' && (raw.serviceStatus === 'adequate' || raw.serviceStatus === 'insufficient' || raw.serviceStatus === 'deficient' || raw.serviceStatus === 'damaged')) {
    return { ok: false, error: `${categoryName}: when information is unavailable, service status must be "Unknown".` };
  }
  if (raw.availability !== 'unavailable' && raw.serviceStatus !== 'unknown' && raw.serviceStatus !== 'adequate' && raw.severity < 1) {
    return { ok: false, error: `${categoryName}: record a severity of 1-5 for a verified gap status (or set status to Unknown).` };
  }
  if (raw.availability === 'unavailable' && severity !== 0) {
    return { ok: false, error: `${categoryName}: severity must be 0 when information is unavailable.` };
  }

  const evidenceNote = typeof raw.evidenceNote === 'string' ? raw.evidenceNote.trim().slice(0, 1200) || null : null;
  const proposedIntervention = typeof raw.proposedIntervention === 'string' ? raw.proposedIntervention.trim().slice(0, 600) || null : null;
  const costBasis = typeof raw.costBasis === 'string' ? raw.costBasis.trim().slice(0, 300) || null : null;

  return {
    ok: true,
    item: {
      categoryId,
      availability: raw.availability,
      serviceStatus: raw.serviceStatus,
      severity,
      coveragePct: cov.value,
      conditionScore: cond.value,
      householdsAffected: hh.value === null ? null : Math.round(hh.value),
      populationAffected: pop.value === null ? null : Math.round(pop.value),
      evidenceNote,
      proposedIntervention,
      estimatedCostInr: cost.value === null ? null : Math.round(cost.value),
      costBasis,
    },
  };
}

export async function PUT(req: Request, ctx: { params: Promise<{ villageId: string }> }) {
  const { user, response } = await requireUser('assessments.edit');
  if (!user) return response;
  const villageId = Number((await ctx.params).villageId);
  if (!Number.isInteger(villageId) || villageId <= 0) return fail('Invalid village id.', 400);
  if (!(await canAccessVillage(user, villageId))) return fail('This village is outside your jurisdiction.', 403);

  const body = await readJson<{ items?: ItemInput[]; summary?: string | null }>(req);
  if (!body || !Array.isArray(body.items)) return fail('Invalid request body: items array is required.', 400);
  if (body.items.length > 40) return fail('Too many items in one request.', 400);

  try {
    const village = await one<{ name: string }>(`SELECT name FROM villages WHERE id = $1`, [villageId]);
    if (!village) return fail('Village not found.', 404);
    const cats = await query<{ id: number; name: string }>(`SELECT id, name FROM infrastructure_categories`);
    const catName = new Map(cats.map((c) => [c.id, c.name]));

    const validated: ItemInput[] = [];
    for (const raw of body.items) {
      const name = catName.get(Number(raw?.categoryId)) ?? 'Unknown category';
      const v = validateItem(raw, name);
      if (!v.ok) return fail(v.error, 400);
      if (!catName.has(v.item.categoryId)) return fail(`Unknown category id ${v.item.categoryId}.`, 400);
      validated.push(v.item);
    }
    if (validated.length === 0) return fail('At least one assessment item is required.', 400);

    // Advisory data-quality scan (does not block the save).
    const findings: Finding[] = validated.flatMap((it) => scanForInjection(it.evidenceNote ?? '', `${catName.get(it.categoryId)} evidence`));

    const summary = typeof body.summary === 'string' ? body.summary.trim().slice(0, 2000) || null : undefined;

    const assessmentId = await withTransaction(async (q) => {
      const existing = await q.query<{ id: number; status: string }>(
        `SELECT id, status FROM assessments WHERE village_id = $1 ORDER BY round DESC, id DESC LIMIT 1`,
        [villageId],
      );
      let aid: number;
      if (existing.rows[0]) {
        aid = existing.rows[0].id;
        await q.query(
          `UPDATE assessments SET status = CASE WHEN status = 'approved' THEN 'draft' ELSE status END, assessed_by = $2, assessed_at = now(), updated_at = now()${summary !== undefined ? ', summary = $3' : ''} WHERE id = $1`,
          summary !== undefined ? [aid, user.id, summary] : [aid, user.id],
        );
      } else {
        const ins = await q.query<{ id: number }>(
          `INSERT INTO assessments (village_id, round, status, assessed_by, assessed_at, summary) VALUES ($1, 1, 'draft', $2, now(), $3) RETURNING id`,
          [villageId, user.id, summary ?? null],
        );
        aid = ins.rows[0].id;
      }
      for (const it of validated) {
        await q.query(
          `INSERT INTO assessment_items (assessment_id, category_id, availability, service_status, severity, coverage_pct, condition_score,
                                         households_affected, population_affected, evidence_note, proposed_intervention, estimated_cost_inr, cost_basis, updated_by, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, now())
           ON CONFLICT (assessment_id, category_id) DO UPDATE SET
             availability = EXCLUDED.availability, service_status = EXCLUDED.service_status, severity = EXCLUDED.severity,
             coverage_pct = EXCLUDED.coverage_pct, condition_score = EXCLUDED.condition_score,
             households_affected = EXCLUDED.households_affected, population_affected = EXCLUDED.population_affected,
             evidence_note = EXCLUDED.evidence_note, proposed_intervention = EXCLUDED.proposed_intervention,
             estimated_cost_inr = EXCLUDED.estimated_cost_inr, cost_basis = EXCLUDED.cost_basis,
             updated_by = EXCLUDED.updated_by, updated_at = now()`,
          [
            aid,
            it.categoryId,
            it.availability,
            it.serviceStatus,
            it.severity,
            it.coveragePct,
            it.conditionScore,
            it.householdsAffected,
            it.populationAffected,
            it.evidenceNote,
            it.proposedIntervention,
            it.estimatedCostInr,
            it.costBasis,
            user.id,
          ],
        );
      }
      return aid;
    });

    const rec = await recomputeVillage(villageId);
    await logAudit(
      user,
      'assessment.saved',
      'assessment',
      assessmentId,
      `Assessment for ${village.name} saved (${validated.length} categories). Gap engine: ${rec.verifiedGaps} verified gaps, ${rec.dataGaps} data gaps. Priority ${rec.score} (${rec.band}).`,
      { villageId, items: validated.length, verifiedGaps: rec.verifiedGaps, dataGaps: rec.dataGaps, score: rec.score, band: rec.band, advisoryFindings: findings.length },
    );

    return ok({ ok: true, assessmentId, recompute: rec, advisory: findings });
  } catch (e) {
    return serverError(e, 'Could not save the assessment.');
  }
}

export async function POST(_req: Request, ctx: { params: Promise<{ villageId: string }> }) {
  const { user, response } = await requireUser('assessments.edit');
  if (!user) return response;
  const villageId = Number((await ctx.params).villageId);
  if (!Number.isInteger(villageId) || villageId <= 0) return fail('Invalid village id.', 400);
  if (!(await canAccessVillage(user, villageId))) return fail('This village is outside your jurisdiction.', 403);
  try {
    const a = await one<{ id: number }>(`SELECT id FROM assessments WHERE village_id = $1 ORDER BY round DESC, id DESC LIMIT 1`, [villageId]);
    if (!a) return fail('Save the assessment before running gap detection.', 400);
    const rec = await recomputeVillage(villageId);
    return ok({ ok: true, recompute: rec });
  } catch (e) {
    return serverError(e, 'Could not recompute gaps.');
  }
}
