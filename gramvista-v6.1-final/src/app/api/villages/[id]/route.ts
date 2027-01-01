import { query } from '@/lib/db/client';
import { requireUser, readJson, parseId, ok, fail, serverError } from '@/lib/api';
import { canAccessVillage } from '@/lib/auth/scope';
import { getVillageBundle } from '@/lib/queries/villages';
import { recomputeVillage } from '@/lib/services/recompute';
import { logAudit } from '@/lib/services/audit';
import { num } from '@/lib/format';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireUser('villages.view');
  if (!user) return response;
  const id = parseId((await ctx.params).id);
  if (!id) return fail('Invalid village id.', 400);
  if (!(await canAccessVillage(user, id))) return fail('This village is outside your jurisdiction.', 403);
  const bundle = await getVillageBundle(id);
  if (!bundle) return fail('Village not found.', 404);
  return ok(bundle);
}

interface VillagePatch {
  population?: number;
  households?: number;
  sc_st_population?: number;
  literacy_rate?: number;
  female_literacy_rate?: number | null;
  primary_occupation?: string | null;
  nearest_town_km?: number | null;
  notes?: string | null;
  lat?: number;
  lng?: number;
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireUser('villages.edit');
  if (!user) return response;
  const id = parseId((await ctx.params).id);
  if (!id) return fail('Invalid village id.', 400);
  if (!(await canAccessVillage(user, id))) return fail('This village is outside your jurisdiction.', 403);

  const body = await readJson<VillagePatch>(req);
  if (!body) return fail('Invalid request body.', 400);

  try {
    const cur = await query<Record<string, unknown>>(`SELECT * FROM villages WHERE id = $1`, [id]);
    if (cur.length === 0) return fail('Village not found.', 404);
    const c = cur[0];

    const population = body.population !== undefined ? Math.round(Number(body.population)) : num(c.population);
    const households = body.households !== undefined ? Math.round(Number(body.households)) : num(c.households);
    const scSt = body.sc_st_population !== undefined ? Math.round(Number(body.sc_st_population)) : num(c.sc_st_population);
    const literacy = body.literacy_rate !== undefined ? Number(body.literacy_rate) : num(c.literacy_rate);
    const female = body.female_literacy_rate !== undefined ? (body.female_literacy_rate === null ? null : Number(body.female_literacy_rate)) : (c.female_literacy_rate === null ? null : num(c.female_literacy_rate));
    const nearest = body.nearest_town_km !== undefined ? (body.nearest_town_km === null ? null : Number(body.nearest_town_km)) : (c.nearest_town_km === null ? null : num(c.nearest_town_km));
    const lat = body.lat !== undefined ? Number(body.lat) : num(c.lat);
    const lng = body.lng !== undefined ? Number(body.lng) : num(c.lng);
    const occupation = body.primary_occupation !== undefined ? (body.primary_occupation?.trim().slice(0, 120) || null) : (c.primary_occupation as string | null);
    const notes = body.notes !== undefined ? (body.notes?.trim().slice(0, 1000) || null) : (c.notes as string | null);

    if (!Number.isFinite(population) || population < 0 || population > 5_000_000) return fail('Population must be between 0 and 5,000,000.', 400);
    if (!Number.isFinite(households) || households < 0 || households > 1_000_000) return fail('Households must be between 0 and 1,000,000.', 400);
    if (households > population && population > 0) return fail('Households cannot be more than the population.', 400);
    if (!Number.isFinite(scSt) || scSt < 0 || scSt > population) return fail('SC/ST population must be between 0 and the total population.', 400);
    if (!Number.isFinite(literacy) || literacy < 0 || literacy > 100) return fail('Literacy rate must be between 0 and 100.', 400);
    if (female !== null && (!Number.isFinite(female) || female < 0 || female > 100)) return fail('Female literacy rate must be between 0 and 100.', 400);
    if (nearest !== null && (!Number.isFinite(nearest) || nearest < 0 || nearest > 500)) return fail('Distance to nearest town must be between 0 and 500 km.', 400);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) return fail('Latitude must be between -90 and 90.', 400);
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) return fail('Longitude must be between -180 and 180.', 400);

    await query(
      `UPDATE villages SET population = $2, households = $3, sc_st_population = $4, literacy_rate = $5, female_literacy_rate = $6,
              primary_occupation = $7, nearest_town_km = $8, lat = $9, lng = $10, notes = $11, updated_at = now() WHERE id = $1`,
      [id, population, households, scSt, literacy, female, occupation, nearest, lat, lng, notes],
    );

    // Demographics and coordinates feed the vulnerability and population factors.
    const rec = await recomputeVillage(id);
    await logAudit(user, 'village.updated', 'village', id, `Village record ${String(c.name)} (${String(c.code)}) updated; priority recalculated to ${rec.score} (${rec.band}).`, {
      population,
      households,
      sc_st_population: scSt,
      literacy_rate: literacy,
      lat,
      lng,
    });
    return ok({ ok: true, recompute: rec });
  } catch (e) {
    return serverError(e, 'Could not update the village record.');
  }
}
