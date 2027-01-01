-- ===========================================================================
-- GRAMVISTA v4 — Tamil Nadu Infrastructure Intelligence Platform Upgrade
-- Additive migration: Tamil district names, development project tracking,
-- notification centre, and multi-strategy budget planning.
-- Existing records remain untouched and valid.
-- ===========================================================================

-- Tamil script name for every district
ALTER TABLE districts ADD COLUMN IF NOT EXISTS name_ta text;

-- Multi-strategy planning support on budget scenarios
ALTER TABLE budget_scenarios
  ADD COLUMN IF NOT EXISTS strategy text NOT NULL DEFAULT 'balanced'
  CHECK (strategy IN ('balanced', 'urgency', 'population', 'equity', 'basic_services', 'cost_efficient'));

-- Development projects tracking module
CREATE TABLE IF NOT EXISTS development_projects (
  id serial PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  district_id integer NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
  block_id integer REFERENCES blocks(id) ON DELETE SET NULL,
  panchayat_id integer REFERENCES panchayats(id) ON DELETE SET NULL,
  village_id integer REFERENCES villages(id) ON DELETE SET NULL,
  category_id integer REFERENCES infrastructure_categories(id) ON DELETE SET NULL,
  proposal_id integer REFERENCES development_proposals(id) ON DELETE SET NULL,
  implementing_agency text,
  funding_source text,
  estimated_cost_inr numeric(14,2) NOT NULL DEFAULT 0 CHECK (estimated_cost_inr >= 0),
  approved_amount_inr numeric(14,2) NOT NULL DEFAULT 0 CHECK (approved_amount_inr >= 0),
  spent_amount_inr numeric(14,2) NOT NULL DEFAULT 0 CHECK (spent_amount_inr >= 0),
  progress_pct integer NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'tendered', 'in_progress', 'on_hold', 'completed', 'cancelled')),
  start_date date,
  expected_completion date,
  actual_completion date,
  milestones jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes text,
  is_synthetic boolean NOT NULL DEFAULT false,
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_projects_district ON development_projects(district_id);
CREATE INDEX IF NOT EXISTS idx_projects_village ON development_projects(village_id);
CREATE INDEX IF NOT EXISTS idx_projects_status ON development_projects(status);
CREATE INDEX IF NOT EXISTS idx_projects_updated ON development_projects(updated_at DESC);

-- Notification centre
CREATE TABLE IF NOT EXISTS notifications (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'info'
    CHECK (type IN ('info', 'assignment', 'proposal', 'approval', 'import', 'project', 'security')),
  title text NOT NULL,
  message text NOT NULL,
  link text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, is_read, created_at DESC);

-- Helpful query performance indexes
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_proposals_score ON development_proposals(priority_score DESC);
CREATE INDEX IF NOT EXISTS idx_villages_geo ON villages(lat, lng);
