import { requireUser, ok, serverError } from '@/lib/api';
import { recomputeAllVillages } from '@/lib/services/recompute';
import { logAudit } from '@/lib/services/audit';

// POST /api/priority/recompute — rerun gap detection and priority scoring for all villages.
export async function POST() {
  const { user, response } = await requireUser('priority.configure');
  if (!user) return response;
  try {
    const results = await recomputeAllVillages();
    const verified = results.reduce((s, r) => s + r.verifiedGaps, 0);
    const data = results.reduce((s, r) => s + r.dataGaps, 0);
    await logAudit(user, 'priority.recomputed', 'priority_config', null, `All ${results.length} villages recalculated: ${verified} verified gaps, ${data} data gaps.`);
    return ok({
      ok: true,
      villages: results.length,
      verifiedGaps: verified,
      dataGaps: data,
      message: `Recalculated ${results.length} villages: ${verified} verified gaps and ${data} data gaps.`,
    });
  } catch (e) {
    return serverError(e, 'Could not recalculate priorities.');
  }
}
