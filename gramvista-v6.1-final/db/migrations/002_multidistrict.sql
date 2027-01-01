-- ===========================================================================
-- GRAMVISTA — multi-district Tamil Nadu expansion (additive migration)
-- Adds provenance / verification fields to the geographic hierarchy and a
-- multi-district assignment table for officers. Existing rows keep valid
-- defaults; no existing record is deleted or rewritten.
-- ===========================================================================

-- Districts: state code, headquarters, official code, verification, import trail
ALTER TABLE districts ADD COLUMN IF NOT EXISTS state_code text NOT NULL DEFAULT 'TN';
ALTER TABLE districts ADD COLUMN IF NOT EXISTS headquarters text;
ALTER TABLE districts ADD COLUMN IF NOT EXISTS official_code text;
ALTER TABLE districts ADD COLUMN IF NOT EXISTS verification_status text NOT NULL DEFAULT 'synthetic_demo';
ALTER TABLE districts ADD COLUMN IF NOT EXISTS import_batch_id integer;
ALTER TABLE districts ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Blocks: provenance
ALTER TABLE blocks ADD COLUMN IF NOT EXISTS official_code text;
ALTER TABLE blocks ADD COLUMN IF NOT EXISTS geo_source text NOT NULL DEFAULT 'synthetic_demo';
ALTER TABLE blocks ADD COLUMN IF NOT EXISTS geo_verified boolean NOT NULL DEFAULT false;
ALTER TABLE blocks ADD COLUMN IF NOT EXISTS import_batch_id integer;
ALTER TABLE blocks ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Panchayats: provenance
ALTER TABLE panchayats ADD COLUMN IF NOT EXISTS official_code text;
ALTER TABLE panchayats ADD COLUMN IF NOT EXISTS geo_source text NOT NULL DEFAULT 'synthetic_demo';
ALTER TABLE panchayats ADD COLUMN IF NOT EXISTS geo_verified boolean NOT NULL DEFAULT false;
ALTER TABLE panchayats ADD COLUMN IF NOT EXISTS import_batch_id integer;
ALTER TABLE panchayats ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Villages: provenance and coordinate accuracy
ALTER TABLE villages ADD COLUMN IF NOT EXISTS official_code text;
ALTER TABLE villages ADD COLUMN IF NOT EXISTS coordinate_accuracy text NOT NULL DEFAULT 'approximate';
ALTER TABLE villages ADD COLUMN IF NOT EXISTS import_batch_id integer;

-- Habitations: provenance
ALTER TABLE habitations ADD COLUMN IF NOT EXISTS official_code text;
ALTER TABLE habitations ADD COLUMN IF NOT EXISTS geo_verified boolean NOT NULL DEFAULT false;
ALTER TABLE habitations ADD COLUMN IF NOT EXISTS import_batch_id integer;
ALTER TABLE habitations ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Import batches can be linked to a district (for district-level coverage)
ALTER TABLE data_imports ADD COLUMN IF NOT EXISTS district_id integer REFERENCES districts(id) ON DELETE SET NULL;

-- Multi-district assignment. A District Officer can be assigned one or more
-- districts. Super Administrators always have state-wide access; block and
-- panchayat officers are limited by their block / panchayat record.
CREATE TABLE IF NOT EXISTS user_districts (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  district_id integer NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, district_id)
);
CREATE INDEX IF NOT EXISTS idx_user_districts_user ON user_districts(user_id);

-- Backfill: every existing District Officer keeps their assigned district.
INSERT INTO user_districts (user_id, district_id)
SELECT id, district_id FROM users WHERE role = 'district_officer' AND district_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- Coverage lookup indexes
CREATE INDEX IF NOT EXISTS idx_blocks_district_id ON blocks(district_id);
CREATE INDEX IF NOT EXISTS idx_villages_code ON villages(code);
CREATE INDEX IF NOT EXISTS idx_data_imports_district ON data_imports(district_id);
