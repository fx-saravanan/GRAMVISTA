import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { getGisData } from '@/lib/queries/gis';
import { resolveGeoFilter } from '@/lib/geo-scope';
import { getDistrictCoverage } from '@/lib/queries/districts';
import { PageHeader, StatCard } from '@/components/ui';
import { MapView } from '@/components/MapView';
import { Icon } from '@/components/Icon';
import { formatInt } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'GIS intelligence' };

export default async function MapPage({
  searchParams,
}: {
  searchParams: Promise<{ village?: string; gdistrict?: string; gblock?: string; gpanchayat?: string; gvillage?: string; ghab?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const sp = await searchParams;
  const vid = sp.village && /^\d+$/.test(sp.village) ? Number(sp.village) : undefined;
  const geo = await resolveGeoFilter(user, sp);
  const district = geo.districtId != null ? await getDistrictCoverage(user, geo.districtId) : null;
  const data = await getGisData(user, geo);
  const villagesInScope = data.villages;
  const scopeIds = new Set(villagesInScope.map((v) => v.id));
  const verified = data.gaps.filter((g) => scopeIds.has(g.villageId) && !g.isDataGap);
  const dataGaps = data.gaps.filter((g) => scopeIds.has(g.villageId) && g.isDataGap);
  const shownVillages = villagesInScope.length;
  const totalPop = villagesInScope.reduce((s, v) => s + v.population, 0);

  return (
    <>
      <PageHeader
        eyebrow="GIS intelligence"
        title={district ? `${district.name} District — infrastructure gap map` : 'Infrastructure gap map'}
        description="Villages coloured by priority band, verified gap markers by category, unverified categories flagged separately, plus habitations and recorded assets. The map centres and zooms to the selected district and administrative scope. Only point locations are displayed — administrative boundaries are not drawn and are not invented. Use the location selector in the top bar to change district, block, panchayat, village or habitation, and the layer filters for priority band or category."
        actions={
          vid ? (
            <a href="/map" className="btn-secondary">
              <Icon name="layers" className="h-4 w-4" /> Show all villages
            </a>
          ) : null
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Villages mapped" value={formatInt(shownVillages)} sub={`${formatInt(totalPop)} residents`} icon="village" accent="teal" />
        <StatCard label="Verified gap markers" value={formatInt(verified.length)} sub="Scored by the priority engine" icon="alert" accent="clay" />
        <StatCard label="Data-gap markers" value={formatInt(dataGaps.length)} sub="Unverified — survey needed" icon="info" accent="saffron" />
        <StatCard label="Assets" value={formatInt(data.assets.filter((a) => scopeIds.has(a.villageId)).length)} sub="Recorded facilities" icon="layers" accent="ink" />
        <StatCard label="Habitations" value={formatInt(data.habitations.filter((h) => scopeIds.has(h.villageId)).length)} sub="Revenue hamlets" icon="village" accent="teal" />
        <StatCard label="Blocks" value={new Set(villagesInScope.map((v) => v.block)).size} sub="Administrative blocks" icon="grid" accent="teal" />
      </div>

      {shownVillages === 0 ? (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-paper-300 bg-surface/70 px-3.5 py-3 text-xs leading-relaxed text-ink-700">
          <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0 text-saffron-300" />
          <span>
            <span className="font-semibold text-ink-900">
              {district ? `Geographic master data is not yet available for ${district.name} District.` : 'No villages in this geographic scope.'}
            </span>{' '}
            The map shows the district reference point only. Import the hierarchy or choose another district in the location selector.
          </span>
        </div>
      ) : null}

      <MapView data={data} initialVillageId={vid} />

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <div className="card p-4">
          <div className="eyebrow mb-1.5">How to read this map</div>
          <p className="text-xs leading-relaxed text-ink-600">
            Each circle is a village. The number inside is its priority score (0–100) and the colour is its priority band: <span className="font-medium text-clay-600">critical</span>,{' '}
            <span className="font-medium text-saffron-600">high</span>, <span className="font-medium text-teal-600">moderate</span>, <span className="font-medium text-moss-600">low</span>. Gap markers sit on a ring
            around the village so each category stays clickable.
          </p>
        </div>
        <div className="card p-4">
          <div className="eyebrow mb-1.5">Verified vs unverified</div>
          <p className="text-xs leading-relaxed text-ink-600">
            Coloured numbered markers are verified deficiencies from the latest assessment and carry a gap priority score. Dashed “?” markers are categories with no
            verified information. They are data gaps: they are excluded from scoring and need a field survey.
          </p>
        </div>
        <div className="card p-4">
          <div className="eyebrow mb-1.5">Data provenance</div>
          <p className="text-xs leading-relaxed text-ink-600">
            Bundled village, habitation and asset coordinates are synthetic demonstration values in WGS84 decimal degrees, marked <span className="num">geo_source = synthetic_demo</span>{' '}
            and <span className="num">geo_verified = false</span>. Imported records keep the uploaded file as source and stay pending verification. No coordinate here is a
            survey-grade government location, and no administrative boundary is drawn.
          </p>
        </div>
      </div>
    </>
  );
}
