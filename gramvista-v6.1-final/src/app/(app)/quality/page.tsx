import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { villageScopePredicate } from '@/lib/auth/scope';
import { query } from '@/lib/db/client';
import { num, formatDate, formatPct } from '@/lib/format';
import { PageHeader, StatCard, SectionTitle } from '@/components/ui';
import { HBarList } from '@/components/charts';
import { Icon } from '@/components/Icon';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Data quality' };

type QualityLabel = 'Verified' | 'Pending verification' | 'Incomplete' | 'Outdated' | 'Synthetic demonstration data';

export default async function QualityPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const params: unknown[] = [];
  const scope = await villageScopePredicate(user, 'v.id', params);
  const villages = await query<Record<string, unknown>>(
    `SELECT v.id, v.code, v.name, v.geo_source, v.geo_verified, v.data_source, v.updated_at,
            b.name AS block_name, p.name AS panchayat_name,
            a.status AS assessment_status, a.assessed_at,
            (SELECT COUNT(*)::int FROM assessment_items ai WHERE ai.assessment_id = a.id AND ai.availability = 'verified') AS verified_items,
            (SELECT COUNT(*)::int FROM assessment_items ai WHERE ai.assessment_id = a.id AND ai.availability = 'field_reported') AS reported_items,
            (SELECT COUNT(*)::int FROM assessment_items ai WHERE ai.assessment_id = a.id AND ai.availability = 'unavailable') AS unavailable_items,
            (SELECT COUNT(*)::int FROM infrastructure_gaps g WHERE g.assessment_id = a.id AND g.is_data_gap = true) AS data_gaps,
            (SELECT COUNT(*)::int FROM infrastructure_gaps g WHERE g.assessment_id = a.id AND g.is_data_gap = false) AS verified_gaps,
            (SELECT COUNT(*)::int FROM infrastructure_categories) AS total_categories
       FROM villages v
       JOIN panchayats p ON p.id = v.panchayat_id
       JOIN blocks b ON b.id = p.block_id
       LEFT JOIN assessments a ON a.id = (SELECT id FROM assessments WHERE village_id = v.id ORDER BY round DESC, id DESC LIMIT 1)
      WHERE ${scope}
      ORDER BY b.name, v.name`,
    params,
  );

  const now = Date.now();
  const OLD_MS = 180 * 24 * 3600 * 1000;
  let verified = 0;
  let pending = 0;
  let incomplete = 0;
  let outdated = 0;
  let synthetic = 0;
  let itemsVerified = 0;
  let itemsReported = 0;
  let itemsUnavailable = 0;
  let itemsTotal = 0;

  const rows = villages.map((v) => {
    const unavail = num(v.unavailable_items);
    const rep = num(v.reported_items);
    const ver = num(v.verified_items);
    const total = num(v.total_categories);
    const assessedMs = v.assessed_at ? new Date(String(v.assessed_at)).getTime() : null;
    const isSynthetic = String(v.geo_source) === 'synthetic_demo' || /synthetic/i.test(String(v.data_source ?? ''));
    const labels: QualityLabel[] = [];
    if (isSynthetic) {
      synthetic += 1;
      labels.push('Synthetic demonstration data');
    }
    const isOutdated = assessedMs !== null && now - assessedMs > OLD_MS;
    if (!v.assessment_status || v.assessment_status === 'draft') {
      pending += 1;
      labels.push('Pending verification');
    } else if (v.assessment_status === 'submitted' || v.assessment_status === 'under_review') {
      pending += 1;
      labels.push('Pending verification');
    } else if (isOutdated) {
      outdated += 1;
      labels.push('Outdated');
    } else if (unavail === 0 && Boolean(v.geo_verified) && !isSynthetic) {
      verified += 1;
      labels.push('Verified');
    } else {
      verified += 0;
    }
    if (unavail > 0 || rep > 0) {
      incomplete += 1;
      if (!labels.includes('Incomplete')) labels.push('Incomplete');
    }
    itemsVerified += ver;
    itemsReported += rep;
    itemsUnavailable += unavail;
    itemsTotal += total;
    return {
      id: num(v.id),
      code: String(v.code),
      name: String(v.name),
      block: String(v.block_name),
      panchayat: String(v.panchayat_name),
      status: (v.assessment_status as string | null) ?? null,
      assessedAt: (v.assessed_at as string | null) ?? null,
      ver,
      rep,
      unavail,
      total,
      dataGaps: num(v.data_gaps),
      verifiedGaps: num(v.verified_gaps),
      geoSource: String(v.geo_source),
      labels,
    };
  });

  const fullyVerified = rows.filter((r) => r.total > 0 && r.ver === r.total).length;

  return (
    <>
      <PageHeader
        eyebrow="Settings · Data quality and verification"
        title="Data quality"
        description="Track the source, freshness and completeness of every assessment in your jurisdiction. Unknown information is never treated as a verified deficiency, and synthetic demonstration records stay clearly labelled."
        actions={
          <Link href="/data" className="btn-secondary">
            <Icon name="layers" className="h-4 w-4" /> Data management
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Synthetic records" value={synthetic} sub={`of ${rows.length} villages in scope`} icon="info" accent="saffron" />
        <StatCard label="Fully verified villages" value={verified} sub="Verified assessment, no gaps in data" icon="shield" accent="moss" />
        <StatCard label="Pending verification" value={pending} sub="Draft or awaiting officer approval" icon="clipboard" accent="teal" />
        <StatCard label="Incomplete / field reported" value={incomplete} sub="Some categories are field-reported or unsurveyed" icon="alert" accent="saffron" />
        <StatCard label="Outdated assessments" value={outdated} sub="Older than 180 days" icon="refresh" accent="clay" />
        <StatCard label="Fully verified categories" value={fullyVerified} sub={`of ${rows.length} villages`} icon="check" accent="moss" />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <div className="card p-5 xl:col-span-1">
          <SectionTitle icon="chart" title="Evidence status of assessment items" sub={`${itemsTotal} category records in the latest assessments`} />
          <HBarList
            items={[
              { label: 'Verified in the field', value: itemsVerified, display: `${itemsVerified}`, sub: `· ${itemsTotal ? Math.round((itemsVerified / itemsTotal) * 100) : 0}%`, color: '#4ADE80' },
              { label: 'Field reported (not verified)', value: itemsReported, display: `${itemsReported}`, sub: `· ${itemsTotal ? Math.round((itemsReported / itemsTotal) * 100) : 0}%`, color: '#F5C451' },
              { label: 'Unavailable — not surveyed', value: itemsUnavailable, display: `${itemsUnavailable}`, sub: `· ${itemsTotal ? Math.round((itemsUnavailable / itemsTotal) * 100) : 0}%`, color: '#6b6b6b' },
            ]}
            max={Math.max(1, itemsTotal)}
          />
          <div className="mt-4 space-y-2 text-[11px] leading-relaxed text-ink-600">
            <p>
              <span className="badge-moss mr-1.5">Verified</span> Field-verified data with an approved assessment and verified coordinates.
            </p>
            <p>
              <span className="badge-teal mr-1.5">Pending verification</span> Assessment is a draft, submitted or under review.
            </p>
            <p>
              <span className="badge-saffron mr-1.5">Incomplete</span> One or more categories are field-reported or not surveyed.
            </p>
            <p>
              <span className="badge-clay mr-1.5">Outdated</span> Latest assessment is more than 180 days old.
            </p>
            <p>
              <span className="badge-ink mr-1.5">Synthetic demonstration data</span> Bundled illustrative data, not official government records.
            </p>
          </div>
        </div>

        <div className="card overflow-hidden xl:col-span-2">
          <div className="border-b border-paper-200 px-5 py-3.5">
            <SectionTitle icon="clipboard" title="Villages needing attention" sub="Ordered by completeness of evidence — open a village to review or update its assessment" />
          </div>
          <div className="table-wrap">
            <table className="tbl text-xs">
              <thead>
                <tr>
                  <th>Village</th>
                  <th>Block / Panchayat</th>
                  <th className="text-right">Verified</th>
                  <th className="text-right">Field reported</th>
                  <th className="text-right">Not surveyed</th>
                  <th>Assessment</th>
                  <th>Quality status</th>
                </tr>
              </thead>
              <tbody>
                {rows
                  .slice()
                  .sort((a, b) => b.unavail + b.rep - (a.unavail + a.rep) || b.dataGaps - a.dataGaps)
                  .map((r) => (
                    <tr key={r.id}>
                      <td>
                        <Link href={`/villages/${r.id}`} className="font-medium text-ink-900 hover:text-saffron-300">
                          {r.name}
                        </Link>
                        <div className="num text-[10.5px] text-ink-600">{r.code}</div>
                      </td>
                      <td className="text-[11.5px]">
                        <div>{r.block}</div>
                        <div className="text-ink-600">{r.panchayat} Panchayat</div>
                      </td>
                      <td className="num text-right">{formatPct(r.total ? (r.ver / r.total) * 100 : 0)}</td>
                      <td className="num text-right">{r.rep}</td>
                      <td className="num text-right">{r.unavail > 0 ? <span className="text-clay-300">{r.unavail}</span> : 0}</td>
                      <td className="whitespace-nowrap text-[11.5px]">
                        <div>{(r.status ?? 'none').replace(/_/g, ' ')}</div>
                        <div className="num text-[10.5px] text-ink-600">{formatDate(r.assessedAt)}</div>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          {r.labels.slice(0, 3).map((l) => (
                            <span
                              key={l}
                              className={
                                l === 'Verified'
                                  ? 'badge-moss'
                                  : l === 'Pending verification'
                                    ? 'badge-teal'
                                    : l === 'Outdated'
                                      ? 'badge-clay'
                                      : l === 'Incomplete'
                                        ? 'badge-saffron'
                                        : 'badge-ink'
                              }
                              title={l}
                            >
                              {l === 'Synthetic demonstration data' ? 'Synthetic' : l}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
