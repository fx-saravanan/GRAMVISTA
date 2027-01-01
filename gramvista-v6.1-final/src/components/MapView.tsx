'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import type { GisData } from '@/lib/queries/gis';
import { GAP_TYPE_LABELS, PRIORITY_BANDS, PRIORITY_BAND_LABEL, type PriorityBand } from '@/lib/constants';
import { formatInt, formatScore } from '@/lib/format';
import { googleMapsDirectionsUrl, googleMapsViewUrl } from '@/lib/geo';
import { useGeo } from '@/components/GeoContext';

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

const BAND_COLOR: Record<string, string> = { critical: '#F87171', high: '#F5C451', moderate: '#2DD4BF', low: '#4ADE80' };
const ASSET_COLOR: Record<string, string> = { functional: '#4ADE80', partially_functional: '#F5C451', non_functional: '#F87171', under_construction: '#93C5FD' };
const TEXT = '#F3F6FB';
const MUTED = '#9a958c';
const GOLD = '#F5C451';
const FONT = "font-family:'Inter Variable',Inter,sans-serif";

function gmapsRow(lat: number | null | undefined, lng: number | null | undefined): string {
  const view = googleMapsViewUrl(lat, lng);
  const dir = googleMapsDirectionsUrl(lat, lng);
  if (!view || !dir) return '';
  return `<div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
    <a href="${view}" target="_blank" rel="noopener noreferrer" style="color:${GOLD};font-weight:600;text-decoration:none;font-size:11px">Open in Google Maps ↗</a>
    <a href="${dir}" target="_blank" rel="noopener noreferrer" style="color:${GOLD};font-weight:600;text-decoration:none;font-size:11px">Directions ↗</a>
  </div>`;
}

/**
 * Leaflet + OpenStreetMap analytical map.
 * Google Maps is used only as a navigation companion through safe deep links.
 */
export function MapView({ data, initialVillageId, compact = false, height }: { data: GisData; initialVillageId?: number; compact?: boolean; height?: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const LRef = useRef<any>(null);
  const layersRef = useRef<any[]>([]);
  const geo = useGeo();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [band, setBand] = useState('all');
  const [category, setCategory] = useState('all');
  const [show, setShow] = useState({ villages: true, habitations: !compact, assets: true, gaps: true });

  const categories = useMemo(() => {
    const m = new Map<string, string>();
    for (const g of data.gaps) m.set(g.categoryCode, g.categoryName);
    for (const a of data.assets) m.set(a.categoryCode, a.categoryName);
    return [...m.entries()].map(([code, name]) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [data.gaps, data.assets]);

  const geoFiltered = useMemo(() => {
    const villages = data.villages.filter((v) => {
      if (initialVillageId !== undefined) return v.id === initialVillageId;
      if (!geo.matchesVillage({ id: v.id, blockId: v.blockId, panchayatId: v.panchayatId, districtId: v.districtId })) return false;
      if (geo.selection.habitationId !== null) {
        const hab = geo.options.habitations.find((h) => h.id === geo.selection.habitationId);
        if (hab) {
          const h = data.habitations.find((x) => x.id === hab.id);
          return h ? h.villageId === v.id : true;
        }
      }
      return true;
    });
    // Trust the server-scoped village ids; the context can only narrow them.
    return villages;
  }, [data.villages, data.habitations, geo, initialVillageId]);

  const filtered = useMemo(() => {
    const villages = geoFiltered.filter((v) => band === 'all' || v.band === band);
    const villageIds = new Set(villages.map((v) => v.id));
    const habFilterId = geo.selection.habitationId;
    return {
      villages,
      habitations: data.habitations.filter((h) => villageIds.has(h.villageId) && (habFilterId === null || h.id === habFilterId)),
      assets: data.assets.filter((a) => villageIds.has(a.villageId) && (category === 'all' || a.categoryCode === category)),
      gaps: data.gaps.filter((g) => villageIds.has(g.villageId) && (category === 'all' || g.categoryCode === category)),
    };
  }, [data.habitations, data.assets, data.gaps, geoFiltered, band, category, geo.selection.habitationId]);

  // Initialise the Leaflet map once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const mod = await import('leaflet');
        const L = (mod as unknown as { default?: typeof mod }).default ?? mod;
        if (cancelled || !containerRef.current || mapRef.current) return;
        const map = L.map(containerRef.current, { zoomControl: !compact, scrollWheelZoom: false, attributionControl: true, minZoom: 5 });
        // Start at the selected district centre (never a fixed Kanniyakumari centre);
        // the draw effect fits the bounds to the records that are actually shown.
        const d = geo.options.district;
        map.setView(d ? [d.lat, d.lng] : [10.5, 78.5], d ? 9 : 7);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 18,
          attribution: '&copy; OpenStreetMap contributors',
        }).addTo(map);
        mapRef.current = map;
        LRef.current = L;
        setReady(true);
      } catch (e) {
        setError('The map library could not be loaded. ' + (e instanceof Error ? e.message : ''));
      }
    })();
    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      layersRef.current = [];
      setReady(false);
    };
  }, [compact]);

  const scopeKey = `${geo.selection.districtId ?? ''}-${geo.selection.blockId ?? ''}-${geo.selection.panchayatId ?? ''}-${geo.selection.villageId ?? ''}-${geo.selection.habitationId ?? ''}-${band}-${category}-${initialVillageId ?? ''}`;

  // Draw markers whenever data, filters or the geographic scope change.
  useEffect(() => {
    if (!ready || !mapRef.current || !LRef.current) return;
    const map = mapRef.current;
    const L = LRef.current;
    for (const layer of layersRef.current) layer.remove();
    layersRef.current = [];

    const add = (layer: any) => {
      layer.addTo(map);
      layersRef.current.push(layer);
    };

    if (show.villages) {
      const g = L.layerGroup();
      for (const v of filtered.villages) {
        const color = v.band ? BAND_COLOR[v.band] : '#7a8a92';
        const selected = geo.selection.villageId === v.id || initialVillageId === v.id;
        const size = compact ? 24 : selected ? 38 : 32;
        const icon = L.divIcon({
          className: '',
          html: `<div class="gv-marker" style="width:${size}px;height:${size}px;background:${color};font-size:${compact ? 9 : 11}px;${selected ? 'box-shadow:0 0 0 3px #F5C451,0 0 18px rgba(245,196,81,.7);' : ''}">${v.score !== null ? Math.round(v.score) : '–'}</div>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
          popupAnchor: [0, -size / 2],
        });
        const marker = L.marker([v.lat, v.lng], { icon, zIndexOffset: selected ? 900 : 500 });
        marker.bindPopup(
          `<div style="${FONT}">
            <div style="font-size:9px;letter-spacing:.14em;text-transform:uppercase;color:${MUTED}">Village · ${esc(v.code)}</div>
            <div style="font-size:16px;font-weight:650;margin:2px 0 4px;color:${TEXT}">${esc(v.name)}</div>
            <div style="color:${MUTED};margin-bottom:6px">${esc(v.panchayat)} Panchayat, ${esc(v.block)} Block</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px">
              <span style="background:${color};color:#080808;border-radius:99px;padding:1px 7px;font-size:10.5px;font-weight:700">${v.band ? PRIORITY_BAND_LABEL[v.band as PriorityBand] : 'Not scored'} ${v.score !== null ? `· ${formatScore(v.score)}` : ''}</span>
              <span style="background:rgba(255,255,255,.08);color:${TEXT};border-radius:99px;padding:1px 7px;font-size:10.5px">${v.verifiedGaps} verified gaps</span>
              ${v.dataGaps > 0 ? `<span style="background:rgba(245,196,81,.16);color:${GOLD};border-radius:99px;padding:1px 7px;font-size:10.5px">${v.dataGaps} unverified</span>` : ''}
            </div>
            <div style="color:${MUTED}">Population ${formatInt(v.population)} · ${formatInt(v.households)} households</div>
            ${gmapsRow(v.lat, v.lng)}
            ${compact ? '' : `<a href="/villages/${v.id}" style="display:inline-block;margin-top:8px;color:${GOLD};font-weight:600;text-decoration:none">Open village profile →</a>`}
          </div>`,
          { closeButton: !compact },
        );
        if (compact) marker.bindTooltip(esc(v.name), { direction: 'top', className: 'gv-label', offset: [0, -12] });
        marker.addTo(g);
      }
      add(g);
    }

    if (show.habitations && filtered.habitations.length > 0) {
      const g = L.layerGroup();
      for (const h of filtered.habitations) {
        const icon = L.divIcon({
          className: '',
          html: `<div style="width:12px;height:12px;border-radius:99px;background:#2DD4BF;border:2px solid #080808;box-shadow:0 1px 6px rgba(0,0,0,.6)"></div>`,
          iconSize: [12, 12],
          iconAnchor: [6, 6],
        });
        L.marker([h.lat, h.lng], { icon })
          .bindPopup(
            `<div style="${FONT}"><div style="font-size:9px;letter-spacing:.14em;text-transform:uppercase;color:${MUTED}">Habitation</div><div style="font-weight:650;color:${TEXT};margin:2px 0">${esc(h.name)}</div><div style="color:${MUTED}">${esc(h.villageName)} · ${formatInt(h.households)} households · ${formatInt(h.population)} people</div><div style="color:${MUTED};font-size:10.5px;margin-top:4px">Demonstration coordinates</div>${gmapsRow(h.lat, h.lng)}</div>`,
          )
          .addTo(g);
      }
      add(g);
    }

    if (show.assets) {
      const g = L.layerGroup();
      for (const a of filtered.assets) {
        const color = ASSET_COLOR[a.status] ?? '#93C5FD';
        const icon = L.divIcon({
          className: '',
          html: `<div style="width:11px;height:11px;background:${color};border:2px solid #080808;border-radius:3px;box-shadow:0 1px 6px rgba(0,0,0,.5);transform:rotate(45deg)"></div>`,
          iconSize: [11, 11],
          iconAnchor: [5.5, 5.5],
        });
        L.marker([a.lat, a.lng], { icon })
          .bindPopup(
            `<div style="${FONT}"><div style="font-size:9px;letter-spacing:.14em;text-transform:uppercase;color:${MUTED}">${esc(a.categoryName)} asset</div><div style="font-weight:650;color:${TEXT};margin:2px 0">${esc(a.name)}</div><div style="color:${MUTED}">${esc(a.villageName)} · ${esc(a.assetType)}</div><div style="margin-top:4px;color:${TEXT}">Status: <b>${esc(a.status.replace(/_/g, ' '))}</b> · condition ${a.conditionScore}/100</div>${gmapsRow(a.lat, a.lng)}</div>`,
          )
          .addTo(g);
      }
      add(g);
    }

    if (show.gaps && !compact) {
      const g = L.layerGroup();
      for (const gap of filtered.gaps) {
        const icon = L.divIcon({
          className: '',
          html: gap.isDataGap
            ? `<div class="gv-marker" style="width:18px;height:18px;background:#141414;color:${MUTED};border:2px dashed ${MUTED};font-size:11px;font-weight:600">?</div>`
            : `<div class="gv-marker" style="width:18px;height:18px;background:${BAND_COLOR[gap.priorityBand ?? 'low'] ?? '#2DD4BF'};font-size:9px">${gap.severity}</div>`,
          iconSize: [18, 18],
          iconAnchor: [9, 9],
          popupAnchor: [0, -9],
        });
        L.marker([gap.lat, gap.lng], { icon })
          .bindPopup(
            `<div style="${FONT}">
              <div style="font-size:9px;letter-spacing:.14em;text-transform:uppercase;color:${MUTED}">${gap.isDataGap ? 'Data gap · unverified' : 'Verified infrastructure gap'}</div>
              <div style="font-weight:650;color:${TEXT};margin:2px 0">${esc(gap.categoryName)} — ${esc(gap.villageName)}</div>
              ${
                gap.isDataGap
                  ? `<div style="color:${MUTED}">This category has not been verified. It is excluded from priority scoring. A field survey is required.</div>`
                  : `<div style="color:${TEXT}">${esc(GAP_TYPE_LABELS[gap.gapType as keyof typeof GAP_TYPE_LABELS] ?? gap.gapType)} · severity ${gap.severity}/5 · gap priority <b>${formatScore(gap.priorityScore)}</b> (${gap.priorityBand})</div>
                     <div style="color:${MUTED};margin-top:5px;font-size:11px;line-height:1.45">${esc(gap.evidence.length > 170 ? gap.evidence.slice(0, 169) + '…' : gap.evidence)}</div>`
              }
              ${gmapsRow(gap.lat, gap.lng)}
              <a href="/villages/${gap.villageId}?tab=gaps" style="display:inline-block;margin-top:8px;color:${GOLD};font-weight:600;text-decoration:none">Open village profile →</a>
            </div>`,
          )
          .addTo(g);
      }
      add(g);
    }

    // Focus the map on the current geographic scope / filter result.
    const pts: [number, number][] = [
      ...filtered.villages.map((v) => [v.lat, v.lng] as [number, number]),
      ...(geo.selection.habitationId !== null ? filtered.habitations.map((h) => [h.lat, h.lng] as [number, number]) : []),
    ];
    const onlyVillage = geo.selection.villageId !== null || initialVillageId !== undefined;
    if (pts.length === 1 || (onlyVillage && pts.length > 0)) {
      const focus = filtered.villages[0];
      map.setView([focus.lat, focus.lng], compact ? 14 : onlyVillage ? 13 : 11, { animate: false });
    } else if (pts.length > 1) {
      const bounds = L.latLngBounds(pts);
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 12, animate: false });
    } else {
      const d = geo.options.district;
      if (d) map.setView([d.lat, d.lng], d.villages > 0 ? 9 : 8, { animate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, filtered, show, compact, scopeKey]);

  const mapHeight = height ?? (compact ? '260px' : '640px');

  return (
    <div>
      {!compact ? (
        <div className="mb-3 space-y-2.5">
          <div className="flex flex-wrap items-end gap-2.5">
            <div>
              <label className="label" htmlFor="map-band">Priority band</label>
              <select id="map-band" className="input py-1.5 text-xs" value={band} onChange={(e) => setBand(e.target.value)}>
                <option value="all">All bands</option>
                {PRIORITY_BANDS.map((b) => (
                  <option key={b.key} value={b.key}>{b.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="map-cat">Infrastructure category</label>
              <select id="map-cat" className="input py-1.5 text-xs" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="all">All categories</option>
                {categories.map((c) => (
                  <option key={c.code} value={c.code}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['villages', 'Villages'],
                  ['gaps', 'Gap markers'],
                  ['assets', 'Assets'],
                  ['habitations', 'Habitations'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setShow((s) => ({ ...s, [key]: !s[key] }))}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    show[key] ? 'border-saffron-400 bg-saffron-400 text-night-950' : 'border-paper-300 bg-surface text-ink-600 hover:bg-paper-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      <div className="relative overflow-hidden rounded-2xl border border-paper-200 bg-paper-100">
        <div ref={containerRef} style={{ height: mapHeight }} className="w-full" />
        {error ? <div className="absolute inset-0 grid place-items-center bg-paper-50/90 p-6 text-center text-xs text-clay-300">{error}</div> : null}
        {!compact ? (
          <div className="pointer-events-none absolute bottom-3 left-3 z-[500] rounded-xl border border-paper-300 bg-surface/95 px-3 py-2.5 text-[10.5px] leading-relaxed text-ink-700 shadow-lift backdrop-blur">
            <div className="eyebrow mb-1.5">Legend</div>
            <div className="flex flex-wrap items-center gap-1.5">
              {PRIORITY_BANDS.map((b) => (
                <span key={b.key} className="inline-flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: b.color }} />
                  {b.label}
                </span>
              ))}
              <span className="ml-1 inline-flex items-center gap-1">
                <span className="inline-flex h-2.5 w-2.5 items-center justify-center rounded-full border border-dashed border-ink-600 bg-surface text-[7px] text-ink-600">?</span>
                Data gap
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-ink-600">
              <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-teal-400 align-middle" />Habitation</span>
              <span><span className="mr-1 inline-block h-2 w-2 rotate-45 rounded-[2px] bg-moss-400 align-middle" />Asset</span>
              <span>Circle number = score / gap severity</span>
            </div>
          </div>
        ) : null}
        {!compact ? (
          <div className="absolute right-3 top-3 z-[500] rounded-lg border border-paper-300 bg-surface/95 px-2.5 py-1.5 text-[10.5px] font-medium text-ink-700 shadow-lift backdrop-blur">
            {filtered.villages.length} village{filtered.villages.length === 1 ? '' : 's'} · {filtered.gaps.filter((g) => !g.isDataGap).length} verified gap{filtered.gaps.filter((g) => !g.isDataGap).length === 1 ? '' : 's'} · {filtered.gaps.filter((g) => g.isDataGap).length} data gap{filtered.gaps.filter((g) => g.isDataGap).length === 1 ? '' : 's'}
          </div>
        ) : null}
      </div>
      {!compact ? (
        <p className="mt-2 text-[11px] leading-relaxed text-ink-600">
          The map centres and fits the selected district and geographic context (block, panchayat, village or habitation). Only point locations are displayed — administrative
          boundaries are not drawn and are not invented. Gap markers sit on a small ring around the village so each category stays clickable. Bundled coordinates are synthetic
          demonstration values (WGS84) and are not survey-grade. Basemap tiles: OpenStreetMap contributors. Popups offer safe Google Maps links for navigation.
        </p>
      ) : null}
    </div>
  );
}
