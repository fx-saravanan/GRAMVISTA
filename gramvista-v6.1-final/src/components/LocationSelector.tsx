'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { useGeo, type GeoSelection } from '@/components/GeoContext';
import { COVERAGE_STATUS_LABEL, COVERAGE_STATUS_NOTE, STATE_NAME, type CoverageStatus } from '@/lib/geo-master';

interface Option {
  id: number;
  label: string;
  sub?: string;
  search?: string;
}

const STATUS_CLASS: Record<CoverageStatus, string> = {
  available: 'badge-moss',
  demo_only: 'badge-saffron',
  partial: 'badge-teal',
  awaiting_import: 'badge-ink',
};

/**
 * Searchable dropdown used by the cascading location selector.
 * Supports partial-name search, code search and an "All …" option.
 */
function Combo({
  id,
  label,
  allLabel,
  placeholder,
  items,
  value,
  onChange,
  disabled,
  hint,
  hideAll,
}: {
  id: string;
  label: string;
  allLabel: string;
  placeholder: string;
  items: Option[];
  value: number | null;
  onChange: (id: number | null) => void;
  disabled?: boolean;
  hint?: string;
  /** Hide the "All …" row (used for district selection, where a district is always explicit). */
  hideAll?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const boxRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const selected = value !== null ? items.find((i) => i.id === value) : undefined;

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  useEffect(() => {
    setQuery('');
  }, [value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) => `${i.label} ${i.sub ?? ''} ${i.search ?? ''}`.toLowerCase().includes(q));
  }, [items, query]);

  const disabledNow = disabled || items.length === 0;

  return (
    <div ref={boxRef} className="relative">
      <label htmlFor={id} className="label">
        {label}
        {hint ? <span className="ml-1.5 font-normal text-ink-600/60">{hint}</span> : null}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          autoComplete="off"
          disabled={disabledNow}
          className="input pr-8 disabled:cursor-not-allowed disabled:opacity-50"
          value={open ? query : selected ? selected.label : ''}
          placeholder={disabledNow ? 'Not available' : selected ? selected.label : placeholder}
          onFocus={() => {
            if (disabledNow) return;
            setOpen(true);
            setQuery('');
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
            if (e.key === 'Enter' && open && filtered.length > 0) {
              e.preventDefault();
              onChange(filtered[0].id);
              setOpen(false);
            }
          }}
        />
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-600">
          <Icon name="search" className="h-3.5 w-3.5" />
        </span>
      </div>
      {open ? (
        <div
          id={`${id}-list`}
          role="listbox"
          className="absolute left-0 right-0 z-50 mt-1 max-h-60 overflow-y-auto rounded-xl border border-paper-300 bg-surface p-1 shadow-lift"
        >
          {hideAll ? null : (
            <button
              type="button"
              role="option"
              aria-selected={value === null}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:bg-paper-100 ${
                value === null ? 'font-semibold text-gold-400' : 'text-ink-800'
              }`}
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
            >
              <span>{allLabel}</span>
              <span className="num text-[10.5px] text-ink-600">{items.length}</span>
            </button>
          )}
          {filtered.length === 0 ? (
            <div className="px-2.5 py-2 text-xs text-ink-600">No match for “{query}”.</div>
          ) : (
            filtered.map((it) => (
              <button
                key={it.id}
                type="button"
                role="option"
                aria-selected={value === it.id}
                className={`flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:bg-paper-100 ${
                  value === it.id ? 'bg-paper-100 font-semibold text-gold-400' : 'text-ink-800'
                }`}
                onClick={() => {
                  onChange(it.id);
                  setOpen(false);
                }}
              >
                <span className="min-w-0">
                  <span className="block truncate">{it.label}</span>
                  {it.sub ? <span className="block truncate text-[10.5px] text-ink-600">{it.sub}</span> : null}
                </span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Global cascading location selector: Tamil Nadu → District → Block → Panchayat
 * → Village → Habitation. The selected context is explicit, saved in the
 * browser and never changed silently. District switching is limited to the
 * districts inside the officer's jurisdiction (enforced again on the server).
 */
export function LocationSelector() {
  const geo = useGeo();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const { options, selection, setField } = geo;
  const district = options.district;

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const districtItems = useMemo<Option[]>(
    () =>
      options.districts.map((d) => ({
        id: d.id,
        label: d.name,
        sub: `${d.code} · ${COVERAGE_STATUS_LABEL[d.dataStatus]}${d.headquarters ? ` · ${d.headquarters}` : ''}`,
        search: `${d.code} ${d.headquarters ?? ''} ${d.dataStatus}`,
      })),
    [options.districts],
  );
  const blockItems = useMemo<Option[]>(
    () => options.blocks.map((b) => ({ id: b.id, label: b.name, sub: `${b.code} · ${district?.name ?? ''}` })),
    [options.blocks, district],
  );
  const panchayatItems = useMemo<Option[]>(
    () =>
      options.panchayats
        .filter((p) => selection.blockId === null || p.blockId === selection.blockId)
        .map((p) => ({ id: p.id, label: p.name, sub: `${p.code} · ${options.blocks.find((b) => b.id === p.blockId)?.name ?? ''} Block` })),
    [options.panchayats, options.blocks, selection.blockId],
  );
  const villageItems = useMemo<Option[]>(
    () =>
      options.villages
        .filter((v) => selection.panchayatId === null || v.panchayatId === selection.panchayatId)
        .filter((v) => selection.blockId === null || v.blockId === selection.blockId)
        .map((v) => ({ id: v.id, label: v.name, sub: `${v.code} · ${options.panchayats.find((p) => p.id === v.panchayatId)?.name ?? ''} Panchayat` })),
    [options.villages, options.panchayats, selection.panchayatId, selection.blockId],
  );
  const habitationItems = useMemo<Option[]>(
    () =>
      options.habitations
        .filter((h) => selection.villageId === null || h.villageId === selection.villageId)
        .filter((h) => {
          if (selection.villageId !== null) return true;
          const v = options.villages.find((x) => x.id === h.villageId);
          return v ? selection.panchayatId === null || v.panchayatId === selection.panchayatId : false;
        })
        .map((h) => ({ id: h.id, label: h.name, sub: options.villages.find((v) => v.id === h.villageId)?.name ?? '' })),
    [options.habitations, options.villages, selection.villageId, selection.panchayatId],
  );

  const scopedVillages = options.villages.filter((v) =>
    geo.matchesVillage({ id: v.id, blockId: v.blockId, panchayatId: v.panchayatId, districtId: v.districtId }),
  );

  const setAndMaybeClose = (key: keyof GeoSelection, value: number | null) => {
    setField(key, value);
    if (key === 'villageId' && value !== null) setOpen(false);
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="flex max-w-[190px] items-center gap-1.5 rounded-full border border-paper-300 bg-surface px-3 py-1.5 text-[11.5px] font-medium text-ink-800 transition hover:border-gold-500/50 sm:max-w-[300px]"
        title="Geographic context — changes apply to the dashboard, village explorer, map, priority, assistant and reports"
      >
        <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full ${geo.isFiltered ? 'bg-gold-500 text-ink-950' : 'bg-paper-100 text-gold-400'}`}>
          <Icon name="map" className="h-3 w-3" />
        </span>
        <span className="truncate">{geo.label}</span>
        <span className="ml-auto shrink-0 text-ink-600">▾</span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Geographic context"
          className="fixed inset-x-3 top-[68px] z-50 max-h-[82vh] overflow-y-auto rounded-2xl border border-paper-300 bg-surface p-4 shadow-lift sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:max-h-none sm:w-[400px] sm:overflow-visible"
        >
          <div className="mb-2 flex items-start justify-between gap-3">
            <div>
              <div className="text-[13px] font-semibold text-ink-900">Geographic context · {STATE_NAME}</div>
              <div className="text-[11px] leading-snug text-ink-600">
                Choose a district, block, panchayat, village or habitation. The choice is saved in the URL and top bar, and changes the records shown.
              </div>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-1 text-ink-600 hover:bg-paper-100" aria-label="Close location selector">
              <Icon name="x" className="h-4 w-4" />
            </button>
          </div>

          {geo.error ? (
            <div className="mb-2 rounded-lg border border-clay-500/30 bg-clay-500/10 px-2.5 py-2 text-[11.5px] text-clay-400">
              Locations could not be loaded: {geo.error}
            </div>
          ) : null}

          <div className="space-y-2.5">
            <div>
              <div className="label">State · District (Tamil Nadu)</div>
              {districtItems.length > 0 ? (
                <Combo
                  id="geo-district"
                  label="District"
                  allLabel="All districts in my jurisdiction"
                  placeholder="Search district by name or code…"
                  items={districtItems}
                  value={selection.districtId}
                  onChange={(v) => {
                    if (v !== null) geo.setDistrict(v);
                  }}
                  disabled={geo.loading}
                  hint={`${districtItems.length} districts`}
                  hideAll
                />
              ) : (
                <div className="rounded-lg border border-paper-300 bg-paper-100 px-3 py-2 text-xs text-ink-600">
                  {geo.loading ? 'Loading districts…' : 'No district is available for this account.'}
                </div>
              )}
            </div>

            {district ? (
              <div className="rounded-xl border border-paper-200 bg-paper-50 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-ink-900">
                      {district.name} District <span className="num font-normal text-ink-600">· {district.code}</span>
                    </div>
                    <div className="text-[10.5px] text-ink-600">
                      {district.headquarters ? `Headquarters: ${district.headquarters} · ` : ''}
                      {district.blocks} blocks · {district.panchayats} panchayats · {district.villages} villages
                    </div>
                  </div>
                  <span className={`${STATUS_CLASS[district.dataStatus]} shrink-0`}>{COVERAGE_STATUS_LABEL[district.dataStatus]}</span>
                </div>
                <div className="mt-1.5 text-[10.5px] leading-snug text-ink-600">{COVERAGE_STATUS_NOTE[district.dataStatus]}</div>
              </div>
            ) : null}

            {geo.loading ? (
              <div className="rounded-lg border border-paper-200 bg-paper-50 px-3 py-2 text-[11.5px] text-ink-600">Loading the district hierarchy…</div>
            ) : !district ? null : district.villages === 0 && district.blocks === 0 ? (
              <div className="rounded-xl border border-dashed border-paper-300 bg-paper-50 px-3 py-4 text-center">
                <div className="text-xs font-semibold text-ink-800">Geographic master data is not yet available for this district.</div>
                <div className="mx-auto mt-1 max-w-[320px] text-[11px] leading-snug text-ink-600">
                  Import the block, panchayat, village and habitation list from an official file (LGD / TNRD / Census) in Settings → Data Management. No village list
                  is generated automatically.
                </div>
              </div>
            ) : district.villages === 0 ? (
              <div className="rounded-xl border border-dashed border-paper-300 bg-paper-50 px-3 py-3 text-center">
                <div className="text-xs font-semibold text-ink-800">Geographic master data is not yet available for this district.</div>
                <div className="mx-auto mt-1 max-w-[320px] text-[11px] leading-snug text-ink-600">
                  {district.blocks} block(s) and {district.panchayats} panchayat(s) are loaded, but no village or habitation records exist yet. Import villages to enable
                  the district workflow.
                </div>
              </div>
            ) : (
              <>
                <Combo
                  id="geo-block"
                  label="Block"
                  allLabel="All blocks in this district"
                  placeholder="Search blocks by name or code…"
                  items={blockItems}
                  value={selection.blockId}
                  onChange={(v) => setAndMaybeClose('blockId', v)}
                  hint={`${blockItems.length}`}
                />
                <Combo
                  id="geo-panchayat"
                  label="Panchayat"
                  allLabel="All panchayats in this block"
                  placeholder="Search panchayats by name or code…"
                  items={panchayatItems}
                  value={selection.panchayatId}
                  onChange={(v) => setAndMaybeClose('panchayatId', v)}
                  hint={`${panchayatItems.length}`}
                />
                <Combo
                  id="geo-village"
                  label="Village"
                  allLabel="All villages in this scope"
                  placeholder="Search by village name or code…"
                  items={villageItems}
                  value={selection.villageId}
                  onChange={(v) => setAndMaybeClose('villageId', v)}
                  hint={`${villageItems.length}`}
                />
                <Combo
                  id="geo-habitation"
                  label="Habitation"
                  allLabel="All habitations"
                  placeholder="Search habitations…"
                  items={habitationItems}
                  value={selection.habitationId}
                  onChange={(v) => setAndMaybeClose('habitationId', v)}
                  hint={`${habitationItems.length}`}
                />
              </>
            )}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-paper-200 pt-3">
            <span className="text-[11px] text-ink-600">
              <span className="num font-semibold text-ink-900">{scopedVillages.length}</span> villages in scope
              {district?.dataStatus === 'demo_only' ? ' · demonstration data' : ''}
            </span>
            <button type="button" onClick={geo.clearAll} disabled={!geo.isFiltered} className="btn-secondary btn-sm">
              <Icon name="refresh" className="h-3.5 w-3.5" /> Clear selection
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
