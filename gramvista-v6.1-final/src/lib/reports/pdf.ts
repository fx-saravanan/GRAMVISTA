import PDFDocument from 'pdfkit';
import type { VillageBundle } from '@/lib/queries/villages';
import { listVillages } from '@/lib/queries/villages';
import { getDashboardData, listRecentApprovals } from '@/lib/queries/proposals';
import { listScenarios } from '@/lib/services/budget';
import type { SessionUser } from '@/lib/auth/session';
import type { GeoFilter } from '@/lib/auth/scope';
import { getDistrictCoverage } from '@/lib/queries/districts';
import { GAP_TYPE_LABELS, PROPOSAL_STATUS_LABELS, DECISION_LABELS, FACTOR_META, FACTOR_KEYS, ROLE_LABELS, SYNTHETIC_DATA_NOTICE, ENGINE_VERSION, type Role } from '@/lib/constants';
import { formatInrPdf, formatInt, formatScore, formatPct, formatDate } from '@/lib/format';

const M = 44;
const INK = '#102C37';
const INK_SOFT = '#4B5F69';
const TEAL = '#177F86';
const SAFFRON = '#D97B14';
const LINE = '#D9D1BF';
const PAPER = '#F5F2EA';

interface Col {
  header: string;
  width: number;
  align?: 'left' | 'right';
}

function collect(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

function contentBottom(doc: PDFKit.PDFDocument): number {
  return doc.page.height - 62;
}

function ensure(doc: PDFKit.PDFDocument, h: number): void {
  if (doc.y + h > contentBottom(doc)) {
    doc.addPage();
  }
}

function drawHeader(doc: PDFKit.PDFDocument, title: string, subtitle: string): void {
  const w = doc.page.width - M * 2;
  doc.save().rect(0, 0, doc.page.width, 96).fill(INK).restore();
  doc.fillColor('#F2B450').font('Helvetica-Bold').fontSize(10).text('GRAMVISTA', M, 24, { characterSpacing: 2.2 });
  doc.fillColor('#CBD5D9').font('Helvetica').fontSize(7.5).text('Village Infrastructure Intelligence & Development Decision Support', M, 39);
  doc.fillColor('#F2B450').font('Helvetica-Bold').fontSize(6.8).text('SYNTHETIC DEMONSTRATION DATA — NOT OFFICIAL STATISTICS', M, 24, { width: w, align: 'right' });
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(17).text(title, M, 56, { width: w, lineBreak: false, ellipsis: true });
  doc.fillColor('#CBD5D9').font('Helvetica').fontSize(7.8).text(subtitle, M, 79, { width: w, lineBreak: false, ellipsis: true });
  doc.y = 112;
  doc.fillColor(INK).font('Helvetica').fontSize(9);
}

function section(doc: PDFKit.PDFDocument, n: number, title: string): void {
  ensure(doc, 46);
  doc.moveDown(0.5);
  const y = doc.y;
  doc.roundedRect(M, y, 20, 14, 3).fill(TEAL);
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7.5).text(String(n).padStart(2, '0'), M, y + 3.5, { width: 20, align: 'center' });
  doc.fillColor(INK).font('Helvetica-Bold').fontSize(11).text(title, M + 28, y + 1.5, { width: doc.page.width - M * 2 - 28 });
  doc.y = y + 20;
  doc.moveTo(M, doc.y).lineTo(doc.page.width - M, doc.y).lineWidth(0.6).strokeColor(LINE).stroke();
  doc.y += 6;
  doc.fillColor(INK).font('Helvetica').fontSize(8.6);
}

function paragraph(doc: PDFKit.PDFDocument, text: string, opts: { size?: number; color?: string; bold?: boolean; gap?: number } = {}): void {
  const size = opts.size ?? 8.6;
  doc.font(opts.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(opts.color ?? INK);
  const h = doc.heightOfString(text, { width: doc.page.width - M * 2 });
  ensure(doc, h + 4);
  doc.text(text, M, doc.y, { width: doc.page.width - M * 2 });
  doc.y += opts.gap ?? 5;
}

function noticeBox(doc: PDFKit.PDFDocument, text: string): void {
  const w = doc.page.width - M * 2;
  const h = doc.font('Helvetica').fontSize(7.6).heightOfString(text, { width: w - 20 }) + 14;
  ensure(doc, h + 6);
  const y = doc.y;
  doc.save().roundedRect(M, y, w, h, 3).fill('#FEF6E7').restore();
  doc.save().rect(M, y, 3, h).fill(SAFFRON).restore();
  doc.fillColor('#7A4A12').font('Helvetica').fontSize(7.6).text(text, M + 12, y + 7, { width: w - 20 });
  doc.y = y + h + 8;
}

function statBoxes(doc: PDFKit.PDFDocument, boxes: { label: string; value: string; sub?: string; accent?: string }[]): void {
  const gap = 7;
  const totalW = doc.page.width - M * 2;
  const bw = (totalW - gap * (boxes.length - 1)) / boxes.length;
  const bh = 42;
  ensure(doc, bh + 10);
  const y = doc.y;
  boxes.forEach((b, i) => {
    const x = M + i * (bw + gap);
    doc.save().roundedRect(x, y, bw, bh, 3).fill('#FFFFFF').lineWidth(0.6).strokeColor(LINE).stroke().restore();
    doc.save().rect(x, y, bw, 2.5).fill(b.accent ?? TEAL).restore();
    doc.fillColor(INK_SOFT).font('Helvetica').fontSize(6.4).text(b.label.toUpperCase(), x + 8, y + 9, { width: bw - 14, lineBreak: false, ellipsis: true });
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(13);
    const valueWidth = Math.min(bw - 16, doc.widthOfString(b.value));
    doc.text(b.value, x + 8, y + 18, { width: bw - 14, lineBreak: false, ellipsis: true });
    if (b.sub) doc.fillColor(INK_SOFT).font('Helvetica').fontSize(6.2).text(b.sub, x + 8 + valueWidth + 5, y + 24, { width: Math.max(10, bw - valueWidth - 20), lineBreak: false, ellipsis: true });
  });
  doc.y = y + bh + 10;
}

function table(doc: PDFKit.PDFDocument, cols: Col[], rows: (string | number | null)[][], opts: { fontSize?: number; emptyText?: string } = {}): void {
  const fs = opts.fontSize ?? 7.6;
  const totalW = cols.reduce((s, c) => s + c.width, 0);
  const scale = (doc.page.width - M * 2) / totalW;
  const widths = cols.map((c) => c.width * scale);

  const drawRow = (cells: string[], header: boolean, shade: boolean): void => {
    doc.font(header ? 'Helvetica-Bold' : 'Helvetica').fontSize(fs);
    const heights = cells.map((c, i) => doc.heightOfString(c || '—', { width: widths[i] - 8 }));
    const h = Math.max(15, Math.max(...heights) + 7);
    const yBefore = doc.y;
    ensure(doc, h + 4);
    // When a data row spills onto a new page, repeat the column header first.
    if (!header && doc.y < yBefore) {
      drawRow(cols.map((c) => c.header), true, false);
    }
    const y = doc.y;
    if (header) doc.save().rect(M, y, doc.page.width - M * 2, h).fill(INK).restore();
    else if (shade) doc.save().rect(M, y, doc.page.width - M * 2, h).fill(PAPER).restore();
    let x = M;
    cells.forEach((c, i) => {
      doc.fillColor(header ? '#FFFFFF' : INK).font(header ? 'Helvetica-Bold' : 'Helvetica').fontSize(fs);
      doc.text(c || '—', x + 4, y + 3.5, { width: widths[i] - 8, align: cols[i].align ?? 'left' });
      x += widths[i];
    });
    doc.y = y + h;
    doc.moveTo(M, doc.y).lineTo(doc.page.width - M, doc.y).lineWidth(0.4).strokeColor(LINE).stroke();
  };

  drawRow(cols.map((c) => c.header), true, false);
  if (rows.length === 0) {
    drawRow([opts.emptyText ?? 'No records.', ...cols.slice(1).map(() => '')], false, false);
    return;
  }
  rows.forEach((r, i) => drawRow(r.map((v) => (v === null || v === undefined ? '—' : String(v))), false, i % 2 === 1));
  doc.y += 6;
}

function addFooters(doc: PDFKit.PDFDocument, note: string): void {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const oldBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const y = doc.page.height - 34;
    doc.moveTo(M, y - 8).lineTo(doc.page.width - M, y - 8).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.fillColor('#6B7280').font('Helvetica').fontSize(6.8).text(note, M, y, { width: doc.page.width - M * 2 - 90, lineBreak: false, ellipsis: true });
    doc.text(`Page ${i - range.start + 1} of ${range.count}`, doc.page.width - M - 80, y, { width: 80, align: 'right', lineBreak: false });
    doc.page.margins.bottom = oldBottom;
  }
}

// ===========================================================================
// Village Development Report
// ===========================================================================
export async function renderVillagePdf(b: VillageBundle, generatedBy: string): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: M, bufferPages: true, info: { Title: `GRAMVISTA Village Report — ${b.village.name}`, Author: 'GRAMVISTA' } });
  const v = b.village;
  const verified = b.gaps.filter((g) => !g.isDataGap);
  const unverified = b.gaps.filter((g) => g.isDataGap);

  drawHeader(doc, 'Village Development Report', `${v.name} (${v.code}) · ${v.panchayat} Panchayat · ${v.block} Block · ${v.district}`);
  noticeBox(doc, `${SYNTHETIC_DATA_NOTICE} Coordinates are synthetic demonstration values. Priority scores are computed by a deterministic weighted engine (${ENGINE_VERSION}) and are not produced or changed by an AI model.`);

  doc.fillColor(INK).font('Helvetica-Bold').fontSize(20).text(`${v.name}`, M, doc.y);
  doc.fillColor(INK_SOFT).font('Helvetica').fontSize(9).text(`${v.code} · ${v.panchayat} Panchayat, ${v.block} Block, ${v.district}`, M, doc.y + 2);
  doc.moveDown(0.7);

  statBoxes(doc, [
    { label: 'Priority score', value: b.priority ? formatScore(b.priority.score) : '—', sub: b.priority ? `/100` : '', accent: SAFFRON },
    { label: 'Priority band', value: b.priority ? b.priority.band.toUpperCase() : 'NOT SCORED', accent: SAFFRON },
    { label: 'District rank', value: b.priority?.rank ? `#${b.priority.rank}` : '—', accent: TEAL },
    { label: 'Verified gaps', value: String(verified.length), accent: INK },
    { label: 'Unverified', value: String(unverified.length), sub: 'data gaps', accent: INK_SOFT },
    { label: 'Population', value: formatInt(v.population), sub: `${formatInt(v.households)} HH`, accent: TEAL },
  ]);

  // 01 profile
  section(doc, 1, 'Village profile and data provenance');
  table(
    doc,
    [
      { header: 'Field', width: 120 },
      { header: 'Value', width: 140 },
      { header: 'Field', width: 120 },
      { header: 'Value', width: 140 },
    ],
    [
      ['Panchayat', v.panchayat, 'Block', v.block],
      ['District', v.district, 'Nearest town', v.nearestTownKm !== null ? `${v.nearestTownKm} km` : '—'],
      ['Population', formatInt(v.population), 'Households', formatInt(v.households)],
      ['SC/ST population', `${formatInt(v.scSt)} (${formatPct(v.population > 0 ? (v.scSt / v.population) * 100 : 0, 1)})`, 'Literacy rate', `${formatPct(v.literacy, 1)}`],
      ['Female literacy', v.femaleLiteracy !== null ? formatPct(v.femaleLiteracy, 1) : '—', 'Main occupation', v.occupation ?? '—'],
      ['Coordinates', `${v.lat.toFixed(4)}, ${v.lng.toFixed(4)}`, 'Coordinate source', v.geoVerified ? 'Verified survey point' : 'Synthetic (not survey-grade)'],
      ['Latest assessment', b.assessment ? `Round ${b.assessment.round} · ${b.assessment.status}` : 'Not assessed', 'Assessed by', b.assessment?.assessedByName ?? '—'],
      ['Assessment date', b.assessment ? formatDate(b.assessment.assessedAt) : '—', 'Assessment approved', b.assessment?.approvedAt ? formatDate(b.assessment.approvedAt) : '—'],
    ],
    { fontSize: 7.4 },
  );

  // 02 priority
  section(doc, 2, 'Explainable priority assessment');
  if (b.priority && b.priority.factorScores) {
    paragraph(
      doc,
      `${v.name} scores ${formatScore(b.priority.score)} out of 100 (${b.priority.band} priority), ranked #${b.priority.rank ?? '—'} in the jurisdiction. The score is the weighted sum of six factors. Weights are configurable by authorised officers; this report was computed with weights version ${b.priority.configVersion ?? '—'} for assessment round ${b.assessment?.round ?? '—'}.`,
      { gap: 6 },
    );
    table(
      doc,
      [
        { header: 'Factor', width: 150 },
        { header: 'What it measures', width: 230 },
        { header: 'Value (0-100)', width: 60, align: 'right' },
        { header: 'Weight %', width: 46, align: 'right' },
        { header: 'Points', width: 46, align: 'right' },
      ],
      FACTOR_KEYS.map((k) => {
        const f = b.priority!.factorScores![k];
        return [FACTOR_META[k].label, FACTOR_META[k].description, f.raw.toFixed(1), `${f.weight}%`, f.contribution.toFixed(1)];
      }),
      { fontSize: 7 },
    );
  } else {
    paragraph(doc, 'No priority score has been computed for this village yet.');
  }

  // 03 verified gaps
  section(doc, 3, `Verified infrastructure gaps (${verified.length})`);
  table(
    doc,
    [
      { header: 'Category', width: 108 },
      { header: 'Gap type', width: 86 },
      { header: 'Sev.', width: 26, align: 'right' },
      { header: 'Gap score', width: 44, align: 'right' },
      { header: 'Affected', width: 46, align: 'right' },
      { header: 'Coverage', width: 44, align: 'right' },
      { header: 'Evidence', width: 190 },
    ],
    verified.map((g) => [
      g.categoryName,
      GAP_TYPE_LABELS[g.gapType as keyof typeof GAP_TYPE_LABELS] ?? g.gapType,
      `${g.severity}/5`,
      g.priorityScore !== null ? formatScore(g.priorityScore) : '—',
      formatInt(g.populationAffected),
      g.coveragePct !== null ? `${g.coveragePct}%` : '—',
      g.evidence,
    ]),
    { fontSize: 6.8, emptyText: 'No verified infrastructure gap was recorded in the latest assessment.' },
  );

  // 04 data gaps
  section(doc, 4, `Unverified categories — data gaps, not verified deficiencies (${unverified.length})`);
  if (unverified.length === 0) {
    paragraph(doc, 'All categories were surveyed and verified in the latest assessment.');
  } else {
    paragraph(doc, 'The following categories have no verified information. They are excluded from priority scoring and must be surveyed before any works are proposed.', { gap: 4 });
    table(
      doc,
      [
        { header: 'Category', width: 150 },
        { header: 'Status', width: 170 },
        { header: 'Note', width: 230 },
      ],
      unverified.map((g) => [g.categoryName, 'Unverified — field survey required', g.evidence]),
      { fontSize: 7.2 },
    );
  }

  // 05 recommendations
  section(doc, 5, `Development recommendations (${b.proposals.length})`);
  paragraph(doc, 'Each recommendation is derived from a verified gap, its assessment evidence and the category catalogue. A human officer must review and decide every proposal.', { gap: 5 });
  table(
    doc,
    [
      { header: 'Code', width: 74 },
      { header: 'Proposed work', width: 200 },
      { header: 'Cost', width: 58, align: 'right' },
      { header: 'Beneficiaries', width: 50, align: 'right' },
      { header: 'Priority', width: 40, align: 'right' },
      { header: 'Status', width: 64 },
    ],
    b.proposals.map((p) => [p.code, p.title, formatInrPdf(p.estimatedCostInr), formatInt(p.expectedBeneficiaries), formatScore(p.priorityScore), PROPOSAL_STATUS_LABELS[p.status] ?? p.status]),
    { fontSize: 7, emptyText: 'No development proposals generated yet.' },
  );

  const topProposals = b.proposals.slice(0, 3);
  if (topProposals.length > 0) {
    ensure(doc, 70);
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(8.4).text('Detail of the highest-priority recommendations', M, doc.y);
    doc.y += 4;
    for (const p of topProposals) {
      paragraph(doc, `${p.code} — ${p.title} (${formatInrPdf(p.estimatedCostInr)}, priority ${formatScore(p.priorityScore)}). ${p.problemStatement} Proposed intervention: ${p.intervention} ${p.expectedImpact}`, { size: 7.4, gap: 6 });
    }
  }

  // 06 decisions
  section(doc, 6, `Officer review and decisions (${b.approvals.length})`);
  table(
    doc,
    [
      { header: 'Date', width: 60 },
      { header: 'Proposal', width: 90 },
      { header: 'Officer', width: 86 },
      { header: 'Decision', width: 76 },
      { header: 'Comment', width: 200 },
    ],
    b.approvals.map((a) => [
      formatDate(a.decidedAt),
      a.proposalCode,
      `${a.officerName} (${ROLE_LABELS[a.officerRole as Role] ?? a.officerRole})`,
      DECISION_LABELS[a.decision] ?? a.decision,
      a.comment ?? '—',
    ]),
    { fontSize: 7, emptyText: 'No officer decisions recorded for this village yet.' },
  );

  // 07 notes
  section(doc, 7, 'Limitations and governance notes');
  paragraph(doc, 'Priority scores are deterministic and reproducible: the same assessment and weights always produce the same score. AI is used only for conversational briefing; it never sets or changes a score, recommendation or decision.', { size: 7.8, gap: 3 });
  paragraph(doc, 'All figures in this report come from the GRAMVISTA synthetic demonstration dataset. They must not be presented as official government statistics or used as a basis for real funding decisions.', { size: 7.8, gap: 3 });
  paragraph(doc, `Generated ${formatDate(new Date())} by ${generatedBy} · Engine ${ENGINE_VERSION}.`, { size: 7.8, gap: 0 });

  addFooters(doc, `GRAMVISTA · Village Development Report · ${v.name} (${v.code}) · Synthetic demonstration dataset`);
  return collect(doc);
}

// ===========================================================================
// District Intelligence Report
// ===========================================================================
export async function renderDistrictPdf(user: SessionUser, geo: GeoFilter = {}): Promise<{ buffer: Buffer; filename: string }> {
  const doc = new PDFDocument({ size: 'A4', margin: M, bufferPages: true, info: { Title: 'GRAMVISTA District Intelligence Report', Author: 'GRAMVISTA' } });
  const district = geo.districtId != null ? await getDistrictCoverage(user, geo.districtId) : null;
  const dash = await getDashboardData(user, geo);
  const villages = await listVillages(user, geo);
  const scenarios = await listScenarios(geo.districtId ?? (user.role === 'super_admin' ? null : user.districtId));
  const decisions = await listRecentApprovals(user, 10, undefined, geo);
  const scopeLabel = district
    ? `${district.name} District, Tamil Nadu (${district.code}) · data coverage: ${district.dataStatus.replace(/_/g, ' ')}`
    : user.role === 'super_admin'
      ? 'All demonstration villages'
      : `${ROLE_LABELS[user.role]} — ${user.blockName ?? user.panchayatName ?? user.districtName ?? ''}`;

  drawHeader(doc, 'District Intelligence Report', `${scopeLabel} · generated ${formatDate(new Date())} by ${user.name}`);
  noticeBox(doc, `${SYNTHETIC_DATA_NOTICE} Proposals require officer review. Budget scenarios are planning simulations, not funding decisions.`);

  statBoxes(doc, [
    { label: 'Villages', value: String(dash.kpis.villages), accent: TEAL },
    { label: 'Population', value: formatInt(dash.kpis.population), accent: TEAL },
    { label: 'Verified gaps', value: String(dash.kpis.verifiedGaps), accent: INK },
    { label: 'Data gaps', value: String(dash.kpis.dataGaps), sub: 'unverified', accent: INK_SOFT },
    { label: 'Critical villages', value: String(dash.kpis.criticalVillages), sub: `High ${dash.kpis.highVillages}`, accent: SAFFRON },
    { label: 'Average score', value: formatScore(dash.kpis.avgScore), sub: '/100', accent: SAFFRON },
  ]);

  section(doc, 1, 'Village priority ranking');
  table(
    doc,
    [
      { header: '#', width: 22, align: 'right' },
      { header: 'Village', width: 92 },
      { header: 'Block', width: 74 },
      { header: 'Population', width: 50, align: 'right' },
      { header: 'Score', width: 36, align: 'right' },
      { header: 'Band', width: 48 },
      { header: 'Verified gaps', width: 44, align: 'right' },
      { header: 'Data gaps', width: 40, align: 'right' },
      { header: 'Assessment', width: 60 },
    ],
    villages.map((v) => [v.rank ?? '—', `${v.name} (${v.code})`, v.block, formatInt(v.population), v.score !== null ? formatScore(v.score) : '—', v.band ?? '—', v.verifiedGaps, v.dataGaps, v.assessmentStatus ?? 'none']),
    { fontSize: 7.2 },
  );

  section(doc, 2, 'Infrastructure gaps by category');
  table(
    doc,
    [
      { header: 'Category', width: 150 },
      { header: 'Villages with verified gap', width: 100, align: 'right' },
      { header: 'Villages unverified (data gap)', width: 100, align: 'right' },
      { header: 'People affected (verified)', width: 90, align: 'right' },
      { header: 'Highest gap score', width: 80, align: 'right' },
    ],
    dash.categoryGaps.map((c) => [c.name, c.verified, c.dataGaps, formatInt(c.affected), formatScore(c.maxScore)]),
    { fontSize: 7.4 },
  );

  section(doc, 3, 'Budget scenarios (deterministic simulations)');
  table(
    doc,
    [
      { header: 'Code', width: 62 },
      { header: 'Scenario', width: 150 },
      { header: 'Envelope', width: 64, align: 'right' },
      { header: 'Allocated', width: 64, align: 'right' },
      { header: 'Funded', width: 34, align: 'right' },
      { header: 'Deferred', width: 36, align: 'right' },
      { header: 'Beneficiaries', width: 52, align: 'right' },
    ],
    scenarios.map((s) => [s.code, s.name, formatInrPdf(s.total_budget_inr), formatInrPdf(s.allocated_inr), s.funded_count, s.deferred_count, formatInt(s.beneficiaries)]),
    { fontSize: 7.2, emptyText: 'No budget scenario has been created yet.' },
  );

  section(doc, 4, 'Recent officer decisions');
  table(
    doc,
    [
      { header: 'Date', width: 56 },
      { header: 'Proposal', width: 80 },
      { header: 'Officer', width: 84 },
      { header: 'Decision', width: 72 },
      { header: 'Comment', width: 220 },
    ],
    decisions.map((a) => [formatDate(a.decidedAt), a.proposalCode, `${a.officerName} (${ROLE_LABELS[a.officerRole as Role] ?? a.officerRole})`, DECISION_LABELS[a.decision] ?? a.decision, a.comment ?? '—']),
    { fontSize: 7, emptyText: 'No officer decisions recorded yet.' },
  );

  section(doc, 5, 'Governance notes');
  paragraph(doc, 'Priority scores come from a deterministic weighted engine with configurable weights. Every approval is recorded with officer identity, comment and timestamp. Officers retain final decision-making authority; AI never approves, rejects or funds anything.', { size: 7.8, gap: 3 });
  paragraph(doc, 'All figures come from the GRAMVISTA synthetic demonstration dataset and must not be presented as official government statistics.', { size: 7.8, gap: 0 });

  addFooters(doc, `GRAMVISTA · District Intelligence Report · Synthetic demonstration dataset · Engine ${ENGINE_VERSION}`);
  const buffer = await collect(doc);
  return { buffer, filename: `GRAMVISTA_District_Report_${new Date().toISOString().slice(0, 10)}.pdf` };
}
