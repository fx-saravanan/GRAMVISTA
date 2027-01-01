-- ===========================================================================
-- GRAMVISTA — core relational schema (PostgreSQL / PGlite compatible)
-- All geographic coordinates are WGS84 decimal degrees (lat, lng).
-- See db/postgis.sql for optional PostGIS geometry columns on full PostgreSQL.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Administrative hierarchy: District -> Block -> Panchayat -> Village -> Habitation
-- ---------------------------------------------------------------------------
CREATE TABLE districts (
  id serial PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  state text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  is_synthetic boolean NOT NULL DEFAULT true,
  data_source text NOT NULL DEFAULT 'GRAMVISTA synthetic demonstration dataset v1',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE blocks (
  id serial PRIMARY KEY,
  district_id integer NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL
);
CREATE INDEX idx_blocks_district ON blocks(district_id);

CREATE TABLE panchayats (
  id serial PRIMARY KEY,
  block_id integer NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL
);
CREATE INDEX idx_panchayats_block ON panchayats(block_id);

CREATE TABLE villages (
  id serial PRIMARY KEY,
  panchayat_id integer NOT NULL REFERENCES panchayats(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  households integer NOT NULL CHECK (households >= 0),
  population integer NOT NULL CHECK (population >= 0),
  sc_st_population integer NOT NULL DEFAULT 0 CHECK (sc_st_population >= 0),
  literacy_rate numeric(5,2) NOT NULL DEFAULT 60 CHECK (literacy_rate BETWEEN 0 AND 100),
  female_literacy_rate numeric(5,2) CHECK (female_literacy_rate BETWEEN 0 AND 100),
  primary_occupation text,
  nearest_town_km numeric(6,1),
  geo_source text NOT NULL DEFAULT 'synthetic_demo',
  geo_verified boolean NOT NULL DEFAULT false,
  data_source text NOT NULL DEFAULT 'GRAMVISTA synthetic demonstration dataset v1',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_villages_panchayat ON villages(panchayat_id);

CREATE TABLE habitations (
  id serial PRIMARY KEY,
  village_id integer NOT NULL REFERENCES villages(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  households integer NOT NULL CHECK (households >= 0),
  population integer NOT NULL CHECK (population >= 0),
  sc_st_population integer NOT NULL DEFAULT 0,
  distance_to_main_road_km numeric(5,1),
  geo_source text NOT NULL DEFAULT 'synthetic_demo',
  is_synthetic boolean NOT NULL DEFAULT true
);
CREATE INDEX idx_habitations_village ON habitations(village_id);

-- ---------------------------------------------------------------------------
-- Users, sessions, audit
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id serial PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('super_admin','district_officer','block_officer','panchayat_officer')),
  district_id integer REFERENCES districts(id) ON DELETE SET NULL,
  block_id integer REFERENCES blocks(id) ON DELETE SET NULL,
  panchayat_id integer REFERENCES panchayats(id) ON DELETE SET NULL,
  designation text,
  phone text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE sessions (
  id serial PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  ip text,
  user_agent text
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE audit_logs (
  id serial PRIMARY KEY,
  user_id integer REFERENCES users(id) ON DELETE SET NULL,
  user_name text,
  user_role text,
  action text NOT NULL,
  entity_type text,
  entity_id text,
  summary text,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_created ON audit_logs(created_at DESC);

-- ---------------------------------------------------------------------------
-- Infrastructure catalogue, assets, assessments
-- ---------------------------------------------------------------------------
CREATE TABLE infrastructure_categories (
  id serial PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  icon text NOT NULL,
  description text NOT NULL,
  unit text NOT NULL,
  base_urgency integer NOT NULL CHECK (base_urgency BETWEEN 0 AND 100),
  default_cost_inr numeric(14,2) NOT NULL DEFAULT 0,
  standard_note text,
  sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE infrastructure_assets (
  id serial PRIMARY KEY,
  village_id integer NOT NULL REFERENCES villages(id) ON DELETE CASCADE,
  habitation_id integer REFERENCES habitations(id) ON DELETE SET NULL,
  category_id integer NOT NULL REFERENCES infrastructure_categories(id),
  name text NOT NULL,
  asset_type text NOT NULL,
  status text NOT NULL CHECK (status IN ('functional','partially_functional','non_functional','under_construction')),
  condition_score integer NOT NULL CHECK (condition_score BETWEEN 0 AND 100),
  capacity text,
  installed_year integer,
  last_inspected_at date,
  lat double precision,
  lng double precision,
  notes text,
  data_status text NOT NULL DEFAULT 'field_reported' CHECK (data_status IN ('verified','field_reported','unverified'))
);
CREATE INDEX idx_assets_village ON infrastructure_assets(village_id);
CREATE INDEX idx_assets_category ON infrastructure_assets(category_id);

CREATE TABLE assessments (
  id serial PRIMARY KEY,
  village_id integer NOT NULL REFERENCES villages(id) ON DELETE CASCADE,
  round integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','under_review','approved')),
  assessed_by integer REFERENCES users(id) ON DELETE SET NULL,
  assessed_at timestamptz,
  submitted_at timestamptz,
  approved_at timestamptz,
  approved_by integer REFERENCES users(id) ON DELETE SET NULL,
  summary text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (village_id, round)
);

CREATE TABLE assessment_items (
  id serial PRIMARY KEY,
  assessment_id integer NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  category_id integer NOT NULL REFERENCES infrastructure_categories(id),
  availability text NOT NULL DEFAULT 'unavailable' CHECK (availability IN ('verified','field_reported','unavailable')),
  service_status text NOT NULL DEFAULT 'unknown' CHECK (service_status IN ('adequate','insufficient','deficient','damaged','unknown')),
  severity integer NOT NULL DEFAULT 0 CHECK (severity BETWEEN 0 AND 5),
  coverage_pct numeric(5,1) CHECK (coverage_pct BETWEEN 0 AND 100),
  condition_score integer CHECK (condition_score BETWEEN 0 AND 100),
  households_affected integer CHECK (households_affected >= 0),
  population_affected integer CHECK (population_affected >= 0),
  evidence_note text,
  proposed_intervention text,
  estimated_cost_inr numeric(14,2) CHECK (estimated_cost_inr >= 0),
  cost_basis text,
  updated_by integer REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assessment_id, category_id)
);
CREATE INDEX idx_assessment_items_assessment ON assessment_items(assessment_id);

-- ---------------------------------------------------------------------------
-- Gaps, priority, proposals
-- ---------------------------------------------------------------------------
CREATE TABLE infrastructure_gaps (
  id serial PRIMARY KEY,
  village_id integer NOT NULL REFERENCES villages(id) ON DELETE CASCADE,
  assessment_id integer NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  category_id integer NOT NULL REFERENCES infrastructure_categories(id),
  gap_type text NOT NULL CHECK (gap_type IN ('missing','insufficient','damaged','poor_maintenance','unverified_data')),
  is_data_gap boolean NOT NULL DEFAULT false,
  severity integer NOT NULL DEFAULT 0 CHECK (severity BETWEEN 0 AND 5),
  coverage_pct numeric(5,1),
  condition_score integer,
  households_affected integer NOT NULL DEFAULT 0,
  population_affected integer NOT NULL DEFAULT 0,
  evidence text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','addressed','dismissed')),
  priority_score numeric(5,1),
  priority_band text CHECK (priority_band IN ('critical','high','moderate','low')),
  factor_scores jsonb,
  detected_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assessment_id, category_id)
);
CREATE INDEX idx_gaps_village ON infrastructure_gaps(village_id);
CREATE INDEX idx_gaps_priority ON infrastructure_gaps(priority_score DESC);

CREATE TABLE priority_configs (
  id serial PRIMARY KEY,
  version integer NOT NULL,
  name text NOT NULL,
  weights jsonb NOT NULL,
  is_active boolean NOT NULL DEFAULT false,
  note text,
  updated_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE village_priorities (
  id serial PRIMARY KEY,
  village_id integer NOT NULL UNIQUE REFERENCES villages(id) ON DELETE CASCADE,
  assessment_id integer REFERENCES assessments(id) ON DELETE CASCADE,
  config_id integer REFERENCES priority_configs(id) ON DELETE SET NULL,
  score numeric(5,1) NOT NULL CHECK (score BETWEEN 0 AND 100),
  band text NOT NULL CHECK (band IN ('critical','high','moderate','low')),
  rank integer,
  factor_scores jsonb NOT NULL,
  evidence jsonb NOT NULL,
  verified_gaps integer NOT NULL DEFAULT 0,
  data_gaps integer NOT NULL DEFAULT 0,
  computed_at timestamptz NOT NULL DEFAULT now(),
  engine_version text NOT NULL DEFAULT 'pv-1.0'
);
CREATE INDEX idx_village_priorities_score ON village_priorities(score DESC);

CREATE TABLE development_proposals (
  id serial PRIMARY KEY,
  village_id integer NOT NULL REFERENCES villages(id) ON DELETE CASCADE,
  gap_id integer REFERENCES infrastructure_gaps(id) ON DELETE SET NULL,
  assessment_id integer REFERENCES assessments(id) ON DELETE SET NULL,
  category_id integer NOT NULL REFERENCES infrastructure_categories(id),
  code text NOT NULL UNIQUE,
  title text NOT NULL,
  problem_statement text NOT NULL,
  evidence text NOT NULL,
  intervention text NOT NULL,
  expected_beneficiaries integer NOT NULL CHECK (expected_beneficiaries >= 0),
  households_benefited integer NOT NULL DEFAULT 0,
  estimated_cost_inr numeric(14,2) NOT NULL CHECK (estimated_cost_inr >= 0),
  priority_score numeric(5,1) NOT NULL,
  priority_band text NOT NULL CHECK (priority_band IN ('critical','high','moderate','low')),
  expected_impact text NOT NULL,
  explanation text NOT NULL,
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','submitted','under_review','approved','rejected','revision_requested')),
  generated_by integer REFERENCES users(id) ON DELETE SET NULL,
  generated_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (village_id, category_id)
);
CREATE INDEX idx_proposals_village ON development_proposals(village_id);
CREATE INDEX idx_proposals_status ON development_proposals(status);

CREATE TABLE approval_records (
  id serial PRIMARY KEY,
  proposal_id integer NOT NULL REFERENCES development_proposals(id) ON DELETE CASCADE,
  officer_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  decision text NOT NULL CHECK (decision IN ('submitted','under_review','approved','rejected','revision_requested')),
  from_status text,
  to_status text NOT NULL,
  comment text,
  approved_cost_inr numeric(14,2),
  decided_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_approval_proposal ON approval_records(proposal_id);

-- ---------------------------------------------------------------------------
-- Budget scenarios, settings
-- ---------------------------------------------------------------------------
CREATE TABLE budget_scenarios (
  id serial PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  district_id integer REFERENCES districts(id) ON DELETE CASCADE,
  total_budget_inr numeric(14,2) NOT NULL CHECK (total_budget_inr >= 0),
  baseline_scenario_id integer REFERENCES budget_scenarios(id) ON DELETE SET NULL,
  is_synthetic boolean NOT NULL DEFAULT true,
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE budget_scenario_items (
  id serial PRIMARY KEY,
  scenario_id integer NOT NULL REFERENCES budget_scenarios(id) ON DELETE CASCADE,
  proposal_id integer NOT NULL REFERENCES development_proposals(id) ON DELETE CASCADE,
  rank integer NOT NULL,
  allocated_inr numeric(14,2) NOT NULL,
  decision text NOT NULL CHECK (decision IN ('funded','deferred')),
  beneficiary_share integer NOT NULL DEFAULT 0,
  priority_score numeric(5,1),
  UNIQUE (scenario_id, proposal_id)
);
CREATE INDEX idx_budget_items_scenario ON budget_scenario_items(scenario_id);

CREATE TABLE app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by integer REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Administrative geographic data imports (preview / commit / rollback trail)
-- ---------------------------------------------------------------------------
CREATE TABLE data_imports (
  id serial PRIMARY KEY,
  user_id integer REFERENCES users(id) ON DELETE SET NULL,
  user_name text,
  dataset text NOT NULL DEFAULT 'villages',
  filename text,
  format text NOT NULL,
  total_rows integer NOT NULL DEFAULT 0,
  imported_rows integer NOT NULL DEFAULT 0,
  skipped_rows integer NOT NULL DEFAULT 0,
  error_rows integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'committed' CHECK (status IN ('committed','failed','rolled_back')),
  summary jsonb,
  created_village_codes jsonb,
  previous_values jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_data_imports_created ON data_imports(created_at DESC);
