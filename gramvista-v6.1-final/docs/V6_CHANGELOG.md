# GRAMVISTA V6 Changelog

**Date:** 31 December 2026

## Highlights Built on Top of Verified V4 Foundation
All existing modules from V1–V4 (authentication, session revocation, password reset, multi-district user management, 38 TN districts with Tamil names + LGD snapshot, district profiles, village intelligence, GIS map, AI assistant, priority engine, multi-strategy budgets, development projects, approvals, reports, notifications, data import/rollback, audit logs) are **preserved intact**.

### New in V6
1. **Predictive Infrastructure Risk Radar (`/risk` & `/api/risk`)**
   - Pure deterministic engine (`src/lib/engines/risk-engine.ts`) evaluating:
     - Water shortage risk
     - Road deterioration risk
     - Drainage & waterlogging risk
     - Maintenance backlog risk
     - Project schedule & expenditure delay risk
   - Explicitly flags missing records as `insufficient_data` (never zero risk) and labels every output as a **rule-based indicator** (never falsely claiming ML-trained forecasts).
   - Server-side RBAC and cross-district isolation (`403` on unauthorized districts).
2. **Hackathon Demonstration Mode (`/demo`)**
   - Interactive 10-step presenter console with live database record counts, one-click deep links into every core module, and clean demo reset instructions.
3. **Navigation Integration**
   - Added **Risk Radar (V6)** and **Demo Mode (V6)** directly into the sidebar navigation (`src/app/(app)/layout.tsx`).
4. **Testing & Documentation**
   - Added `tests/v6-risk.test.ts` (4 new unit tests; **74 / 74** total tests passing).
   - Added `docs/HACKATHON_DEMO_GUIDE.md` and `docs/V6_CHANGELOG.md`.
