# GRAMVISTA upgrade notes — 31 December 2026

## Changes in this pass

- Added account overview metrics to User Management: total accounts, active accounts, and distinct assigned districts.
- Added searchable user filtering by name, email, designation, and jurisdiction, plus role and account-status filters.
- Displayed all district assignments as individual chips in the user table for District Officers.
- Added searchable district assignment controls, selection count, select-all, and clear-additional actions to the user editor.
- Fixed the account editor status field to send `is_active`, matching the PATCH API contract.
- Made user account updates and district assignment replacement atomic through the existing PGlite transaction helper.
- Added validation that every requested district assignment exists before committing.
- Made account creation and its district assignments atomic.
- Added password visibility toggle to the login form.
- Updated README notes to reflect the district assignment UI.

## Verification status

- Source edits completed.
- `npm ci --ignore-scripts --no-audit --no-fund` was attempted twice but timed out in this environment.
- Typecheck, automated tests, and production build have therefore **not** been independently executed in this pass.
- Run `npm ci`, `npm run typecheck`, `npm test`, and `npm run build` in a network-enabled environment before deployment.

## Known product limitations retained from the baseline

- The 38-district registry does not mean all district/block/panchayat/village/habitation records are populated. Official administrative data must still be imported and verified.
- Existing role model remains the four implemented roles; this pass does not claim to add the proposed expanded role catalogue.
- Existing local PGlite architecture remains suitable for local demonstration, not a multi-instance production deployment without a shared database architecture.
