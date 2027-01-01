import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/permissions';
import { resolveGeoFilter } from '@/lib/geo-scope';
import { listProjects } from '@/lib/services/projects';
import { query } from '@/lib/db/client';
import { allowedDistrictIds } from '@/lib/auth/scope';
import { PageHeader } from '@/components/ui';
import { ProjectManager } from '@/components/ProjectManager';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Development Projects' };

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ gdistrict?: string; gblock?: string; gpanchayat?: string; gvillage?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const sp = await searchParams;
  const filter = await resolveGeoFilter(user, sp);
  const { rows, summary } = await listProjects(user, filter);

  const allowed = await allowedDistrictIds(user);
  const districts = allowed === null
    ? await query<{ id: number; name: string; code: string }>(`SELECT id, name, code FROM districts ORDER BY name`)
    : allowed.length
      ? await query<{ id: number; name: string; code: string }>(`SELECT id, name, code FROM districts WHERE id = ANY($1::int[]) ORDER BY name`, [allowed])
      : [];
  const categories = await query<{ id: number; name: string }>(`SELECT id, name FROM infrastructure_categories ORDER BY sort_order, name`);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Execution & Monitoring"
        title="Development projects"
        description="Track sanctioned and planned infrastructure works, budgets, implementing agencies, progress percentages, and timelines across your jurisdiction."
      />
      <ProjectManager
        initialRows={rows}
        summary={summary}
        districts={districts}
        categories={categories}
        defaultDistrictId={filter.districtId ?? null}
        canManage={can(user.role, 'budget.manage')}
      />
    </div>
  );
}
