// GRAMVISTA shared constants (safe to import from client and server)

export const ROLES = ['super_admin', 'district_officer', 'block_officer', 'panchayat_officer'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super Administrator',
  district_officer: 'District Officer',
  block_officer: 'Block Development Officer',
  panchayat_officer: 'Panchayat Officer',
};

export const ROLE_SCOPE_LABELS: Record<Role, string> = {
  super_admin: 'State-wide demonstration district',
  district_officer: 'District',
  block_officer: 'Block',
  panchayat_officer: 'Panchayat',
};

// --- Priority engine -------------------------------------------------------

export const FACTOR_KEYS = [
  'gap_severity',
  'population_impact',
  'vulnerability',
  'urgency',
  'condition',
  'coverage_deficit',
] as const;
export type FactorKey = (typeof FACTOR_KEYS)[number];

export const DEFAULT_WEIGHTS: Record<FactorKey, number> = {
  gap_severity: 30,
  population_impact: 20,
  vulnerability: 15,
  urgency: 15,
  condition: 10,
  coverage_deficit: 10,
};

export const FACTOR_META: Record<FactorKey, { label: string; description: string; short: string }> = {
  gap_severity: {
    label: 'Infrastructure gap severity',
    short: 'Gap severity',
    description: 'Observed severity of the deficit (0–5) scaled to 0–100. Highest severity across the verified gaps at village level.',
  },
  population_impact: {
    label: 'Population impact',
    short: 'Population',
    description: 'Share of the village population affected by verified gaps, capped at 100. At gap level: affected people ÷ 10 (1,000 people = 100).',
  },
  vulnerability: {
    label: 'Vulnerability',
    short: 'Vulnerability',
    description: 'Village vulnerability index = SC/ST population share × 1.2 + (100 − literacy rate), capped to 0–100.',
  },
  urgency: {
    label: 'Urgency',
    short: 'Urgency',
    description: 'Category base urgency (catalogue) plus a gap-type modifier: missing +8, damaged +15, insufficient +4, maintenance +0.',
  },
  condition: {
    label: 'Infrastructure condition',
    short: 'Condition',
    description: 'Asset condition deficit = 100 − condition score. A missing facility scores 100 (nothing exists to serve residents).',
  },
  coverage_deficit: {
    label: 'Development coverage deficit',
    short: 'Coverage deficit',
    description: 'Unserved share = 100 − coverage %. When coverage is not recorded for a missing facility it is treated as 0% covered.',
  },
};

export const URGENCY_MODIFIER: Record<GapType, number> = {
  missing: 8,
  damaged: 15,
  insufficient: 4,
  poor_maintenance: 0,
  unverified_data: 0,
};

export const PRIORITY_BANDS = [
  { key: 'critical', label: 'Critical', min: 80, color: '#F87171', bg: '#2E1517' },
  { key: 'high', label: 'High', min: 65, color: '#F5C451', bg: '#2A2213' },
  { key: 'moderate', label: 'Moderate', min: 50, color: '#2DD4BF', bg: '#0D2A2D' },
  { key: 'low', label: 'Low', min: 0, color: '#4ADE80', bg: '#10261A' },
] as const;
export type PriorityBand = (typeof PRIORITY_BANDS)[number]['key'];

export const PRIORITY_BAND_LABEL: Record<PriorityBand, string> = {
  critical: 'Critical',
  high: 'High',
  moderate: 'Moderate',
  low: 'Low',
};

// --- Gap taxonomy ----------------------------------------------------------

export const GAP_TYPES = ['missing', 'insufficient', 'damaged', 'poor_maintenance', 'unverified_data'] as const;
export type GapType = (typeof GAP_TYPES)[number];

export const GAP_TYPE_LABELS: Record<GapType, string> = {
  missing: 'Missing',
  insufficient: 'Insufficient',
  damaged: 'Damaged / non-functional',
  poor_maintenance: 'Poor maintenance',
  unverified_data: 'Unverified (data unavailable)',
};

export const AVAILABILITY_OPTIONS = [
  { value: 'verified', label: 'Verified (field verified)' },
  { value: 'field_reported', label: 'Field reported' },
  { value: 'unavailable', label: 'Unavailable — not surveyed' },
] as const;

export const SERVICE_STATUS_OPTIONS = [
  { value: 'adequate', label: 'Adequate' },
  { value: 'insufficient', label: 'Insufficient' },
  { value: 'deficient', label: 'Deficient / missing' },
  { value: 'damaged', label: 'Damaged / non-functional' },
  { value: 'unknown', label: 'Unknown' },
] as const;

export type Availability = (typeof AVAILABILITY_OPTIONS)[number]['value'];
export type ServiceStatus = (typeof SERVICE_STATUS_OPTIONS)[number]['value'];

export const ASSESSMENT_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  under_review: 'Under review',
  approved: 'Approved',
};

export const PROPOSAL_STATUS_LABELS: Record<string, string> = {
  proposed: 'Proposed',
  submitted: 'Submitted for review',
  under_review: 'Under review',
  approved: 'Approved',
  rejected: 'Rejected',
  revision_requested: 'Revision requested',
};

export const DECISION_LABELS: Record<string, string> = {
  submitted: 'Submitted for review',
  under_review: 'Taken up for review',
  approved: 'Approved',
  rejected: 'Rejected',
  revision_requested: 'Revision requested',
};

export const ASSET_STATUS_LABELS: Record<string, string> = {
  functional: 'Functional',
  partially_functional: 'Partially functional',
  non_functional: 'Non-functional',
  under_construction: 'Under construction',
};

export const DATA_GAP_NOTE =
  'No verified information is recorded for this category. This is a data gap, not a verified deficiency. Schedule a field survey before proposing works.';

// --- Infrastructure category catalogue -------------------------------------

export interface CategorySeed {
  code: string;
  name: string;
  icon: string;
  unit: string;
  baseUrgency: number;
  defaultCost: number;
  description: string;
  standard: string;
  works: Record<'missing' | 'insufficient' | 'damaged' | 'poor_maintenance', string>;
  impact: string;
}

export const CATEGORY_SEED: CategorySeed[] = [
  {
    code: 'drinking_water',
    name: 'Drinking Water',
    icon: 'droplet',
    unit: 'piped water scheme / functional source',
    baseUrgency: 88,
    defaultCost: 1450000,
    description: 'Piped water supply, hand pumps, borewells and storage for household drinking water.',
    standard: 'At least one functional source per 250 residents; household tap connection for every household.',
    works: {
      missing: 'Sink a new borewell and lay a piped water supply scheme with household tap connections',
      insufficient: 'Augment the water source and extend the piped network to uncovered households',
      damaged: 'Repair or replace the failed water source, pump and storage infrastructure',
      poor_maintenance: 'Rehabilitate and maintain the existing drinking water scheme',
    },
    impact: 'Reduces water collection time, water-borne illness and drudgery for women and girls.',
  },
  {
    code: 'roads',
    name: 'Roads & Connectivity',
    icon: 'road',
    unit: 'km of all-weather road',
    baseUrgency: 82,
    defaultCost: 4800000,
    description: 'All-weather approach roads, internal village roads, culverts and bridges.',
    standard: 'Every habitation connected by an all-weather road; at least 3 m carriage width.',
    works: {
      missing: 'Construct an all-weather approach road connecting the habitations to the main road network',
      insufficient: 'Widen and strengthen the existing village road with side drains and culverts',
      damaged: 'Repair damaged road stretches, culverts and causeways',
      poor_maintenance: 'Take up periodic maintenance and surfacing of the existing road',
    },
    impact: 'Improves access to markets, schools, health centres and emergency services, and lowers transport cost.',
  },
  {
    code: 'drainage',
    name: 'Drainage',
    icon: 'drain',
    unit: 'km of covered drain',
    baseUrgency: 70,
    defaultCost: 2200000,
    description: 'Storm-water drains, covered channels and outlets to prevent waterlogging.',
    standard: 'Covered drainage along all inhabited lanes with safe disposal outlets.',
    works: {
      missing: 'Construct a covered storm-water drainage network along inhabited lanes',
      insufficient: 'Extend drainage lines to uncovered lanes and connect to the outlet',
      damaged: 'Repair collapsed drain sections and rebuild outlets',
      poor_maintenance: 'Desilt and maintain the existing drainage network',
    },
    impact: 'Prevents waterlogging, mosquito breeding and damage to roads and houses.',
  },
  {
    code: 'streetlights',
    name: 'Street Lighting',
    icon: 'bulb',
    unit: 'solar street light poles',
    baseUrgency: 68,
    defaultCost: 1250000,
    description: 'Solar or grid street lights on main lanes, junctions and public buildings.',
    standard: 'One street light every 30 m on main lanes; all junctions lit.',
    works: {
      missing: 'Install solar street lights on main lanes, junctions and around public buildings',
      insufficient: 'Add solar street light poles in unlit lanes and dark spots',
      damaged: 'Replace failed street light poles, batteries and luminaires',
      poor_maintenance: 'Repair and maintain the existing street lighting',
    },
    impact: 'Improves safety for women, children and elderly residents after sunset.',
  },
  {
    code: 'sanitation',
    name: 'Sanitation',
    icon: 'toilet',
    unit: 'household / community sanitation units',
    baseUrgency: 76,
    defaultCost: 1800000,
    description: 'Household toilets, community sanitary complexes and safe waste disposal.',
    standard: 'Every household has access to a functional toilet; at least one community unit.',
    works: {
      missing: 'Construct household and community sanitation units with water connection',
      insufficient: 'Add sanitation units for households and habitations without access',
      damaged: 'Repair damaged toilets and the community sanitation complex',
      poor_maintenance: 'Repair and keep the existing sanitation units in usable condition',
    },
    impact: 'Improves hygiene and dignity, increases school attendance of girls and reduces open defecation.',
  },
  {
    code: 'waste_management',
    name: 'Waste Management',
    icon: 'bin',
    unit: 'collection & segregation system',
    baseUrgency: 62,
    defaultCost: 950000,
    description: 'Door-to-door collection, segregation sheds, composting and safe disposal.',
    standard: 'Segregated collection from all households and a composting or disposal facility.',
    works: {
      missing: 'Set up a village solid waste collection, segregation and composting system',
      insufficient: 'Add collection points, segregation sheds and composting units',
      damaged: 'Repair damaged waste collection and composting infrastructure',
      poor_maintenance: 'Operate and maintain the existing waste management system',
    },
    impact: 'Reduces open dumping and burning of waste and protects water sources.',
  },
  {
    code: 'education',
    name: 'Schools & Education',
    icon: 'school',
    unit: 'school / classroom block',
    baseUrgency: 72,
    defaultCost: 6500000,
    description: 'Anganwadi centres, primary and upper-primary school buildings and classrooms.',
    standard: 'A primary school within 1 km; safe building with water, toilets and electricity.',
    works: {
      missing: 'Construct a school building with safe drinking water, toilets and electricity',
      insufficient: 'Add classrooms, furniture and learning facilities to the existing school',
      damaged: 'Repair and structurally strengthen the existing school building',
      poor_maintenance: 'Repair, paint and maintain the existing school building and furniture',
    },
    impact: 'Improves enrolment, retention and learning outcomes, especially for girls.',
  },
  {
    code: 'healthcare',
    name: 'Healthcare',
    icon: 'health',
    unit: 'sub-health centre / health facility',
    baseUrgency: 80,
    defaultCost: 5500000,
    description: 'Sub-health centres, Ayushman Arogya Mandirs, medicines and diagnostics.',
    standard: 'A functional sub-health centre within 3 km with essential medicines and staff.',
    works: {
      missing: 'Set up a sub-health centre with essential medicines, diagnostics and staff quarters',
      insufficient: 'Upgrade the existing health facility with staff, diagnostics and beds',
      damaged: 'Repair and equip the existing health facility',
      poor_maintenance: 'Maintain and equip the existing health facility',
    },
    impact: 'Cuts travel for primary care and improves maternal and child health outcomes.',
  },
  {
    code: 'public_transport',
    name: 'Public Transport Access',
    icon: 'bus',
    unit: 'bus route / boarding point',
    baseUrgency: 58,
    defaultCost: 1600000,
    description: 'Bus connectivity, shared mobility and safe boarding points.',
    standard: 'At least two scheduled public transport trips per day to the block headquarters.',
    works: {
      missing: 'Start a demand-responsive bus route with a safe boarding point to the nearest town',
      insufficient: 'Add scheduled trips and improve the boarding point',
      damaged: 'Repair the damaged bus shelter and access path',
      poor_maintenance: 'Repair and maintain the existing bus shelter',
    },
    impact: 'Connects workers, students and patients to jobs, schools and health services.',
  },
  {
    code: 'community_infrastructure',
    name: 'Community Infrastructure',
    icon: 'community',
    unit: 'community centre / panchayat bhawan',
    baseUrgency: 48,
    defaultCost: 3200000,
    description: 'Panchayat bhawan, community hall, cremation ground and public spaces.',
    standard: 'One functional community space with water, toilets and disabled access.',
    works: {
      missing: 'Construct a multi-purpose community centre with toilets and utilities',
      insufficient: 'Expand the community space with toilets, kitchen and utilities',
      damaged: 'Repair the damaged community building',
      poor_maintenance: 'Repair and maintain the existing community building',
    },
    impact: 'Creates space for gram sabha meetings, training, self-help group activity and disaster shelter.',
  },
  {
    code: 'electricity',
    name: 'Electricity',
    icon: 'bolt',
    unit: 'LT network / distribution transformer',
    baseUrgency: 85,
    defaultCost: 2400000,
    description: 'Low-tension lines, distribution transformers and household connections.',
    standard: 'Every household connected; transformer capacity sufficient for peak load.',
    works: {
      missing: 'Extend the low-tension distribution network and provide new household connections',
      insufficient: 'Augment transformer capacity and provide new household connections',
      damaged: 'Repair damaged poles, conductors and the distribution transformer',
      poor_maintenance: 'Maintain the existing distribution network and transformer',
    },
    impact: 'Enables reliable lighting, irrigation pumps, cold storage and home-based enterprise.',
  },
  {
    code: 'irrigation',
    name: 'Irrigation & Water Harvesting',
    icon: 'irrigation',
    unit: 'hectares irrigated / harvesting structure',
    baseUrgency: 64,
    defaultCost: 2900000,
    description: 'Village ponds, check dams, canals and groundwater recharge structures.',
    standard: 'At least one functional irrigation or recharge structure per village.',
    works: {
      missing: 'Construct a village pond or check dam for irrigation and groundwater recharge',
      insufficient: 'Deepen and extend the existing irrigation source with distribution channels',
      damaged: 'Repair the damaged check dam, pond embankment or canal section',
      poor_maintenance: 'Desilt and maintain the existing irrigation structure',
    },
    impact: 'Improves crop security, farm income and groundwater recharge.',
  },
];

export const CATEGORY_BY_CODE: Record<string, CategorySeed> = Object.fromEntries(
  CATEGORY_SEED.map((c) => [c.code, c]),
);

export const SYNTHETIC_DATA_NOTICE =
  'Demonstration dataset for Kanniyakumari and Tirunelveli districts (and a partial hierarchy for Thoothukudi). Populations, coordinates, assets, costs and priority scores are illustrative and are not verified government statistics or official criteria. Other Tamil Nadu districts are reference entries for onboarding only.';

export const ENGINE_VERSION = 'pv-1.0';
