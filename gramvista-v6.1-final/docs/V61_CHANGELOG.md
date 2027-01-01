# GRAMVISTA V6.1 — Final Consolidation Changelog & Release Report

**Release date:** 2027-01-01  
**Base:** GRAMVISTA V6 Stabilized (`gramvista-v6-stabilized.zip`)  
**Runtime verified:** Node.js `v22.14.0`, Next.js `15.5.31`, Vitest `3.2.7`, PGlite `0.6.4`

## What Changed in V6.1
1. **Unified Password Reset Architecture (`src/lib/auth/password-reset.ts`)**
   - Extracted `issuePasswordResetToken()` and `consumePasswordResetToken()` into a single shared helper used by both self-service and administrative password resets.
   - Only SHA-256 token hashes are stored in `password_reset_tokens`.
   - Tokens expire in 30 minutes, are single-use, and consuming a token atomically updates the password, invalidates **all remaining unused tokens** for that user, and **revokes all active sessions**.
2. **Restored Administrative Password Reset Link (`POST /api/users/[id]/reset-link` & `UserManager.tsx`)**
   - Protected by `requireUser('users.manage')` (Super Administrator only; unauthenticated `401`, unauthorized `403`).
   - Rejects inactive accounts (`400`) and missing users (`404`).
   - Logs `auth.password_reset.admin_issued` in the audit log; never logs or returns passwords.
   - Added a **Reset link** button next to **Edit** in `src/components/UserManager.tsx` displaying the single-use expiring link with a Copy button.
3. **Windows Batch Launcher (`start-windows.bat`)**
   - Changes directory to the script location, checks Node.js, `node_modules`, `.env.local`, `.data\gramvista`, and `.next\BUILD_ID` without silently reinstalling dependencies, launches with `npm.cmd run start`, displays `http://localhost:3000`, and keeps the terminal open (`pause`).
   - Existing `start-gramvista.ps1` preserved.
4. **Consolidation & Migration Tests (`tests/v61-consolidation.test.ts`)**
   - Verifies clean ordered execution of `001_init.sql` → `004_v4_polish.sql`, idempotent re-execution of additive migrations (`003`, `004`), SHA-256 token hashing, and single-use rejection.

## Verification Results (2027-01-01)
| Check | Status | Result |
| --- | --- | --- |
| `npm run typecheck` | PASS | 0 TypeScript errors |
| `npm test` | PASS | **7 test files, 77 / 77 tests passed** |
| `npm run build` | PASS | Clean production build including `/api/users/[id]/reset-link` |
| Admin reset-link RBAC | PASS | Unauth `401`, `district2` `403`, `super_admin` `200` with single-use `/reset-password?token=...` |
| Reset lifecycle & revocation | PASS | Consume `200`, reuse `400`, existing session revoked immediately (`401` on subsequent API call) |
| Forgot-password non-enumeration | PASS | Non-existent email returned `200` with identical generic message |
| Live external AI API calls | NOT VERIFIED | Requires user-supplied API keys; rules-based fallback verified (`mode: "rules"`) |
| Official habitation data & GeoJSON boundaries | NOT VERIFIED | External official datasets not bundled |
| Multi-instance PostgreSQL/Redis/SMTP | PARTIAL | Single-node PGlite ready; migration guide in `docs/POSTGRES_MIGRATION.md` |

## Database Migration Commands
```powershell
npm.cmd run db:migrate   # Run pending SQL migrations safely
npm.cmd run db:seed      # Seed demo data (if empty)
npm.cmd run setup        # Migrate + seed combined
```
