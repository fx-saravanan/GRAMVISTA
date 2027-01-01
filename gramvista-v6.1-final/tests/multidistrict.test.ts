import { beforeEach, describe, expect, it, vi } from 'vitest';

// In-memory stand-in for the PGlite query layer. It answers only the few
// jurisdiction queries used by the geographic-scope tests. Must be hoisted
// above the imports so the mocked module is in place first.
const { VAULT } = vi.hoisted(() => ({
  VAULT: {
    defaultDistrict: 1 as number | null,
    districtOfBlock: 1 as number | null,
    districtOfPanchayat: 1 as number | null,
    userDistricts: [1, 2] as number[],
  },
}));

vi.mock('@/lib/db/client', () => {
  const query = async (sql: string, params: unknown[] = []) => {
    if (/SELECT district_id FROM user_districts WHERE user_id/.test(sql)) return VAULT.userDistricts.map((district_id) => ({ district_id }));
    if (/SELECT district_id FROM blocks WHERE id/.test(sql)) return VAULT.districtOfBlock == null ? [] : [{ district_id: VAULT.districtOfBlock }];
    if (/SELECT b\.district_id FROM panchayats/.test(sql)) return VAULT.districtOfPanchayat == null ? [] : [{ district_id: VAULT.districtOfPanchayat }];
    if (/SELECT id FROM districts WHERE code = \$1/.test(sql)) return params[0] === 'KKD' && VAULT.defaultDistrict != null ? [{ id: VAULT.defaultDistrict }] : [];
    if (/SELECT id FROM districts ORDER BY id LIMIT 1/.test(sql)) return VAULT.defaultDistrict != null ? [{ id: VAULT.defaultDistrict }] : [];
    throw new Error(`Unexpected query in fake db: ${sql}`);
  };
  return {
    query,
    one: async (sql: string, params: unknown[] = []) => (await query(sql, params))[0] ?? null,
    withTransaction: async (fn: (q: unknown) => Promise<unknown>) => fn({}),
    inList: () => '(NULL)',
    isUniqueViolation: () => false,
  };
});

import { TN_DISTRICTS, COVERAGE_STATUS_LABEL, DEFAULT_DISTRICT_CODE, coverageComparable, coverageStatus } from '@/lib/geo-master';
import { parseGeoParams, hasGeoFilter, resolveGeoFilter } from '@/lib/geo-scope';
import { allowedDistrictIds, defaultDistrictId } from '@/lib/auth/scope';
import { googleMapsDirectionsUrl, googleMapsEmbedUrl, googleMapsViewUrl, hasValidCoords } from '@/lib/geo';
import { can } from '@/lib/auth/permissions';
import type { SessionUser } from '@/lib/auth/session';

function makeUser(over: Partial<SessionUser>): SessionUser {
  return {
    id: 10,
    name: 'Test Officer',
    email: 'test@gramvista.demo',
    role: 'district_officer',
    districtId: 1,
    blockId: null,
    panchayatId: null,
    designation: null,
    districtName: 'Kanniyakumari',
    blockName: null,
    panchayatName: null,
    ...over,
  };
}

beforeEach(() => {
  VAULT.defaultDistrict = 1;
  VAULT.districtOfBlock = 1;
  VAULT.districtOfPanchayat = 1;
  VAULT.userDistricts = [1, 2];
});

describe('Tamil Nadu district registry', () => {
  it('lists all 38 districts of Tamil Nadu with unique codes and coordinates', () => {
    expect(TN_DISTRICTS).toHaveLength(38);
    const codes = new Set(TN_DISTRICTS.map((d) => d.code));
    expect(codes.size).toBe(38);
    for (const d of TN_DISTRICTS) {
      expect(d.name.length).toBeGreaterThan(2);
      expect(hasValidCoords(d.lat, d.lng)).toBe(true);
      // Tamil Nadu lies roughly between 8°N–13.6°N and 76°E–80.4°E.
      expect(d.lat).toBeGreaterThan(7.9);
      expect(d.lat).toBeLessThan(13.7);
      expect(d.lng).toBeGreaterThan(76);
      expect(d.lng).toBeLessThan(80.5);
    }
    expect(codes.has(DEFAULT_DISTRICT_CODE)).toBe(true);
    expect(TN_DISTRICTS.find((d) => d.code === 'KKD')?.name).toBe('Kanniyakumari');
    expect(TN_DISTRICTS.find((d) => d.code === 'TNL')?.name).toBe('Tirunelveli');
  });
});

describe('district coverage status', () => {
  it('never reports synthetic demonstration data as available', () => {
    expect(coverageStatus({ villages: 16, blocks: 9, panchayats: 13, isSynthetic: true, hasImportedRows: false })).toBe('demo_only');
    expect(coverageStatus({ villages: 16, blocks: 9, panchayats: 13, isSynthetic: false, hasImportedRows: true })).toBe('available');
    expect(coverageStatus({ villages: 16, blocks: 9, panchayats: 13, isSynthetic: true, hasImportedRows: true })).toBe('available');
  });

  it('marks hierarchy-only districts as partial and empty districts as awaiting import', () => {
    expect(coverageStatus({ villages: 0, blocks: 2, panchayats: 2, isSynthetic: true, hasImportedRows: false })).toBe('partial');
    expect(coverageStatus({ villages: 0, blocks: 0, panchayats: 0, isSynthetic: true, hasImportedRows: false })).toBe('awaiting_import');
    expect(COVERAGE_STATUS_LABEL.awaiting_import).toBe('Awaiting import');
  });

  it('only allows comparison between districts with the same sufficient coverage', () => {
    expect(coverageComparable('available', 'available')).toBe(true);
    expect(coverageComparable('available', 'partial')).toBe(false);
    expect(coverageComparable('available', 'awaiting_import')).toBe(false);
    expect(coverageComparable('partial', 'partial')).toBe(false);
    expect(coverageComparable('awaiting_import', 'awaiting_import')).toBe(false);
  });
});

describe('geographic URL context', () => {
  it('parses numeric context parameters and ignores invalid values', () => {
    const geo = parseGeoParams({ gdistrict: '4', gblock: '7', gpanchayat: 'abc', gvillage: undefined, ghab: '-2' });
    expect(geo).toEqual({ districtId: 4, blockId: 7, panchayatId: null, villageId: null, habitationId: null });
    expect(hasGeoFilter(geo)).toBe(true);
    expect(hasGeoFilter(parseGeoParams({}))).toBe(false);
    expect(hasGeoFilter(null)).toBe(false);
  });

  it('enforces district jurisdiction when resolving the context', async () => {
    const officer = makeUser({ role: 'district_officer', districtId: 1 });
    // Districts 1 and 2 are assigned to this officer through user_districts.
    expect(((await allowedDistrictIds(officer)) ?? []).sort()).toEqual([1, 2]);
    expect((await resolveGeoFilter(officer, { gdistrict: '2' })).districtId).toBe(2);
    // A district outside the jurisdiction is ignored, never granted.
    expect((await resolveGeoFilter(officer, { gdistrict: '9' })).districtId).toBeNull();
    // Super administrators can open any district and default to Kanniyakumari.
    const admin = makeUser({ role: 'super_admin', districtId: null });
    expect((await resolveGeoFilter(admin, { gdistrict: '9' })).districtId).toBe(9);
    expect((await resolveGeoFilter(admin, {})).districtId).toBe(1);
    expect(await defaultDistrictId()).toBe(1);
    // Block officers are limited to their block's district.
    const bdo = makeUser({ role: 'block_officer', districtId: 1, blockId: 3 });
    expect(await allowedDistrictIds(bdo)).toEqual([1]);
    expect((await resolveGeoFilter(bdo, { gdistrict: '2' })).districtId).toBeNull();
    // Panchayat officers are limited to their panchayat's district.
    VAULT.districtOfPanchayat = 2;
    const po = makeUser({ role: 'panchayat_officer', districtId: 2, panchayatId: 5 });
    expect(await allowedDistrictIds(po)).toEqual([2]);
    expect((await resolveGeoFilter(po, { gdistrict: '1' })).districtId).toBeNull();
  });
});

describe('Google Maps links', () => {
  it('builds view and directions links for valid WGS84 coordinates', () => {
    expect(googleMapsViewUrl(8.15, 77.48)).toBe('https://www.google.com/maps/search/?api=1&query=8.150000,77.480000');
    expect(googleMapsDirectionsUrl(8.15, 77.48)).toBe('https://www.google.com/maps/dir/?api=1&destination=8.150000,77.480000&travelmode=driving');
  });

  it('does not generate a misleading link for missing or invalid coordinates', () => {
    expect(googleMapsViewUrl(null, 77.48)).toBeNull();
    expect(googleMapsViewUrl(8.15, undefined)).toBeNull();
    expect(googleMapsDirectionsUrl(NaN, 77.48)).toBeNull();
    expect(googleMapsDirectionsUrl(91, 77.48)).toBeNull();
    expect(googleMapsViewUrl(8.15, 181)).toBeNull();
    expect(hasValidCoords('8.15', '77.48')).toBe(true);
    expect(hasValidCoords('', '')).toBe(false);
  });

  it('keeps embedded Google Maps inactive without a configured key', () => {
    expect(googleMapsEmbedUrl(8.15, 77.48, undefined)).toBeNull();
    expect(googleMapsEmbedUrl(8.15, 77.48, 'test-key')).toContain('key=test-key');
  });
});

describe('geographic data management permissions', () => {
  it('lets only Super Administrators and District Officers import master data', () => {
    expect(can('super_admin', 'data.manage')).toBe(true);
    expect(can('district_officer', 'data.manage')).toBe(true);
    expect(can('block_officer', 'data.manage')).toBe(false);
    expect(can('panchayat_officer', 'data.manage')).toBe(false);
  });
});
