# GRAMVISTA V6 — Hackathon Demonstration Guide

**Estimated walkthrough time:** 7–10 minutes  
**Default demo accounts (non-production only; password `GramVista@2026`):**
- Super Administrator: `superadmin@gramvista.demo` (All 38 Tamil Nadu districts)
- Multi-District Officer: `district@gramvista.demo` (Kanniyakumari + Tirunelveli)
- Single-District Officer: `district2@gramvista.demo` (Tirunelveli only — proves HTTP 403 isolation)

## Recommended 10-Step Live Flow
1. Open **`/demo`** to show the live database counters and presenter launcher.
2. Open **`/districts`** — highlight all 38 Tamil Nadu districts with Tamil script names, operational DB counts vs unverified LGD snapshot reference counts, and honest provenance labels.
3. Click **Kanniyakumari** → **`/districts/11`** (District Intelligence Profile).
4. Open **`/villages`** → click **Kottaram** — highlight explainable 6-factor scoring, verified gaps, unverified data gaps, and Google Maps companion links.
5. Open **`/map`** — demonstrate interactive GIS markers with verified point coordinates (zero invented boundary polygons).
6. Open **`/risk`** (V6) — showcase rule-based water, road, drainage, maintenance, and project delay risk radar (honestly labelled as rule-based indicators).
7. Open **`/assistant`** — ask *"Which village has the highest verified infrastructure gaps?"* and point out scoped retrieval + evidence citations + rules-based fallback.
8. Open **`/budget`** — simulate and compare two allocation strategies (e.g., *Basic Services First* vs *Cost-Efficient*).
9. Open **`/projects`** — show real CRUD project tracking with expenditure vs approved outlay and progress bars.
10. Open **`/users`** & **`/profile`** — show Primary vs Additional district badges, district filter, active sessions list, and revoke device button.

## Resetting the Demo Database
```powershell
# Stop the server first (Ctrl+C), then:
Remove-Item -Recurse -Force .data\gramvista
npm run setup
```
