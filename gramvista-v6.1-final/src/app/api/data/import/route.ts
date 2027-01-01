import { requireUser, readJson, ok, fail, serverError } from '@/lib/api';
import { previewImport, commitImport, listImports } from '@/lib/services/geo-import';
import { previewMasterImport, commitMasterImport, isImportDataset, type ImportDataset, type MasterDataset } from '@/lib/services/geo-import-master';
import { logAudit } from '@/lib/services/audit';

export const dynamic = 'force-dynamic';

interface ImportBody {
  action?: 'preview' | 'commit';
  dataset?: string;
  filename?: string;
  encoding?: 'base64' | 'utf8';
  content?: string;
}

export async function GET() {
  try {
    const { user, response } = await requireUser('data.manage');
    if (!user) return response;
    return ok({ imports: await listImports(40) });
  } catch (e) {
    return serverError(e, 'Could not load import history.');
  }
}

export async function POST(req: Request) {
  try {
    const { user, response } = await requireUser('data.manage');
    if (!user) return response;
    const body = await readJson<ImportBody>(req);
    if (!body || typeof body.content !== 'string' || !body.filename) return fail('A file name and file content are required.', 400);
    if (body.content.length > 4_000_000) return fail('File is too large. Maximum size is about 3 MB.', 413);
    const datasetRaw = body.dataset ?? 'villages';
    if (!isImportDataset(datasetRaw)) return fail('Unknown dataset. Use villages, blocks, panchayats, habitations or districts.', 400);
    const dataset: ImportDataset = datasetRaw;
    const filename = body.filename.replace(/[\\/]/g, '_').slice(0, 120);
    const buffer = body.encoding === 'base64' ? Buffer.from(body.content, 'base64') : Buffer.from(body.content, 'utf8');
    const action = body.action ?? 'preview';

    if (dataset === 'villages') {
      if (action === 'preview') return ok(await previewImport(filename, buffer));
      const result = await commitImport(filename, buffer, { id: user.id, name: user.name });
      if (!result.ok) return fail(result.error ?? 'Import failed.', 400, { skipped: result.skipped ?? 0 });
      await logAudit(
        user,
        'data.imported',
        'data_import',
        result.importId ?? null,
        `Village master data imported from ${filename}: ${result.created} created, ${result.updated} updated. Records are marked pending verification.`,
        { importId: result.importId, dataset, created: result.created, updated: result.updated, filename },
      );
      return ok(result);
    }

    const masterDataset = dataset as MasterDataset;
    if (action === 'preview') return ok(await previewMasterImport(masterDataset, filename, buffer));
    const result = await commitMasterImport(masterDataset, filename, buffer, { id: user.id, name: user.name });
    if (!result.ok) return fail(result.error ?? 'Import failed.', 400, { skipped: result.skipped ?? 0 });
    await logAudit(
      user,
      'data.imported',
      'data_import',
      result.importId ?? null,
      `${dataset} master data imported from ${filename}: ${result.created} created, ${result.updated} updated. Records are marked pending verification.`,
      { importId: result.importId, dataset, created: result.created, updated: result.updated, filename },
    );
    return ok(result);
  } catch (e) {
    return serverError(e, 'Import failed.');
  }
}
