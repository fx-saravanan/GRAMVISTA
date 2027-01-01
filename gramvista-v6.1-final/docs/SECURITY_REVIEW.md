# GRAMVISTA v4 Security Review

| Domain | Control Implemented | Status | Notes |
| --- | --- | --- | --- |
| Password hashing | `scrypt` with random per-user salt & constant-time compare | Verified | `src/lib/auth/password.ts` |
| Session storage | 256-bit random tokens, SHA-256 hashed in `sessions` table | Verified | Raw token never stored in DB |
| Cookie flags | `HttpOnly`, `SameSite=Lax`, `Secure` when `NODE_ENV=production` | Verified | `src/lib/auth/session.ts` |
| Remember-me | Optional 7-day expiry vs 12-hour default | Verified | Stored & enforced server-side |
| Session revocation | `GET/DELETE /api/auth/sessions` + automatic revoke on password reset | Verified | UI available on `/profile` |
| Password reset | Non-enumerating `POST /api/auth/forgot-password` + SHA-256 single-use expiring tokens | Verified | Token preview suppressed in production |
| Demo credentials | Hidden on `/login` when `NODE_ENV=production` | Verified | Requires explicit opt-in via `SHOW_DEMO_CREDENTIALS=true` |
| RBAC & district isolation | Server-side matrix + `allowedDistrictIds()` + `canAccessDistrict()` | Verified | Cross-district reads return HTTP `403` |
| Transactional updates | `withTransaction()` on user updates, district assignments, imports, password reset | Verified | Atomic commits & rollbacks |
| SQL injection | Parameterised `$1, $2...` queries everywhere | Verified | No string-concatenated user values in SQL |
| AI provider secrets | AES-256-GCM encrypted at rest using `APP_SECRET` | Verified | Masked hint only in UI |
| Login rate limit | In-memory throttle (8 failures / 10 min → `429`) | Verified (single-node) | Replace with Redis/proxy for multi-instance prod |
| Audit logging | Auth, resets, revocations, users, projects, imports, budgets, decisions | Verified | Filterable on `/audit` |
