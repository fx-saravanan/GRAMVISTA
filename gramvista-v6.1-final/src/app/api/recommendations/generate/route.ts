import { requireUser, readJson, ok, fail, serverError } from '@/lib/api';
import { canAccessVillage, scopedVillageIds } from '@/lib/auth/scope';
import { generateForScope, generateForVillage } from '@/lib/services/recommendations';
import { logAudit } from '@/lib/services/audit';
import { one } from '@/lib/db/client';

// POST /api/recommendations/generate  { villageId? }
export async function POST(req: Request) {
  const { user, response } = await requireUser('recommendations.generate');
  if (!user) return response;
  const body = await readJson<{ villageId?: number }>(req);
  try {
    if (body?.villageId !== undefined && body.villageId !== null) {
      const villageId = Number(body.villageId);
      if (!Number.isInteger(villageId) || villageId <= 0) return fail('Invalid village id.', 400);
      if (!(await canAccessVillage(user, villageId))) return fail('This village is outside your jurisdiction.', 403);
      const v = await one<{ name: string }>(`SELECT name FROM villages WHERE id = $1`, [villageId]);
      if (!v) return fail('Village not found.', 404);
      const res = await generateForVillage(villageId, user.id);
      await logAudit(
        user,
        'recommendations.generated',
        'development_proposal',
        villageId,
        `Development recommendations for ${v.name}: ${res.created} created, ${res.updated} updated, ${res.skipped} kept in review.`,
        res as unknown as Record<string, unknown>,
      );
      return ok({
        ok: true,
        ...res,
        message: `Recommendations for ${v.name}: ${res.created} created, ${res.updated} updated, ${res.skipped} kept unchanged (already in review).`,
      });
    }
    const ids = await scopedVillageIds(user);
    if (ids !== null && ids.length === 0) return fail('No villages are assigned to your jurisdiction.', 400);
    const res = await generateForScope(user);
    return ok({
      ok: true,
      ...res,
      message: `Recommendations generated for ${res.villageCount} villages: ${res.created} created, ${res.updated} updated, ${res.skipped} kept unchanged.`,
    });
  } catch (e) {
    return serverError(e, 'Could not generate recommendations.');
  }
}
