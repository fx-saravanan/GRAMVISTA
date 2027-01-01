import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';

// ===========================================================================
// LGD Tamil Nadu reference snapshot loader.
// Source: Local Government Directory (LGD) snapshot dated 08 December 2026 via
// third-party mirror github.com/ramSeraph/opendata (release lgd-latest).
// Marked unverified until cross-checked against lgdirectory.gov.in.
// ===========================================================================

export type LgdTree = Record<string, Record<string, Record<string, Record<string, string>>>>;

export interface LgdDistrictStats {
  lgdName: string;
  blocks: number;
  panchayats: number;
  revenueVillages: number;
  uniqueRevenueVillageCodes: number;
}

const NAME_ALIAS: Record<string, string> = {
  Nilgiris: 'The Nilgiris',
  Thoothukudi: 'Thoothukkudi',
  Tiruvallur: 'Thiruvallur',
};

let treeCache: LgdTree | null = null;
let statsCache: Record<string, LgdDistrictStats> | null = null;

export function loadLgdTree(): LgdTree {
  if (treeCache) return treeCache;
  try {
    const gz = readFileSync(join(process.cwd(), 'data/reference/lgd-tn.json.gz'));
    treeCache = JSON.parse(gunzipSync(gz).toString('utf8')) as LgdTree;
  } catch {
    treeCache = {};
  }
  return treeCache;
}

export function lgdKeyForDistrict(districtName: string): string {
  return NAME_ALIAS[districtName] ?? districtName;
}

export function getAllLgdDistrictStats(): Record<string, LgdDistrictStats> {
  if (statsCache) return statsCache;
  const tree = loadLgdTree();
  const out: Record<string, LgdDistrictStats> = {};
  for (const [lgdName, blocks] of Object.entries(tree)) {
    const blockNames = Object.keys(blocks);
    let panchayats = 0;
    let revenueVillages = 0;
    const uniqueCodes = new Set<string>();
    for (const ps of Object.values(blocks)) {
      panchayats += Object.keys(ps).length;
      for (const vs of Object.values(ps)) {
        for (const code of Object.keys(vs)) {
          revenueVillages += 1;
          uniqueCodes.add(code);
        }
      }
    }
    out[lgdName] = {
      lgdName,
      blocks: blockNames.length,
      panchayats,
      revenueVillages,
      uniqueRevenueVillageCodes: uniqueCodes.size,
    };
  }
  statsCache = out;
  return out;
}

export function getLgdDistrictStats(districtName: string): LgdDistrictStats | null {
  const all = getAllLgdDistrictStats();
  const key = lgdKeyForDistrict(districtName);
  return all[key] ?? null;
}

export const LGD_SOURCE_NOTE =
  'LGD snapshot (08 Dec 2026) via ramSeraph/opendata mirror — reference counts only, not yet verified against lgdirectory.gov.in. Habitations, coordinates and population are awaiting official import.';
