import './load-env';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SessionUser } from '../src/lib/auth/session';

// ===========================================================================
// Multi-district integration check. Runs the real seed and query layer in a
// temporary PGlite database, then checks district isolation, district
// switching, hierarchy validation and import / rollback.
//   npx tsx scripts/verify-multidistrict.ts
// ===========================================================================

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gramvista-verify-'));
process.env.PGLITE_DATA_DIR = tmp;
process.env.APP_SECRET = process.env.APP_SECRET || 'verify-secret-0123456789abcdef0123456789abcdef';

let passed = 0;
function check(name: string, cond: boolean, detail = ''): void {
  if (cond) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    console.error(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
    process.exitCode = 1;
  }
}

async function main() {
  const { getDb, query } = await import('../src/lib/db/client');
  const { seedDemoData } = await import('../src/lib/db/seed');
  const { listVillages } = await import('../src/lib/queries/villages');
  const { getDashboardData, listProposals } = await import('../src/lib/queries/proposals');
  const { allowedDistrictIds, isDistrictAllowed, scopedVillageIds } = await import('../src/lib/auth/scope');
  const { resolveGeoFilter } = await import('../src/lib/geo-scope');
  const { listDistrictCoverage } = await import('../src/lib/queries/districts');
  const { previewMasterImport, commitMasterImport } = await import('../src/lib/services/geo-import-master');
  const { previewImport, commitImport, rollbackImport } = await import('../src/lib/services/geo-import');

  await getDb();
  const seeded = await seedDemoData();
  check('seed completes', seeded.skipped === false, JSON.stringify(seeded.summary));
  console.log('  seed summary:', JSON.stringify(seeded.summary));

  const userRow = async (email: string): Promise<SessionUser> => {
    const rows = await query<{ id: number; name: string; email: string; role: string; district_id: number | null; block_id: number | null; panchayat_id: number | null; designation: string | null }>(
      `SELECT id, name, email, role, district_id, block_id, panchayat_id, designation FROM users WHERE email = $1`,
      [email],
    );
    const u = rows[0];
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role as SessionUser['role'],
      districtId: u.district_id,
      blockId: u.block_id,
      panchayatId: u.panchayat_id,
      designation: u.designation,
      districtName: null,
      blockName: null,
      panchayatName: null,
    };
  };
  const admin = await userRow('superadmin@gramvista.demo');
  const officer = await userRow('district@gramvista.demo');
  const officerTnl = await userRow('district2@gramvista.demo');
  const bdo = await userRow('bdo@gramvista.demo');
  const po = await userRow('panchayat@gramvista.demo');

  // --- district registry and datasets --------------------------------------
  const districts = await query<{ id: number; code: string; name: string }>(`SELECT id, code, name FROM districts WHERE state_code = 'TN'`);
  check('38 Tamil Nadu districts exist in the registry', districts.length === 38, `got ${districts.length}`);
  const idOf = (code: string) => districts.find((d) => d.code === code)!.id;
  const KKD = idOf('KKD');
  const TNL = idOf('TNL');
  const TUT = idOf('TUT');
  const ARI = idOf('ARI');
  const counts = (
    await query<{ blocks: number; panchayats: number; villages: number }>(
      `SELECT (SELECT COUNT(*)::int FROM blocks) AS blocks, (SELECT COUNT(*)::int FROM panchayats) AS panchayats, (SELECT COUNT(*)::int FROM villages) AS villages`,
    )
  )[0];
  check('hierarchy counts seeded (13 blocks, 18 panchayats, 19 villages)', counts.blocks === 13 && counts.panchayats === 18 && counts.villages === 19, JSON.stringify(counts));

  // --- jurisdiction --------------------------------------------------------
  check('super admin can access every district', (await allowedDistrictIds(admin)) === null);
  const officerDistricts = ((await allowedDistrictIds(officer)) ?? []).sort();
  check('district officer (multi-assigned) gets KKD + TNL only', officerDistricts.length === 2 && officerDistricts.includes(KKD) && officerDistricts.includes(TNL));
  check('Tirunelveli-only officer cannot open Kanniyakumari', (await isDistrictAllowed(officerTnl, KKD)) === false && (await isDistrictAllowed(officerTnl, TNL)) === true);
  check('BDO is limited to the block district', JSON.stringify(await allowedDistrictIds(bdo)) === JSON.stringify([KKD]));
  check('Panchayat officer is limited to the panchayat district', JSON.stringify(await allowedDistrictIds(po)) === JSON.stringify([KKD]));

  // --- listVillages district filtering -------------------------------------
  const kkdVillages = await listVillages(admin, { districtId: KKD });
  const tnlVillages = await listVillages(admin, { districtId: TNL });
  const tutVillages = await listVillages(admin, { districtId: TUT });
  check('Kanniyakumari lists 16 villages', kkdVillages.length === 16, `got ${kkdVillages.length}`);
  check('Tirunelveli lists 3 villages', tnlVillages.length === 3, `got ${tnlVillages.length}`);
  check('Thoothukudi lists 0 villages (no fabricated list)', tutVillages.length === 0, `got ${tutVillages.length}`);
  check('district village sets do not overlap', kkdVillages.every((v) => v.districtId === KKD) && tnlVillages.every((v) => v.districtId === TNL));
  check('block filter narrows within the district', (await listVillages(admin, { districtId: TNL, blockId: tnlVillages[0].blockId })).every((v) => v.blockId === tnlVillages[0].blockId));
  check('panchayat filter narrows within the district', (await listVillages(admin, { districtId: TNL, panchayatId: tnlVillages[0].panchayatId })).every((v) => v.panchayatId === tnlVillages[0].panchayatId));
  const habRow = await query<{ id: number; village_id: number }>(`SELECT id, village_id FROM habitations WHERE village_id = $1 LIMIT 1`, [tnlVillages[0].id]);
  const habFiltered = await listVillages(admin, { districtId: TNL, habitationId: habRow[0].id });
  check('habitation filter narrows to its village', habFiltered.length === 1 && habFiltered[0].id === habRow[0].village_id);

  // --- cross-district isolation --------------------------------------------
  const tnlByOfficerTnl = await listVillages(officerTnl);
  check('TNL officer sees only Tirunelveli villages', tnlByOfficerTnl.length === 3 && tnlByOfficerTnl.every((v) => v.districtId === TNL));
  const kkdAttempt = await listVillages(officerTnl, { districtId: KKD });
  check('TNL officer cannot widen to Kanniyakumari through a filter', kkdAttempt.length === 0, `got ${kkdAttempt.length}`);
  const geoAttempt = await resolveGeoFilter(officerTnl, { gdistrict: String(KKD) });
  check('gdistrict outside jurisdiction is ignored', geoAttempt.districtId === null);
  const tnlDash = await getDashboardData(officerTnl, await resolveGeoFilter(officerTnl, { gdistrict: String(TNL) }));
  check('dashboard for TNL officer shows 3 villages', tnlDash.kpis.villages === 3, `got ${tnlDash.kpis.villages}`);
  check('TNL dashboard gaps come from TNL proposals only', (await listProposals(officerTnl, {})).every((p) => tnlVillages.some((v) => v.id === p.villageId)));
  const officerScope = await scopedVillageIds(officer);
  check('district officer scope covers KKD + TNL villages (19)', officerScope !== null && officerScope.length === 19, `got ${officerScope?.length}`);
  check('block officer scope is smaller than the district', ((await scopedVillageIds(bdo)) ?? []).length < 16);
  const bdoDash = await getDashboardData(bdo, { districtId: TNL });
  check('BDO cannot see Tirunelveli data through the district filter', bdoDash.kpis.villages === 0, `got ${bdoDash.kpis.villages}`);

  // --- switching districts changes the dashboard ---------------------------
  const kkdDash = await getDashboardData(admin, await resolveGeoFilter(admin, { gdistrict: String(KKD) }));
  const tnlDashAdmin = await getDashboardData(admin, await resolveGeoFilter(admin, { gdistrict: String(TNL) }));
  check('admin dashboard changes with the district (16 vs 3 villages)', kkdDash.kpis.villages === 16 && tnlDashAdmin.kpis.villages === 3, `${kkdDash.kpis.villages}/${tnlDashAdmin.kpis.villages}`);
  check('admin default district is Kanniyakumari', (await resolveGeoFilter(admin, {})).districtId === KKD);
  check('admin can open a district without data', (await resolveGeoFilter(admin, { gdistrict: String(ARI) })).districtId === ARI);
  const ariDash = await getDashboardData(admin, { districtId: ARI });
  check('district without data shows zero villages', ariDash.kpis.villages === 0);

  // --- coverage statuses ---------------------------------------------------
  const coverage = await listDistrictCoverage(admin);
  const statusOf = (id: number) => coverage.find((d) => d.id === id)?.dataStatus;
  check('coverage: 38 districts listed for super admin', coverage.length === 38);
  check('coverage: KKD and TNL are demonstration data only', statusOf(KKD) === 'demo_only' && statusOf(TNL) === 'demo_only');
  check('coverage: TUT is partially available', statusOf(TUT) === 'partial');
  check('coverage: ARI is awaiting import', statusOf(ARI) === 'awaiting_import');
  check('coverage: officer sees only authorised districts', (await listDistrictCoverage(officerTnl)).map((d) => d.id).join(',') === String(TNL));

  // --- master data import: blocks and panchayats into an empty district ----
  const blockCsv = 'code,name,district_code,lat,lng\nARI-B1,Sample Block (Demo),ARI,11.14,79.08\nARI-B2,Wrong Parent (Demo),ZZZ,11.14,79.08\n';
  const blockPreview = await previewMasterImport('blocks', 'blocks.csv', Buffer.from(blockCsv, 'utf8'));
  check('block preview rejects an unknown parent district', blockPreview.ok === false && blockPreview.errors === 1, JSON.stringify(blockPreview.rows));
  const goodBlocks = 'code,name,district_code,lat,lng\nARI-B1,Sample Block (Demo),ARI,11.14,79.08\nARI-B1,"Duplicate Row (Demo)",ARI,11.14,79.08\n';
  const dupPreview = await previewMasterImport('blocks', 'blocks.csv', Buffer.from(goodBlocks, 'utf8'));
  check('block preview detects duplicate codes', dupPreview.errors === 1 && dupPreview.rows.some((r) => r.messages.some((m) => /Duplicate/.test(m))));
  const validBlocks = 'code,name,district_code,lat,lng\nARI-B1,Sample Block (Demo),ARI,11.14,79.08\nARI-B2,Sample Block Two (Demo),ARI,11.10,79.05\n';
  const committedBlocks = await commitMasterImport('blocks', 'ari-blocks.csv', Buffer.from(validBlocks, 'utf8'), { id: admin.id, name: admin.name });
  check('block import commits 2 rows', committedBlocks.ok === true && committedBlocks.created === 2, JSON.stringify(committedBlocks));
  const importedBlock = await query<{ id: number; district_id: number; geo_verified: boolean; geo_source: string }>(`SELECT id, district_id, geo_verified, geo_source FROM blocks WHERE code = 'ARI-B1'`);
  check('imported block is pending verification and linked to ARI', importedBlock[0]?.district_id === ARI && importedBlock[0]?.geo_verified === false && importedBlock[0]?.geo_source === 'admin_import');
  const validPanchayats = 'code,name,block_code,lat,lng\nARI-P1,Sample Panchayat (Demo),ARI-B1,11.14,79.08\nARI-P2,Bad Parent (Demo),NOPE,11.14,79.08\n';
  const panPreview = await previewMasterImport('panchayats', 'ari-p.csv', Buffer.from(validPanchayats, 'utf8'));
  check('panchayat preview rejects an unknown block', panPreview.errors === 1 && panPreview.creates === 1);
  const committedPan = await commitMasterImport('panchayats', 'ari-panchayats.csv', Buffer.from('code,name,block_code,lat,lng\nARI-P1,Sample Panchayat (Demo),ARI-B1,11.14,79.08\n', 'utf8'), { id: admin.id, name: admin.name });
  check('panchayat import commits 1 row', committedPan.ok === true && committedPan.created === 1);

  // --- village + habitation import into the partial district (TUT) ---------
  const villageCsv = 'code,name,panchayat_code,lat,lng,households,population\nTUT-V90,"Sample Village (Demo)",TUT-P01,8.76,78.13,120,480\nTUT-V91,Bad Panchayat (Demo),NOPE,8.76,78.13,100,400\n';
  const vPreview = await previewImport('tut-villages.csv', Buffer.from(villageCsv, 'utf8'));
  check('village preview rejects an unknown panchayat', vPreview.ok === false && vPreview.errors === 1 && vPreview.creates === 1);
  const vDup = await previewImport('tut-villages.csv', Buffer.from('code,name,panchayat_code,lat,lng,households,population\nKKD-V01,Duplicate Code (Demo),TUT-P01,8.76,78.13,100,400\n', 'utf8'));
  check('village preview marks an existing code as an update', vDup.updates === 1 && vDup.creates === 0);
  const vCommit = await commitImport('tut-villages.csv', Buffer.from('code,name,panchayat_code,lat,lng,households,population\nTUT-V90,"Sample Village (Demo)",TUT-P01,8.76,78.13,120,480\n', 'utf8'), { id: admin.id, name: admin.name });
  check('village import commits 1 row', vCommit.ok === true && vCommit.created === 1, JSON.stringify(vCommit));
  const tutAfter = await listVillages(admin, { districtId: TUT });
  const tutImported = await query<{ geo_source: string; geo_verified: boolean }>(`SELECT geo_source, geo_verified FROM villages WHERE code = 'TUT-V90'`);
  check('Thoothukudi now has 1 imported village awaiting verification', tutAfter.length === 1 && tutImported[0]?.geo_source === 'admin_import' && tutImported[0]?.geo_verified === false);
  const coverageAfter = await listDistrictCoverage(admin);
  check('imported records change the district coverage status to available', coverageAfter.find((d) => d.id === TUT)?.dataStatus === 'available');
  const habCommit = await commitMasterImport(
    'habitations',
    'tut-habitations.csv',
    Buffer.from('code,name,village_code,lat,lng,households,population\nTUT-V90-H1,"Sample Habitation (Demo)",TUT-V90,8.761,78.131,60,240\n', 'utf8'),
    { id: admin.id, name: admin.name },
  );
  check('habitation import commits 1 row', habCommit.ok === true && habCommit.created === 1, JSON.stringify(habCommit));
  check('imported habitation is pending verification', ((await query<{ geo_verified: boolean }>(`SELECT geo_verified FROM habitations WHERE code = 'TUT-V90-H1'`))[0]?.geo_verified) === false);

  // --- rollback ------------------------------------------------------------
  const rbHab = await rollbackImport(habCommit.importId!);
  check('habitation rollback removes the created habitation', rbHab.ok === true && rbHab.removed === 1, JSON.stringify(rbHab));
  const rbVillage = await rollbackImport(vCommit.importId!);
  check('village rollback removes the unassessed village', rbVillage.ok === true && rbVillage.removed === 1, JSON.stringify(rbVillage));
  check('Thoothukudi is partial again after rollback', (await listDistrictCoverage(admin)).find((d) => d.id === TUT)?.dataStatus === 'partial');
  const rbPan = await rollbackImport(committedPan.importId!);
  check('panchayat rollback removes the created panchayat', rbPan.ok === true && rbPan.removed === 1, JSON.stringify(rbPan));
  const rbBlocks = await rollbackImport(committedBlocks.importId!);
  check('block rollback removes the created blocks', rbBlocks.ok === true && rbBlocks.removed === 2, JSON.stringify(rbBlocks));
  const ariBlocks = await query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM blocks WHERE district_id = $1`, [ARI]);
  check('ARI has no blocks after rollback', ariBlocks[0].c === 0);
  const rbAgain = await rollbackImport(committedBlocks.importId!);
  check('a rolled-back import cannot be rolled back twice', rbAgain.ok === false);

  console.log(`\n${process.exitCode ? 'FAILED' : 'OK'}: ${passed} checks passed.`);
}

main()
  .catch((e) => {
    console.error('Verification crashed:', e);
    process.exitCode = 1;
  })
  .finally(() => {
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch {
      /* ignore cleanup errors */
    }
    process.exit(process.exitCode ?? 0);
  });
