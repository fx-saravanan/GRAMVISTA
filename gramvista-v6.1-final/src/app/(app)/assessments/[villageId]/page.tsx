import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { canAccessVillage } from '@/lib/auth/scope';
import { can } from '@/lib/auth/permissions';
import { getVillageBundle } from '@/lib/queries/villages';
import { PageHeader } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { AssessmentEditor, type EditorItem } from '@/components/AssessmentEditor';
import { AssessmentActions } from '@/components/AssessmentActions';
import { ASSESSMENT_STATUS_LABELS } from '@/lib/constants';
import { formatDate } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function AssessmentSheetPage({ params }: { params: Promise<{ villageId: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const { villageId } = await params;
  const vid = Number(villageId);
  if (!Number.isInteger(vid) || vid <= 0) notFound();
  if (!(await canAccessVillage(user, vid))) notFound();
  const b = await getVillageBundle(vid);
  if (!b) notFound();

  const itemByCat = new Map(b.items.map((it) => [it.categoryId, it]));
  const editorItems: EditorItem[] = b.categories.map((c) => {
    const it = itemByCat.get(c.id);
    return {
      categoryId: c.id,
      categoryCode: c.code,
      categoryName: c.name,
      categoryIcon: c.icon,
      categoryUnit: c.unit,
      baseUrgency: c.baseUrgency,
      availability: it?.availability ?? 'unavailable',
      serviceStatus: it?.serviceStatus ?? 'unknown',
      severity: String(it?.severity ?? 0),
      coveragePct: it?.coveragePct !== null && it?.coveragePct !== undefined ? String(it.coveragePct) : '',
      conditionScore: it?.conditionScore !== null && it?.conditionScore !== undefined ? String(it.conditionScore) : '',
      householdsAffected: it?.householdsAffected !== null && it?.householdsAffected !== undefined ? String(it.householdsAffected) : '',
      populationAffected: it?.populationAffected !== null && it?.populationAffected !== undefined ? String(it.populationAffected) : '',
      evidenceNote: it?.evidenceNote ?? '',
      proposedIntervention: it?.proposedIntervention ?? '',
      estimatedCostInr: it?.estimatedCostInr !== null && it?.estimatedCostInr !== undefined ? String(it.estimatedCostInr) : '',
      costBasis: it?.costBasis ?? '',
    };
  });

  const canEdit = can(user.role, 'assessments.edit');
  const canSubmit = can(user.role, 'assessments.submit');
  const canDecide = can(user.role, 'approvals.decide');

  return (
    <>
      <div className="mb-3 text-xs text-ink-600">
        <Link href="/assessments" className="hover:text-teal-600">
          Assessments
        </Link>
        <span className="mx-1.5">/</span>
        <Link href={`/villages/${vid}`} className="hover:text-teal-600">
          {b.village.name}
        </Link>
        <span className="mx-1.5">/</span>
        <span className="text-ink-800">Infrastructure assessment</span>
      </div>

      <PageHeader
        eyebrow={`Field assessment · Round ${b.assessment?.round ?? 1}`}
        title={`${b.village.name} — infrastructure assessment`}
        description={`${b.village.panchayat} Panchayat, ${b.village.block} Block. Record availability, service status, severity, coverage, asset condition, evidence and indicative cost for each category.`}
        actions={
          <>
            <Link href={`/villages/${vid}`} className="btn-secondary">
              <Icon name="village" className="h-4 w-4" /> Village profile
            </Link>
            <a href={`/api/reports?type=village&format=pdf&villageId=${vid}`} className="btn-primary">
              <Icon name="download" className="h-4 w-4" /> Village report (PDF)
            </a>
          </>
        }
      />

      <div className="card mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-600">
          <span>
            Status:{' '}
            <span className={`badge ${b.assessment?.status === 'approved' ? 'badge-moss' : b.assessment?.status === 'draft' || !b.assessment ? 'badge-ink' : 'badge-teal'}`}>
              {b.assessment ? ASSESSMENT_STATUS_LABELS[b.assessment.status] ?? b.assessment.status : 'Not started'}
            </span>
          </span>
          {b.assessment ? (
            <>
              <span>Assessed by <span className="font-medium text-ink-800">{b.assessment.assessedByName ?? '—'}</span> on {formatDate(b.assessment.assessedAt)}</span>
              {b.assessment.approvedAt ? <span>Approved by <span className="font-medium text-ink-800">{b.assessment.approvedByName ?? '—'}</span> on {formatDate(b.assessment.approvedAt)}</span> : null}
            </>
          ) : (
            <span>No assessment exists yet — saving the sheet creates round 1 as a draft.</span>
          )}
        </div>
      </div>

      <AssessmentActions villageId={vid} status={b.assessment?.status ?? null} canSubmit={canSubmit} canDecide={canDecide} canEdit={canEdit} />

      <AssessmentEditor
        villageId={vid}
        villageName={b.village.name}
        canEdit={canEdit}
        initialItems={editorItems}
        initialSummary={b.assessment?.summary ?? ''}
      />
    </>
  );
}
