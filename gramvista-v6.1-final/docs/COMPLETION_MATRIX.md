# GRAMVISTA v4 Completion Matrix

| Feature Area | Status | Notes |
| --- | --- | --- |
| Existing core modules (Dashboard, Villages, Assessments, Priority, Recommendations, Approvals, Reports, Data Import, Data Quality, Audit, AI Settings) | Completed and verified | Preserved intact; `typecheck`, `build`, and tests pass. |
| All 38 TN Districts registry with Tamil names (`nameTa`) | Completed and verified | Verified in `tests/v4-upgrades.test.ts` and `districts.name_ta` DB column. |
| LGD snapshot reference counts (`lgd-tn.json.gz`) on `/districts` & `/directory` | Completed and verified | Unverified snapshot clearly labelled; distinct from operational DB rows. |
| Dedicated District Intelligence Profile (`/districts/[id]`) | Completed and verified | HTTP 200 verified; scoped by officer jurisdiction. |
| Multi-district user assignments UI & transactional backend | Completed and verified | Verified by `typecheck`, `build`, and `verify-multidistrict.ts` (52/52 checks). |
| Login & authentication (scrypt, session cookies, throttle, password toggle) | Completed and verified | Live login verified; unauthenticated 307/401 verified. |
| Development Project Tracking (`/projects`, `/api/projects`) | Completed and verified | Full CRUD, Zod validation, progress tracking, demo seeds, 403 isolation verified. |
| Multi-strategy Smart Budget Engine (6 strategies) | Completed and verified | All 6 deterministic strategies tested and selectable in UI/API. |
| Notifications Centre (`NotificationBell`, `/api/notifications`) | Completed and verified | Live unread count, mark-read, mark-all-read verified. |
| User Profile & Jurisdiction page (`/profile`) | Completed and verified | Displays assigned districts, Tamil names, RBAC permissions, recent activity. |
| GIS Intelligence Map (Leaflet + OSM + Google Maps links) | Completed and verified | Preserved intact; verified point coordinates only (no fabricated boundaries). |
| Multi-provider AI Assistant (OpenAI, Gemini, Anthropic, Groq, Compatible) | Implemented but not fully verified | Provider adapters and rules fallback tested; live API key calls require user-configured keys. |
| Habitation-level official data for all 38 districts | Not implemented | External official dataset not bundled; clearly marked awaiting import. |
| Expanded 10-role RBAC catalogue (beyond 4 active roles) | Partially implemented | Current verified 4-role model (`super_admin`, `district_officer`, `block_officer`, `panchayat_officer`) retained to preserve security tests. |
| Two-factor authentication (TOTP) & email-based password reset | Not implemented | Local demo has no SMTP/TOTP server configured; documented as production enhancement. |
| Official GeoJSON administrative boundary polygons | Not implemented | No verified official boundary polygons bundled; point markers used to avoid fabricated boundaries. |
