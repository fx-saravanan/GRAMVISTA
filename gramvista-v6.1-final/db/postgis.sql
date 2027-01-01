-- ===========================================================================
-- GRAMVISTA — OPTIONAL PostGIS add-on for a full PostgreSQL + PostGIS server
--
-- GRAMVISTA runs on PGlite (PostgreSQL compiled to WebAssembly), which does
-- not ship the PostGIS extension. The application stores WGS84 coordinates
-- as double precision (lat, lng) and runs spatial analysis (distance,
-- bounding-box filters) with portable SQL. Nothing in the application
-- requires this file.
--
-- On a full PostgreSQL server with PostGIS installed you can apply this file
-- to add indexed geometry columns that mirror the lat/lng columns, e.g.:
--   psql "$DATABASE_URL" -f db/postgis.sql
-- This script is provided as a migration path and is NOT exercised by the
-- embedded demo environment or by the automated tests.
-- ===========================================================================

CREATE EXTENSION IF NOT EXISTS postgis;

ALTER TABLE districts  ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326);
ALTER TABLE blocks     ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326);
ALTER TABLE panchayats ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326);
ALTER TABLE villages   ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326);
ALTER TABLE habitations ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326);
ALTER TABLE infrastructure_assets ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326);

UPDATE districts  SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326) WHERE geom IS NULL;
UPDATE blocks     SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326) WHERE geom IS NULL;
UPDATE panchayats SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326) WHERE geom IS NULL;
UPDATE villages   SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326) WHERE geom IS NULL;
UPDATE habitations SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326) WHERE geom IS NULL;
UPDATE infrastructure_assets SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326)
  WHERE geom IS NULL AND lat IS NOT NULL AND lng IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_districts_geom  ON districts  USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_blocks_geom     ON blocks     USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_panchayats_geom ON panchayats USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_villages_geom   ON villages   USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_habitations_geom ON habitations USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_assets_geom     ON infrastructure_assets USING GIST (geom);

-- Example: villages within 10 km of a growth centre (34 = 10 km x 1 deg = 111 km per degree)
-- SELECT v.* FROM villages v, districts d
--  WHERE d.code = 'DM-01' AND ST_DWithin(v.geom::geography, d.geom::geography, 10000);
