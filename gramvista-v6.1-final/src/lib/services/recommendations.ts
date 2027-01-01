import { query, withTransaction } from '@/lib/db/client';
import { CATEGORY_BY_CODE, type CategorySeed, type GapType, type PriorityBand } from '@/lib/constants';
import { buildProposal } from '@/lib/engines/recommendation-engine';
import type { FactorBreakdown } from '@/lib/engines/vulnerability';
import { logAudit } from '@/lib/services/audit';
import type { SessionUser } from '@/lib/auth/session';
import { scopedVillageIds } from '@/lib/auth/scope';
import { num } from '@/lib/format';

// ===========================================================================
// Development recommendation engine (DB orchestration).
// One proposal per verified (village, category) gap. Proposals that are already
// in the human review workflow are never overwritten automatically.
// ===========================================================================

const MELTABLE_STATUSES = ['proposed', 'revision_requested'];

interface ProposalGenRow {
  gap_id: number;
  assessment_id: number;
  category_id: number;
  category_code: string;
  category_name: string;
  gap_type: GapType;
  severity: number;
  population_affected: number;
  households_affected: number;
  evidence: string;
  priority_score: string | number | null;
  priority_band: PriorityBand | null;
  factor_scores: FactorBreakdown | null;
  proposed_intervention: string | null;
  estimated_cost_inr: string | number | null;
  cost_basis: string | null;
  village_id: number;
  village_name: string;
  village_code: string;
  village_population: number;
  village_households: number;
  panchayat_name: string;
  block_name: string;
  district_name: string;
}

export function fallbackCategory(code: string, name: string): CategorySeed {
  return {
    code,
    name,
    icon: 'other',
    unit: 'facility',
    baseUrgency: 60,
    defaultCost: 1500000,
    description: `${name} infrastructure.`,
    standard: 'Standard not defined in the catalogue.',
    works: {
      missing: `Create a new ${name} facility for the village`,
      insufficient: `Augment and expand the existing ${name} facility`,
      damaged: `Repair and restore the damaged ${name} facility`,
      poor_maintenance: `Rehabilitate and maintain the existing ${name} facility`,
    },
    impact: `Improves access to ${name.toLowerCase()} services for village residents.`,
  };
}

export interface GenerateSummary {
  created: number;
  updated: number;
  skipped: number;
  villages: number;
}

export async function generateForVillage(villageId: number, actorId: number): Promise<GenerateSummary> {
  return withTransaction(async (q) => {
    const rows = (
      await q.query<ProposalGenRow>(
        `SELECT g.id AS gap_id, g.assessment_id, g.category_id, c.code AS category_code, c.name AS category_name,
                g.gap_type, g.severity, g.population_affected, g.households_affected, g.evidence,
                g.priority_score, g.priority_band, g.factor_scores,
                ai.proposed_intervention, ai.estimated_cost_inr, ai.cost_basis,
                v.id AS village_id, v.name AS village_name, v.code AS village_code,
                v.population AS village_population, v.households AS village_households,
                p.name AS panchayat_name, b.name AS block_name, d.name AS district_name
           FROM infrastructure_gaps g
           JOIN infrastructure_categories c ON c.id = g.category_id
           JOIN villages v ON v.id = g.village_id
           JOIN panchayats p ON p.id = v.panchayat_id
           JOIN blocks b ON b.id = p.block_id
           JOIN districts d ON d.id = b.district_id
           JOIN assessments a ON a.id = g.assessment_id
           JOIN assessment_items ai ON ai.assessment_id = g.assessment_id AND ai.category_id = g.category_id
          WHERE g.village_id = $1 AND g.is_data_gap = false AND g.status = 'open' AND g.priority_score IS NOT NULL
          ORDER BY g.priority_score DESC, g.category_id ASC`,
        [villageId],
      )
    ).rows;

    let created = 0;
    let updated = 0;
    let skipped = 0;

    for (const r of rows) {
      const category = CATEGORY_BY_CODE[r.category_code] ?? fallbackCategory(r.category_code, r.category_name);
      const locationLabel = `${r.panchayat_name} Panchayat, ${r.block_name} Block, ${r.district_name}`;
      const draft = buildProposal(
        {
          id: r.village_id,
          name: r.village_name,
          code: r.village_code,
          population: num(r.village_population),
          households: num(r.village_households),
        },
        locationLabel,
        {
          gapType: r.gap_type as Exclude<GapType, 'unverified_data'>,
          isDataGap: false,
          severity: num(r.severity),
          populationAffected: num(r.population_affected),
          householdsAffected: num(r.households_affected),
          evidence: r.evidence,
          priorityScore: num(r.priority_score),
          priorityBand: r.priority_band ?? 'low',
          factors: r.factor_scores ?? null,
        },
        category,
        {
          proposedIntervention: r.proposed_intervention,
          estimatedCostInr: r.estimated_cost_inr === null ? null : num(r.estimated_cost_inr),
          costBasis: r.cost_basis,
        },
      );

      const existingRes = await q.query<{ id: number; status: string }>(
        `SELECT id, status FROM development_proposals WHERE village_id = $1 AND category_id = $2`,
        [r.village_id, r.category_id],
      );
      const existing = existingRes.rows[0];

      if (existing && !MELTABLE_STATUSES.includes(existing.status)) {
        skipped += 1;
        continue;
      }

      if (existing) {
        await q.query(
          `UPDATE development_proposals SET
             gap_id = $2, assessment_id = $3, title = $4, problem_statement = $5, evidence = $6, intervention = $7,
             expected_beneficiaries = $8, households_benefited = $9, estimated_cost_inr = $10, priority_score = $11,
             priority_band = $12, expected_impact = $13, explanation = $14, updated_at = now()
           WHERE id = $1`,
          [
            existing.id,
            r.gap_id,
            r.assessment_id,
            draft.title,
            draft.problemStatement,
            draft.evidence,
            draft.intervention,
            draft.expectedBeneficiaries,
            draft.householdsBenefited,
            draft.estimatedCostInr,
            num(r.priority_score),
            r.priority_band ?? 'low',
            draft.expectedImpact,
            draft.explanation,
          ],
        );
        updated += 1;
      } else {
        const code = `GV-P${r.village_id}-${r.category_code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 18)}`;
        await q.query(
          `INSERT INTO development_proposals
             (village_id, gap_id, assessment_id, category_id, code, title, problem_statement, evidence, intervention,
              expected_beneficiaries, households_benefited, estimated_cost_inr, priority_score, priority_band,
              expected_impact, explanation, status, generated_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'proposed',$17)
           ON CONFLICT (village_id, category_id) DO NOTHING`,
          [
            r.village_id,
            r.gap_id,
            r.assessment_id,
            r.category_id,
            code,
            draft.title,
            draft.problemStatement,
            draft.evidence,
            draft.intervention,
            draft.expectedBeneficiaries,
            draft.householdsBenefited,
            draft.estimatedCostInr,
            num(r.priority_score),
            r.priority_band ?? 'low',
            draft.expectedImpact,
            draft.explanation,
            actorId,
          ],
        );
        created += 1;
      }
    }

    return { created, updated, skipped, villages: rows.length > 0 ? 1 : 0 };
  });
}

export async function generateForScope(actor: SessionUser): Promise<GenerateSummary & { villageCount: number }> {
  const ids = await scopedVillageIds(actor);
  const params: unknown[] = [];
  let where = `TRUE`;
  if (ids !== null) {
    if (ids.length === 0) return { created: 0, updated: 0, skipped: 0, villages: 0, villageCount: 0 };
    const ph = ids.map((id) => {
      params.push(id);
      return `$${params.length}`;
    });
    where = `v.id IN (${ph.join(',')})`;
  }
  const villages = await query<{ id: number; name: string }>(
    `SELECT DISTINCT v.id, v.name
       FROM villages v
       JOIN infrastructure_gaps g ON g.village_id = v.id AND g.is_data_gap = false AND g.status = 'open' AND g.priority_score IS NOT NULL
      WHERE ${where}
      ORDER BY v.id`,
    params,
  );
  const total: GenerateSummary & { villageCount: number } = { created: 0, updated: 0, skipped: 0, villages: 0, villageCount: villages.length };
  for (const v of villages) {
    const r = await generateForVillage(v.id, actor.id);
    total.created += r.created;
    total.updated += r.updated;
    total.skipped += r.skipped;
    total.villages += r.villages;
  }
  await logAudit(
    actor,
    'recommendations.generated',
    'development_proposal',
    null,
    `Generated development recommendations for ${villages.length} villages: ${total.created} created, ${total.updated} updated, ${total.skipped} kept in review.`,
    total as unknown as Record<string, unknown>,
  );
  return total;
}
