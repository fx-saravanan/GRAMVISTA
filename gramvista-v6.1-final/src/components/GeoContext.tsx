'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

export interface GeoSelection {
  districtId: number | null;
  blockId: number | null;
  panchayatId: number | null;
  villageId: number | null;
  habitationId: number | null;
}

export interface GeoDistrict {
  id: number;
  code: string;
  name: string;
  state: string;
  headquarters: string | null;
  lat: number;
  lng: number;
  isSynthetic: boolean;
  verificationStatus: string;
  dataStatus: 'available' | 'partial' | 'awaiting_import' | 'demo_only';
  blocks: number;
  panchayats: number;
  villages: number;
  habitations: number;
  assessedVillages: number;
  verifiedGaps: number;
  hasOfficialImport: boolean;
  lastUpdated: string | null;
}

export interface GeoOptions {
  state: string;
  districts: GeoDistrict[];
  district: GeoDistrict | null;
  blocks: { id: number; name: string; code: string }[];
  panchayats: { id: number; name: string; blockId: number; code: string }[];
  villages: { id: number; name: string; code: string; panchayatId: number; blockId: number; districtId: number; lat: number; lng: number }[];
  habitations: { id: number; name: string; villageId: number; lat: number; lng: number }[];
}

const EMPTY: GeoOptions = { state: 'Tamil Nadu', districts: [], district: null, blocks: [], panchayats: [], villages: [], habitations: [] };
const EMPTY_SEL: GeoSelection = { districtId: null, blockId: null, panchayatId: null, villageId: null, habitationId: null };
const STORAGE_KEY = 'gramvista.geo.context.v2';

interface GeoContextValue {
  options: GeoOptions;
  selection: GeoSelection;
  loading: boolean;
  error: string | null;
  /** Change the district. Child selections are cleared and the hierarchy reloads. */
  setDistrict: (districtId: number) => void;
  setField: (key: keyof GeoSelection, value: number | null) => void;
  clearAll: () => void;
  reload: () => void;
  /** True when the village is inside the selected geographic scope. */
  matchesVillage: (v: { id: number; blockId: number; panchayatId: number; districtId?: number }) => boolean;
  label: string;
  isFiltered: boolean;
  /** True when the selected district has no block / village data yet. */
  districtUnavailable: boolean;
}

const GeoCtx = createContext<GeoContextValue | null>(null);

function readStored(): GeoSelection {
  if (typeof window === 'undefined') return EMPTY_SEL;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_SEL;
    const p = JSON.parse(raw) as Partial<GeoSelection>;
    return {
      districtId: typeof p.districtId === 'number' ? p.districtId : null,
      blockId: typeof p.blockId === 'number' ? p.blockId : null,
      panchayatId: typeof p.panchayatId === 'number' ? p.panchayatId : null,
      villageId: typeof p.villageId === 'number' ? p.villageId : null,
      habitationId: typeof p.habitationId === 'number' ? p.habitationId : null,
    };
  } catch {
    return EMPTY_SEL;
  }
}

function idOf(v: string | null | undefined): number | null {
  return v && /^\d+$/.test(v) ? Number(v) : null;
}

function readUrlSelection(): { hasDistrictParam: boolean; sel: GeoSelection } {
  if (typeof window === 'undefined') return { hasDistrictParam: false, sel: EMPTY_SEL };
  const sp = new URLSearchParams(window.location.search);
  return {
    hasDistrictParam: sp.get('gdistrict') !== null,
    sel: {
      districtId: idOf(sp.get('gdistrict')),
      blockId: idOf(sp.get('gblock')),
      panchayatId: idOf(sp.get('gpanchayat')),
      villageId: idOf(sp.get('gvillage')),
      habitationId: idOf(sp.get('ghab')),
    },
  };
}

async function fetchOptions(districtId: number | null): Promise<GeoOptions> {
  const url = districtId != null ? `/api/geo/options?districtId=${districtId}` : '/api/geo/options';
  const res = await fetch(url, { cache: 'no-store' });
  if (res.status === 403) {
    // The saved district is outside this officer's jurisdiction: fall back to the default.
    const fallback = await fetch('/api/geo/options', { cache: 'no-store' });
    if (!fallback.ok) throw new Error(`HTTP ${fallback.status}`);
    return (await fallback.json()) as GeoOptions;
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as GeoOptions;
}

/** Keep only child selections that exist in the loaded hierarchy and match their parents. */
function pruneChildren(sel: GeoSelection, data: GeoOptions): GeoSelection {
  const blockId = sel.blockId !== null && data.blocks.some((b) => b.id === sel.blockId) ? sel.blockId : null;
  const panchayat = sel.panchayatId !== null ? data.panchayats.find((p) => p.id === sel.panchayatId && (blockId === null || p.blockId === blockId)) : undefined;
  const panchayatId = panchayat ? panchayat.id : null;
  const village = sel.villageId !== null ? data.villages.find((v) => v.id === sel.villageId && (panchayatId === null || v.panchayatId === panchayatId) && (blockId === null || v.blockId === blockId)) : undefined;
  const villageId = village ? village.id : null;
  const habitation = sel.habitationId !== null ? data.habitations.find((h) => h.id === sel.habitationId && (villageId === null || h.villageId === villageId)) : undefined;
  return {
    districtId: data.district?.id ?? null,
    blockId,
    panchayatId,
    villageId,
    habitationId: habitation ? habitation.id : null,
  };
}

export function GeoProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const spKey = searchParams.toString();
  const [options, setOptions] = useState<GeoOptions>(EMPTY);
  const [selection, setSelection] = useState<GeoSelection>(EMPTY_SEL);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const hydrated = useRef(false);
  const lastPushed = useRef('');
  const loadingRef = useRef(false);

  // Initial load: district from the URL first, then the saved context, then the default (Kanniyakumari).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const url = readUrlSelection();
        const stored = readStored();
        const wantDistrict = url.sel.districtId ?? stored.districtId ?? null;
        const data = await fetchOptions(wantDistrict);
        if (cancelled) return;
        const initialSource: GeoSelection = url.hasDistrictParam
          ? url.sel
          : stored.districtId === (data.district?.id ?? null)
            ? stored
            : EMPTY_SEL;
        const next = pruneChildren({ ...initialSource, districtId: data.district?.id ?? null }, data);
        setOptions(data);
        setSelection(next);
        hydrated.current = true;
        // Do not mark this as pushed: the URL sync effect writes gdistrict so the
        // server pages use the same district as the selector.
        lastPushed.current = '';
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load locations.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist the selection and mirror it in the URL so server pages use the same scope.
  useEffect(() => {
    if (!hydrated.current) return;
    const key = JSON.stringify(selection);
    if (key === lastPushed.current) return;
    lastPushed.current = key;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(selection));
    } catch {
      /* storage unavailable */
    }
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const setOrDelete = (k: string, v: number | null) => {
      if (v === null) params.delete(k);
      else params.set(k, String(v));
    };
    setOrDelete('gdistrict', selection.districtId);
    setOrDelete('gblock', selection.blockId);
    setOrDelete('gpanchayat', selection.panchayatId);
    setOrDelete('gvillage', selection.villageId);
    setOrDelete('ghab', selection.habitationId);
    const qs = params.toString();
    const livePath = window.location.pathname;
    const nextUrl = qs ? `${livePath}?${qs}` : livePath;
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (nextUrl === currentUrl) return;
    if (pathname === livePath) router.replace(nextUrl, { scroll: false });
    else window.history.replaceState(null, '', nextUrl);
  }, [selection, pathname, router]);

  const applyDistrict = useCallback(async (districtId: number, childSel?: Partial<GeoSelection>) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchOptions(districtId);
      const next = pruneChildren({ ...EMPTY_SEL, ...(childSel ?? {}), districtId: data.district?.id ?? null }, data);
      hydrated.current = true;
      setOptions(data);
      setSelection(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load locations.');
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, []);

  const setDistrict = useCallback(
    (districtId: number) => {
      void applyDistrict(districtId);
    },
    [applyDistrict],
  );

  const reload = useCallback(() => {
    const current = selection.districtId ?? options.district?.id ?? null;
    if (current != null) void applyDistrict(current, selection);
  }, [applyDistrict, selection, options.district]);

  // Adopt an explicit district link from elsewhere in the app (for example the
  // district coverage table). Our own URL updates always match the selection.
  useEffect(() => {
    if (!hydrated.current || loadingRef.current) return;
    const sp = new URLSearchParams(spKey);
    const urlDistrict = idOf(sp.get('gdistrict'));
    if (urlDistrict === null || urlDistrict === selection.districtId) return;
    if (!options.districts.some((d) => d.id === urlDistrict)) return;
    const children: Partial<GeoSelection> = {
      blockId: idOf(sp.get('gblock')),
      panchayatId: idOf(sp.get('gpanchayat')),
      villageId: idOf(sp.get('gvillage')),
      habitationId: idOf(sp.get('ghab')),
    };
    void applyDistrict(urlDistrict, children);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spKey]);

  const setField = useCallback(
    (key: keyof GeoSelection, value: number | null) => {
      setSelection((prev) => {
        const next: GeoSelection = { ...prev, [key]: value };
        if (key === 'blockId') {
          next.panchayatId = null;
          next.villageId = null;
          next.habitationId = null;
        } else if (key === 'panchayatId') {
          next.villageId = null;
          next.habitationId = null;
        } else if (key === 'villageId') {
          next.habitationId = null;
        }
        if (key === 'villageId' && value !== null) {
          const v = options.villages.find((x) => x.id === value);
          if (v) {
            next.panchayatId = v.panchayatId;
            next.blockId = v.blockId;
          }
        }
        if (key === 'habitationId' && value !== null) {
          const h = options.habitations.find((x) => x.id === value);
          const v = h ? options.villages.find((x) => x.id === h.villageId) : undefined;
          if (v) {
            next.villageId = v.id;
            next.panchayatId = v.panchayatId;
            next.blockId = v.blockId;
          }
        }
        if (key === 'panchayatId' && value !== null) {
          const p = options.panchayats.find((x) => x.id === value);
          if (p) next.blockId = p.blockId;
        }
        return next;
      });
    },
    [options],
  );

  const clearAll = useCallback(() => {
    setSelection({ ...EMPTY_SEL, districtId: options.district?.id ?? null });
  }, [options.district]);

  const value = useMemo<GeoContextValue>(() => {
    const { districtId, blockId, panchayatId, villageId, habitationId } = selection;
    const district = districtId ? options.districts.find((d) => d.id === districtId) ?? options.district : options.district;
    const block = blockId ? options.blocks.find((b) => b.id === blockId) : undefined;
    const panchayat = panchayatId ? options.panchayats.find((p) => p.id === panchayatId) : undefined;
    const village = villageId ? options.villages.find((v) => v.id === villageId) : undefined;
    const habitation = habitationId ? options.habitations.find((h) => h.id === habitationId) : undefined;
    const parts: string[] = [];
    if (district) parts.push(district.name);
    if (habitation) parts.push(habitation.name);
    if (village) parts.push(village.name);
    else if (panchayat) parts.push(`${panchayat.name} Panchayat`);
    else if (block) parts.push(`${block.name} Block`);
    else parts.push('All blocks');
    const label = parts.join(' · ');
    return {
      options,
      selection,
      loading,
      error,
      setDistrict,
      setField,
      clearAll,
      reload,
      matchesVillage: (v) => {
        if (districtId !== null && v.districtId !== undefined && v.districtId !== districtId) return false;
        if (villageId !== null) return v.id === villageId;
        if (panchayatId !== null) return v.panchayatId === panchayatId;
        if (blockId !== null) return v.blockId === blockId;
        return true;
      },
      label,
      isFiltered: blockId !== null || panchayatId !== null || villageId !== null || habitationId !== null,
      districtUnavailable: !!district && district.villages === 0,
    };
  }, [options, selection, loading, error, setDistrict, setField, clearAll, reload]);

  return <GeoCtx.Provider value={value}>{children}</GeoCtx.Provider>;
}

export function useGeo(): GeoContextValue {
  const ctx = useContext(GeoCtx);
  if (!ctx) throw new Error('useGeo must be used inside GeoProvider');
  return ctx;
}
