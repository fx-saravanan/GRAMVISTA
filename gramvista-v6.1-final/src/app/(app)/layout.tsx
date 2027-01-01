import { redirect } from 'next/navigation';
import { getSessionUser, type SessionUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/permissions';
import { AppShell, type NavGroup } from '@/components/AppShell';
import { ROLE_LABELS, ROLE_SCOPE_LABELS } from '@/lib/constants';

export const dynamic = 'force-dynamic';

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function scopeLabel(user: SessionUser): string {
  if (user.role === 'super_admin') return 'Tamil Nadu · all districts';
  if (user.role === 'district_officer') return `${user.districtName ?? 'District'} · district jurisdiction`;
  if (user.role === 'block_officer') return `${user.blockName ?? 'Block'} Block · ${user.districtName ?? ''}`.trim();
  return `${user.panchayatName ?? 'Panchayat'} Panchayat · ${user.blockName ?? ''} Block`.trim();
}

function buildNav(user: SessionUser): NavGroup[] {
  const groups: NavGroup[] = [
    {
      label: 'Intelligence',
      items: [
        { href: '/dashboard', label: 'Dashboard', icon: 'grid' },
        { href: '/districts', label: 'District Coverage', icon: 'map' },
        { href: '/directory', label: 'TN Directory (LGD)', icon: 'layers' },
        { href: '/villages', label: 'Village Intelligence', icon: 'village' },
        { href: '/assessments', label: 'Infrastructure Assessment', icon: 'clipboard' },
        { href: '/map', label: 'GIS Intelligence', icon: 'map' },
        { href: '/priority', label: 'Priority Analysis', icon: 'chart' },
        { href: '/risk', label: 'Risk Radar (V6)', icon: 'alert' },
        { href: '/assistant', label: 'AI Planning Assistant', icon: 'sparkles' },
      ],
    },
    {
      label: 'Planning & Delivery',
      items: [
        { href: '/recommendations', label: 'Recommendations', icon: 'target' },
        { href: '/budget', label: 'Budget Intelligence', icon: 'wallet' },
        { href: '/projects', label: 'Development Projects', icon: 'check' },
        { href: '/approvals', label: 'Officer Approvals', icon: 'shield' },
        { href: '/reports', label: 'Reports', icon: 'file' },
      ],
    },
    {
      label: 'Administration',
      items: [
        ...(can(user.role, 'users.manage') ? [{ href: '/users', label: 'User Management', icon: 'users' }] : []),
        { href: '/quality', label: 'Data Quality', icon: 'check' },
        { href: '/data', label: 'Data Management', icon: 'layers' },
        { href: '/settings', label: 'System Settings', icon: 'settings' },
        { href: '/audit', label: 'Audit Logs', icon: 'lock' },
        { href: '/profile', label: 'My Profile', icon: 'users' },
        { href: '/demo', label: 'Demo Mode (V6)', icon: 'sparkles' },
      ],
    },
  ];
  return groups;
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  return (
    <AppShell
      user={{
        name: user.name,
        email: user.email,
        roleLabel: ROLE_LABELS[user.role],
        scopeLabel: scopeLabel(user),
        initials: initials(user.name),
      }}
      nav={buildNav(user)}
    >
      {children}
    </AppShell>
  );
}

export const ROLE_SCOPE = ROLE_SCOPE_LABELS;
