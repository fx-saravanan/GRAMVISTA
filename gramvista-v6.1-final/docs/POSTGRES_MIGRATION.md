# PGlite → PostgreSQL 15+ Production Migration Path

GRAMVISTA uses embedded **PostgreSQL via PGlite** for zero-install local demonstrations. Because the SQL schema and queries use standard PostgreSQL syntax, migrating to a managed PostgreSQL 15+ server (with optional PostGIS) for multi-user production deployment is straightforward:

1. **Provision PostgreSQL 15+** (and optionally install PostGIS for polygon boundaries).
2. **Apply migrations in order**:
   ```bash
   psql "$DATABASE_URL" -f db/migrations/001_init.sql
   psql "$DATABASE_URL" -f db/migrations/002_multidistrict.sql
   psql "$DATABASE_URL" -f db/migrations/003_v4_intelligence.sql
   psql "$DATABASE_URL" -f db/migrations/004_v4_polish.sql
   # Optional PostGIS geometry columns & spatial indexes:
   psql "$DATABASE_URL" -f db/postgis.sql
   ```
3. **Swap the connection adapter (`src/lib/db/client.ts`)**:
   - Replace `@electric-sql/pglite` with `pg.Pool` (`import { Pool } from 'pg'`).
   - Keep the exported `query`, `one`, and `withTransaction` signatures unchanged so no services, queries, or API routes need refactoring.
4. **Configure environment variables**:
   - `DATABASE_URL=postgres://user:pass@host:5432/gramvista`
   - `APP_SECRET=<64-char random secret>`
   - `NODE_ENV=production` (ensures `Secure` cookies and hides demo credentials on `/login`)
   - Do **not** set `SHOW_DEMO_CREDENTIALS=true` in production.
5. **Replace in-memory login throttle** in `src/app/api/auth/login/route.ts` with Redis or reverse-proxy rate limiting (`nginx` / Cloudflare).
6. **Wire SMTP for password reset delivery** inside `src/app/api/auth/forgot-password/route.ts` (currently emits audit log and non-enumerating 200 response; never returns reset tokens in production).
