import { GAP_TYPE_LABELS, type Availability, type GapType, type ServiceStatus } from '@/lib/constants';
import { clamp } from '@/lib/engines/vulnerability';

// ===========================================================================
// Infrastructure gap engine. Deterministic: same assessment items -> same gaps.
// Verified deficiencies and unavailable data are handled separately:
//   - availability = 'unavailable'  -> data gap (never a priority-scored deficiency)
//   - verified status 'adequate'    -> no gap, unless condition < 40 (poor maintenance)
// ===========================================================================

export interface GapItemInput {
  categoryId: number;
  categoryCode: string;
  categoryName: string;
  baseUrgency: number;
  availability: Availability;
  serviceStatus: ServiceStatus;
  severity: number;
  coveragePct: number | null;
  conditionScore: number | null;
  householdsAffected: number | null;
  populationAffected: number | null;
  evidenceNote: string | null;
}

export interface DetectedGap {
  categoryId: number;
  categoryCode: string;
  categoryName: string;
  baseUrgency: number;
  gapType: GapType;
  isDataGap: boolean;
  severity: number;
  coveragePct: number | null;
  conditionScore: number | null;
  householdsAffected: number;
  populationAffected: number;
  evidence: string;
}

export interface VillagePopulation {
  households: number;
  population: number;
}

const DEFAULT_SEVERITY: Record<GapType, number> = {
  missing: 4,
  insufficient: 3,
  damaged: 4,
  poor_maintenance: 2,
  unverified_data: 0,
};

/** Unserved share used when the assessor did not record affected households. */
export function unservedShare(gapType: GapType, coveragePct: number | null): number {
  if (coveragePct !== null && coveragePct !== undefined) return clamp(100 - coveragePct, 0, 100) / 100;
  if (gapType === 'damaged' || gapType === 'poor_maintenance') return 0.6;
  return 1;
}

function categoryGapType(status: ServiceStatus, conditionScore: number | null): GapType | null {
  if (status === 'deficient') return 'missing';
  if (status === 'insufficient') return 'insufficient';
  if (status === 'damaged') return 'damaged';
  if (status === 'adequate') {
    // Verified adequate service, but the asset itself is in a poor state.
    if (conditionScore !== null && conditionScore !== undefined && conditionScore < 40) return 'poor_maintenance';
    return null;
  }
  return null;
}

export function detectGaps(village: VillagePopulation, items: GapItemInput[]): DetectedGap[] {
  const pop = Math.max(0, Math.round(village.population));
  const hh = Math.max(0, Math.round(village.households));
  const out: DetectedGap[] = [];

  for (const item of items) {
    const base = {
      categoryId: item.categoryId,
      categoryCode: item.categoryCode,
      categoryName: item.categoryName,
      baseUrgency: item.baseUrgency,
      coveragePct: item.coveragePct ?? null,
      conditionScore: item.conditionScore ?? null,
    };

    // 1. Unavailable information -> data gap, not a verified deficiency.
    const unavailable = item.availability === 'unavailable';
    const unknownStatus = !unavailable && (item.serviceStatus === 'unknown' || !categoryGapType(item.serviceStatus, item.conditionScore));

    if (unavailable || (unknownStatus && item.serviceStatus === 'unknown')) {
      const evidence =
        item.evidenceNote && item.evidenceNote.trim().length > 0
          ? item.evidenceNote.trim()
          : `No verified information recorded for ${item.categoryName}. Field survey required before any works can be proposed.`;
      out.push({
        ...base,
        gapType: 'unverified_data',
        isDataGap: true,
        severity: 0,
        householdsAffected: 0,
        populationAffected: 0,
        evidence,
      });
      continue;
    }

    const gapType = categoryGapType(item.serviceStatus, item.conditionScore);
    if (!gapType) continue; // adequate and in reasonable condition -> no gap

    const severity = clamp(Math.round(item.severity > 0 ? item.severity : DEFAULT_SEVERITY[gapType]), 1, 5);
    const share = unservedShare(gapType, item.coveragePct ?? null);
    const popAffected =
      item.populationAffected !== null && item.populationAffected !== undefined
        ? clamp(Math.round(item.populationAffected), 0, pop)
        : Math.round(pop * share);
    const hhAffected =
      item.householdsAffected !== null && item.householdsAffected !== undefined
        ? clamp(Math.round(item.householdsAffected), 0, hh)
        : Math.round(hh * share);

    const evidence =
      item.evidenceNote && item.evidenceNote.trim().length > 0
        ? item.evidenceNote.trim()
        : `${item.categoryName}: ${GAP_TYPE_LABELS[gapType].toLowerCase()}, severity ${severity}/5` +
          (item.coveragePct !== null && item.coveragePct !== undefined ? `, coverage ${item.coveragePct}%` : '') +
          (item.conditionScore !== null && item.conditionScore !== undefined ? `, condition score ${item.conditionScore}/100` : '') +
          '.';

    out.push({
      ...base,
      gapType,
      isDataGap: false,
      severity,
      householdsAffected: hhAffected,
      populationAffected: popAffected,
      evidence,
    });
  }

  return out;
}
