'use client';

import { useState } from 'react';
import { Icon } from '@/components/Icon';

interface Option {
  id: number;
  label: string;
}

function DownloadButton({ href, label, primary }: { href: string; label: string; primary?: boolean }) {
  return (
    <a href={href} className={`${primary ? 'btn-primary' : 'btn-secondary'} btn-sm`} download>
      <Icon name="download" className="h-3.5 w-3.5" /> {label}
    </a>
  );
}

export function ReportCenter({ villages, scenarios }: { villages: Option[]; scenarios: Option[] }) {
  const [villageId, setVillageId] = useState(villages[0] ? String(villages[0].id) : '');
  const [scenarioId, setScenarioId] = useState(scenarios[0] ? String(scenarios[0].id) : '');
  const [busy, setBusy] = useState<string | null>(null);

  function go(key: string, href: string) {
    setBusy(key);
    window.location.assign(href);
    window.setTimeout(() => setBusy(null), 2500);
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        {/* District & registers */}
        <div className="card p-5">
          <div className="mb-1 flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-teal-50 text-teal-600">
              <Icon name="file" className="h-4 w-4" />
            </span>
            <h2 className="text-sm font-semibold text-ink-900">District intelligence report</h2>
          </div>
          <p className="mb-3 text-[11.5px] leading-relaxed text-ink-600">
            Covers your whole jurisdiction: key metrics, village priority ranking, gaps by category, budget scenarios and recent officer decisions. The PDF is formatted
            for circulation; Excel contains separate sheets for each table.
          </p>
          <div className="flex flex-wrap gap-2">
            <DownloadButton href="/api/reports?type=district&format=pdf" label="PDF report" primary />
            <DownloadButton href="/api/reports?type=district&format=xlsx" label="Excel workbook" />
            <DownloadButton href="/api/reports?type=district&format=csv" label="Priority ranking CSV" />
          </div>
        </div>

        <div className="card p-5">
          <div className="mb-1 flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-saffron-50 text-saffron-600">
              <Icon name="target" className="h-4 w-4" />
            </span>
            <h2 className="text-sm font-semibold text-ink-900">Registers</h2>
          </div>
          <p className="mb-3 text-[11.5px] leading-relaxed text-ink-600">
            Detailed registers for follow-up work. Each row includes the full problem statement, evidence, intervention, cost, priority explanation or officer comment.
          </p>
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-28 text-[11.5px] font-medium text-ink-700">Recommendations</span>
              <DownloadButton href={`/api/reports?type=proposals&format=xlsx`} label="Excel" primary />
              <DownloadButton href={`/api/reports?type=proposals&format=csv`} label="CSV" />
              {villageId ? <DownloadButton href={`/api/reports?type=proposals&format=csv&villageId=${villageId}`} label="CSV (selected village)" /> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-28 text-[11.5px] font-medium text-ink-700">Approvals</span>
              <DownloadButton href="/api/reports?type=approvals&format=xlsx" label="Excel" primary />
              <DownloadButton href="/api/reports?type=approvals&format=csv" label="CSV" />
            </div>
          </div>
        </div>

        {/* Village report */}
        <div className="card p-5">
          <div className="mb-1 flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-night-900 text-saffron-300">
              <Icon name="village" className="h-4 w-4" />
            </span>
            <h2 className="text-sm font-semibold text-ink-900">Village development report</h2>
          </div>
          <p className="mb-3 text-[11.5px] leading-relaxed text-ink-600">
            A complete dossier for one village: profile and data provenance, explainable priority score with factor contributions, verified gaps with evidence,
            unverified categories, recommendations, officer decisions and assets. PDF is the circulation format; Excel has seven sheets.
          </p>
          <div className="mb-3">
            <label className="label" htmlFor="rep-village">Village</label>
            <select id="rep-village" className="input" value={villageId} onChange={(e) => setVillageId(e.target.value)}>
              {villages.map((v) => (
                <option key={v.id} value={v.id}>{v.label}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary btn-sm" disabled={!villageId || busy === 'vpdf'} onClick={() => go('vpdf', `/api/reports?type=village&format=pdf&villageId=${villageId}`)}>
              <Icon name={busy === 'vpdf' ? 'refresh' : 'download'} className={`h-3.5 w-3.5 ${busy === 'vpdf' ? 'animate-spin' : ''}`} /> PDF report
            </button>
            <button type="button" className="btn-secondary btn-sm" disabled={!villageId} onClick={() => go('vxlsx', `/api/reports?type=village&format=xlsx&villageId=${villageId}`)}>
              <Icon name="download" className="h-3.5 w-3.5" /> Excel workbook
            </button>
            <button type="button" className="btn-secondary btn-sm" disabled={!villageId} onClick={() => go('vcsv', `/api/reports?type=village&format=csv&villageId=${villageId}`)}>
              <Icon name="download" className="h-3.5 w-3.5" /> Gaps CSV
            </button>
          </div>
        </div>

        {/* Budget report */}
        <div className="card p-5">
          <div className="mb-1 flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-teal-50 text-teal-600">
              <Icon name="wallet" className="h-4 w-4" />
            </span>
            <h2 className="text-sm font-semibold text-ink-900">Budget scenario report</h2>
          </div>
          <p className="mb-3 text-[11.5px] leading-relaxed text-ink-600">
            Envelope, allocation rule and every funded or deferred work in priority order, with the simulation disclaimer. Use it to accompany a planning discussion — not
            as a sanction order.
          </p>
          {scenarios.length === 0 ? (
            <p className="text-xs text-ink-600">No budget scenarios exist yet. Create one in Budget intelligence first.</p>
          ) : (
            <>
              <div className="mb-3">
                <label className="label" htmlFor="rep-scenario">Scenario</label>
                <select id="rep-scenario" className="input" value={scenarioId} onChange={(e) => setScenarioId(e.target.value)}>
                  {scenarios.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <DownloadButton href={`/api/reports?type=budget&format=xlsx&scenarioId=${scenarioId}`} label="Excel workbook" primary />
                <DownloadButton href={`/api/reports?type=budget&format=csv&scenarioId=${scenarioId}`} label="Allocations CSV" />
              </div>
            </>
          )}
        </div>
      </div>

      <div className="card p-5">
        <h2 className="mb-2 text-sm font-semibold text-ink-900">What every report contains and what it does not</h2>
        <div className="grid gap-3 text-[11.5px] leading-relaxed text-ink-600 md:grid-cols-3">
          <div>
            <div className="mb-1 font-semibold text-ink-800">Always included</div>
            Synthetic-data notice, jurisdiction, data provenance, deterministic priority breakdown, evidence for each gap, officer identity and comments for each decision,
            generation timestamp and the name of the officer who generated the file.
          </div>
          <div>
            <div className="mb-1 font-semibold text-ink-800">Never included</div>
            Fabricated statistics, AI-generated figures, hidden assumptions, API keys, or a claim that a simulation is a sanctioned budget line.
          </div>
          <div>
            <div className="mb-1 font-semibold text-ink-800">How generation is tracked</div>
            Every report download is written to the audit log with report type, format and scope, visible under System settings → Audit log.
          </div>
        </div>
      </div>
    </div>
  );
}
