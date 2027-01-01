'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { VillageListItem } from '@/lib/queries/villages';
import { BandBadge } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { ASSESSMENT_STATUS_LABELS, PRIORITY_BANDS } from '@/lib/constants';
import { formatInt, formatPct, formatScore } from '@/lib/format';
import { useGeo } from '@/components/GeoContext';

export function VillageExplorer({ villages }: { villages: VillageListItem[] }) {
  const geo = useGeo();
  const [q, setQ] = useState('');
  const [block, setBlock] = useState('all');
  const [panchayat, setPanchayat] = useState('all');
  const [band, setBand] = useState('all');
  const [assessment, setAssessment] = useState('all');
  const [sort, setSort] = useState<'score' | 'name' | 'population' | 'gaps'>('score');

  // The dropdowns list only the selected district, so a district switch clears
  // the old district's block and panchayat choices.
  const districtVillages = useMemo(
    () => villages.filter((v) => geo.selection.districtId === null || v.districtId === geo.selection.districtId),
    [villages, geo.selection.districtId],
  );
  const blocks = useMemo(() => [...new Set(districtVillages.map((v) => v.block))].sort(), [districtVillages]);
  const panchayats = useMemo(
    () => [...new Map(districtVillages.filter((v) => block === 'all' || v.block === block).map((v) => [v.panchayat, v.block])).entries()].sort((a, b) => a[0].localeCompare(b[0])),
    [districtVillages, block],
  );

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const filtered = villages.filter((v) => {
      if (!geo.matchesVillage({ id: v.id, blockId: v.blockId, panchayatId: v.panchayatId, districtId: v.districtId })) return false;
      if (block !== 'all' && v.block !== block) return false;
      if (panchayat !== 'all' && v.panchayat !== panchayat) return false;
      if (band !== 'all' && (v.band ?? 'none') !== band) return false;
      if (assessment !== 'all' && (v.assessmentStatus ?? 'none') !== assessment) return false;
      if (needle && !`${v.name} ${v.code} ${v.panchayat} ${v.block}`.toLowerCase().includes(needle)) return false;
      return true;
    });
    const sorted = [...filtered];
    if (sort === 'score') sorted.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    if (sort === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'population') sorted.sort((a, b) => b.population - a.population);
    if (sort === 'gaps') sorted.sort((a, b) => b.verifiedGaps - a.verifiedGaps);
    return sorted;
  }, [villages, q, block, panchayat, band, assessment, sort, geo]);

  const reset = () => {
    setQ('');
    setBlock('all');
    setPanchayat('all');
    setBand('all');
    setAssessment('all');
  };

  return (
    <div className="card overflow-hidden">
      <div className="grid gap-2.5 border-b border-paper-200 bg-paper-50/60 p-3.5 md:grid-cols-2 xl:grid-cols-6">
        <div className="relative xl:col-span-2">
          <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-600/50" />
          <input className="input pl-8" placeholder="Search village, code, panchayat…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search villages" />
        </div>
        <select
          className="input"
          value={block}
          onChange={(e) => {
            setBlock(e.target.value);
            setPanchayat('all');
          }}
          aria-label="Filter by block"
        >
          <option value="all">All blocks</option>
          {blocks.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>
        <select className="input" value={panchayat} onChange={(e) => setPanchayat(e.target.value)} aria-label="Filter by panchayat">
          <option value="all">All panchayats</option>
          {panchayats.map(([name]) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
        <select className="input" value={band} onChange={(e) => setBand(e.target.value)} aria-label="Filter by priority band">
          <option value="all">All priority bands</option>
          {PRIORITY_BANDS.map((b) => (
            <option key={b.key} value={b.key}>{b.label}</option>
          ))}
          <option value="none">Not scored</option>
        </select>
        <div className="flex gap-2">
          <select className="input" value={assessment} onChange={(e) => setAssessment(e.target.value)} aria-label="Filter by assessment status">
            <option value="all">Any assessment</option>
            <option value="approved">Approved</option>
            <option value="submitted">Submitted</option>
            <option value="draft">Draft</option>
            <option value="none">Not assessed</option>
          </select>
          <select className="input" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort villages">
            <option value="score">Score ↓</option>
            <option value="gaps">Gaps ↓</option>
            <option value="population">Population ↓</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs text-ink-600">
        <span>
          Showing <span className="num font-medium text-ink-900">{rows.length}</span> of <span className="num">{villages.length}</span> villages in your jurisdiction
          {geo.isFiltered ? (
            <>
              {' '}· filtered by location context: <span className="font-medium text-saffron-300">{geo.label}</span>
            </>
          ) : null}
        </span>
        <button type="button" onClick={reset} className="text-teal-600 hover:underline">
          Reset filters
        </button>
      </div>

      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>#</th>
              <th>Village</th>
              <th>Block / Panchayat</th>
              <th className="text-right">Population</th>
              <th className="text-right">Literacy</th>
              <th>Priority</th>
              <th className="text-right">Verified gaps</th>
              <th className="text-right">Unverified</th>
              <th>Assessment</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => (
              <tr key={v.id}>
                <td className="num text-ink-600">{v.rank ?? '—'}</td>
                <td>
                  <Link href={`/villages/${v.id}`} className="font-medium text-ink-900 hover:text-teal-600">
                    {v.name}
                  </Link>
                  <div className="num text-[10.5px] text-ink-600">{v.code}</div>
                </td>
                <td className="text-[12px]">
                  <div>{v.block}</div>
                  <div className="text-ink-600">{v.panchayat} Panchayat</div>
                </td>
                <td className="num text-right">{formatInt(v.population)}</td>
                <td className="num text-right">{formatPct(v.literacy)}</td>
                <td>
                  <BandBadge band={v.band} score={v.score} />
                </td>
                <td className="num text-right font-medium">{v.verifiedGaps}</td>
                <td className="num text-right">{v.dataGaps > 0 ? <span className="text-saffron-600">{v.dataGaps}</span> : <span className="text-ink-600/50">0</span>}</td>
                <td>
                  <span className={`text-[11.5px] ${v.assessmentStatus === 'approved' ? 'text-moss-600' : v.assessmentStatus === 'submitted' ? 'text-teal-600' : 'text-ink-600'}`}>
                    {v.assessmentStatus ? (ASSESSMENT_STATUS_LABELS[v.assessmentStatus] ?? v.assessmentStatus) : 'Not assessed'}
                  </span>
                </td>
                <td className="text-right">
                  <Link href={`/villages/${v.id}`} className="btn-secondary btn-sm">
                    Profile <Icon name="arrowRight" className="h-3 w-3" />
                  </Link>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-xs text-ink-600">
                  No villages match the current filters.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
