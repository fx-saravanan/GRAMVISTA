import { query } from '@/lib/db/client';
import { TN_DISTRICTS } from '@/lib/geo-master';

/**
 * Idempotent v4 enrichment:
 * - Populates districts.name_ta for all 38 Tamil Nadu districts
 * - Seeds clearly-labelled synthetic demonstration projects for KKD & TNL
 * - Seeds starter notifications for demo accounts if none exist yet
 */
export async function seedV4Enhancements(): Promise<{ tamilUpdated: number; projectsSeeded: number; notificationsSeeded: number }> {
  // 1. Update Tamil names on districts
  let tamilUpdated = 0;
  for (const d of TN_DISTRICTS) {
    await query(`UPDATE districts SET name_ta = $1 WHERE code = $2 AND (name_ta IS NULL OR name_ta = '')`, [d.nameTa, d.code]);
    tamilUpdated += 1;
  }

  // 2. Seed sample demo projects if table is empty
  const existingProjects = await query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM development_projects`);
  let projectsSeeded = 0;
  if ((existingProjects[0]?.c ?? 0) === 0) {
    const kkd = await query<{ id: number }>(`SELECT id FROM districts WHERE code = 'KKD' LIMIT 1`);
    const tnl = await query<{ id: number }>(`SELECT id FROM districts WHERE code = 'TNL' LIMIT 1`);
    const admin = await query<{ id: number }>(`SELECT id FROM users WHERE role = 'super_admin' LIMIT 1`);
    const cats = await query<{ id: number; code: string }>(`SELECT id, code FROM infrastructure_categories`);
    const catByCode = Object.fromEntries(cats.map((c) => [c.code, c.id]));
    const kkdVillages = await query<{ id: number; name: string; panchayat_id: number; block_id: number }>(
      `SELECT v.id, v.name, v.panchayat_id, p.block_id
         FROM villages v JOIN panchayats p ON p.id = v.panchayat_id JOIN blocks b ON b.id = p.block_id
        WHERE b.district_id = $1 ORDER BY v.id LIMIT 4`,
      [kkd[0]?.id ?? -1],
    );
    const tnlVillages = await query<{ id: number; name: string; panchayat_id: number; block_id: number }>(
      `SELECT v.id, v.name, v.panchayat_id, p.block_id
         FROM villages v JOIN panchayats p ON p.id = v.panchayat_id JOIN blocks b ON b.id = p.block_id
        WHERE b.district_id = $1 ORDER BY v.id LIMIT 2`,
      [tnl[0]?.id ?? -1],
    );

    const demoProjects = [
      kkd[0] && kkdVillages[0]
        ? {
            code: 'PRJ-2026-001',
            name: `Piped Drinking Water Augmentation — ${kkdVillages[0].name}`,
            districtId: kkd[0].id,
            blockId: kkdVillages[0].block_id,
            panchayatId: kkdVillages[0].panchayat_id,
            villageId: kkdVillages[0].id,
            categoryId: catByCode['drinking_water'] ?? null,
            agency: 'TWAD Board (Demo)',
            source: 'JJM / State Grant (Simulated)',
            est: 1450000,
            appr: 1450000,
            spent: 920000,
            progress: 68,
            status: 'in_progress',
            start: '2026-02-10',
            expected: '2027-03-31',
            notes: 'Synthetic demonstration project tracking overhead tank & feeder line.',
          }
        : null,
      kkd[0] && kkdVillages[1]
        ? {
            code: 'PRJ-2026-002',
            name: `All-Weather Approach Road Upgrade — ${kkdVillages[1].name}`,
            districtId: kkd[0].id,
            blockId: kkdVillages[1].block_id,
            panchayatId: kkdVillages[1].panchayat_id,
            villageId: kkdVillages[1].id,
            categoryId: catByCode['roads'] ?? null,
            agency: 'DRDA Kanniyakumari (Demo)',
            source: 'Rural Roads Fund (Simulated)',
            est: 4800000,
            appr: 4600000,
            spent: 4550000,
            progress: 100,
            status: 'completed',
            start: '2025-11-01',
            expected: '2026-09-30',
            notes: 'Synthetic demonstration project — road surfacing completed.',
          }
        : null,
      kkd[0] && kkdVillages[2]
        ? {
            code: 'PRJ-2026-003',
            name: `Covered Storm-Water Drainage — ${kkdVillages[2].name}`,
            districtId: kkd[0].id,
            blockId: kkdVillages[2].block_id,
            panchayatId: kkdVillages[2].panchayat_id,
            villageId: kkdVillages[2].id,
            categoryId: catByCode['drainage'] ?? null,
            agency: 'Block Panchayat Union (Demo)',
            source: '15th Finance Commission (Simulated)',
            est: 2200000,
            appr: 2000000,
            spent: 410000,
            progress: 22,
            status: 'in_progress',
            start: '2026-08-15',
            expected: '2027-06-30',
            notes: 'Synthetic demonstration project — excavation underway.',
          }
        : null,
      kkd[0] && kkdVillages[3]
        ? {
            code: 'PRJ-2026-004',
            name: `Solar Street Lighting Phase II — ${kkdVillages[3].name}`,
            districtId: kkd[0].id,
            blockId: kkdVillages[3].block_id,
            panchayatId: kkdVillages[3].panchayat_id,
            villageId: kkdVillages[3].id,
            categoryId: catByCode['streetlights'] ?? null,
            agency: 'TEDA Partner Agency (Demo)',
            source: 'Green Energy Grant (Simulated)',
            est: 1250000,
            appr: 1250000,
            spent: 0,
            progress: 10,
            status: 'tendered',
            start: '2026-12-01',
            expected: '2027-04-30',
            notes: 'Synthetic demonstration project — tender evaluation complete.',
          }
        : null,
      tnl[0] && tnlVillages[0]
        ? {
            code: 'PRJ-2026-005',
            name: `Sub-Health Centre Strengthening — ${tnlVillages[0].name}`,
            districtId: tnl[0].id,
            blockId: tnlVillages[0].block_id,
            panchayatId: tnlVillages[0].panchayat_id,
            villageId: tnlVillages[0].id,
            categoryId: catByCode['healthcare'] ?? null,
            agency: 'Public Works Dept (Demo)',
            source: 'State Health Mission (Simulated)',
            est: 3500000,
            appr: 3500000,
            spent: 1650000,
            progress: 48,
            status: 'in_progress',
            start: '2026-05-01',
            expected: '2027-05-31',
            notes: 'Synthetic demonstration project for Tirunelveli district.',
          }
        : null,
      tnl[0] && tnlVillages[1]
        ? {
            code: 'PRJ-2026-006',
            name: `Irrigation Check Dam Desilting — ${tnlVillages[1].name}`,
            districtId: tnl[0].id,
            blockId: tnlVillages[1].block_id,
            panchayatId: tnlVillages[1].panchayat_id,
            villageId: tnlVillages[1].id,
            categoryId: catByCode['irrigation'] ?? null,
            agency: 'Water Resources Dept (Demo)',
            source: 'NABARD RIDF (Simulated)',
            est: 2900000,
            appr: 2700000,
            spent: 0,
            progress: 0,
            status: 'planned',
            start: '2027-01-15',
            expected: '2027-09-30',
            notes: 'Synthetic demonstration project awaiting monsoon window.',
          }
        : null,
    ].filter((x): x is NonNullable<typeof x> => x !== null);

    for (const p of demoProjects) {
      await query(
        `INSERT INTO development_projects (
           code, name, district_id, block_id, panchayat_id, village_id, category_id,
           implementing_agency, funding_source, estimated_cost_inr, approved_amount_inr, spent_amount_inr,
           progress_pct, status, start_date, expected_completion, notes, is_synthetic, created_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::date,$16::date,$17,true,$18)
         ON CONFLICT (code) DO NOTHING`,
        [
          p.code, p.name, p.districtId, p.blockId, p.panchayatId, p.villageId, p.categoryId,
          p.agency, p.source, p.est, p.appr, p.spent,
          p.progress, p.status, p.start, p.expected, p.notes, admin[0]?.id ?? null,
        ],
      );
      projectsSeeded += 1;
    }
  }

  // 3. Seed starter notifications if empty
  const existingNotes = await query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM notifications`);
  let notificationsSeeded = 0;
  if ((existingNotes[0]?.c ?? 0) === 0) {
    const users = await query<{ id: number; role: string }>(`SELECT id, role FROM users`);
    for (const u of users) {
      await query(
        `INSERT INTO notifications (user_id, type, title, message, link)
         VALUES ($1, 'info', 'GRAMVISTA v4 ready', 'All 38 Tamil Nadu districts now include Tamil names, LGD snapshot reference counts, multi-strategy budgets, and project tracking.', '/districts')`,
        [u.id],
      );
      await query(
        `INSERT INTO notifications (user_id, type, title, message, link)
         VALUES ($1, 'project', 'Development projects active', 'Track sanctioned works, expenditures, and completion timelines in the new Projects module.', '/projects')`,
        [u.id],
      );
      notificationsSeeded += 2;
    }
  }

  return { tamilUpdated, projectsSeeded, notificationsSeeded };
}
