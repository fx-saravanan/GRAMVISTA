import { requireUser, readJson, ok, fail, serverError } from '@/lib/api';
import { createProject, listProjects } from '@/lib/services/projects';
import { canAccessDistrict } from '@/lib/geo-scope';

// GET /api/projects?gdistrict=&status=&search=
export async function GET(req: Request) {
  const { user, response } = await requireUser('dashboard.view');
  if (!user) return response;
  try {
    const url = new URL(req.url);
    const dRaw = url.searchParams.get('gdistrict');
    const districtId = dRaw ? Number(dRaw) : null;
    if (districtId != null && Number.isInteger(districtId) && districtId > 0) {
      if (!(await canAccessDistrict(user, districtId))) {
        return fail('This district is outside your jurisdiction.', 403);
      }
    }
    const status = url.searchParams.get('status') ?? undefined;
    const search = url.searchParams.get('search') ?? undefined;
    const data = await listProjects(user, { districtId: districtId && districtId > 0 ? districtId : null }, { status, search });
    return ok(data);
  } catch (e) {
    return serverError(e, 'Could not load projects.');
  }
}

// POST /api/projects
export async function POST(req: Request) {
  const { user, response } = await requireUser('budget.manage');
  if (!user) return response;
  const body = await readJson<Record<string, unknown>>(req);
  if (!body) return fail('Invalid request body.', 400);
  try {
    const res = await createProject(body, user);
    if (!res.ok) return fail(res.error, res.status ?? 400);
    return ok({ ok: true, id: res.id, code: res.code, message: `Project ${res.code} created.` }, 201);
  } catch (e) {
    return serverError(e, 'Could not create project.');
  }
}
