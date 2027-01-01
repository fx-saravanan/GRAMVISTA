import ExcelJS from 'exceljs';
import { query, withTransaction, type Queryable } from '@/lib/db/client';
import { hasValidCoords } from '@/lib/geo';
import { num } from '@/lib/format';

// ===========================================================================
// Geographic master-data import: CSV, JSON and Excel (.xlsx) for village
// records. Flow: preview (validate, no writes) -> commit (transaction) ->
// optional rollback. Every imported record is marked pending verification.
// ===========================================================================

export const VILLAGE_TEMPLATE_COLUMNS = [
  'code',
  'name',
  'panchayat_code',
  'lat',
  'lng',
  'households',
  'population',
  'sc_st_population',
  'literacy_rate',
  'female_literacy_rate',
  'primary_occupation',
  'nearest_town_km',
  'notes',
] as const;

export interface ImportRowInput {
  code: string;
  name: string;
  panchayat_code: string;
  lat: number;
  lng: number;
  households: number;
  population: number;
  sc_st_population: number;
  literacy_rate: number | null;
  female_literacy_rate: number | null;
  primary_occupation: string | null;
  nearest_town_km: number | null;
  notes: string | null;
}

export interface ImportRowResult {
  row: number;
  code: string;
  name: string;
  action: 'create' | 'update' | 'error';
  messages: string[];
}

export interface ImportPreview {
  ok: boolean;
  format: 'csv' | 'json' | 'xlsx';
  total: number;
  valid: number;
  creates: number;
  updates: number;
  errors: number;
  rows: ImportRowResult[];
  warnings: string[];
  fatal?: string;
}

export interface ParsedFile {
  format: 'csv' | 'json' | 'xlsx';
  records: Record<string, unknown>[];
}

function normalizeKey(k: string): string {
  return k.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function normalizeRecord(r: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) out[normalizeKey(k)] = v;
  return out;
}

/** Small CSV parser that supports quoted fields and escaped quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

export async function parseFile(filename: string, buffer: Buffer): Promise<ParsedFile> {
  const ext = (filename.split('.').pop() ?? '').toLowerCase();
  if (ext === 'json') {
    const data = JSON.parse(buffer.toString('utf8')) as unknown;
    const arr = Array.isArray(data)
      ? data
      : data && typeof data === 'object' && Array.isArray((data as { villages?: unknown[] }).villages)
        ? (data as { villages: unknown[] }).villages
        : data && typeof data === 'object' && Array.isArray((data as { rows?: unknown[] }).rows)
          ? (data as { rows: unknown[] }).rows
          : null;
    if (!arr) throw new Error('JSON must be an array of village objects, or an object with a "villages" array.');
    return { format: 'json', records: arr.map((r) => normalizeRecord((r ?? {}) as Record<string, unknown>)) };
  }
  if (ext === 'xlsx') {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    if (!ws) throw new Error('The Excel workbook has no worksheet.');
    const header: string[] = [];
    ws.getRow(1).eachCell((cell, col) => {
      header[col] = normalizeKey(String(cell.value ?? cell.text ?? ''));
    });
    const records: Record<string, unknown>[] = [];
    ws.eachRow((row, rowNum) => {
      if (rowNum === 1) return;
      const rec: Record<string, unknown> = {};
      let any = false;
      row.eachCell((cell, col) => {
        const key = header[col];
        if (!key) return;
        const val = cell.value;
        const text = val !== null && typeof val === 'object' && 'text' in (val as object) ? String((val as { text: string }).text) : val;
        rec[key] = text ?? null;
        if (text !== null && text !== undefined && String(text).trim() !== '') any = true;
      });
      if (any) records.push(rec);
    });
    return { format: 'xlsx', records };
  }
  if (ext === 'csv') {
    const table = parseCsv(buffer.toString('utf8'));
    if (table.length === 0) throw new Error('The CSV file is empty.');
    const header = table[0].map(normalizeKey);
    const records: Record<string, unknown>[] = [];
    for (let i = 1; i < table.length; i++) {
      const rec: Record<string, unknown> = {};
      header.forEach((h, idx) => {
        if (h) rec[h] = table[i][idx] ?? null;
      });
      records.push(rec);
    }
    return { format: 'csv', records };
  }
  throw new Error('Unsupported file type. Use .csv, .json or .xlsx.');
}

export function toText(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
}

export function toNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).replace(/,/g, '').trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

interface ValidationOutcome {
  rows: ImportRowResult[];
  inserts: ImportRowInput[];
  updates: (ImportRowInput & { existingId: number })[];
  errors: number;
}

async function validateRecords(records: Record<string, unknown>[], db?: Queryable): Promise<ValidationOutcome> {
  const q = {
    query: async <T,>(sql: string, params?: unknown[]): Promise<T[]> => {
      if (db) {
        const res = await db.query<T>(sql, params);
        return res.rows;
      }
      return query<T>(sql, params);
    },
  };
  const panchayatRows = await q.query<{ id: number; code: string; name: string; block_id: number; district_lat: number; district_lng: number }>(
    `SELECT p.id, p.code, p.name, p.block_id, d.lat AS district_lat, d.lng AS district_lng
       FROM panchayats p JOIN blocks b ON b.id = p.block_id JOIN districts d ON d.id = b.district_id`,
  );
  const panchayatByCode = new Map(panchayatRows.map((r) => [r.code.toUpperCase(), r]));
  const existingRows = await q.query<{ id: number; code: string }>(`SELECT id, code FROM villages`);
  const existing = new Map(existingRows.map((r) => [r.code.toUpperCase(), r.id]));

  const seen = new Set<string>();
  const rows: ImportRowResult[] = [];
  const inserts: ImportRowInput[] = [];
  const updates: (ImportRowInput & { existingId: number })[] = [];
  let errors = 0;

  records.forEach((raw, idx) => {
    const rowNo = idx + 2; // header is row 1
    const codeRaw = toText(raw.code);
    const name = toText(raw.name);
    const panCode = toText(raw.panchayat_code);
    const messages: string[] = [];
    const code = codeRaw ? codeRaw.toUpperCase() : '';

    if (!code) messages.push('Missing village code.');
    if (!name) messages.push('Missing village name.');
    if (!panCode) messages.push('Missing panchayat_code.');

    const pan = panCode ? panchayatByCode.get(panCode.toUpperCase()) : undefined;
    if (panCode && !pan) messages.push(`Panchayat code "${panCode}" does not exist.`);

    const lat = toNumber(raw.lat);
    const lng = toNumber(raw.lng);
    if (lat === null || lng === null) messages.push('lat and lng must be numeric WGS84 coordinates.');
    else if (!hasValidCoords(lat, lng)) messages.push('lat/lng are outside valid WGS84 ranges.');
    else if (pan) {
      const dLat = Math.abs(lat - num(pan.district_lat));
      const dLng = Math.abs(lng - num(pan.district_lng));
      if (dLat > 0.6 || dLng > 0.6) messages.push('Coordinates look far outside the district; check lat/lng order (lat first).');
    }

    const households = toNumber(raw.households) ?? 0;
    const population = toNumber(raw.population) ?? 0;
    const scSt = toNumber(raw.sc_st_population) ?? 0;
    if (!Number.isInteger(households) || households < 0) messages.push('households must be a non-negative integer.');
    if (!Number.isInteger(population) || population < 0) messages.push('population must be a non-negative integer.');
    if (!Number.isInteger(scSt) || scSt < 0) messages.push('sc_st_population must be a non-negative integer.');
    if (population > 0 && households > 0 && population < households) messages.push('population is lower than households; check the figures.');
    if (scSt > population && population > 0) messages.push('sc_st_population is higher than population.');

    const lit = raw.literacy_rate === undefined || raw.literacy_rate === '' ? null : toNumber(raw.literacy_rate);
    const fLit = raw.female_literacy_rate === undefined || raw.female_literacy_rate === '' ? null : toNumber(raw.female_literacy_rate);
    if (lit !== null && (lit < 0 || lit > 100)) messages.push('literacy_rate must be between 0 and 100.');
    if (fLit !== null && (fLit < 0 || fLit > 100)) messages.push('female_literacy_rate must be between 0 and 100.');
    const town = raw.nearest_town_km === undefined || raw.nearest_town_km === '' ? null : toNumber(raw.nearest_town_km);
    if (raw.nearest_town_km !== undefined && raw.nearest_town_km !== '' && (town === null || town < 0)) messages.push('nearest_town_km must be a non-negative number.');

    if (code && seen.has(code)) messages.push(`Duplicate code "${code}" in this file.`);
    if (code) seen.add(code);

    const rowResult: ImportRowResult = { row: rowNo, code: code || '—', name: name ?? '—', action: 'create', messages };
    if (messages.length > 0 || !pan || lat === null || lng === null || !name) {
      rowResult.action = 'error';
      errors += 1;
      rows.push(rowResult);
      return;
    }

    const isUpdate = existing.has(code);
    rowResult.action = isUpdate ? 'update' : 'create';
    const input: ImportRowInput = {
      code,
      name: name.slice(0, 160),
      panchayat_code: pan.code,
      lat,
      lng,
      households,
      population,
      sc_st_population: scSt,
      literacy_rate: lit,
      female_literacy_rate: fLit,
      primary_occupation: toText(raw.primary_occupation),
      nearest_town_km: town,
      notes: toText(raw.notes),
    };
    if (isUpdate) updates.push({ ...input, existingId: existing.get(code)! });
    else inserts.push(input);
    rows.push(rowResult);
  });

  return { rows, inserts, updates, errors };
}

export async function previewImport(filename: string, buffer: Buffer): Promise<ImportPreview> {
  try {
    const parsed = await parseFile(filename, buffer);
    if (parsed.records.length === 0) {
      return { ok: false, format: parsed.format, total: 0, valid: 0, creates: 0, updates: 0, errors: 0, rows: [], warnings: [], fatal: 'No data rows were found in the file.' };
    }
    if (parsed.records.length > 2000) {
      return { ok: false, format: parsed.format, total: parsed.records.length, valid: 0, creates: 0, updates: 0, errors: 0, rows: [], warnings: [], fatal: 'Too many rows in one import (maximum 2000).' };
    }
    const v = await validateRecords(parsed.records);
    const recognized = Object.keys(parsed.records[0] ?? {}).filter((k) => (VILLAGE_TEMPLATE_COLUMNS as readonly string[]).includes(k) || k.startsWith('panchayat') || k.startsWith('sc_'));
    const warnings: string[] = [];
    if (!parsed.records[0]?.panchayat_code && !parsed.records[0]?.panchayat) warnings.push('No "panchayat_code" column was found. Every row needs a panchayat code from the template.');
    if (recognized.length === 0) warnings.push('No recognised columns were found. Download the template to see the expected column names.');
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

export interface CommitResult {
  ok: boolean;
  importId?: number;
  imported?: number;
  created?: number;
  updated?: number;
  skipped?: number;
  error?: string;
}

export async function commitImport(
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
  try {
    const result = await withTransaction(async (q) => {
      const v = await validateRecords(parsed.records, q);
      if (v.errors > 0) return { ok: false as const, error: `${v.errors} row(s) failed validation. Fix them and run the preview again before importing.`, skipped: v.errors };
      const createdCodes: string[] = [];
      const previous: { code: string; before: Record<string, unknown> }[] = [];
      const now = new Date().toISOString();

      for (const u of v.updates) {
        const before = await q.query<Record<string, unknown>>(
          `SELECT name, panchayat_id, lat, lng, households, population, sc_st_population, literacy_rate, female_literacy_rate,
                  primary_occupation, nearest_town_km, geo_source, geo_verified, data_source, notes
             FROM villages WHERE id = $1`,
          [u.existingId],
        );
        const p = await q.query<{ id: number }>(`SELECT id FROM panchayats WHERE code = $1`, [u.panchayat_code]);
        await q.query(
          `UPDATE villages SET name=$2, panchayat_id=$3, lat=$4, lng=$5, households=$6, population=$7, sc_st_population=$8,
                  literacy_rate=COALESCE($9, literacy_rate), female_literacy_rate=$10, primary_occupation=$11, nearest_town_km=$12,
                  geo_source='admin_import', geo_verified=false, data_source=$13, notes=$14, updated_at=now()
            WHERE id=$1`,
          [
            u.existingId,
            u.name,
            p.rows[0].id,
            u.lat,
            u.lng,
            u.households,
            u.population,
            u.sc_st_population,
            u.literacy_rate,
            u.female_literacy_rate,
            u.primary_occupation,
            u.nearest_town_km,
            sourceLabel,
            u.notes,
          ],
        );
        if (before.rows[0]) previous.push({ code: u.code, before: before.rows[0] });
      }

      for (const ins of v.inserts) {
        const p = await q.query<{ id: number }>(`SELECT id FROM panchayats WHERE code = $1`, [ins.panchayat_code]);
        await q.query(
          `INSERT INTO villages (panchayat_id, code, name, lat, lng, households, population, sc_st_population, literacy_rate, female_literacy_rate,
                                 primary_occupation, nearest_town_km, geo_source, geo_verified, data_source, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,COALESCE($9, 0),$10,$11,$12,'admin_import',false,$13,$14)`,
          [
            p.rows[0].id,
            ins.code,
            ins.name,
            ins.lat,
            ins.lng,
            ins.households,
            ins.population,
            ins.sc_st_population,
            ins.literacy_rate,
            ins.female_literacy_rate,
            ins.primary_occupation,
            ins.nearest_town_km,
            sourceLabel,
            ins.notes,
          ],
        );
        createdCodes.push(ins.code);
      }

      // Attribute the batch to the district of the first imported panchayat so
      // district coverage status and import history are per district.
      const firstPanCode = v.updates[0]?.panchayat_code ?? v.inserts[0]?.panchayat_code ?? null;
      let batchDistrictId: number | null = null;
      if (firstPanCode) {
        const dr = await q.query<{ district_id: number }>(`SELECT b.district_id FROM panchayats p JOIN blocks b ON b.id = p.block_id WHERE p.code = $1`, [firstPanCode]);
        batchDistrictId = dr.rows[0]?.district_id ?? null;
      }

      const summary = { createdCodes, updatedCodes: previous.map((p) => p.code), at: now, districtId: batchDistrictId };
      const imp = await q.query<{ id: number }>(
        `INSERT INTO data_imports (user_id, user_name, dataset, district_id, filename, format, total_rows, imported_rows, skipped_rows, error_rows, status, summary, created_village_codes, previous_values)
         VALUES ($1,$2,'villages',$3,$4,$5,$6,$7,0,0,'committed',$8::jsonb,$9::jsonb,$10::jsonb) RETURNING id`,
        [
          actor.id,
          actor.name,
          batchDistrictId,
          filename,
          parsed.format,
          v.rows.length,
          v.inserts.length + v.updates.length,
          JSON.stringify(summary),
          JSON.stringify(createdCodes),
          JSON.stringify(previous),
        ],
      );
      return { ok: true as const, importId: imp.rows[0].id, imported: v.inserts.length + v.updates.length, created: v.inserts.length, updated: v.updates.length };
    });
    return result;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Import failed.' };
  }
}

export interface ImportHistoryItem {
  id: number;
  userName: string | null;
  dataset: string;
  filename: string | null;
  format: string;
  totalRows: number;
  importedRows: number;
  status: string;
  createdAt: string;
  canRollback: boolean;
}

export async function listImports(limit = 30): Promise<ImportHistoryItem[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT id, user_name, dataset, filename, format, total_rows, imported_rows, status, created_at FROM data_imports ORDER BY created_at DESC, id DESC LIMIT $1`,
    [limit],
  );
  return rows.map((r) => ({
    id: num(r.id),
    userName: (r.user_name as string | null) ?? null,
    dataset: String(r.dataset),
    filename: (r.filename as string | null) ?? null,
    format: String(r.format),
    totalRows: num(r.total_rows),
    importedRows: num(r.imported_rows),
    status: String(r.status),
    createdAt: String(r.created_at),
    canRollback: r.status === 'committed',
  }));
}

export async function rollbackImport(importId: number): Promise<{ ok: boolean; message: string; removed: number; restored: number }> {
  try {
    return await withTransaction(async (q) => {
      const imp = await q.query<Record<string, unknown>>(`SELECT * FROM data_imports WHERE id = $1 FOR UPDATE`, [importId]);
      const row = imp.rows[0];
      if (!row) return { ok: false, message: 'Import record not found.', removed: 0, restored: 0 };
      if (row.status !== 'committed') return { ok: false, message: `Import is "${String(row.status)}" and cannot be rolled back.`, removed: 0, restored: 0 };
      if (String(row.dataset) !== 'villages') {
        // Hierarchy datasets (districts, blocks, panchayats, habitations) use the master rollback.
        const master = await import('@/lib/services/geo-import-master');
        const res = await master.rollbackMasterImport(q, row);
        await q.query(`UPDATE data_imports SET status = 'rolled_back' WHERE id = $1`, [importId]);
        return {
          ok: true,
          message: `Rolled back: ${res.removed} ${String(row.dataset)} record(s) removed, ${res.restored} restored.`,
          removed: res.removed,
          restored: res.restored,
        };
      }
      const created = (Array.isArray(row.created_village_codes) ? row.created_village_codes : []) as string[];
      const previous = (Array.isArray(row.previous_values) ? row.previous_values : []) as { code: string; before: Record<string, unknown> }[];

      let removed = 0;
      for (const code of created) {
        const v = await q.query<{ id: number }>(`SELECT id FROM villages WHERE code = $1`, [code]);
        if (!v.rows[0]) continue;
        const a = await q.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM assessments WHERE village_id = $1`, [v.rows[0].id]);
        if (num(a.rows[0]?.c) > 0) continue; // keep villages that already have field work recorded
        await q.query(`DELETE FROM villages WHERE id = $1`, [v.rows[0].id]);
        removed += 1;
      }
      let restored = 0;
      for (const p of previous) {
        const b = p.before;
        const v = await q.query<{ id: number }>(`SELECT id FROM villages WHERE code = $1`, [p.code]);
        if (!v.rows[0]) continue;
        await q.query(
          `UPDATE villages SET name=$2, panchayat_id=$3, lat=$4, lng=$5, households=$6, population=$7, sc_st_population=$8,
                  literacy_rate=$9, female_literacy_rate=$10, primary_occupation=$11, nearest_town_km=$12, geo_source=$13,
                  geo_verified=$14, data_source=$15, notes=$16, updated_at=now() WHERE id=$1`,
          [
            v.rows[0].id,
            b.name,
            b.panchayat_id,
            b.lat,
            b.lng,
            b.households,
            b.population,
            b.sc_st_population,
            b.literacy_rate,
            b.female_literacy_rate,
            b.primary_occupation,
            b.nearest_town_km,
            b.geo_source,
            b.geo_verified,
            b.data_source,
            b.notes,
          ],
        );
        restored += 1;
      }
      await q.query(`UPDATE data_imports SET status = 'rolled_back' WHERE id = $1`, [importId]);
      return { ok: true, message: `Rolled back: ${removed} new village(s) removed, ${restored} updated village(s) restored.`, removed, restored };
    });
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Rollback failed.', removed: 0, restored: 0 };
  }
}
