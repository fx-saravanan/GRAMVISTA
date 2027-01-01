# GRAMVISTA — demo walkthrough (Kanniyakumari District)

A 5-minute guided demo. Sign in as the District Officer. All figures come from the
demonstration dataset and are labelled as illustrative, not official statistics.

Demo account: `district@gramvista.demo` / `GramVista@2026`

## Step 1 — Sign in and see the district dashboard

Open `/login`, sign in, and land on `/dashboard` with no location filter.

- 8 KPI cards: villages, assessed villages, identified gaps, critical villages, proposed
  works, approved works, estimated budget, estimated beneficiaries.
- Charts: priority hotspots, priority band distribution, budget utilisation, development
  progress, assessment completeness, category comparison, block comparison.
- Recent officer decisions list.

![Dashboard — all blocks](01-dashboard.png)

## Step 2 — Pick a location in the top bar

Open the location button ("All blocks") in the top bar.

1. Choose Block → **Agastheeswaram**. The URL gains `?gblock=1`. The page says
   "Current view: one block".
2. Type `Kottaram` in the Village box and choose **Kottaram (KKD-V01)**. The URL gains
   `gpanchayat=2&gvillage=1`. The popover closes. The page says "Current view: one village".
3. The choice is saved in the browser and kept as you move to other modules.

![Dashboard — Kottaram selected](01b-dashboard-kottaram.png)

## Step 3 — Explore the village

Open **Village Intelligence → Kottaram** (`/villages/1`).

- Kottaram score 91.1, rank #1, 11 verified gaps, 2,010 residents.
- Every location, asset and habitation has a Google Maps link (22 on the page).
- The page keeps the geographic context in the top bar.

![Village profile](03-village-kottaram.png)

## Step 4 — GIS map follows the selection

Open **GIS Intelligence** (`/map`).

- Map fits Kanniyakumari District, or the selected village when a village is chosen.
- With Kottaram selected the map shows 1 village, 11 verified gap markers, 0 data-gap
  markers, 8 assets, 2 habitations.
- Popups show village, asset and habitation details with Google Maps links.
- Layer chips: Villages, Gap markers, Assets, Habitations.

![GIS map — all villages](04-gis-map.png)

## Step 5 — Priority, recommendations, budget

- **Priority Analysis** (`/priority`): weighted engine ranking; top villages Kottaram 91.1,
  Melpuram 89.5, Kurunthancode 87.9.
- **Development Recommendations** (`/recommendations`): proposals grouped by category and
  priority.
- **Budget Intelligence** (`/budget`): three deterministic scenarios. Baseline ₹4.00 Cr,
  constrained ₹2.50 Cr, expanded ₹7.00 Cr. Funding is a simulation, not a decision.

## Step 6 — AI planning assistant

Open **AI Planning Assistant** (`/assistant`) and ask:
"Which village should get the next road project?"

- No AI provider is set, so the answer is a rules-based briefing from database records.
- The banner says this clearly. The answer lists the Roads & Connectivity gaps and the
  top proposals with scores and costs.
- The assistant never changes scores, proposals or approvals.

![Assistant answer](06-assistant.png)

## Step 7 — Officer approvals and reports

- **Officer Approvals** (`/approvals`): queue of proposals waiting for review, with
  approve / request revision / reject actions for officers.
- **Reports** (`/reports`): village PDF, district PDF, district XLSX, proposals CSV,
  budget XLSX/CSV, approvals CSV.

## Step 8 — Data management, quality and audit

- **Data Management** (`/data`): hierarchy summary, village import template (CSV), import
  preview with row errors, commit, history and rollback.
- **Data Quality** (`/quality`): evidence status and the 23 unverified categories that
  need a field survey.
- **Audit Logs** (`/audit`): filterable trail of every action.

![Data quality](12-data-quality.png)

## Screenshot index

| File | Screen |
| --- | --- |
| `01-dashboard.png` | Dashboard, all blocks |
| `01b-dashboard-kottaram.png` | Dashboard, Kottaram selected |
| `02-villages.png` | Village explorer |
| `03-village-kottaram.png` | Village profile |
| `04-gis-map.png` | GIS map, all villages |
| `05-priority.png` | Priority analysis |
| `06-assistant.png` | Assistant rules-based answer |
| `07-recommendations.png` | Development recommendations |
| `08-budget.png` | Budget scenarios |
| `09-reports.png` | Reports |
| `10-approvals.png` | Officer approvals |
| `11-data-management.png` | Data management |
| `12-data-quality.png` | Data quality |
| `13-audit-logs.png` | Audit logs |

## Known limits

- The location selector filters the dashboard, village explorer and GIS map. Priority,
  recommendations, budget and reports keep their own filters.
- Habitation selection filters the map only.
- No AI provider key is set in this demo. Answers are rules-based.
- All data is a demonstration dataset and is labelled as such.
