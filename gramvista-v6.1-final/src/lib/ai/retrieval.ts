import { query } from '@/lib/db/client';
import { ROLE_LABELS, FACTOR_KEYS, FACTOR_META, GAP_TYPE_LABELS, PROPOSAL_STATUS_LABELS, DECISION_LABELS, SYNTHETIC_DATA_NOTICE, type PriorityBand } from '@/lib/constants';
import type { GeoFilter } from '@/lib/auth/scope';
import type { SessionUser } from '@/lib/auth/session';
import { getDistrictCoverage } from '@/lib/queries/districts';
import { listVillages, getVillageBundle } from '@/lib/queries/villages';
import { listProposals } from '@/lib/queries/proposals';
import { listScenarios } from '@/lib/services/budget';
import { formatInr, formatInt, formatScore, formatPct, num } from '@/lib/format';

// ===========================================================================
// Permission-aware, database-grounded retrieval for the planning assistant.
// The assistant only sees villages inside the user's jurisdiction and only
// facts that exist in the database. This file never calls an AI model.
// ===========================================================================

export interface EvidenceRef {
  type: 'village' | 'proposal' | 'scenario' | 'priority';
  id: number;
  code?: string;
  label: string;
  href: string;
}

export interface RetrievalResult {
  contextText: string;
  evidence: EvidenceRef[];
  meta: { villageIds: number[]; categories: string[]; intents: string[]; villageCount: number; scopeLabel: string };
}

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  drinking_water: ['water', 'drink', 'hand pump', 'handpump', 'borewell', 'bore well', 'tap'],
  roads: ['road', 'approach', 'culvert', 'connectivity road'],
  drainage: ['drain', 'waterlog', 'sewer'],
  streetlights: ['street light', 'streetlight', 'street-light', 'lighting', 'solar light', 'lights'],
  sanitation: ['toilet', 'sanitation', 'open defecation', 'latrine'],
  waste_management: ['waste', 'garbage', 'compost', 'dump'],
  education: ['school', 'education', 'classroom', 'anganwadi', 'student'],
  healthcare: ['health', 'hospital', 'clinic', 'medicine', 'doctor', 'phc', 'sub-health', 'sub health'],
  public_transport: ['transport', 'bus', 'jeep', 'mobility'],
  community_infrastructure: ['community', 'panchayat bhawan', 'panchayat building', 'community hall', 'cremation'],
  electricity: ['electric', 'power', 'transformer', 'outage', 'connection'],
  irrigation: ['irrigation', 'pond', 'check dam', 'canal', 'harvesting'],
};

function truncate(s: string, n: number): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length <= n ? t : `${t.slice(0, n - 1)}…`;
}

export async function retrieveContext(user: SessionUser, question: string, geo?: GeoFilter): Promise<RetrievalResult> {
  const q = question.toLowerCase();
  const district = geo?.districtId != null ? await getDistrictCoverage(user, geo.districtId) : null;
  const scopeLabel = district
    ? `${district.name} District, Tamil Nadu (${district.code}) — data coverage: ${district.dataStatus.replace(/_/g, ' ')}${district.isSynthetic ? '; synthetic demonstration records' : ''}`
    : user.role === 'super_admin'
      ? 'All districts in Tamil Nadu (demonstration records only where data exists)'
      : `${ROLE_LABELS[user.role]} jurisdiction (${user.blockName ?? user.panchayatName ?? user.districtName ?? 'assigned area'})`;

  const villages = await listVillages(user, geo);
  const evidence: EvidenceRef[] = [];
  const seenEvidence = new Set<string>();
  const addEvidence = (e: EvidenceRef) => {
    const k = `${e.type}:${e.id}`;
    if (!seenEvidence.has(k)) {
      seenEvidence.add(k);
      evidence.push(e);
    }
  };

  if (villages.length === 0) {
    return {
      contextText: district
        ? `Geographic master data is not yet available for ${district.name} District, or the selected block, panchayat, village or habitation has no village records. Do not estimate or invent village data. Tell the officer that this district needs geographic master data imported before analysis is possible.`
        : 'No villages are assigned to this user. No data is available.',
      evidence: [],
      meta: { villageIds: [], categories: [], intents: [], villageCount: 0, scopeLabel },
    };
  }

  // --- intent + entity detection ------------------------------------------
  const intents: string[] = [];
  if (/budget|fund|scenario|envelope|allocat|financial|money|afford/.test(q)) intents.push('budget');
  if (/approv|reject|revision|decision|pending|review|officer/.test(q)) intents.push('approval');
  if (/priorit|rank|top|highest|urgent|most critical|worst|underserved/.test(q)) intents.push('priority');
  if (/recommend|proposal|propose|intervention|development work|what work|what should/.test(q)) intents.push('proposal');
  if (/gap|deficien|missing|shortage|lack|unavailab|data gap|unverified/.test(q)) intents.push('gap');

  const mentioned = villages.filter((v) => {
    const name = v.name.toLowerCase();
    if (q.includes(name)) return true;
    if (q.includes(v.code.toLowerCase())) return true;
    const suffix = v.code.split('-').pop()!.toLowerCase(); // e.g. v01
    if (new RegExp(`\\b${suffix}\\b`).test(q)) return true;
    return false;
  });
  if (/kottaram/.test(q) && !mentioned.some((v) => v.name === 'Kottaram')) {
    const a = villages.find((v) => v.name === 'Kottaram');
    if (a) mentioned.push(a);
  }
  const targets = mentioned.slice(0, 2);

  const categoryRows = await query<{ code: string; name: string }>(`SELECT code, name FROM infrastructure_categories ORDER BY sort_order`);
  const matchedCategories = categoryRows.filter((c) => {
    if (q.includes(c.name.toLowerCase())) return true;
    const kws = CATEGORY_KEYWORDS[c.code] ?? [];
    return kws.some((k) => q.includes(k));
  });
  const categoryCodes = matchedCategories.map((c) => c.code);

  const L: string[] = [];
  L.push(`# GRAMVISTA data context (retrieved ${new Date().toISOString().slice(0, 10)})`);
  L.push('');
  L.push(`User: ${user.name} (${ROLE_LABELS[user.role]}). Jurisdiction: ${scopeLabel}.`);
  L.push(SYNTHETIC_DATA_NOTICE);
  L.push('');

  // --- overview ------------------------------------------------------------
  const totalPop = villages.reduce((s, v) => s + v.population, 0);
  const verified = villages.reduce((s, v) => s + v.verifiedGaps, 0);
  const dataGaps = villages.reduce((s, v) => s + v.dataGaps, 0);
  const scored = villages.filter((v) => v.band);
  const avg = scored.length ? scored.reduce((s, v) => s + (v.score ?? 0), 0) / scored.length : 0;
  const bands = { critical: 0, high: 0, moderate: 0, low: 0 } as Record<string, number>;
  for (const v of scored) bands[v.band as string] += 1;

  L.push('## Overview of the jurisdiction');
  L.push(`Villages: ${villages.length} | Population: ${formatInt(totalPop)} | Verified infrastructure gaps: ${verified} | Unverified categories (data gaps): ${dataGaps} | Average village priority score: ${avg.toFixed(1)}`);
  L.push(`Villages by priority band: Critical ${bands.critical}, High ${bands.high}, Moderate ${bands.moderate}, Low ${bands.low}.`);
  L.push('');

  // --- ranking -------------------------------------------------------------
  const topN = intents.includes('priority') ? 10 : 8;
  L.push(`## Village priority ranking (top ${Math.min(topN, villages.length)} of ${villages.length}, score 0-100, deterministic engine)`);
  villages.slice(0, topN).forEach((v, i) => {
    L.push(`${i + 1}. ${v.name} (${v.code}) — ${v.block} Block — score ${formatScore(v.score)} (${v.band ?? 'not scored'}) — verified gaps ${v.verifiedGaps}, unverified ${v.dataGaps} — population ${formatInt(v.population)} — literacy ${formatPct(v.literacy)}`);
    if (i < 3) addEvidence({ type: 'village', id: v.id, code: v.code, label: `${v.name} — score ${formatScore(v.score)} (${v.band})`, href: `/villages/${v.id}` });
  });
  if (villages.length > topN) {
    const rest = villages.slice(topN);
    L.push(`Remaining ${rest.length} villages (lower priority): ${rest.map((v) => `${v.name} ${formatScore(v.score)}`).join(', ')}.`);
  }
  L.push('');

  // --- target village briefs ----------------------------------------------
  for (const t of targets) {
    const b = await getVillageBundle(t.id);
    if (!b) continue;
    addEvidence({ type: 'village', id: b.village.id, code: b.village.code, label: `${b.village.name} (${b.village.code})`, href: `/villages/${b.village.id}` });
    L.push(`## Village brief: ${b.village.name} (${b.village.code})`);
    L.push(`Location: ${b.village.panchayat} Panchayat, ${b.village.block} Block, ${b.village.district}, ${b.village.districtCode ? '' : ''}coordinates ${b.village.lat.toFixed(4)}, ${b.village.lng.toFixed(4)} (synthetic demonstration coordinates, not survey-grade).`);
    L.push(`Demographics: population ${formatInt(b.village.population)}; households ${formatInt(b.village.households)}; SC/ST population ${formatPct(b.village.population > 0 ? (b.village.scSt / b.village.population) * 100 : 0)}; literacy ${formatPct(b.village.literacy)}${b.village.femaleLiteracy !== null ? ` (female ${formatPct(b.village.femaleLiteracy)})` : ''}; main occupation: ${b.village.occupation ?? 'not recorded'}; nearest town ${b.village.nearestTownKm ?? '—'} km.`);
    if (b.priority) {
      const p = b.priority;
      L.push(`Priority: score ${formatScore(p.score)}/100 — band ${p.band} — district rank ${p.rank ?? '—'} — verified gaps ${p.verifiedGaps} — unverified categories ${p.dataGaps} — computed ${p.computedAt ? String(p.computedAt).slice(0, 10) : ''} with weights v${p.configVersion ?? '—'}.`);
      if (p.factorScores) {
        L.push(
          'Factor breakdown: ' +
            FACTOR_KEYS.map((k) => `${FACTOR_META[k].short} raw ${p.factorScores![k].raw.toFixed(1)} x ${p.factorScores![k].weight}% = ${p.factorScores![k].contribution.toFixed(1)} pts`).join('; ') +
            '.',
        );
      }
      addEvidence({ type: 'priority', id: b.village.id, code: b.village.code, label: `Priority breakdown — ${b.village.name}`, href: `/priority?village=${b.village.id}` });
    } else {
      L.push('Priority: not computed yet (no assessment).');
    }
    if (b.assessment) {
      L.push(`Latest assessment: round ${b.assessment.round}, status ${b.assessment.status}, assessed by ${b.assessment.assessedByName ?? 'unknown'} on ${b.assessment.assessedAt ? String(b.assessment.assessedAt).slice(0, 10) : '—'}.`);
    }
    const verifiedGaps = b.gaps.filter((g) => !g.isDataGap);
    const unverified = b.gaps.filter((g) => g.isDataGap);
    L.push(`Verified infrastructure gaps (${verifiedGaps.length}):`);
    for (const g of verifiedGaps.slice(0, 14)) {
      L.push(
        `- ${g.categoryName}: ${GAP_TYPE_LABELS[g.gapType as keyof typeof GAP_TYPE_LABELS] ?? g.gapType}, severity ${g.severity}/5, gap priority ${formatScore(g.priorityScore)} (${g.priorityBand ?? '—'}), affects ${formatInt(g.populationAffected)} people / ${formatInt(g.householdsAffected)} households, coverage ${g.coveragePct === null ? 'not recorded' : `${g.coveragePct}%`}. Evidence: "${truncate(g.evidence, 230)}"`,
      );
    }
    if (verifiedGaps.length === 0) L.push('- none');
    L.push(`Unverified categories — data gaps, NOT verified deficiencies (${unverified.length}): ${unverified.length ? unverified.map((g) => g.categoryName).join(', ') : 'none'}. A field survey is required before proposing works for these.`);
    if (b.proposals.length) {
      L.push(`Development proposals for ${b.village.name} (${b.proposals.length}):`);
      for (const p of b.proposals.slice(0, 12)) {
        L.push(`- [${p.code}] ${p.title} — priority ${formatScore(p.priorityScore)} (${p.priorityBand}) — estimated cost ${formatInr(p.estimatedCostInr)} — beneficiaries ${formatInt(p.expectedBeneficiaries)} — status: ${PROPOSAL_STATUS_LABELS[p.status] ?? p.status}.${p.gapType ? ` Gap type: ${GAP_TYPE_LABELS[p.gapType as keyof typeof GAP_TYPE_LABELS] ?? p.gapType}.` : ''}`);
        addEvidence({ type: 'proposal', id: p.id, code: p.code, label: `${p.code} — ${truncate(p.title, 48)}`, href: `/recommendations?focus=${p.id}` });
      }
    } else {
      L.push('Development proposals: none generated yet. Use "Generate recommendations" on the village page.');
    }
    const decisions = b.approvals.slice(0, 5);
    if (decisions.length) {
      L.push(`Officer decisions on ${b.village.name} proposals:`);
      for (const d of decisions) {
        L.push(`- ${String(d.decidedAt).slice(0, 10)} — ${d.officerName} (${ROLE_LABELS[d.officerRole as keyof typeof ROLE_LABELS] ?? d.officerRole}) ${DECISION_LABELS[d.decision] ?? d.decision} ${d.proposalCode}${d.comment ? ` — comment: "${truncate(d.comment, 160)}"` : ''}`);
      }
    }
    L.push('');
  }

  // --- category focus ------------------------------------------------------
  if (categoryCodes.length > 0) {
    const params: unknown[] = [];
    const ids = villages.map((v) => v.id);
    let scope = 'FALSE';
    if (ids.length > 0) {
      params.push(ids);
      scope = `g.village_id = ANY($1::int[])`;
    }
    const codes = categoryCodes;
    const ph = codes.map((c) => {
      params.push(c);
      return `$${params.length}`;
    });
    const rows = await query<Record<string, unknown>>(
      `SELECT g.id, g.village_id, v.name AS village_name, v.code AS village_code, c.code AS category_code, c.name AS category_name,
              g.gap_type, g.is_data_gap, g.severity, g.priority_score, g.priority_band, g.population_affected, g.coverage_pct, g.factor_scores, g.evidence
         FROM infrastructure_gaps g JOIN villages v ON v.id = g.village_id JOIN infrastructure_categories c ON c.id = g.category_id
        WHERE ${scope} AND c.code IN (${ph.join(',')}) AND g.status = 'open'
        ORDER BY g.is_data_gap ASC, g.priority_score DESC NULLS LAST`,
      params,
    );
    L.push(`## Category focus: ${matchedCategories.map((c) => c.name).join(', ')}`);
    for (const code of codes) {
      const cat = matchedCategories.find((c) => c.code === code)!;
      const catGaps = rows.filter((r) => r.category_code === code && !r.is_data_gap);
      const catData = rows.filter((r) => r.category_code === code && r.is_data_gap);
      const affected = catGaps.reduce((s, r) => s + num(r.population_affected), 0);
      L.push(`${cat.name}: ${catGaps.length} verified gaps across the jurisdiction affecting ${formatInt(affected)} people; ${catData.length} unverified categories (data gaps).`);
      for (const r of catGaps.slice(0, 8)) {
        L.push(`- ${r.village_name} (${r.village_code}): ${GAP_TYPE_LABELS[r.gap_type as keyof typeof GAP_TYPE_LABELS] ?? r.gap_type}, severity ${r.severity}/5, gap priority ${formatScore(r.priority_score)} (${r.priority_band}), coverage ${r.coverage_pct === null ? 'not recorded' : `${r.coverage_pct}%`}, affects ${formatInt(r.population_affected)} people, gap record #${r.id}.`);
      }
      if (catData.length) L.push(`- Unverified (data gap): ${catData.map((r) => r.village_name).join(', ')} — survey required.`);
    }
    L.push('');
  }

  // --- proposals (when no village brief covers them) ------------------------
  if (targets.length === 0) {
    const proposals = await listProposals(user);
    const wantedStatus = intents.includes('approval');
    const statusCounts = new Map<string, number>();
    for (const p of proposals) statusCounts.set(p.status, (statusCounts.get(p.status) ?? 0) + 1);
    L.push(`## Development proposals (all villages in jurisdiction): ${proposals.length} total`);
    L.push('Status counts: ' + [...statusCounts.entries()].map(([s, c]) => `${PROPOSAL_STATUS_LABELS[s] ?? s} ${c}`).join(', ') + '.');
    const show = proposals.slice(0, wantedStatus ? 8 : 6);
    L.push('Highest-priority proposals:');
    for (const p of show) {
      L.push(`- [${p.code}] ${p.title} — ${p.villageName} — priority ${formatScore(p.priorityScore)} (${p.priorityBand}) — estimated cost ${formatInr(p.estimatedCostInr)} — beneficiaries ${formatInt(p.expectedBeneficiaries)} — status: ${PROPOSAL_STATUS_LABELS[p.status] ?? p.status}`);
      addEvidence({ type: 'proposal', id: p.id, code: p.code, label: `${p.code} — ${truncate(p.title, 48)}`, href: `/recommendations?focus=${p.id}` });
    }
    L.push('');
  }

  // --- budget scenarios ----------------------------------------------------
  const scenarios = await listScenarios(geo?.districtId ?? (user.role === 'super_admin' ? null : user.districtId));
  if (scenarios.length > 0) {
    L.push('## Budget scenarios (deterministic simulations, NOT funding decisions)');
    for (const s of scenarios.slice(0, 5)) {
      L.push(`- ${s.code} "${s.name}": envelope ${formatInr(s.total_budget_inr)}, allocated ${formatInr(s.allocated_inr)}, funded works ${s.funded_count}, deferred works ${s.deferred_count}, beneficiaries covered ${formatInt(s.beneficiaries)}. Allocation rule: priority score (high to low), then lower cost, then proposal id; full funding only.`);
      addEvidence({ type: 'scenario', id: num(s.id), code: s.code, label: `${s.code} — ${s.name}`, href: `/budget?scenario=${s.id}` });
    }
    L.push('');
  }

  // --- recent decisions ----------------------------------------------------
  if (intents.includes('approval')) {
    const params: unknown[] = [];
    const ids = villages.map((v) => v.id);
    {
      params.push(ids);
      const scope = `pr.village_id = ANY($1::int[])`;
      const rows = await query<Record<string, unknown>>(
        `SELECT ar.decision, ar.comment, ar.decided_at, u.name AS officer_name, u.role AS officer_role, pr.code, pr.title, v.name AS village_name
           FROM approval_records ar JOIN users u ON u.id = ar.officer_id JOIN development_proposals pr ON pr.id = ar.proposal_id
           JOIN villages v ON v.id = pr.village_id
          WHERE ${scope}
          ORDER BY ar.decided_at DESC, ar.id DESC LIMIT 10`,
        params,
      );
      L.push('## Recent officer decisions on proposals (newest first)');
      for (const r of rows) {
        L.push(`- ${String(r.decided_at).slice(0, 10)}: ${r.officer_name} (${ROLE_LABELS[r.officer_role as keyof typeof ROLE_LABELS] ?? r.officer_role}) ${DECISION_LABELS[String(r.decision)] ?? r.decision} — ${r.code} ${r.title} (${r.village_name})${r.comment ? ` — comment: "${truncate(String(r.comment), 180)}"` : ''}`);
      }
      L.push('');
    }
  }

  let contextText = L.join('\n');
  const MAX = 14000;
  if (contextText.length > MAX) contextText = contextText.slice(0, MAX) + '\n[context truncated]';

  return {
    contextText,
    evidence: evidence.slice(0, 14),
    meta: { villageIds: targets.map((t) => t.id), categories: categoryCodes, intents, villageCount: villages.length, scopeLabel },
  };
}
