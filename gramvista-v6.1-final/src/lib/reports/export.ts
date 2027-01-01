import ExcelJS from 'exceljs';
import type { ReportDoc, Sheet } from '@/lib/reports/data';

export async function buildXlsx(doc: ReportDoc): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'GRAMVISTA';
  wb.title = doc.title;
  wb.created = new Date();

  const info = wb.addWorksheet('Report Info', { views: [{ state: 'frozen', ySplit: 1 }] });
  info.columns = [
    { header: 'Field', key: 'f', width: 26 },
    { header: 'Value', key: 'v', width: 100 },
  ];
  info.addRow(['Report', doc.title]);
  info.addRow(['Subtitle', doc.subtitle]);
  info.addRow(['Generated at', new Date().toISOString()]);
  info.addRow(['System', 'GRAMVISTA — Village Infrastructure Intelligence & Development Decision Support']);
  info.addRow(['Data notice', 'Synthetic demonstration dataset. Not verified government statistics.']);
  info.addRow(['Decision notice', 'Priority scores are deterministic. Proposals require human officer review. Budget scenarios are simulations.']);

  for (const sheet of doc.sheets) {
    const ws = wb.addWorksheet(sheet.name.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = sheet.columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? 18 }));
    for (const row of sheet.rows) ws.addRow(row.map((v) => (v === null || v === undefined ? '' : v)));
    const header = ws.getRow(1);
    header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF102C37' } };
    header.alignment = { vertical: 'middle', wrapText: true };
    header.height = 24;
    ws.eachRow((row, idx) => {
      if (idx > 1) row.alignment = { vertical: 'top', wrapText: true };
    });
  }

  // Style the info sheet header
  const ih = info.getRow(1);
  ih.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ih.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF102C37' } };

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf as ArrayBuffer);
}

function csvCell(v: string | number | null): string {
  if (v === null || v === undefined) return '';
  const s = String(v).replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  if (/[",]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

const CSV_PREFERENCE = ['Verified Gaps', 'Priority Ranking', 'Recommendations', 'Allocations', 'Approvals'];

export function pickCsvSheet(doc: ReportDoc): Sheet {
  for (const name of CSV_PREFERENCE) {
    const s = doc.sheets.find((x) => x.name === name);
    if (s) return s;
  }
  return doc.sheets[doc.sheets.length - 1];
}

export function buildCsv(sheet: Sheet): string {
  const lines: string[] = [];
  lines.push(sheet.columns.map((c) => csvCell(c.header)).join(','));
  for (const row of sheet.rows) lines.push(row.map((v) => csvCell(v)).join(','));
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
