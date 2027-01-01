import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/permissions';
import { query } from '@/lib/db/client';
import { PageHeader } from '@/components/ui';
import { UserManager, type ManagedUser } from '@/components/UserManager';
import type { Role } from '@/lib/constants';
import { num } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'User management' };

export default async function UsersPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  if (!can(user.role, 'users.manage')) redirect('/dashboard');

  const [userRows, districts, blocks, panchayats] = await Promise.all([
    query<Record<string, unknown>>(
      `SELECT u.id, u.name, u.email, u.role, u.district_id, u.block_id, u.panchayat_id, u.designation, u.is_active, u.last_login_at, u.created_at,
              ARRAY(SELECT ud.district_id FROM user_districts ud WHERE ud.user_id = u.id AND ud.district_id IS DISTINCT FROM u.district_id) AS district_ids,
              d.name AS district_name, b.name AS block_name, p.name AS panchayat_name
         FROM users u
         LEFT JOIN districts d ON d.id = u.district_id
         LEFT JOIN blocks b ON b.id = u.block_id
         LEFT JOIN panchayats p ON p.id = u.panchayat_id
        ORDER BY CASE u.role WHEN 'super_admin' THEN 0 WHEN 'district_officer' THEN 1 WHEN 'block_officer' THEN 2 ELSE 3 END, u.name`,
    ),
    query<{ id: number; name: string }>(`SELECT id, name FROM districts ORDER BY name`),
    query<{ id: number; name: string; district_id: number; district_name: string }>(`SELECT b.id, b.name, b.district_id, d.name AS district_name FROM blocks b JOIN districts d ON d.id = b.district_id ORDER BY b.name`),
    query<{ id: number; name: string; block_id: number; block_name: string; district_name: string }>(
      `SELECT p.id, p.name, p.block_id, b.name AS block_name, d.name AS district_name FROM panchayats p JOIN blocks b ON b.id = p.block_id JOIN districts d ON d.id = b.district_id ORDER BY p.name`,
    ),
  ]);

  const users: ManagedUser[] = userRows.map((r) => ({
    id: num(r.id),
    name: String(r.name),
    districtIds: ((r.district_ids as number[] | null) ?? []).map(Number),
    email: String(r.email),
    role: r.role as Role,
    districtId: r.district_id === null ? null : num(r.district_id),
    blockId: r.block_id === null ? null : num(r.block_id),
    panchayatId: r.panchayat_id === null ? null : num(r.panchayat_id),
    districtName: (r.district_name as string | null) ?? null,
    blockName: (r.block_name as string | null) ?? null,
    panchayatName: (r.panchayat_name as string | null) ?? null,
    designation: (r.designation as string | null) ?? null,
    isActive: Boolean(r.is_active),
    lastLoginAt: (r.last_login_at as string | null) ?? null,
    createdAt: String(r.created_at),
  }));

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="User management"
        description="Create and manage government accounts, assign roles and jurisdictions, reset passwords and deactivate accounts. Role permissions are enforced on the server for every request."
      />
      <UserManager
        users={users}
        hierarchy={{
          districts: districts.map((d) => ({ id: d.id, name: d.name })),
          blocks: blocks.map((b) => ({ id: b.id, name: b.name, districtId: b.district_id, districtName: b.district_name })),
          panchayats: panchayats.map((p) => ({ id: p.id, name: p.name, blockId: p.block_id, blockName: p.block_name, districtName: p.district_name })),
        }}
        currentUserId={user.id}
      />
      <div className="card mt-5 p-5">
        <h2 className="mb-2 text-sm font-semibold text-ink-900">Role permissions</h2>
        <div className="table-wrap">
          <table className="tbl text-xs">
            <thead>
              <tr>
                <th>Capability</th>
                <th>Super Administrator</th>
                <th>District Officer</th>
                <th>Block Development Officer</th>
                <th>Panchayat Officer</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['View dashboard, villages, map, priorities, reports', true, true, true, true],
                ['Edit village records', true, true, true, false],
                ['Edit and submit assessments', true, true, true, true],
                ['Generate and submit recommendations', true, true, true, true],
                ['Approve / reject / request revision', true, true, true, false],
                ['Create and delete budget scenarios', true, true, true, false],
                ['Configure priority weights', true, true, false, false],
                ['Manage users and AI settings', true, false, false, false],
                ['View audit log', true, true, false, false],
              ].map((row) => (
                <tr key={String(row[0])}>
                  <td className="font-medium">{row[0]}</td>
                  {row.slice(1).map((v, i) => (
                    <td key={i}>{v ? <span className="text-moss-600">Yes</span> : <span className="text-ink-600/50">No</span>}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
