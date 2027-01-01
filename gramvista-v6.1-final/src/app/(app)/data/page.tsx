import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/permissions';
import { query } from '@/lib/db/client';
import { resolveGeoFilter } from '@/lib/geo-scope';
import { getDistrictCoverage } from '@/lib/queries/districts';
import { COVERAGE_STATUS_LABEL, STATE_NAME } from '@/lib/geo-master';
import { num, formatDateTime } from '@/lib/format';
import { PageHeader, StatCard, SectionTitle } from '@/components/ui';
import { DataImportPanel } from '@/components/DataImportPanel';
import { RollbackButton } from '@/components/RollbackButton';
import { Icon } from '@/components/Icon';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Data management' };

export default async function DataPage({
  searchParams,
}: {
  searchParams: Promise<{ gdistrict?: string; gblock?: string; gpanchayat?: string; gvillage?: string; ghab?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const geo = await resolveGeoFilter(user, await searchParams);
  const district = geo.districtId != null ? await getDistrictCoverage(user, geo.districtId) : null;

  const counts = district
    ? (
        await query<{ blocks: number; panchayats: number; villages: number; habitations: number }>(
          `SELECT
             (SELECT COUNT(*)::int FROM blocks b WHERE b.district_id = $1) AS blocks,
             (SELECT COUNT(*)::int FROM panchayats p JOIN blocks b ON b.id = p.block_id WHERE b.district_id = $1) AS panchayats,
             (SELECT COUNT(*)::int FROM villages v JOIN panchayats p ON p.id = v.panchayat_id JOIN blocks b ON b.id = p.block_id WHERE b.district_id = $1) AS villages,
             (SELECT COUNT(*)::int FROM habitations h JOIN villages v ON v.id = h.village_id JOIN panchayats p ON p.id = v.panchayat_id JOIN blocks b ON b.id = p.block_id WHERE b.district_id = $1) AS habitations`,
          [district.id],
        )
      )[0]
    : undefined;
  const hierarchy = district
    ? await query<Record<string, unknown>>(
        `SELECT b.name AS block, b.code, b.geo_source, b.geo_verified, COUNT(DISTINCT p.id)::int AS panchayats, COUNT(DISTINCT v.id)::int AS villages, COALESCE(SUM(v.population), 0)::int AS population
           FROM blocks b
           LEFT JOIN panchayats p ON p.block_id = b.id
           LEFT JOIN villages v ON v.panchayat_id = p.id
          WHERE b.district_id = $1
          GROUP BY b.id, b.name, b.code, b.geo_source, b.geo_verified ORDER BY b.name`,
        [district.id],
      )
    : [];
  const imports = can(user.role, 'data.manage')
    ? await query<Record<string, unknown>>(
        `SELECT id, user_name, dataset, filename, format, total_rows, imported_rows, status, created_at FROM data_imports ORDER BY created_at DESC, id DESC LIMIT 25`,
      )
    : [];
  const totalDistricts = (
    await query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM districts WHERE state_code = 'TN'`)
  )[0];

  return (
    <>
      <PageHeader
        eyebrow={`Settings · Geographic master data · ${STATE_NAME}`}
        title="Data management"
        description="Review the administrative hierarchy, import verified geographic records (districts, blocks, panchayats, villages and habitations) from CSV, Excel or JSON, and roll back an import when needed. The bundled Kanniyakumari and Tirunelveli datasets are clearly labelled demonstration data; the other districts are reference entries for onboarding."
        actions={
          <>
            <a href={`/api/data/template?dataset=villages${district ? '' : ''}`} className="btn-secondary">
              <Icon name="download" className="h-4 w-4" /> CSV template
            </a>
            <a href="/districts" className="btn-primary">
              <Icon name="map" className="h-4 w-4" /> District coverage
            </a>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="District" value={district ? district.name : '—'} sub={district ? `${district.code} · ${COVERAGE_STATUS_LABEL[district.dataStatus]} · ${totalDistricts?.c ?? 0} TN districts in registry` : undefined} icon="map" accent="teal" />
        <StatCard label="Blocks" value={counts?.blocks ?? 0} sub="Community development blocks" icon="grid" accent="ink" />
        <StatCard label="Panchayats" value={counts?.panchayats ?? 0} sub="Village panchayats" icon="community" accent="teal" />
        <StatCard label="Villages" value={counts?.villages ?? 0} sub="Revenue villages" icon="village" accent="teal" />
        <StatCard label="Habitations" value={counts?.habitations ?? 0} sub="Hamlets within villages" icon="village" accent="ink" />
        <StatCard label="Data status" value={district ? COVERAGE_STATUS_LABEL[district.dataStatus] : '—'} sub={district?.isSynthetic ? 'Synthetic records unless imported' : 'Imported records'} icon="info" accent="saffron" />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <div className="card overflow-hidden xl:col-span-2">
          <div className="border-b border-paper-200 px-5 py-3.5">
            <SectionTitle icon="layers" title="Administrative hierarchy" sub={`State → District → Block → Panchayat → Village → Habitation · ${district ? `${district.name} (${district.code})` : '—'}`} />
          </div>
          {!district ? (
            <div className="px-5 py-8 text-center text-xs text-ink-600">Choose a district in the location selector to review its hierarchy.</div>
          ) : hierarchy.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-ink-600">
              <span className="font-semibold text-ink-800">Geographic master data is not yet available for {district.name} District.</span> Import blocks, then panchayats,
              then villages and habitations from official files with the import panel below. No hierarchy is generated automatically.
            </div>
          ) : (
            <>
              <div className="table-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Block</th>
                      <th>Code</th>
                      <th>Source</th>
                      <th className="text-right">Panchayats</th>
                      <th className="text-right">Villages</th>
                      <th className="text-right">Population</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hierarchy.map((h) => (
                      <tr key={String(h.code ?? h.block)}>
                        <td className="font-medium text-ink-900">{String(h.block)}</td>
                        <td className="num text-[11.5px] text-ink-600">{String(h.code ?? '—')}</td>
                        <td>
                          <span className={h.geo_source === 'synthetic_demo' ? 'badge-saffron' : 'badge-teal'}>{String(h.geo_source ?? 'synthetic_demo').replace(/_/g, ' ')}</span>
                          {h.geo_verified ? <span className="badge-moss ml-1">verified</span> : null}
                        </td>
                        <td className="num text-right">{num(h.panchayats)}</td>
                        <td className="num text-right">{num(h.villages)}</td>
                        <td className="num text-right">{num(h.population).toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="border-t border-paper-200 px-5 py-3 text-[11px] leading-relaxed text-ink-600">
                Source: {district.isSynthetic ? 'GRAMVISTA synthetic demonstration dataset. Block and panchayat names follow published administrative names; populations, coordinates and facility records are synthetic.' : 'Officer-imported geographic master data, pending verification until an officer verifies it.'}
              </div>
            </>
          )}
        </div>

        <div className="card p-5">
          <SectionTitle icon="info" title="What is official and what is not" />
          <ul className="space-y-2.5 text-[11.5px] leading-relaxed text-ink-600">
            <li>
              <span className="badge-saffron mr-1.5">Synthetic</span> The bundled Kanniyakumari and Tirunelveli records (and the Thoothukudi hierarchy) are demonstration data.
            </li>
            <li>
              <span className="badge-ink mr-1.5">Reference only</span> The other Tamil Nadu districts are registry entries (name and headquarters). They hold no blocks or villages.
            </li>
            <li>
              <span className="badge-teal mr-1.5">Pending verification</span> Records imported from a file keep the file name as source and stay unverified until an officer
              checks them.
            </li>
            <li>
              <span className="badge-moss mr-1.5">Verified</span> Applied only when an officer explicitly verifies a record. No bundled record carries this status.
            </li>
            <li>
              <span className="badge-ink mr-1.5">Outdated</span> Flagged in Data Quality when an assessment is older than 180 days.
            </li>
          </ul>
        </div>
      </div>

      <div className="mt-5">
        <DataImportPanel canManage={can(user.role, 'data.manage')} />
      </div>

      <div className="card mt-5 overflow-hidden">
        <div className="border-b border-paper-200 px-5 py-3.5">
          <SectionTitle icon="clipboard" title="Import history" sub="Each committed import keeps a snapshot so it can be rolled back" />
        </div>
        {imports.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-ink-600">
            {can(user.role, 'data.manage') ? 'No import has been committed yet.' : 'Import history is visible to District Officers and Super Administrators.'}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Dataset</th>
                  <th>File</th>
                  <th>Format</th>
                  <th className="text-right">Rows</th>
                  <th className="text-right">Imported</th>
                  <th>Status</th>
                  <th>By</th>
                  <th>When</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {imports.map((r) => (
                  <tr key={num(r.id)}>
                    <td className="num text-ink-600">{num(r.id)}</td>
                    <td>
                      <span className="badge-ink">{String(r.dataset ?? 'villages')}</span>
                    </td>
                    <td className="font-medium text-ink-900">{String(r.filename ?? '—')}</td>
                    <td className="num text-xs">{String(r.format)}</td>
                    <td className="num text-right">{num(r.total_rows)}</td>
                    <td className="num text-right">{num(r.imported_rows)}</td>
                    <td>
                      <span className={r.status === 'committed' ? 'badge-moss' : r.status === 'rolled_back' ? 'badge-ink' : 'badge-clay'}>{String(r.status).replace(/_/g, ' ')}</span>
                    </td>
                    <td className="text-[12px]">{String(r.user_name ?? '—')}</td>
                    <td className="num whitespace-nowrap text-[11.5px] text-ink-600">{formatDateTime(r.created_at)}</td>
                    <td className="text-right">{r.status === 'committed' && can(user.role, 'data.manage') ? <RollbackButton importId={num(r.id)} /> : null}</td>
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
