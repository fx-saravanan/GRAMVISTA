'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/Icon';

export interface VillageEditValues {
  id: number;
  population: number;
  households: number;
  scSt: number;
  literacy: number;
  femaleLiteracy: number | null;
  nearestTownKm: number | null;
  occupation: string | null;
  lat: number;
  lng: number;
  notes: string | null;
}

export function VillageEditForm({ village }: { village: VillageEditValues }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [form, setForm] = useState({
    population: String(village.population),
    households: String(village.households),
    scSt: String(village.scSt),
    literacy: String(village.literacy),
    femaleLiteracy: village.femaleLiteracy === null ? '' : String(village.femaleLiteracy),
    nearestTownKm: village.nearestTownKm === null ? '' : String(village.nearestTownKm),
    occupation: village.occupation ?? '',
    lat: String(village.lat),
    lng: String(village.lng),
    notes: village.notes ?? '',
  });

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const numOrNull = (v: string) => (v.trim() === '' ? null : Number(v));
    try {
      const res = await fetch(`/api/villages/${village.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          population: Number(form.population),
          households: Number(form.households),
          sc_st_population: Number(form.scSt),
          literacy_rate: Number(form.literacy),
          female_literacy_rate: numOrNull(form.femaleLiteracy),
          nearest_town_km: numOrNull(form.nearestTownKm),
          primary_occupation: form.occupation,
          lat: Number(form.lat),
          lng: Number(form.lng),
          notes: form.notes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setMsg({ ok: false, text: data.error ?? 'Could not save the village record.' });
      else {
        setMsg({ ok: true, text: `Village record saved. Priority recalculated: ${data.recompute?.score ?? '—'} (${data.recompute?.band ?? '—'}).` });
        router.refresh();
      }
    } catch {
      setMsg({ ok: false, text: 'Network error. Try again.' });
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>
        <Icon name="edit" className="h-4 w-4" /> Edit village record
      </button>
    );
  }

  return (
    <form onSubmit={save} className="card p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-ink-900">Edit village record</h2>
          <p className="text-[11.5px] text-ink-600">Changes are validated, audited and immediately re-run the vulnerability and population factors.</p>
        </div>
        <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(false)} aria-label="Close edit form">
          <Icon name="x" className="h-4 w-4" />
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="label" htmlFor="v-pop">Population</label>
          <input id="v-pop" className="input" type="number" min={0} value={form.population} onChange={set('population')} required />
        </div>
        <div>
          <label className="label" htmlFor="v-hh">Households</label>
          <input id="v-hh" className="input" type="number" min={0} value={form.households} onChange={set('households')} required />
        </div>
        <div>
          <label className="label" htmlFor="v-sc">SC/ST population</label>
          <input id="v-sc" className="input" type="number" min={0} value={form.scSt} onChange={set('scSt')} required />
        </div>
        <div>
          <label className="label" htmlFor="v-lit">Literacy rate (%)</label>
          <input id="v-lit" className="input" type="number" min={0} max={100} step="0.1" value={form.literacy} onChange={set('literacy')} required />
        </div>
        <div>
          <label className="label" htmlFor="v-flit">Female literacy (%)</label>
          <input id="v-flit" className="input" type="number" min={0} max={100} step="0.1" value={form.femaleLiteracy} onChange={set('femaleLiteracy')} />
        </div>
        <div>
          <label className="label" htmlFor="v-town">Nearest town (km)</label>
          <input id="v-town" className="input" type="number" min={0} max={500} step="0.1" value={form.nearestTownKm} onChange={set('nearestTownKm')} />
        </div>
        <div>
          <label className="label" htmlFor="v-lat">Latitude</label>
          <input id="v-lat" className="input" type="number" step="0.00001" value={form.lat} onChange={set('lat')} required />
        </div>
        <div>
          <label className="label" htmlFor="v-lng">Longitude</label>
          <input id="v-lng" className="input" type="number" step="0.00001" value={form.lng} onChange={set('lng')} required />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="v-occ">Primary occupation</label>
          <input id="v-occ" className="input" value={form.occupation} onChange={set('occupation')} maxLength={120} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="v-notes">Notes</label>
          <textarea id="v-notes" className="input" rows={2} value={form.notes} onChange={set('notes')} maxLength={1000} />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save village record'}
        </button>
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
        {msg ? (
          <span className={`text-xs ${msg.ok ? 'text-moss-600' : 'text-clay-600'}`} role="status">
            {msg.text}
          </span>
        ) : null}
      </div>
    </form>
  );
}
