import { NextResponse } from 'next/server';
import { requireUser, ok, fail, serverError, parseId } from '@/lib/api';
import { canAccessVillage } from '@/lib/auth/scope';
import { resolveGeoFilter } from '@/lib/geo-scope';
import { getVillageBundle } from '@/lib/queries/villages';
import { buildApprovalsReport, buildBudgetReport, buildDistrictReport, buildProposalsReport, buildVillageReport, type ReportDoc } from '@/lib/reports/data';
import { buildCsv, buildXlsx, pickCsvSheet } from '@/lib/reports/export';
import { renderDistrictPdf, renderVillagePdf } from '@/lib/reports/pdf';
import { logAudit } from '@/lib/services/audit';
import { canAccessDistrict } from '@/lib/geo-scope';
import { getScenarioDetailDistrict } from '@/lib/services/budget';

// GET /api/reports?type=village|district|proposals|budget|approvals&format=pdf|xlsx|csv&villageId=&scenarioId=
export async function GET(req: Request) {
  const { user, response } = await requireUser('reports.view');
  if (!user) return response;
  const url = new URL(req.url);
  const type = url.searchParams.get('type') ?? 'district';
  const format = url.searchParams.get('format') ?? 'pdf';
  const villageId = parseId(url.searchParams.get('villageId') ?? undefined);
  const scenarioId = parseId(url.searchParams.get('scenarioId') ?? undefined);
  const rawDistrict = parseId(url.searchParams.get('gdistrict') ?? undefined);

  if (!['pdf', 'xlsx', 'csv'].includes(format)) return fail('Unsupported format. Use pdf, xlsx or csv.', 400);

  try {
    // Geographic scope for the report. A district outside the officer's
    // jurisdiction is refused; child ids only narrow the scope.
    if (rawDistrict != null) {
      const spProbe = await resolveGeoFilter(user, { gdistrict: String(rawDistrict) });
      if (spProbe.districtId !== rawDistrict) return fail('This district is outside your jurisdiction.', 403);
    }
    const geo = await resolveGeoFilter(user, {
      gdistrict: url.searchParams.get('gdistrict') ?? undefined,
      gblock: url.searchParams.get('gblock') ?? undefined,
      gpanchayat: url.searchParams.get('gpanchayat') ?? undefined,
      gvillage: url.searchParams.get('gvillage') ?? undefined,
      ghab: url.searchParams.get('ghab') ?? undefined,
    });
    let buffer: Buffer;
    let filename: string;
    let contentType: string;
    let label: string;

    if (type === 'village') {
      if (!villageId) return fail('villageId is required for a village report.', 400);
      if (!(await canAccessVillage(user, villageId))) return fail('This village is outside your jurisdiction.', 403);
      const bundle = await getVillageBundle(villageId);
      if (!bundle) return fail('Village not found.', 404);
      label = `Village report for ${bundle.village.name} (${format})`;
      if (format === 'pdf') {
        buffer = await renderVillagePdf(bundle, user.name);
        filename = `GRAMVISTA_Village_${bundle.village.code}_${new Date().toISOString().slice(0, 10)}.pdf`;
        contentType = 'application/pdf';
      } else {
        const doc = await buildVillageReport(villageId);
        if (!doc) return fail('Village not found.', 404);
        if (format === 'xlsx') {
          buffer = await buildXlsx(doc);
          filename = `${doc.filenameBase}.xlsx`;
          contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        } else {
          buffer = Buffer.from(buildCsv(pickCsvSheet(doc)), 'utf8');
          filename = `${doc.filenameBase}_Gaps.csv`;
          contentType = 'text/csv; charset=utf-8';
        }
      }
    } else if (type === 'district') {
      if (format === 'pdf') {
        const pdf = await renderDistrictPdf(user, geo);
        buffer = pdf.buffer;
        filename = pdf.filename;
        contentType = 'application/pdf';
      } else {
        const doc = await buildDistrictReport(user, geo);
        if (format === 'xlsx') {
          buffer = await buildXlsx(doc);
          filename = `${doc.filenameBase}.xlsx`;
          contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        } else {
          buffer = Buffer.from(buildCsv(pickCsvSheet(doc)), 'utf8');
          filename = `${doc.filenameBase}_PriorityRanking.csv`;
          contentType = 'text/csv; charset=utf-8';
        }
      }
      label = `District intelligence report (${format})`;
    } else if (type === 'proposals') {
      if (villageId && !(await canAccessVillage(user, villageId))) return fail('This village is outside your jurisdiction.', 403);
      const doc: ReportDoc = await buildProposalsReport(user, villageId ?? undefined, geo);
      if (format === 'pdf') return fail('PDF is not available for the recommendations register. Use the village or district PDF, or choose xlsx/csv.', 400);
      if (format === 'xlsx') {
        buffer = await buildXlsx(doc);
        filename = `${doc.filenameBase}.xlsx`;
        contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      } else {
        buffer = Buffer.from(buildCsv(pickCsvSheet(doc)), 'utf8');
        filename = `${doc.filenameBase}.csv`;
        contentType = 'text/csv; charset=utf-8';
      }
      label = `Recommendations register (${format})`;
    } else if (type === 'budget') {
      if (!scenarioId) return fail('scenarioId is required for a budget report.', 400);
      const doc = await buildBudgetReport(scenarioId);
      if (!doc) return fail('Budget scenario not found.', 404);
      const detailDistrict = await getScenarioDetailDistrict(scenarioId);
      if (detailDistrict != null && !(await canAccessDistrict(user, detailDistrict))) return fail('This budget scenario is outside your jurisdiction.', 403);
      if (format === 'pdf') return fail('PDF is not available for budget scenarios. Use xlsx or csv.', 400);
      if (format === 'xlsx') {
        buffer = await buildXlsx(doc);
        filename = `${doc.filenameBase}.xlsx`;
        contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      } else {
        buffer = Buffer.from(buildCsv(pickCsvSheet(doc)), 'utf8');
        filename = `${doc.filenameBase}.csv`;
        contentType = 'text/csv; charset=utf-8';
      }
      label = `Budget scenario report (${format})`;
    } else if (type === 'approvals') {
      const doc = await buildApprovalsReport(user, geo);
      if (format === 'pdf') return fail('PDF is not available for the approvals register. Use xlsx or csv.', 400);
      if (format === 'xlsx') {
        buffer = await buildXlsx(doc);
        filename = `${doc.filenameBase}.xlsx`;
        contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      } else {
        buffer = Buffer.from(buildCsv(pickCsvSheet(doc)), 'utf8');
        filename = `${doc.filenameBase}.csv`;
        contentType = 'text/csv; charset=utf-8';
      }
      label = `Approvals register (${format})`;
    } else {
      return fail('Unknown report type.', 400);
    }

    await logAudit(user, 'report.generated', 'report', `${type}:${villageId ?? scenarioId ?? 'all'}`, `Generated ${label}.`, { type, format, villageId, scenarioId, filename });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${filename.replace(/[^A-Za-z0-9._-]/g, '_')}"`,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    return serverError(e, 'Could not generate the report.');
  }
}

export async function POST() {
  return ok({ message: 'Use GET with type, format and id parameters.' });
}
