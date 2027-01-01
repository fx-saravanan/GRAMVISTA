import type { SessionUser } from '@/lib/auth/session';
import { allowedDistrictIds, defaultDistrictId, isDistrictAllowed, type GeoFilter } from '@/lib/auth/scope';

// Parse and validate the geographic context carried in the URL
// (gdistrict, gblock, gpanchayat, gvillage, ghab). Server pages and APIs use
// this so that switching district genuinely changes the database queries.

export type GeoSearchParams = {
  gdistrict?: string;
  gblock?: string;
  gpanchayat?: string;
  gvillage?: string;
  ghab?: string;
};

function id(v: string | undefined): number | null {
  return v && /^\d+$/.test(v) ? Number(v) : null;
}

export function parseGeoParams(sp: GeoSearchParams | undefined): GeoFilter {
  return {
    districtId: id(sp?.gdistrict),
    blockId: id(sp?.gblock),
    panchayatId: id(sp?.gpanchayat),
    villageId: id(sp?.gvillage),
    habitationId: id(sp?.ghab),
  };
}

export function hasGeoFilter(geo: GeoFilter | null | undefined): boolean {
  return !!geo && (geo.districtId != null || geo.blockId != null || geo.panchayatId != null || geo.villageId != null || geo.habitationId != null);
}

/**
 * Resolve the effective geographic context for a request.
 * - Super Administrator: the requested district, or Kanniyakumari when none is given.
 * - Other roles: the requested district only when it is inside their jurisdiction.
 *   A district outside the jurisdiction is ignored (it can never widen access).
 * - Child ids (block, panchayat, village, habitation) are applied as extra
 *   restrictions on top of jurisdiction, so a foreign id returns no rows.
 */
export async function resolveGeoFilter(user: SessionUser, sp: GeoSearchParams | undefined): Promise<GeoFilter> {
  const parsed = parseGeoParams(sp);
  let districtId: number | null = parsed.districtId ?? null;
  if (districtId != null) {
    if (!(await isDistrictAllowed(user, districtId))) districtId = null;
  } else if (user.role === 'super_admin') {
    districtId = await defaultDistrictId();
  }
  return {
    districtId,
    blockId: parsed.blockId,
    panchayatId: parsed.panchayatId,
    villageId: parsed.villageId,
    habitationId: parsed.habitationId,
  };
}

/** True when a district id is inside the user's jurisdiction. */
export async function canUseDistrict(user: SessionUser, districtId: number): Promise<boolean> {
  return isDistrictAllowed(user, districtId);
}

export { isDistrictAllowed as canAccessDistrict };

/** Effective district for reports and budget scenarios, with jurisdiction check. */
export async function geoDistrictId(user: SessionUser, sp: GeoSearchParams | undefined): Promise<number | null> {
  const geo = await resolveGeoFilter(user, sp);
  return geo.districtId ?? null;
}

export { allowedDistrictIds };
