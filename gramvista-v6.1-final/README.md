# GRAMVISTA V6.1 — Tamil Nadu Village Infrastructure Intelligence Platform

GRAMVISTA is a full-stack rural development decision-support platform built with **Next.js 15 App Router**, **React 19**, **TypeScript**, **Tailwind CSS 3.4**, and embedded **PGlite (PostgreSQL in WASM)** for zero-setup local demos.

It executes the complete decision workflow:
**Village Data → Infrastructure Gap Detection → Priority Assessment → Risk Intelligence → AI-Assisted Recommendations → Budget Planning → Project Monitoring → Impact Reporting.**

> **Data provenance notice:** The geographic registry includes all **38 Tamil Nadu districts** with English and Tamil names. Operational village records are **synthetic demonstration data** for Kanniyakumari (`KKD`) and Tirunelveli (`TNL`). The bundled LGD reference (`data/reference/lgd-tn.json.gz`, snapshot dated 08 Dec 2026 via `github.com/ramSeraph/opendata`) is **unverified against `lgdirectory.gov.in`**. Missing districts are explicitly shown as awaiting import—never fabricated. Every risk indicator is computed by a transparent, reproducible **rule-based engine**, not an ML-trained forecast.

---

## 1. Implemented Modules

| Module | Route | Status | Description |
| --- | --- | --- | --- |
| Sign In & Auth | `/login` | PASS | Email + password (`scrypt`), HttpOnly session cookies, rate throttling, 7-day remember-me option, demo credentials hidden when `NODE_ENV=production` |
| Password Reset | `/forgot-password`, `/reset-password` | PASS | Shared self-service & admin-issued (`POST /api/users/[id]/reset-link`) single-use hashed tokens, 30-min expiry, invalidation of unused tokens & active sessions on reset |
| Dashboard | `/dashboard` | PASS | Live KPI cards, district comparison, priority hotspots, infrastructure gaps, budget overview, geographic selector |
| District Coverage | `/districts` | PASS | All 38 Tamil Nadu districts with English & Tamil names, LGD snapshot reference counts, operational DB counts, provenance badges |
| District Profile | `/districts/[id]` | PASS | Dedicated intelligence profile comparing operational DB vs LGD snapshot, gap sectors, and tracked projects |
| TN Directory (LGD) | `/directory` | PASS | Reference counts from the bundled LGD snapshot (marked unverified) |
| Village Intelligence | `/villages`, `/villages/[id]` | PASS | Searchable village explorer, full profile, priority breakdown, verified vs data gaps, evidence, Google Maps links |
| Infrastructure Assessment | `/assessments`, `/assessments/[villageId]` | PASS | 12-category survey editor, live gap preview, save & recompute, submit/approve workflow |
| GIS Intelligence | `/map` | PASS | Leaflet + OpenStreetMap map with verified point markers, priority/category filtering, Google Maps deep links (no fabricated polygons) |
| Priority Analysis | `/priority` | PASS | Deterministic 6-factor weighted scoring, editable versioned weights, audit trail, manual recompute |
| **Risk Radar (V6)** | `/risk`, `/api/risk` | PASS | Rule-based indicators for water shortage, road deterioration, drainage deficiency, maintenance backlog, and project delay; shows score, level, confidence, contributing factors, **evidence/source refs**, recommended actions, and last assessed/updated dates |
| AI Planning Copilot | `/assistant` | PASS | Multi-provider adapter (OpenAI, OpenAI-compatible, Gemini, Anthropic, Groq), AES-256-GCM encrypted key vault, scoped retrieval, deterministic rules-based fallback when unconfigured |
| Recommendations | `/recommendations` | PASS | Costed proposals tied 1:1 to verified gaps, approval state machine, decision history |
| Budget Intelligence | `/budget` | PASS | 6 deterministic allocation strategies (`balanced`, `urgency`, `population`, `equity`, `basic_services`, `cost_efficient`), scenario comparison, Excel/CSV export |
| Development Projects | `/projects`, `/api/projects` | PASS | Full CRUD, expenditure vs approved outlay, progress tracking, status transitions linked to delay risk |
| Officer Approvals | `/approvals` | PASS | Pending review queue, human-only approval/revision/rejection with mandatory comments |
| Reports & Exports | `/reports` | PASS | Village & district PDF reports (PDFKit) and Excel/CSV registers (ExcelJS) |
| User Management | `/users` | PASS | Super Admin CRUD, multi-district assignment (`user_districts`), Primary vs Additional badges, district filter, transactional updates, deactivation revokes sessions |
| Profile & Sessions | `/profile` | PASS | Assigned districts, Tamil names, RBAC summary, active session listing & device revocation |
| Data Management | `/data` | PASS | CSV/Excel/JSON master-data import with validation, preview, error reports, history & rollback |
| Data Quality | `/quality` | PASS | Evidence completeness, synthetic/pending/verified indicators per village |
| System Settings | `/settings` | PASS | Encrypted AI provider configuration, connection test, active priority weights |
| Audit Logs | `/audit` | PASS | Filterable audit trail for auth, assessments, scores, proposals, budgets, imports, and AI calls |
| **Demo Mode (V6)** | `/demo` | PASS | Guided 10-step hackathon presentation launcher backed by live database counts |

---

## 2. Architecture & Technology Stack

- **Framework:** Next.js `15.5.31` (App Router), React `19.1.0`, TypeScript `^5.7.2`
- **Styling:** Tailwind CSS `3.4.19` (dark navy/charcoal & gold GRAMVISTA design system)
- **Database:** Embedded `@electric-sql/pglite` `0.6.4` with SQL migrations:
  - `db/migrations/001_init.sql` — core hierarchy, users, sessions, assessments, gaps, priority, proposals, budgets, audit
  - `db/migrations/002_multidistrict.sql` — `user_districts` multi-district access & imports
  - `db/migrations/003_v4_intelligence.sql` — `districts.name_ta`, `budget_scenarios.strategy`, `development_projects`, `notifications`
  - `db/migrations/004_v4_polish.sql` — `password_reset_tokens`, session expiry indexes
- **Deterministic Engines (`src/lib/engines/`):**
  - `gap-engine.ts` — assessment → verified vs unverified data gaps
  - `vulnerability.ts` — weighted 6-factor priority score
  - `recommendation-engine.ts` — gap → costed proposal
  - `budget-engine.ts` — 6-strategy budget optimizer
  - `risk-engine.ts` — V6 rule-based risk radar (5 categories, explicit `insufficient_data`)
- **Maps & Exports:** Leaflet `1.9.4`, ExcelJS `4.4.0`, PDFKit `0.16.0`, Zod `3.25.76`
- **Testing:** Vitest `3.2.7` (requires Node.js 20+; verified on **Node 22.14.0**)

---

## 3. Verification Results (2027-01-01)

| Check | Result | Details |
| --- | --- | --- |
| `npm run typecheck` | PASS | 0 TypeScript errors |
| `npm test` | PASS | **7 test files, 77 / 77 tests passed** |
| `npm run build` | PASS | Clean production build (all 55+ routes compiled) |
| Live HTTP walkthrough | PASS | 24/24 authenticated routes returned `200`; unauth `/api/risk` → `401`, `/dashboard` → `307`; logout revoked access (`401`) |
| Multi-district isolation | PASS | `district2@gramvista.demo` (Tirunelveli only) received `403` on Kanniyakumari (`gdistrict=11`) and `200` on Tirunelveli (`gdistrict=30`) |
| AI rules-based fallback | PASS | `/api/assistant/chat` returned `mode: "rules"` with 14 evidence items without a live API key |

### Test Suite Breakdown (`tests/`)
1. `tests/engines.test.ts` — **30 tests** (gap, priority, recommendation, and 6-strategy budget engines)
2. `tests/security.test.ts` — **21 tests** (RBAC, scope isolation, password hashing, encryption, approval rules)
3. `tests/multidistrict.test.ts` — **10 tests** (38-district master registry, multi-district scoping)
4. `tests/v4-upgrades.test.ts` — **7 tests** (Tamil names, LGD reference lookup, budget strategies, projects)
5. `tests/v6-risk.test.ts` — **5 tests** (risk classification, insufficient-data honesty, evidence & timestamps, all 5 risk categories, on-hold delay risk)
6. `tests/v4-polish.test.ts` — **2 tests** (remember-me session expiry, password reset policy)
7. `tests/v61-consolidation.test.ts` — **2 tests** (migration ordering/idempotency, SHA-256 token hashing & single-use enforcement)

---

## 4. Windows Installation & Launch

### Option A — Windows Batch Launcher
Double-click **`start-windows.bat`** (checks Node.js, dependencies, `.env.local`, and build without reinstalling packages; keeps the console open on errors).

### Option B — One-Click PowerShell Script
```powershell
.\start-gramvista.ps1
```
The script checks Node.js, creates `.env.local` with a random `APP_SECRET` if absent, installs packages, initializes `.data\gramvista`, builds, and starts on `http://localhost:3000`.

### Option C — Manual Commands (Node.js 22+ LTS)
```powershell
npm.cmd ci
Copy-Item .env.example .env.local
# Edit .env.local and set APP_SECRET to a random 32+ char string
npm.cmd run setup
npm.cmd run build
npm.cmd run start
```

To reset the demo database: stop the server, delete `.data\gramvista`, and run `npm.cmd run setup`.

---

## 5. Demo Accounts (Non-Production Only)

Password for all demo accounts: **`GramVista@2026`** (hidden in UI when `NODE_ENV=production` unless `SHOW_DEMO_CREDENTIALS=true`).

| Email | Role | Jurisdiction |
| --- | --- | --- |
| `superadmin@gramvista.demo` | Super Administrator | All 38 TN districts |
| `district@gramvista.demo` | District Officer | Kanniyakumari + Tirunelveli (multi-district) |
| `district2@gramvista.demo` | District Officer | Tirunelveli only (for 403 isolation testing) |
| `bdo@gramvista.demo` | Block Development Officer | Single block |
| `panchayat@gramvista.demo` | Panchayat Officer | Single panchayat |

---

## 6. AI Provider Configuration

Set keys in **Settings → AI assistant** (stored AES-256-GCM encrypted in the DB) or in `.env.local`:
`OPENAI_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `GROQ_API_KEY`, or `AI_BASE_URL` for OpenAI-compatible endpoints (Ollama, vLLM, OpenRouter, etc.).
When no key is configured or a provider request fails, the assistant falls back cleanly to a deterministic, database-grounded briefing without crashing.

---

## 7. Known Limitations

- **Official habitation data & boundaries:** No official habitation datasets or verified GeoJSON boundary polygons are bundled. `lgd-tn.json.gz` is an unverified snapshot; Chennai has 0 rural blocks/panchayats/villages.
- **Rule-based risk scoring:** Because multi-year historical sensor time-series are absent, `/risk` provides deterministic rule-based indicators rather than ML-trained forecasts.
- **Roles:** 4 active RBAC roles are retained to keep security tests stable.
- **Production infrastructure:** Multi-instance deployments require external PostgreSQL/PostGIS, Redis for shared rate limits, and SMTP for sending password-reset emails (migration guide in `docs/POSTGRES_MIGRATION.md`).
- **Live AI API tests:** Provider adapter error handling and rules fallback are verified; live external LLM calls require user-supplied API keys (`NOT VERIFIED` in this offline environment).
