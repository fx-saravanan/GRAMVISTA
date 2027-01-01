import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { hashToken } from '@/lib/auth/session';
import { RESET_TTL_MINUTES } from '@/lib/auth/password-reset';

describe('V6.1 consolidation: migrations & password reset schema guarantees', () => {
  it('applies all SQL migrations cleanly on a fresh database in order', async () => {
    const db = new PGlite();
    const dir = join(process.cwd(), 'db', 'migrations');
    const files = readdirSync(dir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    expect(files).toEqual([
      '001_init.sql',
      '002_multidistrict.sql',
      '003_v4_intelligence.sql',
      '004_v4_polish.sql',
    ]);

    for (const file of files) {
      const sql = readFileSync(join(dir, file), 'utf8');
      await db.exec(sql);
    }

    // Re-applying additive migrations 003 and 004 must be idempotent.
    for (const file of ['003_v4_intelligence.sql', '004_v4_polish.sql']) {
      const sql = readFileSync(join(dir, file), 'utf8');
      await db.exec(sql);
    }

    const tables = await db.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
    );
    const names = tables.rows.map((r) => r.tablename);
    expect(names).toContain('districts');
    expect(names).toContain('user_districts');
    expect(names).toContain('development_projects');
    expect(names).toContain('notifications');
    expect(names).toContain('password_reset_tokens');
    await db.close();
  });

  it('stores only SHA-256 token hashes and enforces single-use / expiry', async () => {
    const db = new PGlite();
    const dir = join(process.cwd(), 'db', 'migrations');
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      await db.exec(readFileSync(join(dir, file), 'utf8'));
    }

    const userRes = await db.query<{ id: number }>(
      `INSERT INTO users (name, email, password_hash, role, is_active)
       VALUES ('Reset Test Officer', 'reset.test@gramvista.demo', 'hash', 'super_admin', true)
       RETURNING id`,
    );
    const userId = userRes.rows[0].id;
    const rawToken = 'example-raw-token-value-1234567890';
    const tokenHash = hashToken(rawToken);
    expect(tokenHash).not.toBe(rawToken);
    expect(tokenHash).toHaveLength(64);
    expect(RESET_TTL_MINUTES).toBe(30);

    await db.query(
      `INSERT INTO password_reset_tokens (token_hash, user_id, expires_at)
       VALUES ($1, $2, now() + interval '30 minutes')`,
      [tokenHash, userId],
    );

    // Valid token lookup matches
    const valid = await db.query(
      `SELECT id FROM password_reset_tokens WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`,
      [tokenHash],
    );
    expect(valid.rows).toHaveLength(1);

    // Consume token -> cannot be reused
    await db.query(`UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`, [userId]);
    const reused = await db.query(
      `SELECT id FROM password_reset_tokens WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`,
      [tokenHash],
    );
    expect(reused.rows).toHaveLength(0);
    await db.close();
  });
});
