import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getSessionUser } from '@/lib/auth/session';
import { listVillages } from '@/lib/queries/villages';
import { PageHeader } from '@/components/ui';
import { VillageExplorer } from '@/components/VillageExplorer';
import { Icon } from '@/components/Icon';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Village explorer' };

export default async function VillagesPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const villages = await listVillages(user);

  return (
    <>
      <PageHeader
        eyebrow="Village intelligence"
        title="Village explorer"
        description="Every village in your jurisdiction with its assessment status, verified infrastructure gaps, unverified categories and deterministic priority score. Open a village to see evidence, recommendations and decisions."
        actions={
          <>
            <Link href="/map" className="btn-secondary">
              <Icon name="map" className="h-4 w-4" /> View on map
            </Link>
            <a href="/api/reports?type=district&format=xlsx" className="btn-primary">
              <Icon name="download" className="h-4 w-4" /> Export all villages (Excel)
            </a>
          </>
        }
      />
      <VillageExplorer villages={villages} />
    </>
  );
}
