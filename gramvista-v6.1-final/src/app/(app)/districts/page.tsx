import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { listDistrictCoverage } from '@/lib/queries/districts';
import { COVERAGE_STATUS_LABEL, COVERAGE_STATUS_NOTE, STATE_NAME, coverageComparable, type CoverageStatus } from '@/lib/geo-master';
import { LGD_SOURCE_NOTE } from '@/lib/lgd-reference';
import { PageHeader, StatCard, SectionTitle } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { formatInr, formatInt, formatDateTime } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'District coverage' };

const STATUS_BADGE: Record<CoverageStatus, string> = {
  available: 'badge-moss',
  demo_only: 'badge-saffron',
  partial: 'badge-teal',
  awaiting_import: 'badge-ink',
};

const ORDER: Record<CoverageStatus, number> = { available: 0, demo_only: 1, partial: 2, awaiting_import: 3 };

export default async function DistrictsPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const rows = await listDistrictCoverage(user);
  const counts = { total: rows.length, available: 0, demo_only: 0, partial: 0, awaiting_import: 0 };
  for (const r of rows) counts[r.dataStatus] += 1;
  const sorted = [...rows].sort((a, b) => ORDER[a.dataStatus] - ORDER[b.dataStatus] || a.name.localeCompare(b.name));
  const withData = sorted.filter((r) => r.dataStatus !== 'awaiting_import');
  const awaiting = sorted.filter((r) => r.dataStatus === 'awaiting_import');
  const totalLgdBlocks = rows.reduce((s, r) => s + (r.lgdRef?.blocks ?? 0), 0);
  const totalLgdPanchayats = rows.reduce((s, r) => s + (r.lgdRef?.panchayats ?? 0), 0);
  const totalLgdRevVillages = rows.reduce((s, r) => s + (r.lgdRef?.revenueVillages ?? 0), 0);

  function table(list: typeof rows) {
    return (
      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>District</th>
              <th>Coverage status</th>
              <th className="text-right">Blocks (DB / LGD)</th>
              <th className="text-right">Panchayats (DB / LGD)</th>
              <th className="text-right">Villages</th>
              <th className="text-right">Habitations</th>
              <th className="text-right">Assessed</th>
              <th className="text-right">Verified gaps</th>
              <th className="text-right">Indicative budget</th>
              <th>Last update</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.map((d) => (
              <tr key={d.id}>
                <td>
                  <Link href={`/districts/${d.id}`} className="font-medium text-ink-900 hover:text-saffron-300">
                    {d.name}
                  </Link>
                  {d.nameTa ? <span className="ml-1.5 text-[11px] text-ink-600">{d.nameTa}</span> : null}
                  <div className="text-[10.5px] text-ink-600">
                    <span className="num">{d.code}</span>
                    {d.headquarters ? ` · HQ ${d.headquarters}` : ''}
                    {d.hasOfficialImport ? ' · imported' : ''}
                  </div>
                </td>
                <td>
                  <span className={STATUS_BADGE[d.dataStatus]}>{COVERAGE_STATUS_LABEL[d.dataStatus]}</span>
                </td>
                <td className="num text-right">
                  {d.blocks} <span className="text-[10.5px] text-ink-600">/ {d.lgdRef ? d.lgdRef.blocks : '—'}</span>
                </td>
                <td className="num text-right">
                  {d.panchayats} <span className="text-[10.5px] text-ink-600">/ {d.lgdRef ? formatInt(d.lgdRef.panchayats) : '—'}</span>
                </td>
                <td className="num text-right">{formatInt(d.villages)}</td>
                <td className="num text-right">{formatInt(d.habitations)}</td>
                <td className="num text-right">{formatInt(d.assessedVillages)}</td>
                <td className="num text-right">{formatInt(d.verifiedGaps)}</td>
                <td className="num text-right">{d.proposedWorks > 0 ? formatInr(d.indicativeBudgetInr) : '—'}</td>
                <td className="num whitespace-nowrap text-[11px] text-ink-600">{d.lastUpdated ? formatDateTime(d.lastUpdated) : '—'}</td>
                <td className="text-right whitespace-nowrap">
                  <Link href={`/districts/${d.id}`} className="btn-ghost btn-sm" title="Open district intelligence profile">
                    Profile <Icon name="arrowRight" className="h-3 w-3" />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow={`Geographic coverage · ${STATE_NAME}`}
        title="District coverage & LGD registry"
        description="Operational database coverage across all 38 Tamil Nadu districts paired with unverified LGD snapshot reference counts. Operational records and reference snapshot counts are kept strictly distinct."
        actions={
          <>
            <Link href="/directory" className="btn-secondary">
              <Icon name="map" className="h-4 w-4" /> Browse LGD directory
            </Link>
            <Link href="/data" className="btn-primary">
              <Icon name="layers" className="h-4 w-4" /> Import master data
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatCard label="Districts in scope" value={formatInt(counts.total)} sub={`${formatInt(totalLgdBlocks)} blocks in LGD ref`} icon="map" accent="teal" />
        <StatCard label="Available" value={formatInt(counts.available)} sub="Imported with assessed villages" icon="check" accent="moss" />
        <StatCard label="Demo data only" value={formatInt(counts.demo_only)} sub="Synthetic demo, not official" icon="info" accent="saffron" />
        <StatCard label="Partially available" value={formatInt(counts.partial)} sub={`${formatInt(totalLgdPanchayats)} panchayats in LGD ref`} icon="layers" accent="teal" />
        <StatCard label="Awaiting import" value={formatInt(counts.awaiting_import)} sub={`${formatInt(totalLgdRevVillages)} rev. villages in LGD ref`} icon="clipboard" accent="clay" />
      </div>

      <div className="mb-5 mt-4 rounded-xl border border-paper-200 bg-surface/70 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-ink-600">
        <span className="font-semibold text-ink-800">Reference provenance.</span> {LGD_SOURCE_NOTE} {COVERAGE_STATUS_NOTE.awaiting_import}
      </div>

      <div className="card overflow-hidden">
        <div className="border-b border-paper-200 px-5 py-3.5">
          <SectionTitle icon="map" title="Districts with operational records" sub="Kanniyakumari remains the default demonstration district" />
        </div>
        {withData.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-ink-600">No district in your jurisdiction has operational records yet.</div>
        ) : (
          table(withData)
        )}
        {withData.length > 1 ? (
          <div className="border-t border-paper-200 px-5 py-2.5 text-[11px] text-ink-600">
            {withData
              .filter((d) => !withData.every((o) => o.id === d.id || coverageComparable(o.dataStatus, d.dataStatus)))
              .slice(0, 1)
              .map((d) => (
                <span key={d.id}>
                  {d.name} has a different coverage status from another district in this table. Avoid comparing metrics across unequal coverage levels.
                </span>
              ))}
          </div>
        ) : null}
      </div>

      <div className="card mt-5 overflow-hidden">
        <div className="border-b border-paper-200 px-5 py-3.5">
          <SectionTitle icon="layers" title="Districts awaiting operational data import" sub="Reference LGD snapshot counts shown alongside Tamil district names" />
        </div>
        {awaiting.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-ink-600">Every district in scope has operational records loaded.</div>
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>District</th>
                  <th>Headquarters</th>
                  <th className="text-right">LGD Blocks</th>
                  <th className="text-right">LGD Panchayats</th>
                  <th className="text-right">LGD Rev. Villages</th>
                  <th>Habitations</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {awaiting.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <Link href={`/districts/${d.id}`} className="font-medium text-ink-900 hover:text-saffron-300">
                        {d.name}
                      </Link>
                      {d.nameTa ? <span className="ml-1.5 text-[11px] text-ink-600">{d.nameTa}</span> : null}
                      <span className="num ml-1.5 text-[10.5px] text-ink-600">· {d.code}</span>
                    </td>
                    <td className="text-[12px] text-ink-700">{d.headquarters ?? '—'}</td>
                    <td className="num text-right">{d.lgdRef ? d.lgdRef.blocks : '—'}</td>
                    <td className="num text-right">{d.lgdRef ? formatInt(d.lgdRef.panchayats) : '—'}</td>
                    <td className="num text-right">{d.lgdRef ? formatInt(d.lgdRef.revenueVillages) : '—'}</td>
                    <td className="text-[11px] text-ink-600">Awaiting import</td>
                    <td><span className="badge-ink">Awaiting import</span></td>
                    <td className="text-right">
                      <Link href={`/districts/${d.id}`} className="btn-ghost btn-sm">Profile →</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
