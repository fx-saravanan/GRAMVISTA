import type { Role } from '@/lib/constants';

// Role-based permission matrix. Every API route and server page checks one of
// these permissions on the server; the UI only hides controls as a convenience.

export const PERMISSIONS = {
  'dashboard.view': ['super_admin', 'district_officer', 'block_officer', 'panchayat_officer'],
  'villages.view': ['super_admin', 'district_officer', 'block_officer', 'panchayat_officer'],
  'villages.edit': ['super_admin', 'district_officer', 'block_officer'],
  'assessments.edit': ['super_admin', 'district_officer', 'block_officer', 'panchayat_officer'],
  'assessments.submit': ['super_admin', 'district_officer', 'block_officer', 'panchayat_officer'],
  'recommendations.generate': ['super_admin', 'district_officer', 'block_officer', 'panchayat_officer'],
  'recommendations.submit': ['super_admin', 'district_officer', 'block_officer', 'panchayat_officer'],
  'approvals.decide': ['super_admin', 'district_officer', 'block_officer'],
  'budget.manage': ['super_admin', 'district_officer', 'block_officer'],
  'priority.configure': ['super_admin', 'district_officer'],
  'reports.view': ['super_admin', 'district_officer', 'block_officer', 'panchayat_officer'],
  'users.manage': ['super_admin'],
  'settings.ai': ['super_admin'],
  'audit.view': ['super_admin', 'district_officer'],
  'data.manage': ['super_admin', 'district_officer'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | string | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as readonly string[]).includes(role);
}

export function permissionsFor(role: Role): Permission[] {
  return (Object.keys(PERMISSIONS) as Permission[]).filter((p) => can(role, p));
}
