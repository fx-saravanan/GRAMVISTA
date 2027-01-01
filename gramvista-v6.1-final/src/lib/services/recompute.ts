import { query, withTransaction, type Queryable } from '@/lib/db/client';
import { detectGaps, type GapItemInput, type DetectedGap } from '@/lib/engines/gap-engine';
import {
  normalizeWeights,
  scoreGap,
  scoreVillage,
  type FactorBreakdown,
  type GapForScoring,
  type Weights,
} from '@/lib/engines/vulnerability';
import { DEFAULT_WEIGHTS, ENGINE_VERSION, type Availability, type PriorityBand, type ServiceStatus } from '@/lib/constants';
import { num } from '@/lib/format';

// ===========================================================================
// Orchestrates gap detection + priority scoring against the database.
// Called after every assessment change, weight change and at seed time.
// ===========================================================================

export interface ActiveConfig {
  id: number | null;
  version: number;
  name: string;
  weights: Weights;
}

export interface RecomputeSummary {
  villageId: number;
  villageCode: string;
  verifiedGaps: number;
  dataGaps: number;
  score: number;
  band: PriorityBand | 'none';
  rank: number | null;
}

interface VillageRow {
  id: number;
  code: string;
  name: string;
  households: number;
  population: number;
  sc_st_population: number;
  literacy_rate: string | number;
}

interface ItemRow {
  category_id: number;
  category_code: string;
  category_name: string;
  base_urgency: number;
  availability: Availability;
  service_status: ServiceStatus;
  severity: number;
  coverage_pct: string | number | null;
  condition_score: number | null;
  households_affected: number | null;
  population_affected: number | null;
  evidence_note: string | null;
}

interface GapRow {
  id: number;
  category_id: number;
  gap_type: DetectedGap['gapType'];
  is_data_gap: boolean;
  severity: number;
  coverage_pct: string | number | null;
  condition_score: number | null;
  households_affected: number;
  population_affected: number;
  evidence: string;
}

export async function getActiveConfig(q?: Queryable): Promise<ActiveConfig> {
  const sql = `SELECT id, version, name, weights FROM priority_configs WHERE is_active = true ORDER BY version DESC LIMIT 1`;
  const res = q
    ? await q.query<{ id: number; version: number; name: string; weights: unknown }>(sql)
    : { rows: await query<{ id: number; version: number; name: string; weights: unknown }>(sql) };
  const row = res.rows[0];
  if (!row) return { id: null, version: 0, name: 'Default demonstration weights', weights: { ...DEFAULT_WEIGHTS } };
  return { id: row.id, version: row.version, name: row.name, weights: normalizeWeights(row.weights as Partial<Weights>) };
}

async function updateRanks(q: Queryable): Promise<void> {
  await q.query(
    `WITH ranked AS (
       SELECT village_id, ROW_NUMBER() OVER (ORDER BY score DESC, village_id ASC) AS rn
         FROM village_priorities
     )
     UPDATE village_priorities vp SET rank = ranked.rn FROM ranked WHERE vp.village_id = ranked.village_id`,
  );
}

export async function recomputeVillage(villageId: number): Promise<RecomputeSummary> {
  return withTransaction(async (q) => {
    const vRes = await q.query<VillageRow>(
      `SELECT id, code, name, households, population, sc_st_population, literacy_rate FROM villages WHERE id = $1`,
      [villageId],
    );
    const v = vRes.rows[0];
    if (!v) throw new Error(`Village ${villageId} not found`);

    const aRes = await q.query<{ id: number }>(
      `SELECT id FROM assessments WHERE village_id = $1 ORDER BY round DESC, id DESC LIMIT 1`,
      [villageId],
    );
    const assessmentId = aRes.rows[0]?.id ?? null;
    if (!assessmentId) {
      await q.query(`DELETE FROM infrastructure_gaps WHERE village_id = $1`, [villageId]);
      await q.query(`DELETE FROM village_priorities WHERE village_id = $1`, [villageId]);
      await updateRanks(q);
      return { villageId, villageCode: v.code, verifiedGaps: 0, dataGaps: 0, score: 0, band: 'none', rank: null };
    }

    const itemRes = await q.query<ItemRow>(
      `SELECT ai.category_id, c.code AS category_code, c.name AS category_name, c.base_urgency,
              ai.availability, ai.service_status, ai.severity, ai.coverage_pct, ai.condition_score,
              ai.households_affected, ai.population_affected, ai.evidence_note
         FROM assessment_items ai
         JOIN infrastructure_categories c ON c.id = ai.category_id
        WHERE ai.assessment_id = $1
        ORDER BY c.sort_order`,
      [assessmentId],
    );

    const items: GapItemInput[] = itemRes.rows.map((r) => ({
      categoryId: r.category_id,
      categoryCode: r.category_code,
      categoryName: r.category_name,
      baseUrgency: num(r.base_urgency),
      availability: r.availability,
      serviceStatus: r.service_status,
      severity: num(r.severity),
      coveragePct: r.coverage_pct === null ? null : num(r.coverage_pct),
      conditionScore: r.condition_score === null ? null : num(r.condition_score),
      householdsAffected: r.households_affected === null ? null : num(r.households_affected),
      populationAffected: r.population_affected === null ? null : num(r.population_affected),
      evidenceNote: r.evidence_note,
    }));

    const villageCtx = {
      population: num(v.population),
      households: num(v.households),
      sc_st_population: num(v.sc_st_population),
      literacy_rate: num(v.literacy_rate),
    };

    const detected = detectGaps(villageCtx, items);
    const config = await getActiveConfig(q);

    for (const g of detected) {
      let score: number | null = null;
      let band: PriorityBand | null = null;
      let factors: FactorBreakdown | null = null;
      if (!g.isDataGap) {
        const scored = scoreGap(
          {
            gapType: g.gapType,
            isDataGap: g.isDataGap,
            severity: g.severity,
            populationAffected: g.populationAffected,
            householdsAffected: g.householdsAffected,
            conditionScore: g.conditionScore,
            coveragePct: g.coveragePct,
            baseUrgency: g.baseUrgency,
          },
          villageCtx,
          config.weights,
        );
        score = scored.score;
        band = scored.band;
        factors = scored.factors;
      }
      await q.query(
        `INSERT INTO infrastructure_gaps
           (village_id, assessment_id, category_id, gap_type, is_data_gap, severity, coverage_pct, condition_score,
            households_affected, population_affected, evidence, priority_score, priority_band, factor_scores, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb, now())
         ON CONFLICT (assessment_id, category_id) DO UPDATE SET
           gap_type = EXCLUDED.gap_type,
           is_data_gap = EXCLUDED.is_data_gap,
           severity = EXCLUDED.severity,
           coverage_pct = EXCLUDED.coverage_pct,
           condition_score = EXCLUDED.condition_score,
           households_affected = EXCLUDED.households_affected,
           population_affected = EXCLUDED.population_affected,
           evidence = EXCLUDED.evidence,
           priority_score = EXCLUDED.priority_score,
           priority_band = EXCLUDED.priority_band,
           factor_scores = EXCLUDED.factor_scores,
           updated_at = now()`,
        [
          villageId,
          assessmentId,
          g.categoryId,
          g.gapType,
          g.isDataGap,
          g.severity,
          g.coveragePct,
          g.conditionScore,
          g.householdsAffected,
          g.populationAffected,
          g.evidence,
          score,
          band,
          factors ? JSON.stringify(factors) : null,
        ],
      );
    }

    // Remove gaps that no longer exist in this assessment.
    const keepIds = detected.map((g) => g.categoryId);
    if (keepIds.length === 0) {
      await q.query(`DELETE FROM infrastructure_gaps WHERE assessment_id = $1`, [assessmentId]);
    } else {
      const ph = keepIds.map((_, i) => `$${i + 2}`).join(',');
      await q.query(`DELETE FROM infrastructure_gaps WHERE assessment_id = $1 AND category_id NOT IN (${ph})`, [assessmentId, ...keepIds]);
    }

    // Village-level composite priority.
    const gapInputs: GapForScoring[] = detected.map((g) => ({
      gapType: g.gapType,
      isDataGap: g.isDataGap,
      severity: g.severity,
      populationAffected: g.populationAffected,
      householdsAffected: g.householdsAffected,
      conditionScore: g.conditionScore,
      coveragePct: g.coveragePct,
      baseUrgency: g.baseUrgency,
    }));
    const vs = scoreVillage(villageCtx, gapInputs, config.weights);
    const verifiedCount = detected.filter((g) => !g.isDataGap).length;
    const dataCount = detected.length - verifiedCount;

    const evidence = {
      verifiedGaps: verifiedCount,
      dataGaps: dataCount,
      totalCategoriesAssessed: items.length,
      criteriaWeights: config.weights,
      configVersion: config.version,
      engineVersion: ENGINE_VERSION,
      note:
        verifiedCount === 0
          ? 'No verified infrastructure gap was found in the latest assessment.'
          : 'Score = weighted sum of six factors (0-100). Computed deterministically from the latest assessment. Unverified categories are excluded from the score.',
    };

    await q.query(
      `INSERT INTO village_priorities
         (village_id, assessment_id, config_id, score, band, factor_scores, evidence, verified_gaps, data_gaps, computed_at, engine_version)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9, now(), $10)
       ON CONFLICT (village_id) DO UPDATE SET
         assessment_id = EXCLUDED.assessment_id,
         config_id = EXCLUDED.config_id,
         score = EXCLUDED.score,
         band = EXCLUDED.band,
         factor_scores = EXCLUDED.factor_scores,
         evidence = EXCLUDED.evidence,
         verified_gaps = EXCLUDED.verified_gaps,
         data_gaps = EXCLUDED.data_gaps,
         computed_at = now(),
         engine_version = EXCLUDED.engine_version`,
      [
        villageId,
        assessmentId,
        config.id,
        vs.score,
        vs.band,
        JSON.stringify(vs.factors),
        JSON.stringify(evidence),
        verifiedCount,
        dataCount,
        ENGINE_VERSION,
      ],
    );

    await updateRanks(q);
    const rankRes = await q.query<{ rank: number | null }>(`SELECT rank FROM village_priorities WHERE village_id = $1`, [villageId]);
    return {
      villageId,
      villageCode: v.code,
      verifiedGaps: verifiedCount,
      dataGaps: dataCount,
      score: vs.score,
      band: vs.band,
      rank: rankRes.rows[0]?.rank ?? null,
    };
  });
}

export async function recomputeAllVillages(): Promise<RecomputeSummary[]> {
  const rows = await query<{ id: number }>(`SELECT id FROM villages ORDER BY id`);
  const out: RecomputeSummary[] = [];
  for (const r of rows) out.push(await recomputeVillage(r.id));
  return out;
}
