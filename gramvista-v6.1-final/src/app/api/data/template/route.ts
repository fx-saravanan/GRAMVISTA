import { requireUser, fail } from '@/lib/api';
import { DATASET_COLUMNS, isImportDataset, type ImportDataset } from '@/lib/services/geo-import-master';

export const dynamic = 'force-dynamic';

const EXAMPLE_ROWS: Record<ImportDataset, string> = {
  districts: 'ZZD,"Sample District (Demo)",Sample Headquarters,10.00000,78.00000,"Example row — replace with verified records"',
  blocks: 'ZZD-B1,"Sample Block (Demo)",ZZD,10.01000,78.01000',
  panchayats: 'ZZD-P01,"Sample Panchayat (Demo)",ZZD-B1,10.02000,78.02000',
  villages: 'KKD-V90,"Sample Village (Demo)",KKD-P02,8.15000,77.48000,120,480,90,80,74,"Agriculture and daily wage labour",6,"Example row — replace with verified records"',
  habitations: 'ZZD-V01-H1,"Sample Habitation (Demo)",ZZD-V01,10.02100,78.02100,60,240',
};

/** Downloadable CSV template for geographic master-data import (example row is clearly a demo). */
export async function GET(req: Request) {
  const { user, response } = await requireUser('data.manage');
  if (!user) return response;
  if (!user.districtId && user.role !== 'super_admin') return fail('Your account has no district assigned.', 400);
  const url = new URL(req.url);
  const datasetRaw = url.searchParams.get('dataset') ?? 'villages';
  if (!isImportDataset(datasetRaw)) return fail('Unknown dataset. Use villages, blocks, panchayats, habitations or districts.', 400);
  const header = DATASET_COLUMNS[datasetRaw].join(',');
  const csv = `${header}\n${EXAMPLE_ROWS[datasetRaw]}\n`;
  return new Response(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="gramvista-${datasetRaw}-import-template.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
