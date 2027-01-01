import { query, withTransaction, type Queryable } from '@/lib/db/client';
import { hasValidCoords } from '@/lib/geo';
import { num } from '@/lib/format';
import { parseFile, toText, toNumber, VILLAGE_TEMPLATE_COLUMNS, type CommitResult, type ImportPreview, type ImportRowResult, type ParsedFile } from '@/lib/services/geo-import';

// ===========================================================================
// Geographic master-data import for the administrative hierarchy:
// districts, blocks, panchayats and habitations (villages use geo-import.ts).
// Same rules: preview first, validate codes and parent-child links, mark all
// imported rows as pending verification, keep a rollback snapshot.
// ===========================================================================

export type MasterDataset = 'districts' | 'blocks' | 'panchayats' | 'habitations';
export type ImportDataset = 'villages' | MasterDataset;

export const IMPORT_DATASETS: ImportDataset[] = ['villages', 'blocks', 'panchayats', 'habitations', 'districts'];

export const DATASET_COLUMNS: Record<ImportDataset, readonly string[]> = {
  districts: ['code', 'name', 'headquarters', 'lat', 'lng'],
  blocks: ['code', 'name', 'district_code', 'lat', 'lng'],
  panchayats: ['code', 'name', 'block_code', 'lat', 'lng'],
  villages: VILLAGE_TEMPLATE_COLUMNS,
  habitations: ['code', 'name', 'village_code', 'lat', 'lng', 'households', 'population'],
};

export const DATASET_PARENT_LABEL: Record<ImportDataset, string | null> = {
  districts: null,
  blocks: 'district_code',
  panchayats: 'block_code',
  villages: 'panchayat_code',
  habitations: 'village_code',
};

export function isImportDataset(v: unknown): v is ImportDataset {
  return typeof v === 'string' && (IMPORT_DATASETS as string[]).includes(v);
}

function masterTable(dataset: MasterDataset): string {
  switch (dataset) {
    case 'districts':
      return 'districts';
    case 'blocks':
      return 'blocks';
    case 'panchayats':
      return 'panchayats';
    default:
      return 'habitations';
  }
}

interface ParentRef {
  id: number;
  lat: number;
  lng: number;
  districtId: number;
}

interface MasterRowInput {
  code: string;
  name: string;
  parentId: number | null;
  lat: number;
  lng: number;
  households: number;
  population: number;
  extra: string | null;
  districtId: number | null;
}

async function lookupParent(
  dataset: MasterDataset,
  parentCode: string,
  run: <T>(sql: string, params?: unknown[]) => Promise<T[]>,
): Promise<ParentRef | null> {
  if (dataset === 'blocks') {
    const rows = await run<{ id: number; lat: number; lng: number }>(`SELECT id, lat, lng FROM districts WHERE upper(code) = $1`, [parentCode]);
    return rows[0] ? { id: Number(rows[0].id), lat: num(rows[0].lat), lng: num(rows[0].lng), districtId: Number(rows[0].id) } : null;
  }
  if (dataset === 'panchayats') {
    const rows = await run<{ id: number; lat: number; lng: number; district_id: number }>(`SELECT b.id, b.lat, b.lng, b.district_id FROM blocks b WHERE upper(b.code) = $1`, [parentCode]);
    return rows[0] ? { id: Number(rows[0].id), lat: num(rows[0].lat), lng: num(rows[0].lng), districtId: Number(rows[0].district_id) } : null;
  }
  if (dataset === 'habitations') {
    const rows = await run<{ id: number; lat: number; lng: number; district_id: number }>(
      `SELECT v.id, v.lat, v.lng, b.district_id FROM villages v JOIN panchayats p ON p.id = v.panchayat_id JOIN blocks b ON b.id = p.block_id WHERE upper(v.code) = $1`,
      [parentCode],
    );
    return rows[0] ? { id: Number(rows[0].id), lat: num(rows[0].lat), lng: num(rows[0].lng), districtId: Number(rows[0].district_id) } : null;
  }
  return null;
}

interface MasterValidation {
  rows: ImportRowResult[];
  inserts: MasterRowInput[];
  updates: (MasterRowInput & { existingId: number })[];
  errors: number;
}

async function validateMasterRecords(
  dataset: MasterDataset,
  records: Record<string, unknown>[],
  extDb?: Queryable,
): Promise<MasterValidation> {
  const run = async <T,>(sql: string, params?: unknown[]): Promise<T[]> => {
    if (extDb) {
      const res = await extDb.query<T>(sql, params);
      return res.rows;
    }
    return query<T>(sql, params);
  };
  const table = masterTable(dataset);
  const existingRows = await run<{ id: number; code: string }>(`SELECT id, code FROM ${table}`);
  const existing = new Map(existingRows.map((r) => [String(r.code).toUpperCase(), Number(r.id)]));
  const parentLabel = DATASET_PARENT_LABEL[dataset];
  const seen = new Set<string>();
  const rows: ImportRowResult[] = [];
  const inserts: MasterRowInput[] = [];
  const updates: (MasterRowInput & { existingId: number })[] = [];
  let errors = 0;

  for (let idx = 0; idx < records.length; idx++) {
    const raw = records[idx];
    const rowNo = idx + 2;
    const code = (toText(raw.code) ?? '').toUpperCase();
    const name = toText(raw.name);
    const messages: string[] = [];
    if (!code) messages.push('Missing code.');
    if (!name) messages.push('Missing name.');
    if (code && !/^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(code)) messages.push('Code must be 2-40 characters of letters, digits, hyphen or underscore.');
    if (code && seen.has(code)) messages.push(`Duplicate code "${code}" in this file.`);
    if (code) seen.add(code);

    const lat = toNumber(raw.lat);
    const lng = toNumber(raw.lng);
    if (lat === null || lng === null) messages.push('lat and lng must be numeric WGS84 coordinates.');
    else if (!hasValidCoords(lat, lng)) messages.push('lat/lng are outside valid WGS84 ranges.');

    let parentId: number | null = null;
    let districtId: number | null = null;
    if (parentLabel) {
      const pCode = (toText(raw[parentLabel]) ?? '').toUpperCase();
      if (!pCode) messages.push(`Missing ${parentLabel}.`);
      else {
        const parent = await lookupParent(dataset, pCode, run);
        if (!parent) messages.push(`${parentLabel} "${pCode}" does not exist. Import the parent level first.`);
        else {
          parentId = parent.id;
          districtId = parent.districtId;
          if (lat !== null && lng !== null && (Math.abs(lat - parent.lat) > 0.8 || Math.abs(lng - parent.lng) > 0.8)) {
            messages.push('Coordinates look far outside the parent unit; check lat/lng order (lat first).');
          }
        }
      }
    }

    const households = dataset === 'habitations' ? toNumber(raw.households) ?? 0 : 0;
    const population = dataset === 'habitations' ? toNumber(raw.population) ?? 0 : 0;
    if (dataset === 'habitations') {
      if (!Number.isInteger(households) || households < 0) messages.push('households must be a non-negative integer.');
      if (!Number.isInteger(population) || population < 0) messages.push('population must be a non-negative integer.');
      if (population > 0 && households > 0 && population < households) messages.push('population is lower than households; check the figures.');
    }

    const rowResult: ImportRowResult = { row: rowNo, code: code || '—', name: name ?? '—', action: 'create', messages };
    if (messages.length > 0 || !name || lat === null || lng === null) {
      rowResult.action = 'error';
      errors += 1;
      rows.push(rowResult);
      continue;
    }
    const isUpdate = existing.has(code);
    rowResult.action = isUpdate ? 'update' : 'create';
    const input: MasterRowInput = {
      code,
      name: name.slice(0, 160),
      parentId,
      lat,
      lng,
      households,
      population,
      extra: dataset === 'districts' ? toText(raw.headquarters) : null,
      districtId,
    };
    if (isUpdate) updates.push({ ...input, existingId: existing.get(code)! });
    else inserts.push(input);
    rows.push(rowResult);
  }
  return { rows, inserts, updates, errors };
}

export async function previewMasterImport(dataset: MasterDataset, filename: string, buffer: Buffer): Promise<ImportPreview> {
  try {
    const parsed = await parseFile(filename, buffer);
    if (parsed.records.length === 0) {
      return { ok: false, format: parsed.format, total: 0, valid: 0, creates: 0, updates: 0, errors: 0, rows: [], warnings: [], fatal: 'No data rows were found in the file.' };
    }
    if (parsed.records.length > 2000) {
      return { ok: false, format: parsed.format, total: parsed.records.length, valid: 0, creates: 0, updates: 0, errors: 0, rows: [], warnings: [], fatal: 'Too many rows in one import (maximum 2000).' };
    }
    const v = await validateMasterRecords(dataset, parsed.records);
    const warnings: string[] = [];
    const expected = DATASET_COLUMNS[dataset];
    const has = (k: string) => !!parsed.records[0] && Object.prototype.hasOwnProperty.call(parsed.records[0], k);
    if (!has('code') || !has('name')) warnings.push('The file needs "code" and "name" columns. Download the template to see the expected column names.');
    const parentLabel = DATASET_PARENT_LABEL[dataset];
    if (parentLabel && !has(parentLabel)) warnings.push(`No "${parentLabel}" column was found. Every row needs a parent code from the template.`);
    const missing = expected.filter((c) => !has(c) && c !== 'households' && c !== 'population');
    if (missing.length > 0 && has('code')) warnings.push(`Missing column(s): ${missing.join(', ')}.`);
    return {
      ok: v.errors === 0,
      format: parsed.format,
      total: v.rows.length,
      valid: v.rows.length - v.errors,
      creates: v.inserts.length,
      updates: v.updates.length,
      errors: v.errors,
      rows: v.rows.slice(0, 500),
      warnings,
    };
  } catch (e) {
    return { ok: false, format: 'csv', total: 0, valid: 0, creates: 0, updates: 0, errors: 0, rows: [], warnings: [], fatal: e instanceof Error ? e.message : 'Could not read the file.' };
  }
}

const MASTER_SNAPSHOT_COLUMNS: Record<MasterDataset, string[]> = {
  districts: ['name', 'headquarters', 'lat', 'lng', 'is_synthetic', 'data_source', 'verification_status'],
  blocks: ['district_id', 'name', 'lat', 'lng', 'geo_source', 'geo_verified'],
  panchayats: ['block_id', 'name', 'lat', 'lng', 'geo_source', 'geo_verified'],
  habitations: ['village_id', 'name', 'lat', 'lng', 'households', 'population', 'geo_source', 'geo_verified', 'is_synthetic'],
};

export async function commitMasterImport(
  dataset: MasterDataset,
  filename: string,
  buffer: Buffer,
  actor: { id: number; name: string },
): Promise<CommitResult> {
  let parsed: ParsedFile;
  try {
    parsed = await parseFile(filename, buffer);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Could not read the file.' };
  }
  if (parsed.records.length === 0) return { ok: false, error: 'No data rows were found in the file.' };
  if (parsed.records.length > 2000) return { ok: false, error: 'Too many rows in one import (maximum 2000).' };

  const sourceLabel = `Admin import — ${filename} — pending verification`;
  const table = masterTable(dataset);
  try {
    return await withTransaction(async (q) => {
      const v = await validateMasterRecords(dataset, parsed.records, q);
      if (v.errors > 0) return { ok: false as const, error: `${v.errors} row(s) failed validation. Fix them and run the preview again before importing.`, skipped: v.errors };

      const batchDistrict = v.inserts.find((r) => r.districtId != null)?.districtId ?? v.updates.find((r) => r.districtId != null)?.districtId ?? null;
      const imp = await q.query<{ id: number }>(
        `INSERT INTO data_imports (user_id, user_name, dataset, district_id, filename, format, total_rows, imported_rows, skipped_rows, error_rows, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,0,0,'committed') RETURNING id`,
        [actor.id, actor.name, dataset, batchDistrict, filename, parsed.format, v.rows.length, v.inserts.length + v.updates.length],
      );
      const importId = imp.rows[0].id;
      let batchDistrictId = batchDistrict;
      const createdCodes: string[] = [];
      const previous: { code: string; before: Record<string, unknown> }[] = [];
      const snap = MASTER_SNAPSHOT_COLUMNS[dataset].join(', ');

      for (const u of v.updates) {
        const before = await q.query<Record<string, unknown>>(`SELECT ${snap} FROM ${table} WHERE id = $1`, [u.existingId]);
        if (before.rows[0]) previous.push({ code: u.code, before: before.rows[0] });
        if (dataset === 'districts') {
          await q.query(
            `UPDATE districts SET name=$2, headquarters=$3, lat=$4, lng=$5, is_synthetic=false, data_source=$6, verification_status='imported_unverified', import_batch_id=$7, updated_at=now() WHERE id=$1`,
            [u.existingId, u.name, u.extra, u.lat, u.lng, sourceLabel, importId],
          );
        } else if (dataset === 'blocks') {
          await q.query(
            `UPDATE blocks SET district_id=$2, name=$3, lat=$4, lng=$5, geo_source='admin_import', geo_verified=false, import_batch_id=$6, updated_at=now() WHERE id=$1`,
            [u.existingId, u.parentId, u.name, u.lat, u.lng, importId],
          );
        } else if (dataset === 'panchayats') {
          await q.query(
            `UPDATE panchayats SET block_id=$2, name=$3, lat=$4, lng=$5, geo_source='admin_import', geo_verified=false, import_batch_id=$6, updated_at=now() WHERE id=$1`,
            [u.existingId, u.parentId, u.name, u.lat, u.lng, importId],
          );
        } else {
          await q.query(
            `UPDATE habitations SET village_id=$2, name=$3, lat=$4, lng=$5, households=$6, population=$7, geo_source='admin_import', geo_verified=false, is_synthetic=false, import_batch_id=$8, updated_at=now() WHERE id=$1`,
            [u.existingId, u.parentId, u.name, u.lat, u.lng, u.households, u.population, importId],
          );
        }
      }

      for (const ins of v.inserts) {
        if (dataset === 'districts') {
          const res = await q.query<{ id: number }>(
            `INSERT INTO districts (code, name, state, state_code, headquarters, lat, lng, is_synthetic, data_source, verification_status, import_batch_id)
             VALUES ($1,$2,'Tamil Nadu','TN',$3,$4,$5,false,$6,'imported_unverified',$7) RETURNING id`,
            [ins.code, ins.name, ins.extra, ins.lat, ins.lng, sourceLabel, importId],
          );
          if (batchDistrictId == null) batchDistrictId = res.rows[0].id;
        } else if (dataset === 'blocks') {
          await q.query(
            `INSERT INTO blocks (district_id, code, name, lat, lng, geo_source, geo_verified, import_batch_id) VALUES ($1,$2,$3,$4,$5,'admin_import',false,$6)`,
            [ins.parentId, ins.code, ins.name, ins.lat, ins.lng, importId],
          );
        } else if (dataset === 'panchayats') {
          await q.query(
            `INSERT INTO panchayats (block_id, code, name, lat, lng, geo_source, geo_verified, import_batch_id) VALUES ($1,$2,$3,$4,$5,'admin_import',false,$6)`,
            [ins.parentId, ins.code, ins.name, ins.lat, ins.lng, importId],
          );
        } else {
          await q.query(
            `INSERT INTO habitations (village_id, code, name, lat, lng, households, population, geo_source, geo_verified, is_synthetic, import_batch_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7,'admin_import',false,false,$8)`,
            [ins.parentId, ins.code, ins.name, ins.lat, ins.lng, ins.households, ins.population, importId],
          );
        }
        createdCodes.push(ins.code);
      }

      await q.query(
        `UPDATE data_imports SET district_id = $2, summary = $3::jsonb, created_village_codes = $4::jsonb, previous_values = $5::jsonb WHERE id = $1`,
        [
          importId,
          dataset === 'districts' ? batchDistrictId : batchDistrict,
          JSON.stringify({ dataset, createdCodes, updatedCodes: previous.map((p) => p.code), at: new Date().toISOString() }),
          JSON.stringify(createdCodes),
          JSON.stringify(previous),
        ],
      );
      return { ok: true as const, importId, imported: v.inserts.length + v.updates.length, created: v.inserts.length, updated: v.updates.length };
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Import failed.' };
  }
}

/** Roll back a hierarchy import (blocks, panchayats, habitations, districts). */
export async function rollbackMasterImport(
  q: Queryable,
  row: Record<string, unknown>,
): Promise<{ removed: number; restored: number }> {
  const dataset = String(row.dataset) as MasterDataset;
  const table = masterTable(dataset);
  const created = (Array.isArray(row.created_village_codes) ? row.created_village_codes : []) as string[];
  const previous = (Array.isArray(row.previous_values) ? row.previous_values : []) as { code: string; before: Record<string, unknown> }[];

  let removed = 0;
  for (const code of created) {
    const rec = await q.query<{ id: number }>(`SELECT id FROM ${table} WHERE upper(code) = $1`, [String(code).toUpperCase()]);
    if (!rec.rows[0]) continue;
    const id = rec.rows[0].id;
    let hasChildren = false;
    if (dataset === 'districts') hasChildren = num((await q.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM blocks WHERE district_id = $1`, [id])).rows[0]?.c) > 0;
    else if (dataset === 'blocks') hasChildren = num((await q.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM panchayats WHERE block_id = $1`, [id])).rows[0]?.c) > 0;
    else if (dataset === 'panchayats') hasChildren = num((await q.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM villages WHERE panchayat_id = $1`, [id])).rows[0]?.c) > 0;
    if (hasChildren) continue;
    await q.query(`DELETE FROM ${table} WHERE id = $1`, [id]);
    removed += 1;
  }

  let restored = 0;
  for (const p of previous) {
    const rec = await q.query<{ id: number }>(`SELECT id FROM ${table} WHERE upper(code) = $1`, [p.code.toUpperCase()]);
    if (!rec.rows[0]) continue;
    const id = rec.rows[0].id;
    const b = p.before;
    if (dataset === 'districts') {
      await q.query(
        `UPDATE districts SET name=$2, headquarters=$3, lat=$4, lng=$5, is_synthetic=$6, data_source=$7, verification_status=$8, updated_at=now() WHERE id=$1`,
        [id, b.name, b.headquarters, b.lat, b.lng, b.is_synthetic, b.data_source, b.verification_status],
      );
    } else if (dataset === 'blocks') {
      await q.query(`UPDATE blocks SET district_id=$2, name=$3, lat=$4, lng=$5, geo_source=$6, geo_verified=$7, updated_at=now() WHERE id=$1`, [id, b.district_id, b.name, b.lat, b.lng, b.geo_source, b.geo_verified]);
    } else if (dataset === 'panchayats') {
      await q.query(`UPDATE panchayats SET block_id=$2, name=$3, lat=$4, lng=$5, geo_source=$6, geo_verified=$7, updated_at=now() WHERE id=$1`, [id, b.block_id, b.name, b.lat, b.lng, b.geo_source, b.geo_verified]);
    } else {
      await q.query(
        `UPDATE habitations SET village_id=$2, name=$3, lat=$4, lng=$5, households=$6, population=$7, geo_source=$8, geo_verified=$9, is_synthetic=$10, updated_at=now() WHERE id=$1`,
        [id, b.village_id, b.name, b.lat, b.lng, b.households, b.population, b.geo_source, b.geo_verified, b.is_synthetic],
      );
    }
    restored += 1;
  }
  return { removed, restored };
}
