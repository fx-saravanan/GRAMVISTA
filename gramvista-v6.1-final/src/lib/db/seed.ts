import { query, withTransaction, type Queryable } from '@/lib/db/client';
import { CATEGORY_SEED, DEFAULT_WEIGHTS, type Availability, type ServiceStatus } from '@/lib/constants';
import { hashPassword } from '@/lib/auth/password';
import { recomputeAllVillages } from '@/lib/services/recompute';
import { generateForVillage } from '@/lib/services/recommendations';
import { createScenario } from '@/lib/services/budget';
import { decideProposal } from '@/lib/services/approvals';
import { logAudit } from '@/lib/services/audit';
import type { SessionUser } from '@/lib/auth/session';
import { TN_DISTRICTS, STATE_NAME, DISTRICT_MASTER_SOURCE, DEFAULT_DISTRICT_CODE } from '@/lib/geo-master';

// ===========================================================================
// GRAMVISTA synthetic demonstration dataset for Kanniyakumari District, Tamil Nadu
// (deterministic, clearly labelled; all figures are illustrative).
// Every record created here is marked synthetic. The data set is designed so
// the whole workflow (assessment -> gap -> priority -> proposal -> review ->
// budget -> report) shows a coherent story across all screens.
// ===========================================================================

export const DEMO_PASSWORD = 'GramVista@2026';

export interface SeedResult {
  skipped: boolean;
  message?: string;
  summary?: Record<string, number>;
  accounts?: { email: string; role: string; name: string }[];
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (v: number, d = 0) => {
  const f = 10 ** d;
  return Math.round(v * f) / f;
};
const round1000 = (v: number) => Math.max(1000, Math.round(v / 1000) * 1000);

// Block names follow the commonly published community development blocks of
// Kanniyakumari district. Coordinates, populations and every facility record in
// this dataset are SYNTHETIC demonstration values and are not official data.
const BLOCKS = [
  { code: 'KKD-B1', name: 'Agastheeswaram', lat: 8.1833, lng: 77.4311 },
  { code: 'KKD-B2', name: 'Thovalai', lat: 8.247, lng: 77.497 },
  { code: 'KKD-B3', name: 'Kurunthancode', lat: 8.215, lng: 77.39 },
  { code: 'KKD-B4', name: 'Thuckalay', lat: 8.245, lng: 77.328 },
  { code: 'KKD-B5', name: 'Thiruvattar', lat: 8.33, lng: 77.27 },
  { code: 'KKD-B6', name: 'Killiyoor', lat: 8.22, lng: 77.19 },
  { code: 'KKD-B7', name: 'Munchirai', lat: 8.29, lng: 77.175 },
  { code: 'KKD-B8', name: 'Melpuram', lat: 8.305, lng: 77.245 },
  { code: 'KKD-B9', name: 'Vilavancode', lat: 8.3167, lng: 77.301 },
];

const PANCHAYATS = [
  { code: 'KKD-P01', name: 'Suchindram', block: 'KKD-B1', lat: 8.156, lng: 77.468 },
  { code: 'KKD-P02', name: 'Kottaram', block: 'KKD-B1', lat: 8.145, lng: 77.485 },
  { code: 'KKD-P03', name: 'Azhagappapuram', block: 'KKD-B1', lat: 8.19, lng: 77.505 },
  { code: 'KKD-P04', name: 'Thovalai', block: 'KKD-B2', lat: 8.247, lng: 77.497 },
  { code: 'KKD-P05', name: 'Aralvaimozhi', block: 'KKD-B2', lat: 8.285, lng: 77.53 },
  { code: 'KKD-P06', name: 'Kurunthancode', block: 'KKD-B3', lat: 8.215, lng: 77.39 },
  { code: 'KKD-P07', name: 'Thuckalay', block: 'KKD-B4', lat: 8.245, lng: 77.328 },
  { code: 'KKD-P08', name: 'Eraniel', block: 'KKD-B4', lat: 8.21, lng: 77.335 },
  { code: 'KKD-P09', name: 'Thiruvattar', block: 'KKD-B5', lat: 8.33, lng: 77.27 },
  { code: 'KKD-P10', name: 'Killiyoor', block: 'KKD-B6', lat: 8.22, lng: 77.19 },
  { code: 'KKD-P11', name: 'Munchirai', block: 'KKD-B7', lat: 8.29, lng: 77.175 },
  { code: 'KKD-P12', name: 'Melpuram', block: 'KKD-B8', lat: 8.305, lng: 77.245 },
  { code: 'KKD-P13', name: 'Kuzhithurai', block: 'KKD-B9', lat: 8.3167, lng: 77.301 },
];

type Profile = 'weak' | 'medium' | 'strong';

const VILLAGES: {
  code: string;
  name: string;
  panchayat: string;
  households: number;
  scShare: number;
  literacy: number;
  femaleLiteracy: number;
  profile: Profile;
  occupation: string;
  nearestTownKm: number;
}[] = [
  { code: 'KKD-V01', name: 'Kottaram', panchayat: 'KKD-P02', households: 420, scShare: 0.34, literacy: 68, femaleLiteracy: 60.5, profile: 'weak', occupation: 'Fishing, agriculture and daily wage labour', nearestTownKm: 9 },
  { code: 'KKD-V02', name: 'Suchindram', panchayat: 'KKD-P01', households: 260, scShare: 0.22, literacy: 82.5, femaleLiteracy: 76, profile: 'medium', occupation: 'Trade, agriculture and temple services', nearestTownKm: 6 },
  { code: 'KKD-V03', name: 'Vadasery', panchayat: 'KKD-P01', households: 180, scShare: 0.21, literacy: 84, femaleLiteracy: 78.2, profile: 'medium', occupation: 'Handicraft, trade and daily wage labour', nearestTownKm: 4 },
  { code: 'KKD-V04', name: 'Azhagappapuram', panchayat: 'KKD-P03', households: 150, scShare: 0.15, literacy: 88, femaleLiteracy: 82.5, profile: 'strong', occupation: 'Fishing, coir work and services', nearestTownKm: 3 },
  { code: 'KKD-V05', name: 'Thovalai', panchayat: 'KKD-P04', households: 510, scShare: 0.29, literacy: 74.5, femaleLiteracy: 67, profile: 'weak', occupation: 'Agriculture and daily wage labour', nearestTownKm: 12 },
  { code: 'KKD-V06', name: 'Boothapandi', panchayat: 'KKD-P04', households: 300, scShare: 0.18, literacy: 80, femaleLiteracy: 73, profile: 'medium', occupation: 'Agriculture and dairy', nearestTownKm: 8 },
  { code: 'KKD-V07', name: 'Aralvaimozhi', panchayat: 'KKD-P05', households: 240, scShare: 0.16, literacy: 84.5, femaleLiteracy: 78, profile: 'strong', occupation: 'Wind energy services, agriculture and trade', nearestTownKm: 5 },
  { code: 'KKD-V08', name: 'Kurunthancode', panchayat: 'KKD-P06', households: 140, scShare: 0.52, literacy: 70, femaleLiteracy: 61.5, profile: 'weak', occupation: 'Agriculture and daily wage labour', nearestTownKm: 14 },
  { code: 'KKD-V09', name: 'Thuckalay', panchayat: 'KKD-P07', households: 365, scShare: 0.24, literacy: 83, femaleLiteracy: 76.5, profile: 'medium', occupation: 'Rubber cultivation, trade and services', nearestTownKm: 3 },
  { code: 'KKD-V10', name: 'Eraniel', panchayat: 'KKD-P08', households: 215, scShare: 0.2, literacy: 86, femaleLiteracy: 80.5, profile: 'strong', occupation: 'Rubber cultivation and services', nearestTownKm: 4 },
  { code: 'KKD-V11', name: 'Thiruvattar', panchayat: 'KKD-P09', households: 470, scShare: 0.31, literacy: 76, femaleLiteracy: 68.5, profile: 'weak', occupation: 'Rubber tapping, agriculture and daily wage labour', nearestTownKm: 18 },
  { code: 'KKD-V12', name: 'Kattathurai', panchayat: 'KKD-P09', households: 160, scShare: 0.12, literacy: 88, femaleLiteracy: 82, profile: 'medium', occupation: 'Rubber cultivation and dairy', nearestTownKm: 9 },
  { code: 'KKD-V13', name: 'Killiyoor', panchayat: 'KKD-P10', households: 330, scShare: 0.27, literacy: 80.5, femaleLiteracy: 73, profile: 'medium', occupation: 'Agriculture, coir work and trade', nearestTownKm: 11 },
  { code: 'KKD-V14', name: 'Munchirai', panchayat: 'KKD-P11', households: 125, scShare: 0.36, literacy: 76.5, femaleLiteracy: 68, profile: 'medium', occupation: 'Rubber cultivation and daily wage labour', nearestTownKm: 13 },
  { code: 'KKD-V15', name: 'Melpuram', panchayat: 'KKD-P12', households: 280, scShare: 0.23, literacy: 78.5, femaleLiteracy: 71, profile: 'weak', occupation: 'Rubber cultivation and daily wage labour', nearestTownKm: 10 },
  { code: 'KKD-V16', name: 'Kuzhithurai', panchayat: 'KKD-P13', households: 200, scShare: 0.14, literacy: 89, femaleLiteracy: 84.5, profile: 'strong', occupation: 'Trade, rubber marketing and services', nearestTownKm: 2 },
];

const HAB_SUFFIX = ['Main', 'Colony', 'Street', 'Puram', 'Nagar'];

const USERS: {
  name: string;
  email: string;
  role: string;
  designation: string;
  district: string | null;
  districts?: string[];
  block: string | null;
  panchayat: string | null;
}[] = [
  { name: 'Ananya Sharma', email: 'superadmin@gramvista.demo', role: 'super_admin', designation: 'State Nodal Officer — Rural Development (Demo)', district: null, block: null, panchayat: null },
  { name: 'Rakesh Verma', email: 'district@gramvista.demo', role: 'district_officer', designation: 'District Development Officer, Kanniyakumari (Demo)', district: 'KKD', districts: ['KKD', 'TNL'], block: null, panchayat: null },
  { name: 'Kavitha Rajan', email: 'district2@gramvista.demo', role: 'district_officer', designation: 'District Development Officer, Tirunelveli (Demo)', district: 'TNL', block: null, panchayat: null },
  { name: 'Meera Patil', email: 'bdo@gramvista.demo', role: 'block_officer', designation: 'Block Development Officer — Agastheeswaram Block (Demo)', district: 'KKD', block: 'KKD-B1', panchayat: null },
  { name: 'Suresh Yadav', email: 'panchayat@gramvista.demo', role: 'panchayat_officer', designation: 'Village Panchayat Secretary — Kottaram (Demo)', district: 'KKD', block: 'KKD-B1', panchayat: 'KKD-P02' },
];

const NOUNS: Record<string, string> = {
  drinking_water: 'functional drinking water source',
  roads: 'all-weather road',
  drainage: 'covered drainage',
  streetlights: 'functional street light',
  sanitation: 'functional household or community toilet',
  waste_management: 'waste collection and segregation system',
  education: 'school building',
  healthcare: 'functional health facility',
  public_transport: 'scheduled public transport service',
  community_infrastructure: 'community building',
  electricity: 'electricity connection and distribution network',
  irrigation: 'functional irrigation structure',
};

const ASSET_TYPES: Record<string, { name: string; type: string }[]> = {
  drinking_water: [{ name: 'Hand pump', type: 'Hand pump' }, { name: 'Overhead tank & piped scheme', type: 'Piped water scheme' }],
  roads: [{ name: 'Approach road', type: 'Road' }, { name: 'Internal CC lane', type: 'Road' }],
  drainage: [{ name: 'Covered drain (main lane)', type: 'Drain' }],
  streetlights: [{ name: 'Solar street light poles', type: 'Street light' }],
  sanitation: [{ name: 'Community sanitary complex', type: 'Sanitation' }, { name: 'Household toilet units', type: 'Toilet' }],
  waste_management: [{ name: 'Waste segregation shed', type: 'Waste facility' }, { name: 'Community compost pit', type: 'Waste facility' }],
  education: [{ name: 'Primary school building', type: 'School' }, { name: 'Anganwadi centre', type: 'Anganwadi' }],
  healthcare: [{ name: 'Sub-health centre', type: 'Health facility' }, { name: 'Ayushman Arogya Mandir', type: 'Health facility' }],
  public_transport: [{ name: 'Bus shelter', type: 'Bus shelter' }],
  community_infrastructure: [{ name: 'Panchayat bhawan', type: 'Community building' }, { name: 'Community hall', type: 'Community building' }],
  electricity: [{ name: 'Distribution transformer (63 kVA)', type: 'Transformer' }, { name: 'LT line segment', type: 'LT line' }],
  irrigation: [{ name: 'Village pond', type: 'Water harvesting' }, { name: 'Check dam', type: 'Check dam' }],
};

interface Override {
  status: ServiceStatus;
  severity: number;
  coverage: number | null;
  condition: number | null;
  evidence: string;
}

// Hand-written assessment for the flagship village (Kottaram) so the guided
// demonstration has rich, readable evidence at every step.
const OVERRIDES: Record<string, Override> = {
  'KKD-V01:drinking_water': { status: 'deficient', severity: 5, coverage: 6, condition: 15, evidence: 'No functional drinking water source in Kottaram. Only 6% of households receive piped water; women and girls walk 1.4 km to a seasonal hand pump that runs dry in summer.' },
  'KKD-V01:roads': { status: 'damaged', severity: 5, coverage: 30, condition: 20, evidence: 'The 2.6 km approach road is heavily damaged with no culvert at the seasonal odai (stream). The bus cannot enter the village during the north-east monsoon.' },
  'KKD-V01:electricity': { status: 'deficient', severity: 4, coverage: 18, condition: 25, evidence: 'A single 63 kVA transformer serves only the main hamlet. 82% of households have no legal connection and face 8-10 hour daily outages.' },
  'KKD-V01:healthcare': { status: 'deficient', severity: 5, coverage: 0, condition: null, evidence: 'No sub-health centre within 12 km. The nearest CHC is 22 km away; maternal and child health camps visit only once a month.' },
  'KKD-V01:education': { status: 'damaged', severity: 4, coverage: 55, condition: 25, evidence: 'The primary school building has a cracked roof and only two usable classrooms for five classes. There is no drinking water point on campus.' },
  'KKD-V01:sanitation': { status: 'insufficient', severity: 3, coverage: 48, condition: 45, evidence: 'Only 48% of households have a functional toilet. The community sanitary complex is not connected to a water source.' },
  'KKD-V01:streetlights': { status: 'deficient', severity: 4, coverage: 10, condition: null, evidence: 'No functional street lights on any lane. Solar poles installed in 2021 are non-functional.' },
  'KKD-V01:drainage': { status: 'damaged', severity: 4, coverage: 25, condition: 20, evidence: 'Open drains along the main lane are collapsed for about 400 m, causing waterlogging near the school.' },
  'KKD-V01:public_transport': { status: 'insufficient', severity: 3, coverage: 35, condition: 40, evidence: 'One private jeep runs to Thuckalay on market days only. There is no scheduled bus service.' },
  'KKD-V01:waste_management': { status: 'deficient', severity: 3, coverage: 0, condition: null, evidence: 'No waste collection system. Household waste is dumped near the pond and burned.' },
  'KKD-V01:irrigation': { status: 'damaged', severity: 3, coverage: 30, condition: 30, evidence: 'The village pond embankment breached in the last north-east monsoon. The irrigation command fell from 45 ha to 12 ha.' },
  'KKD-V01:community_infrastructure': { status: 'adequate', severity: 0, coverage: 85, condition: 55, evidence: 'The panchayat bhawan is functional with a meeting hall. Toilets need repair.' },
};

// Guaranteed data gaps (unavailable information, not verified deficiency).
const FORCE_UNAVAILABLE = new Set([
  'KKD-V05:public_transport',
  'KKD-V08:irrigation',
  'KKD-V15:community_infrastructure',
  'KKD-V09:waste_management',
  'KKD-V11:streetlights',
]);

// ---------------------------------------------------------------------------
// Multi-district demonstration datasets. Kanniyakumari remains the default
// demonstration district. Tirunelveli is a second, smaller demonstration
// district so district switching can be shown with real records. Thoothukudi
// holds a hierarchy only (no villages) to show the "partially available"
// state. Every other Tamil Nadu district is in the reference registry only and
// shows "Geographic master data is not yet available for this district."
// All block, panchayat, village, habitation, population and facility records
// below are SYNTHETIC demonstration values, not official data.
// ---------------------------------------------------------------------------

interface DemoDataset {
  code: string;
  label: string;
  blocks: { code: string; name: string; lat: number; lng: number }[];
  panchayats: { code: string; name: string; block: string; lat: number; lng: number }[];
  villages: typeof VILLAGES;
  overrides: Record<string, Override>;
  forceUnavailable: Set<string>;
  approvedCodes: string[];
}

const KKI_DATASET: DemoDataset = {
  code: 'KKD',
  label: 'GRAMVISTA Kanniyakumari demonstration dataset v3',
  blocks: BLOCKS,
  panchayats: PANCHAYATS,
  villages: VILLAGES,
  overrides: OVERRIDES,
  forceUnavailable: FORCE_UNAVAILABLE,
  approvedCodes: ['KKD-V04', 'KKD-V07', 'KKD-V10', 'KKD-V16'],
};

const TNL_BLOCKS = [
  { code: 'TNL-B1', name: 'Nanguneri', lat: 8.49, lng: 77.66 },
  { code: 'TNL-B2', name: 'Palayamkottai', lat: 8.71, lng: 77.74 },
];

const TNL_PANCHAYATS = [
  { code: 'TNL-P01', name: 'Nanguneri', block: 'TNL-B1', lat: 8.49, lng: 77.66 },
  { code: 'TNL-P02', name: 'Vijayanarayanam', block: 'TNL-B1', lat: 8.46, lng: 77.70 },
  { code: 'TNL-P03', name: 'Melapalayam', block: 'TNL-B2', lat: 8.70, lng: 77.72 },
];

const TNL_VILLAGES: typeof VILLAGES = [
  { code: 'TNL-V01', name: 'Nanguneri', panchayat: 'TNL-P01', households: 310, scShare: 0.3, literacy: 74, femaleLiteracy: 66, profile: 'weak', occupation: 'Agriculture and daily wage labour', nearestTownKm: 8 },
  { code: 'TNL-V02', name: 'Vijayanarayanam', panchayat: 'TNL-P02', households: 210, scShare: 0.18, literacy: 82, femaleLiteracy: 75, profile: 'medium', occupation: 'Agriculture, dairy and trade', nearestTownKm: 6 },
  { code: 'TNL-V03', name: 'Melapalayam', panchayat: 'TNL-P03', households: 380, scShare: 0.22, literacy: 86, femaleLiteracy: 80, profile: 'medium', occupation: 'Handloom, trade and services', nearestTownKm: 3 },
];

const TNL_OVERRIDES: Record<string, Override> = {
  'TNL-V01:drinking_water': { status: 'deficient', severity: 5, coverage: 12, condition: 20, evidence: 'Only two hand pumps serve Nanguneri. 88% of households have no piped connection; the overhead tank is not connected to a source.' },
  'TNL-V01:roads': { status: 'damaged', severity: 4, coverage: 35, condition: 25, evidence: 'The approach road to the main road is damaged and has no culvert at the stream crossing. Bus service stops during rains.' },
  'TNL-V01:healthcare': { status: 'insufficient', severity: 4, coverage: 40, condition: 50, evidence: 'The sub-health centre has no regular doctor and essential medicines are often out of stock.' },
};

const TNL_DATASET: DemoDataset = {
  code: 'TNL',
  label: 'GRAMVISTA Tirunelveli demonstration dataset v3',
  blocks: TNL_BLOCKS,
  panchayats: TNL_PANCHAYATS,
  villages: TNL_VILLAGES,
  overrides: TNL_OVERRIDES,
  forceUnavailable: new Set(['TNL-V03:waste_management', 'TNL-V02:irrigation']),
  approvedCodes: ['TNL-V03'],
};

// Thoothukudi: hierarchy only, no village records (status: partially available).
const TUT_PARTIAL: DemoDataset = {
  code: 'TUT',
  label: 'GRAMVISTA Thoothukudi partial hierarchy (synthetic demonstration)',
  blocks: [
    { code: 'TUT-B1', name: 'Thoothukudi', lat: 8.76, lng: 78.13 },
    { code: 'TUT-B2', name: 'Srivaikuntam', lat: 8.63, lng: 77.91 },
  ],
  panchayats: [
    { code: 'TUT-P01', name: 'Thoothukudi', block: 'TUT-B1', lat: 8.76, lng: 78.13 },
    { code: 'TUT-P02', name: 'Srivaikuntam', block: 'TUT-B2', lat: 8.63, lng: 77.91 },
  ],
  villages: [],
  overrides: {},
  forceUnavailable: new Set(),
  approvedCodes: [],
};

const DEMO_DATASETS: DemoDataset[] = [KKI_DATASET, TNL_DATASET, TUT_PARTIAL];

function pickStatus(profile: Profile, r: number): ServiceStatus {
  if (profile === 'weak') return r < 0.34 ? 'deficient' : r < 0.64 ? 'insufficient' : r < 0.79 ? 'damaged' : r < 0.94 ? 'adequate' : 'unknown';
  if (profile === 'medium') return r < 0.13 ? 'deficient' : r < 0.38 ? 'insufficient' : r < 0.5 ? 'damaged' : r < 0.95 ? 'adequate' : 'unknown';
  return r < 0.04 ? 'deficient' : r < 0.16 ? 'insufficient' : r < 0.24 ? 'damaged' : r < 0.97 ? 'adequate' : 'unknown';
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function generatedEvidence(catCode: string, status: ServiceStatus, coverage: number | null, condition: number | null): string | null {
  const noun = NOUNS[catCode] ?? 'public facility';
  const cov = coverage === null ? 0 : coverage;
  if (status === 'deficient') return `No ${noun} serves the habitation. Verified coverage: ${cov}% of households.`;
  if (status === 'insufficient') return `${capitalise(noun)} serves only ${cov}% of households against the assessed requirement.`;
  if (status === 'damaged') return `The existing ${noun} is damaged or non-functional. Only ${cov}% of households can use it.`;
  if (status === 'adequate') {
    if (condition !== null && condition < 40) {
      return `The ${noun} is functional but poorly maintained (condition ${condition}/100), limiting safe use.`;
    }
    return null;
  }
  return null;
}

async function idOf(q: Queryable, sql: string, params: unknown[]): Promise<number> {
  const res = await q.query<{ id: number }>(sql, params);
  return res.rows[0].id;
}

export async function seedDemoData(): Promise<SeedResult> {
  const existing = await query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM districts`);
  if (Number(existing[0]?.c ?? 0) > 0) {
    return { skipped: true, message: 'Database already contains GRAMVISTA data. Seed skipped. Delete the .data/gramvista folder to reseed.' };
  }

  const summary: Record<string, number> = {};

  const ids = await withTransaction(async (q) => {
    // --- districts: full Tamil Nadu reference registry ----------------------
    const demoCodes = new Set(DEMO_DATASETS.map((d) => d.code));
    const districtIds = new Map<string, number>();
    for (const d of TN_DISTRICTS) {
      const did = await idOf(
        q,
        `INSERT INTO districts (code, name, state, state_code, headquarters, lat, lng, is_synthetic, data_source, verification_status)
         VALUES ($1,$2,$3,'TN',$4,$5,$6,true,$7,$8) RETURNING id`,
        [d.code, d.name, STATE_NAME, d.headquarters, d.lat, d.lng, DISTRICT_MASTER_SOURCE, demoCodes.has(d.code) ? 'synthetic_demo' : 'reference_only'],
      );
      districtIds.set(d.code, did);
    }
    const districtId = districtIds.get(DEFAULT_DISTRICT_CODE)!;

    // --- blocks and panchayats (hierarchy) ---------------------------------
    const blockIds = new Map<string, number>();
    const panchayatIds = new Map<string, number>();
    const panchayatGeo = new Map<string, { lat: number; lng: number }>();
    for (const ds of DEMO_DATASETS) {
      const did = districtIds.get(ds.code)!;
      for (const b of ds.blocks) {
        blockIds.set(
          b.code,
          await idOf(q, `INSERT INTO blocks (district_id, code, name, lat, lng, geo_source) VALUES ($1,$2,$3,$4,$5,'synthetic_demo') RETURNING id`, [did, b.code, b.name, b.lat, b.lng]),
        );
      }
      for (const p of ds.panchayats) {
        panchayatIds.set(
          p.code,
          await idOf(q, `INSERT INTO panchayats (block_id, code, name, lat, lng, geo_source) VALUES ($1,$2,$3,$4,$5,'synthetic_demo') RETURNING id`, [blockIds.get(p.block)!, p.code, p.name, p.lat, p.lng]),
        );
        panchayatGeo.set(p.code, { lat: p.lat, lng: p.lng });
      }
    }

    // --- users -------------------------------------------------------------
    const passwordHash = hashPassword(DEMO_PASSWORD);
    const userIds = new Map<string, number>();
    for (const u of USERS) {
      const uid = await idOf(
        q,
        `INSERT INTO users (name, email, password_hash, role, district_id, block_id, panchayat_id, designation, phone)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [
          u.name,
          u.email,
          passwordHash,
          u.role,
          u.district ? districtIds.get(u.district)! : null,
          u.block ? blockIds.get(u.block)! : null,
          u.panchayat ? panchayatIds.get(u.panchayat)! : null,
          u.designation,
          '+91-90000-0000' + String(userIds.size + 1),
        ],
      );
      userIds.set(u.email, uid);
      const assigned = u.districts ?? (u.role === 'district_officer' && u.district ? [u.district] : []);
      for (const dc of assigned) {
        await q.query(`INSERT INTO user_districts (user_id, district_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [uid, districtIds.get(dc)!]);
      }
    }

    // --- categories --------------------------------------------------------
    const categoryIds = new Map<string, number>();
    let order = 0;
    for (const c of CATEGORY_SEED) {
      order += 1;
      categoryIds.set(
        c.code,
        await idOf(
          q,
          `INSERT INTO infrastructure_categories (code, name, icon, description, unit, base_urgency, default_cost_inr, standard_note, sort_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
          [c.code, c.name, c.icon, c.description, c.unit, c.baseUrgency, c.defaultCost, c.standard, order],
        ),
      );
    }

    // --- priority config ---------------------------------------------------
    await q.query(
      `INSERT INTO priority_configs (version, name, weights, is_active, note, updated_by)
       VALUES (1, 'Default demonstration weights', $1::jsonb, true, 'Initial six-factor criteria defined for the GRAMVISTA demonstration.', $2)`,
      [JSON.stringify(DEFAULT_WEIGHTS), userIds.get('superadmin@gramvista.demo')],
    );

    // --- villages, habitations, assessments, items, assets -----------------
    const seededVillageCodes: string[] = [];
    for (const ds of DEMO_DATASETS) {
      for (let i = 0; i < ds.villages.length; i++) {
      const spec = ds.villages[i];
      const rnd = mulberry32(9001 + ((ds.code === 'KKD' ? 0 : 500) + i) * 131);
      const geo = panchayatGeo.get(spec.panchayat)!;
      const lat = round(geo.lat + (rnd() - 0.5) * 0.05, 5);
      const lng = round(geo.lng + (rnd() - 0.5) * 0.06, 5);
      const avgSize = round(4.3 + rnd() * 0.9, 2);
      const population = Math.round((spec.households * avgSize) / 5) * 5;
      const scSt = Math.round((population * spec.scShare) / 5) * 5;

      const villageId = await idOf(
        q,
        `INSERT INTO villages (panchayat_id, code, name, lat, lng, households, population, sc_st_population, literacy_rate, female_literacy_rate,
                               primary_occupation, nearest_town_km, geo_source, geo_verified, data_source, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'synthetic_demo',false,$13,$14) RETURNING id`,
        [
          panchayatIds.get(spec.panchayat)!,
          spec.code,
          spec.name,
          lat,
          lng,
          spec.households,
          population,
          scSt,
          spec.literacy,
          spec.femaleLiteracy,
          spec.occupation,
          spec.nearestTownKm,
          `${ds.label} (synthetic values)`,
          `Demonstration village (${spec.profile} infrastructure profile). Name is a real place name used for illustration; population, coordinates and facility records are synthetic and not official data.`,
        ],
      );
      seededVillageCodes.push(spec.code);

      // habitations
      const habCount = 2 + Math.floor(rnd() * 2);
      let hhLeft = spec.households;
      let popLeft = population;
      let scLeft = scSt;
      for (let h = 0; h < habCount; h++) {
        const isLast = h === habCount - 1;
        const share = isLast ? 1 : round(0.25 + rnd() * 0.3, 2);
        const hh = isLast ? hhLeft : Math.max(15, Math.round(spec.households * share * (hhLeft / spec.households)));
        const pop = isLast ? popLeft : Math.max(60, Math.round(population * (hh / spec.households)));
        const sc = isLast ? scLeft : Math.max(0, Math.round(scSt * (hh / spec.households)));
        hhLeft = Math.max(0, hhLeft - hh);
        popLeft = Math.max(0, popLeft - pop);
        scLeft = Math.max(0, scLeft - sc);
        await q.query(
          `INSERT INTO habitations (village_id, code, name, lat, lng, households, population, sc_st_population, distance_to_main_road_km, geo_source, is_synthetic)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'synthetic_demo',true)`,
          [
            villageId,
            `${spec.code}-H${h + 1}`,
            `${spec.name} (${HAB_SUFFIX[(i + h) % HAB_SUFFIX.length]})`,
            round(lat + (rnd() - 0.5) * 0.014, 5),
            round(lng + (rnd() - 0.5) * 0.014, 5),
            hh,
            pop,
            sc,
            round(0.2 + rnd() * 4.2, 1),
          ],
        );
      }

      // assessment
      const approved = ds.approvedCodes.includes(spec.code);
      const assessorId = ['KKD-P01', 'KKD-P02', 'KKD-P03'].includes(spec.panchayat) ? userIds.get('bdo@gramvista.demo')! : userIds.get('panchayat@gramvista.demo')!;
      const assessedAt = `2026-11-${String(4 + (i % 20)).padStart(2, '0')}T10:30:00+05:30`;
      const assessmentId = await idOf(
        q,
        `INSERT INTO assessments (village_id, round, status, assessed_by, assessed_at, submitted_at, approved_at, approved_by, summary)
         VALUES ($1,1,$2,$3,$4,$4,$5,$6,$7) RETURNING id`,
        [
          villageId,
          approved ? 'approved' : 'submitted',
          assessorId,
          assessedAt,
          approved ? `2026-11-${String(22 + (i % 6)).padStart(2, '0')}T16:00:00+05:30` : null,
          approved ? userIds.get('district@gramvista.demo')! : null,
          `Round 1 field assessment of ${spec.name} covering ${CATEGORY_SEED.length} infrastructure categories. Synthetic demonstration record.`,
        ],
      );

      for (let c = 0; c < CATEGORY_SEED.length; c++) {
        const cat = CATEGORY_SEED[c];
        const catId = categoryIds.get(cat.code)!;
        const key = `${spec.code}:${cat.code}`;
        const ov = ds.overrides[key];

        let availability: Availability;
        let status: ServiceStatus;
        let severity = 0;
        let coverage: number | null = null;
        let condition: number | null = null;
        let evidenceNote: string | null = null;

        if (ds.forceUnavailable.has(key)) {
          availability = 'unavailable';
          status = 'unknown';
          evidenceNote = `${cat.name} has not been surveyed in this round. The panchayat has not submitted the survey form for this category.`;
        } else if (ov) {
          availability = 'verified';
          status = ov.status;
          severity = ov.severity;
          coverage = ov.coverage;
          condition = ov.condition;
          evidenceNote = ov.evidence;
        } else if (rnd() < 0.07) {
          availability = 'unavailable';
          status = 'unknown';
          evidenceNote = null;
        } else {
          availability = rnd() < 0.72 ? 'verified' : 'field_reported';
          status = pickStatus(spec.profile, rnd());
          if (status === 'unknown') {
            coverage = null;
            condition = null;
            severity = 0;
          } else if (status === 'deficient') {
            severity = rnd() < 0.4 ? 5 : 4;
            coverage = rnd() < 0.5 ? 0 : Math.round(rnd() * 18);
            condition = rnd() < 0.6 ? null : Math.round(5 + rnd() * 20);
          } else if (status === 'insufficient') {
            severity = rnd() < 0.2 ? 4 : rnd() < 0.5 ? 3 : 2;
            coverage = Math.round(35 + rnd() * 30);
            condition = Math.round(30 + rnd() * 30);
          } else if (status === 'damaged') {
            severity = rnd() < 0.6 ? 4 : 3;
            coverage = Math.round(8 + rnd() * 35);
            condition = Math.round(8 + rnd() * 25);
          } else {
            coverage = Math.round(72 + rnd() * 28);
            const qv = rnd();
            condition = qv < 0.1 ? Math.round(22 + rnd() * 15) : Math.round(48 + rnd() * 47);
            severity = condition < 40 ? 2 : 0;
          }
          evidenceNote = generatedEvidence(cat.code, status, coverage, condition);
        }

        // indicative cost for anything that looks like a gap
        let cost: number | null = null;
        let costBasis: string | null = null;
        const looksLikeGap =
          availability !== 'unavailable' &&
          status !== 'unknown' &&
          (status !== 'adequate' || (condition !== null && condition < 40));
        if (looksLikeGap) {
          const factor = status === 'deficient' ? 1 : status === 'damaged' ? 0.35 : status === 'insufficient' ? 0.6 : 0.15;
          cost = round1000(cat.defaultCost * factor * (0.8 + rnd() * 0.5));
          costBasis = `Tamil Nadu Schedule of Rates 2025-26 (illustrative) for ${cat.unit}`;
        }

        await q.query(
          `INSERT INTO assessment_items (assessment_id, category_id, availability, service_status, severity, coverage_pct, condition_score,
                                         evidence_note, estimated_cost_inr, cost_basis, updated_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [assessmentId, catId, availability, status, severity, coverage, condition, evidenceNote, cost, costBasis, assessorId],
        );

        // assets for facilities that exist
        if (availability !== 'unavailable' && (status === 'adequate' || status === 'insufficient' || status === 'damaged')) {
          const types = ASSET_TYPES[cat.code] ?? [{ name: cat.name, type: 'Facility' }];
          const assetCount = status === 'adequate' && rnd() < 0.5 ? Math.min(2, types.length) : 1;
          for (let a = 0; a < assetCount; a++) {
            const t = types[a % types.length];
            const cond = condition ?? 60;
            const assetStatus = status === 'damaged' ? 'non_functional' : status === 'insufficient' ? 'partially_functional' : cond >= 55 ? 'functional' : 'partially_functional';
            const year = 2004 + Math.floor(rnd() * 20);
            await q.query(
              `INSERT INTO infrastructure_assets (village_id, habitation_id, category_id, name, asset_type, status, condition_score, capacity,
                                                   installed_year, last_inspected_at, lat, lng, notes, data_status)
               VALUES ($1,NULL,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
              [
                villageId,
                catId,
                `${spec.name} — ${t.name}`,
                t.type,
                assetStatus,
                cond,
                `Serves about ${Math.max(1, Math.round((population * (coverage ?? 50)) / 100))} residents`,
                year,
                `2026-1${Math.floor(rnd() * 3)}-${String(5 + Math.floor(rnd() * 20)).padStart(2, '0')}`,
                round(lat + (rnd() - 0.5) * 0.008, 5),
                round(lng + (rnd() - 0.5) * 0.008, 5),
                status === 'damaged' ? 'Asset recorded as non-functional during field inspection.' : null,
                availability === 'verified' ? 'verified' : 'field_reported',
              ],
            );
          }
        }
      }
      }
    }

    const counts = await q.query<Record<string, string>>(
      `SELECT (SELECT COUNT(*) FROM villages) AS villages, (SELECT COUNT(*) FROM habitations) AS habitations,
              (SELECT COUNT(*) FROM assessment_items) AS items, (SELECT COUNT(*) FROM infrastructure_assets) AS assets`,
    );
    for (const [k, v] of Object.entries(counts.rows[0])) summary[k] = Number(v);
    return { userIds, districtId, seededVillageCodes, districtIds };
  });

  // --- engines -------------------------------------------------------------
  const recomputed = await recomputeAllVillages();
  summary.villagesPrioritised = recomputed.length;

  for (const code of ids.seededVillageCodes) {
    const row = await query<{ id: number }>(`SELECT id FROM villages WHERE code = $1`, [code]);
    if (row[0]) await generateForVillage(row[0].id, ids.userIds.get('superadmin@gramvista.demo')!);
  }
  const pCount = await query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM development_proposals`);
  summary.proposals = Number(pCount[0].c);
  const gCount = await query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM infrastructure_gaps WHERE is_data_gap = false`);
  summary.verifiedGaps = Number(gCount[0].c);
  const dCount = await query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM infrastructure_gaps WHERE is_data_gap = true`);
  summary.dataGaps = Number(dCount[0].c);

  // --- officer review story ------------------------------------------------
  const actorRow = async (email: string): Promise<SessionUser> => {
    const rows = await query<{
      id: number;
      name: string;
      email: string;
      role: string;
      district_id: number | null;
      block_id: number | null;
      panchayat_id: number | null;
      designation: string | null;
    }>(`SELECT id, name, email, role, district_id, block_id, panchayat_id, designation FROM users WHERE email = $1`, [email]);
    const u = rows[0];
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role as SessionUser['role'],
      districtId: u.district_id,
      blockId: u.block_id,
      panchayatId: u.panchayat_id,
      designation: u.designation,
      districtName: 'Kanniyakumari District',
      blockName: null,
      panchayatName: null,
    };
  };
  const districtOfficer = await actorRow('district@gramvista.demo');
  const bdo = await actorRow('bdo@gramvista.demo');

  const top = await query<{ id: number; code: string; village_id: number; priority_score: string }>(
    `SELECT id, code, village_id, priority_score FROM development_proposals WHERE status = 'proposed' ORDER BY priority_score DESC, id ASC LIMIT 12`,
  );
  if (top.length >= 6) {
    // 1. Top two district proposals: submitted then approved by the District Officer.
    for (const p of top.slice(0, 2)) {
      await decideProposal(p.id, 'submit', 'Submitted for District Officer review after block-level verification.', districtOfficer);
      await decideProposal(p.id, 'start_review', 'Taking up for review under the District Annual Plan.', districtOfficer);
      await decideProposal(
        p.id,
        'approve',
        'Approved under the District Annual Plan 2026-27. Converge with the concerned line department scheme for implementation.',
        districtOfficer,
      );
    }
    // 2. A proposal in Agastheeswaram Block is approved by the BDO.
    const bdoVillages = await query<{ id: number }>(`SELECT v.id FROM villages v JOIN panchayats p ON p.id = v.panchayat_id WHERE p.block_id = $1`, [bdo.blockId]);
    const bdoVillageIds = new Set(bdoVillages.map((r) => r.id));
    const bdoPick = top.slice(2).find((p) => bdoVillageIds.has(p.village_id));
    if (bdoPick) {
      await decideProposal(bdoPick.id, 'submit', 'Submitted by the Block Development Officer after gram sabha consultation.', bdo);
      await decideProposal(bdoPick.id, 'approve', 'Approved at block level. Include in the next Block Action Plan meeting.', bdo);
    }
    // 3. One proposal sent back for revision.
    const revPick = top.slice(2).find((p) => p.id !== bdoPick?.id);
    if (revPick) {
      await decideProposal(revPick.id, 'submit', 'Submitted for review.', districtOfficer);
      await decideProposal(
        revPick.id,
        'request_revision',
        'Please add convergence details with the concerned line department scheme and revise the cost estimate using the current Schedule of Rates.',
        districtOfficer,
      );
    }
    // 4. One low-priority proposal rejected with reasons.
    const low = await query<{ id: number; code: string }>(
      `SELECT id, code FROM development_proposals WHERE status = 'proposed' ORDER BY priority_score ASC, id ASC LIMIT 1`,
    );
    if (low[0]) {
      await decideProposal(low[0].id, 'submit', 'Submitted for review.', districtOfficer);
      await decideProposal(
        low[0].id,
        'reject',
        'Not recommended at this stage: the existing facility is adequate for the current population. Re-survey after the next Census.',
        districtOfficer,
      );
    }
    // 5. Leave two high-priority proposals in the review queue so the demo
    //    officer has real decisions waiting at sign-in.
    const pending = await query<{ id: number }>(
      `SELECT id FROM development_proposals WHERE status = 'proposed' ORDER BY priority_score DESC, id ASC LIMIT 2`,
    );
    for (const p of pending) {
      await decideProposal(p.id, 'submit', 'Submitted for review after gram sabha consultation and field verification.', districtOfficer);
    }
  }

  // --- budget scenarios ----------------------------------------------------
  const base = await createScenario(
    {
      name: 'District Annual Plan — Baseline envelope',
      description: 'Baseline demonstration scenario. Ranking rule: priority score (high to low), then lower cost, then proposal id. Full funding only; no partial funding.',
      totalBudgetInr: 40000000,
    },
    districtOfficer,
  );
  if (base.ok) {
    await createScenario(
      {
        name: 'Constrained envelope — 60% of baseline',
        description: 'Simulation: what happens if the district gets only 60% of the baseline envelope?',
        totalBudgetInr: 25000000,
        baselineScenarioId: base.id,
      },
      districtOfficer,
    );
    await createScenario(
      {
        name: 'Expanded envelope — 175% of baseline',
        description: 'Simulation: additional convergence funds are available for high-priority works.',
        totalBudgetInr: 70000000,
        baselineScenarioId: base.id,
      },
      districtOfficer,
    );
  }
  const sCount = await query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM budget_scenarios`);
  summary.scenarios = Number(sCount[0].c);
  const aCount = await query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM approval_records`);
  summary.approvalRecords = Number(aCount[0].c);

  await logAudit(
    { id: ids.userIds.get('superadmin@gramvista.demo')!, name: 'Ananya Sharma', role: 'super_admin' },
    'system.seeded',
    'database',
    null,
    'Synthetic demonstration dataset seeded: 38 Tamil Nadu districts in the reference registry (names and headquarters only), demonstration data for Kanniyakumari (9 blocks, 13 panchayats, 16 villages) and Tirunelveli (2 blocks, 3 panchayats, 3 villages), partial hierarchy for Thoothukudi. Includes assessments, recommendations, review decisions and 3 budget scenarios.',
    summary,
  );

  return {
    skipped: false,
    summary,
    accounts: USERS.map((u) => ({ email: u.email, role: u.role, name: u.name })),
  };
}
