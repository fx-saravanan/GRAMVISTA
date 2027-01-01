import { query } from '@/lib/db/client';
import { geoVillagePredicate, type GeoFilter } from '@/lib/auth/scope';
import type { SessionUser } from '@/lib/auth/session';
import { listVillages } from '@/lib/queries/villages';
import { listCategories } from '@/lib/queries/villages';
import { num } from '@/lib/format';
import type { PriorityBand } from '@/lib/constants';

export interface GisGap {
  id: number;
  villageId: number;
  villageName: string;
  categoryCode: string;
  categoryName: string;
  gapType: string;
  isDataGap: boolean;
  severity: number;
  priorityScore: number | null;
  priorityBand: PriorityBand | null;
  lat: number;
  lng: number;
  evidence: string;
}

export interface GisAsset {
  id: number;
  villageId: number;
  villageName: string;
  categoryCode: string;
  categoryName: string;
  name: string;
  assetType: string;
  status: string;
  conditionScore: number;
  lat: number;
  lng: number;
}

export interface GisHabitation {
  id: number;
  villageId: number;
  villageName: string;
  name: string;
  lat: number;
  lng: number;
  households: number;
  population: number;
}

export interface GisData {
  villages: Awaited<ReturnType<typeof listVillages>>;
  habitations: GisHabitation[];
  assets: GisAsset[];
  gaps: GisGap[];
}

/** Spread gap markers on a small ring around the village so each category stays visible. */
function ringOffset(villageId: number, categoryOrder: number, total: number, radius = 0.012) {
  const angle = (categoryOrder / Math.max(1, total)) * Math.PI * 2 + (villageId % 5) * 0.3;
  return { dLat: Math.sin(angle) * radius, dLng: Math.cos(angle) * radius };
}

export async function getGisData(user: SessionUser, geo?: GeoFilter): Promise<GisData> {
  const villages = await listVillages(user, geo);
  if (villages.length === 0) return { villages, habitations: [], assets: [], gaps: [] };
  const categories = await listCategories();
  const orderByCode = new Map(categories.map((c) => [c.code, c.sortOrder]));

  const hParams: unknown[] = [];
  const hScope = await geoVillagePredicate(user, geo, 'v.id', hParams);
  const hRows = await query<Record<string, unknown>>(
    `SELECT h.id, h.village_id, v.name AS village_name, h.name, h.lat, h.lng, h.households, h.population
       FROM habitations h JOIN villages v ON v.id = h.village_id WHERE ${hScope} ORDER BY h.id`,
    hParams,
  );
  const habitations: GisHabitation[] = hRows.map((r) => ({
    id: num(r.id),
    villageId: num(r.village_id),
    villageName: String(r.village_name),
    name: String(r.name),
    lat: num(r.lat),
    lng: num(r.lng),
    households: num(r.households),
    population: num(r.population),
  }));

  const aParams: unknown[] = [];
  const aScope = await geoVillagePredicate(user, geo, 'v.id', aParams);
  const aRows = await query<Record<string, unknown>>(
    `SELECT ia.id, ia.village_id, v.name AS village_name, c.code AS category_code, c.name AS category_name,
            ia.name, ia.asset_type, ia.status, ia.condition_score, ia.lat, ia.lng
       FROM infrastructure_assets ia JOIN villages v ON v.id = ia.village_id JOIN infrastructure_categories c ON c.id = ia.category_id
      WHERE ${aScope} AND ia.lat IS NOT NULL AND ia.lng IS NOT NULL ORDER BY ia.id`,
    aParams,
  );
  const assets: GisAsset[] = aRows.map((r) => ({
    id: num(r.id),
    villageId: num(r.village_id),
    villageName: String(r.village_name),
    categoryCode: String(r.category_code),
    categoryName: String(r.category_name),
    name: String(r.name),
    assetType: String(r.asset_type),
    status: String(r.status),
    conditionScore: num(r.condition_score),
    lat: num(r.lat),
    lng: num(r.lng),
  }));

  const gParams: unknown[] = [];
  const gScope = await geoVillagePredicate(user, geo, 'v.id', gParams);
  const gRows = await query<Record<string, unknown>>(
    `SELECT g.id, g.village_id, v.name AS village_name, v.lat AS vlat, v.lng AS vlng, c.code AS category_code, c.name AS category_name,
            g.gap_type, g.is_data_gap, g.severity, g.priority_score, g.priority_band, g.evidence
       FROM infrastructure_gaps g JOIN villages v ON v.id = g.village_id JOIN infrastructure_categories c ON c.id = g.category_id
      WHERE ${gScope} AND g.status = 'open' ORDER BY g.id`,
    gParams,
  );
  const villageGapCounts = new Map<number, number>();
  for (const r of gRows) {
    const vid = num(r.village_id);
    villageGapCounts.set(vid, (villageGapCounts.get(vid) ?? 0) + 1);
  }
  const gaps: GisGap[] = gRows.map((r) => {
    const vid = num(r.village_id);
    const order = orderByCode.get(String(r.category_code)) ?? 0;
    const off = ringOffset(vid, order, villageGapCounts.get(vid) ?? 1);
    return {
      id: num(r.id),
      villageId: vid,
      villageName: String(r.village_name),
      categoryCode: String(r.category_code),
      categoryName: String(r.category_name),
      gapType: String(r.gap_type),
      isDataGap: Boolean(r.is_data_gap),
      severity: num(r.severity),
      priorityScore: r.priority_score === null ? null : num(r.priority_score),
      priorityBand: (r.priority_band as PriorityBand | null) ?? null,
      lat: num(r.vlat) + off.dLat,
      lng: num(r.vlng) + off.dLng,
      evidence: String(r.evidence),
    };
  });

  return { villages, habitations, assets, gaps };
}
