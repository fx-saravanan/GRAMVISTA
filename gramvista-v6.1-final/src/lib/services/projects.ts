import { z } from 'zod';
import { one, query } from '@/lib/db/client';
import { canAccessDistrict } from '@/lib/geo-scope';
import { allowedDistrictIds, type GeoFilter } from '@/lib/auth/scope';
import type { SessionUser } from '@/lib/auth/session';
import { logAudit } from '@/lib/services/audit';
import { createNotification } from '@/lib/services/notifications';
import { num } from '@/lib/format';

import { PROJECT_STATUSES, PROJECT_STATUS_LABELS, type ProjectStatus } from '@/lib/project-constants';
export { PROJECT_STATUSES, PROJECT_STATUS_LABELS, type ProjectStatus };

export const projectInputSchema = z.object({
  name: z.string().trim().min(3, 'Project name must be at least 3 characters.').max(160),
  districtId: z.coerce.number().int().positive(),
  blockId: z.coerce.number().int().positive().nullable().optional(),
  panchayatId: z.coerce.number().int().positive().nullable().optional(),
  villageId: z.coerce.number().int().positive().nullable().optional(),
  categoryId: z.coerce.number().int().positive().nullable().optional(),
  implementingAgency: z.string().trim().max(120).nullable().optional(),
  fundingSource: z.string().trim().max(120).nullable().optional(),
  estimatedCostInr: z.coerce.number().min(0).max(1e12).default(0),
  approvedAmountInr: z.coerce.number().min(0).max(1e12).default(0),
  spentAmountInr: z.coerce.number().min(0).max(1e12).default(0),
  progressPct: z.coerce.number().int().min(0).max(100).default(0),
  status: z.enum(PROJECT_STATUSES).default('planned'),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(z.literal('')),
  expectedCompletion: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(z.literal('')),
  actualCompletion: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(z.literal('')),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export type ProjectInput = z.infer<typeof projectInputSchema>;

export interface ProjectRow {
  id: number;
  code: string;
  name: string;
  district_id: number;
  district_name: string;
  block_id: number | null;
  block_name: string | null;
  panchayat_id: number | null;
  panchayat_name: string | null;
  village_id: number | null;
  village_name: string | null;
  category_id: number | null;
  category_name: string | null;
  implementing_agency: string | null;
  funding_source: string | null;
  estimated_cost_inr: string;
  approved_amount_inr: string;
  spent_amount_inr: string;
  progress_pct: number;
  status: ProjectStatus;
  start_date: string | null;
  expected_completion: string | null;
  actual_completion: string | null;
  notes: string | null;
  is_synthetic: boolean;
  updated_at: string;
}

export interface ProjectSummary {
  total: number;
  inProgress: number;
  completed: number;
  planned: number;
  onHold: number;
  estimatedInr: number;
  approvedInr: number;
  spentInr: number;
  avgProgressPct: number;
}

export async function listProjects(
  user: SessionUser,
  geo?: GeoFilter,
  filters?: { status?: string; search?: string },
): Promise<{ rows: ProjectRow[]; summary: ProjectSummary }> {
  const params: unknown[] = [];
  const clauses: string[] = [];

  const allowedDistricts = await allowedDistrictIds(user);
  if (geo?.districtId != null) {
    params.push(geo.districtId);
    clauses.push(`p.district_id = $${params.length}`);
  } else if (allowedDistricts !== null) {
    if (allowedDistricts.length === 0) {
      return {
        rows: [],
        summary: { total: 0, inProgress: 0, completed: 0, planned: 0, onHold: 0, estimatedInr: 0, approvedInr: 0, spentInr: 0, avgProgressPct: 0 },
      };
    }
    params.push(allowedDistricts);
    clauses.push(`p.district_id = ANY($${params.length}::int[])`);
  }

  if (geo?.blockId != null) {
    params.push(geo.blockId);
    clauses.push(`p.block_id = $${params.length}`);
  }
  if (geo?.panchayatId != null) {
    params.push(geo.panchayatId);
    clauses.push(`p.panchayat_id = $${params.length}`);
  }
  if (geo?.villageId != null) {
    params.push(geo.villageId);
    clauses.push(`p.village_id = $${params.length}`);
  }

  if (filters?.status && (PROJECT_STATUSES as readonly string[]).includes(filters.status)) {
    params.push(filters.status);
    clauses.push(`p.status = $${params.length}`);
  }
  if (filters?.search?.trim()) {
    params.push(`%${filters.search.trim()}%`);
    clauses.push(`(p.name ILIKE $${params.length} OR p.code ILIKE $${params.length} OR COALESCE(v.name,'') ILIKE $${params.length} OR COALESCE(p.implementing_agency,'') ILIKE $${params.length})`);
  }

  const where = clauses.length > 0 ? clauses.join(' AND ') : 'TRUE';
  const rows = await query<ProjectRow>(
    `SELECT p.id, p.code, p.name, p.district_id, d.name AS district_name,
            p.block_id, b.name AS block_name,
            p.panchayat_id, pa.name AS panchayat_name,
            p.village_id, v.name AS village_name,
            p.category_id, c.name AS category_name,
            p.implementing_agency, p.funding_source,
            p.estimated_cost_inr, p.approved_amount_inr, p.spent_amount_inr,
            p.progress_pct, p.status,
            p.start_date::text, p.expected_completion::text, p.actual_completion::text,
            p.notes, p.is_synthetic, p.updated_at::text
       FROM development_projects p
       JOIN districts d ON d.id = p.district_id
       LEFT JOIN blocks b ON b.id = p.block_id
       LEFT JOIN panchayats pa ON pa.id = p.panchayat_id
       LEFT JOIN villages v ON v.id = p.village_id
       LEFT JOIN infrastructure_categories c ON c.id = p.category_id
      WHERE ${where}
      ORDER BY p.updated_at DESC, p.id DESC`,
    params,
  );

  const summary: ProjectSummary = {
    total: rows.length,
    inProgress: rows.filter((r) => r.status === 'in_progress').length,
    completed: rows.filter((r) => r.status === 'completed').length,
    planned: rows.filter((r) => r.status === 'planned' || r.status === 'tendered').length,
    onHold: rows.filter((r) => r.status === 'on_hold').length,
    estimatedInr: rows.reduce((s, r) => s + num(r.estimated_cost_inr), 0),
    approvedInr: rows.reduce((s, r) => s + num(r.approved_amount_inr), 0),
    spentInr: rows.reduce((s, r) => s + num(r.spent_amount_inr), 0),
    avgProgressPct: rows.length > 0 ? Math.round(rows.reduce((s, r) => s + num(r.progress_pct), 0) / rows.length) : 0,
  };

  return { rows, summary };
}

export async function createProject(
  raw: unknown,
  actor: SessionUser,
): Promise<{ ok: true; id: number; code: string } | { ok: false; error: string; status?: number }> {
  const parsed = projectInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid project details.', status: 400 };
  }
  const d = parsed.data;
  if (!(await canAccessDistrict(actor, d.districtId))) {
    return { ok: false, error: 'This district is outside your jurisdiction.', status: 403 };
  }

  const countRes = await one<{ c: number }>(`SELECT COUNT(*)::int AS c FROM development_projects`);
  const seq = (countRes?.c ?? 0) + 1;
  const code = `PRJ-${new Date().getFullYear()}-${String(seq).padStart(3, '0')}`;

  const ins = await one<{ id: number }>(
    `INSERT INTO development_projects (
       code, name, district_id, block_id, panchayat_id, village_id, category_id,
       implementing_agency, funding_source, estimated_cost_inr, approved_amount_inr, spent_amount_inr,
       progress_pct, status, start_date, expected_completion, actual_completion, notes, created_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
     RETURNING id`,
    [
      code,
      d.name,
      d.districtId,
      d.blockId ?? null,
      d.panchayatId ?? null,
      d.villageId ?? null,
      d.categoryId ?? null,
      d.implementingAgency || null,
      d.fundingSource || null,
      d.estimatedCostInr,
      d.approvedAmountInr,
      d.spentAmountInr,
      d.progressPct,
      d.status,
      d.startDate || null,
      d.expectedCompletion || null,
      d.actualCompletion || null,
      d.notes || null,
      actor.id,
    ],
  );

  const id = ins?.id ?? 0;
  await logAudit(actor, 'project.created', 'development_project', id, `Created project ${code}: ${d.name}`, { code, districtId: d.districtId, status: d.status });
  await createNotification({
    userId: actor.id,
    type: 'project',
    title: 'Project added',
    message: `${code} · ${d.name} (${PROJECT_STATUS_LABELS[d.status]})`,
    link: '/projects',
  });
  return { ok: true, id, code };
}

export async function updateProject(
  id: number,
  raw: unknown,
  actor: SessionUser,
): Promise<{ ok: true } | { ok: false; error: string; status?: number }> {
  const existing = await one<{ id: number; code: string; district_id: number; name: string }>(
    `SELECT id, code, district_id, name FROM development_projects WHERE id = $1`,
    [id],
  );
  if (!existing) return { ok: false, error: 'Project not found.', status: 404 };
  if (!(await canAccessDistrict(actor, existing.district_id))) {
    return { ok: false, error: 'This project is outside your jurisdiction.', status: 403 };
  }

  const partial = projectInputSchema.partial().safeParse(raw);
  if (!partial.success) {
    return { ok: false, error: partial.error.issues[0]?.message ?? 'Invalid project update.', status: 400 };
  }
  const d = partial.data;
  if (d.districtId != null && !(await canAccessDistrict(actor, d.districtId))) {
    return { ok: false, error: 'Target district is outside your jurisdiction.', status: 403 };
  }

  await query(
    `UPDATE development_projects
        SET name = COALESCE($2, name),
            district_id = COALESCE($3, district_id),
            village_id = CASE WHEN $4::boolean THEN $5 ELSE village_id END,
            category_id = CASE WHEN $6::boolean THEN $7 ELSE category_id END,
            implementing_agency = COALESCE($8, implementing_agency),
            funding_source = COALESCE($9, funding_source),
            estimated_cost_inr = COALESCE($10, estimated_cost_inr),
            approved_amount_inr = COALESCE($11, approved_amount_inr),
            spent_amount_inr = COALESCE($12, spent_amount_inr),
            progress_pct = COALESCE($13, progress_pct),
            status = COALESCE($14, status),
            start_date = CASE WHEN $15::boolean THEN $16::date ELSE start_date END,
            expected_completion = CASE WHEN $17::boolean THEN $18::date ELSE expected_completion END,
            actual_completion = CASE WHEN $19::boolean THEN $20::date ELSE actual_completion END,
            notes = COALESCE($21, notes),
            updated_at = now()
      WHERE id = $1`,
    [
      id,
      d.name ?? null,
      d.districtId ?? null,
      d.villageId !== undefined,
      d.villageId ?? null,
      d.categoryId !== undefined,
      d.categoryId ?? null,
      d.implementingAgency ?? null,
      d.fundingSource ?? null,
      d.estimatedCostInr ?? null,
      d.approvedAmountInr ?? null,
      d.spentAmountInr ?? null,
      d.progressPct ?? null,
      d.status ?? null,
      d.startDate !== undefined,
      d.startDate || null,
      d.expectedCompletion !== undefined,
      d.expectedCompletion || null,
      d.actualCompletion !== undefined,
      d.actualCompletion || null,
      d.notes ?? null,
    ],
  );

  await logAudit(actor, 'project.updated', 'development_project', id, `Updated project ${existing.code} (${existing.name})`, d);
  return { ok: true };
}

export async function deleteProject(id: number, actor: SessionUser): Promise<{ ok: true } | { ok: false; error: string; status?: number }> {
  const existing = await one<{ id: number; code: string; district_id: number; name: string }>(
    `SELECT id, code, district_id, name FROM development_projects WHERE id = $1`,
    [id],
  );
  if (!existing) return { ok: false, error: 'Project not found.', status: 404 };
  if (!(await canAccessDistrict(actor, existing.district_id))) {
    return { ok: false, error: 'This project is outside your jurisdiction.', status: 403 };
  }
  await query(`DELETE FROM development_projects WHERE id = $1`, [id]);
  await logAudit(actor, 'project.deleted', 'development_project', id, `Deleted project ${existing.code} (${existing.name})`, { id });
  return { ok: true };
}
