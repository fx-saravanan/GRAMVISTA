import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';

// Embedded PostgreSQL (PGlite, PostgreSQL compiled to WebAssembly) with
// on-disk persistence. One instance per Node.js process.

export type Queryable = {
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[]; affectedRows?: number }>;
};

const g = globalThis as unknown as { __gramvistaDb?: Promise<PGlite> };

export function dataDir(): string {
  const dir = process.env.PGLITE_DATA_DIR || '.data/gramvista';
  return path.resolve(process.cwd(), dir);
}

export function migrationsDir(): string {
  return path.resolve(process.cwd(), 'db', 'migrations');
}

export async function migrate(db: Queryable & { exec(sql: string): Promise<unknown> }): Promise<string[]> {
  await db.exec(
    'CREATE TABLE IF NOT EXISTS schema_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());',
  );
  const applied = new Set((await db.query<{ id: string }>('SELECT id FROM schema_migrations')).rows.map((r) => r.id));
  const files = fs
    .readdirSync(migrationsDir())
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const done: string[] = [];
  for (const f of files) {
    if (applied.has(f)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir(), f), 'utf8');
    await db.exec('BEGIN');
    try {
      await db.exec(sql);
      await db.query('INSERT INTO schema_migrations (id) VALUES ($1)', [f]);
      await db.exec('COMMIT');
      done.push(f);
    } catch (e) {
      await db.exec('ROLLBACK');
      throw new Error(`Migration ${f} failed: ${(e as Error).message}`);
    }
  }
  return done;
}

export async function getDb(): Promise<PGlite> {
  if (!g.__gramvistaDb) {
    const dir = dataDir();
    fs.mkdirSync(dir, { recursive: true });
    g.__gramvistaDb = (async () => {
      const db = new PGlite(dir);
      await db.waitReady;
      await migrate(db);
      return db;
    })().catch((e) => {
      g.__gramvistaDb = undefined;
      throw e;
    });
  }
  return g.__gramvistaDb;
}

export async function query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const db = await getDb();
  const res = await db.query<T>(sql, params as never[]);
  return res.rows;
}

export async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows[0] ?? null;
}

/** Run several statements in one transaction. `q` exposes only query(). */
export async function withTransaction<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
  const db = await getDb();
  return db.transaction(async (tx) => fn(tx as unknown as Queryable)) as Promise<T>;
}

/** Build a parameterised IN list, pushing values into params. */
export function inList(values: (number | string)[], params: unknown[]): string {
  if (values.length === 0) return '(NULL)';
  const ph = values.map((v) => {
    params.push(v);
    return `$${params.length}`;
  });
  return `(${ph.join(',')})`;
}

export function isUniqueViolation(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return /duplicate key|unique constraint/i.test(msg);
}
