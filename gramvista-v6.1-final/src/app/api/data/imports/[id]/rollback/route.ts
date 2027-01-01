import { requireUser, parseId, ok, fail, serverError } from '@/lib/api';
import { rollbackImport } from '@/lib/services/geo-import';
import { logAudit } from '@/lib/services/audit';

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { user, response } = await requireUser('data.manage');
    if (!user) return response;
    const id = parseId((await ctx.params).id);
    if (!id) return fail('Invalid import id.', 400);
    const res = await rollbackImport(id);
    if (!res.ok) return fail(res.message, 400);
    await logAudit(user, 'data.import_rolled_back', 'data_import', id, `Import #${id} rolled back: ${res.message}`, { removed: res.removed, restored: res.restored });
    return ok(res);
  } catch (e) {
    return serverError(e, 'Rollback failed.');
  }
}
