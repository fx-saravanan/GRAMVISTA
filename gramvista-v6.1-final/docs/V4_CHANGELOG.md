# GRAMVISTA v4 Changelog

**Date:** 31 December 2026

## New & Upgraded Capabilities

### 1. Database Migration (`db/migrations/003_v4_intelligence.sql`)
- Added `districts.name_ta` column for official Tamil script names across all 38 districts.
- Added `budget_scenarios.strategy` supporting 6 deterministic allocation strategies (`balanced`, `urgency`, `population`, `equity`, `basic_services`, `cost_efficient`).
- Added `development_projects` table with district/block/panchayat/village/category links, implementing agency, funding source, estimated/approved/spent amounts, progress %, status workflow, dates, milestones JSONB, and indexes.
- Added `notifications` table (`user_id`, `type`, `title`, `message`, `link`, `is_read`, `created_at`) with unread lookup index.
- Added query performance indexes on `audit_logs(action)`, `development_proposals(priority_score DESC)`, and `villages(lat, lng)`.

### 2. All 38 Tamil Nadu Districts & LGD Reference Integration
- Enriched `src/lib/geo-master.ts` with Tamil script names (`nameTa`) and `DISTRICT_MASTER_BY_CODE` lookup map for all 38 districts.
- Added `src/lib/lgd-reference.ts` reading the bundled `data/reference/lgd-tn.json.gz` snapshot (08 Dec 2026 mirror, clearly labelled unverified) with district name aliases (`Nilgiris` → `The Nilgiris`, `Thoothukudi` → `Thoothukkudi`, `Tiruvallur` → `Thiruvallur`).
- Upgraded `/districts` coverage dashboard to show operational DB counts side-by-side with unverified LGD snapshot reference counts, Tamil names, and links to dedicated profiles.
- Added dedicated **District Intelligence Profile** page (`/districts/[id]`) with operational vs LGD comparison, infrastructure gap profile, priority distribution, top priority villages, and active development projects.

### 3. Development Project Tracking Module
- Added `src/lib/project-constants.ts`, `src/lib/services/projects.ts` (Zod validation, RBAC + district isolation, audit logging, notifications).
- Added `/api/projects` (`GET`, `POST`) and `/api/projects/[id]` (`PATCH`, `DELETE`).
- Added `/projects` page and interactive `src/components/ProjectManager.tsx` UI with KPI cards, search/status filters, progress bars, timeline dates, and create/edit/delete forms.
- Seeded 6 clearly-labelled synthetic demo projects across Kanniyakumari and Tirunelveli via `src/lib/db/seed-v4.ts`.

### 4. Multi-Strategy Smart Budget Engine
- Upgraded `src/lib/engines/budget-engine.ts` with 6 deterministic strategies: `balanced` (backward-compatible default), `urgency`, `population`, `equity`, `basic_services`, and `cost_efficient`.
- Updated `src/lib/services/budget.ts`, `POST /api/budget/scenarios`, and `src/components/BudgetForms.tsx` to persist and select allocation strategies with clear explanations.

### 5. Notifications Centre & User Profile
- Added `src/lib/services/notifications.ts`, `GET/PATCH /api/notifications`, and TopBar `src/components/NotificationBell.tsx` popover with live unread badge and read/mark-all-read controls.
- Added `/profile` page displaying account details, server-enforced RBAC permissions, all assigned districts (with Tamil names & links to profiles), and recent personal audit activity.
- Organized sidebar navigation into **Intelligence**, **Planning & Delivery**, and **Administration**.

### 6. Automated Testing & Verification
- Added `tests/v4-upgrades.test.ts` (7 new unit tests covering Tamil names, LGD mapping, all 6 budget strategies, and project validation).
- Executed on Node 22.14.0:
  - `npm run typecheck`: **0 errors**
  - `npm test`: **68 / 68 passed** (4 test files)
  - `npm run setup`: **Success** (3 migrations, 38 Tamil names, 6 demo projects, 10 starter notifications)
  - `npx tsx scripts/verify-multidistrict.ts`: **52 / 52 checks passed**
  - `npm run build`: **Success** (all pages & API routes compiled cleanly)
  - Live HTTP smoke tests: **All passed** (unauthenticated 307/401 guards, admin routes 200, notifications read/unread, projects CRUD, Tirunelveli officer 403 isolation on Kanniyakumari).
