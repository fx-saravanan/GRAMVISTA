import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { listVillages } from '@/lib/queries/villages';
import { PageHeader, BandBadge, StatCard } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { ASSESSMENT_STATUS_LABELS } from '@/lib/constants';
import { formatDate, formatInt, formatScore } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Infrastructure assessments' };

export default async function AssessmentsPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const villages = await listVillages(user);
  const approved = villages.filter((v) => v.assessmentStatus === 'approved').length;
  const submitted = villages.filter((v) => v.assessmentStatus === 'submitted').length;
  const draft = villages.filter((v) => v.assessmentStatus === 'draft').length;
  const totalDataGaps = villages.reduce((s, v) => s + v.dataGaps, 0);

  return (
    <>
      <PageHeader
        eyebrow="Infrastructure intelligence"
        title="Infrastructure assessments"
        description="Record what the field team observed for each of the 12 infrastructure categories. The gap engine separates verified deficiencies from categories with no verified information, then recalculates priority."
      />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Assessments submitted" value={submitted} sub="Awaiting officer approval" icon="clipboard" accent="teal" />
        <StatCard label="Assessments approved" value={approved} sub="Verified by a reviewing officer" icon="check" accent="moss" />
        <StatCard label="Drafts" value={draft} sub="Still being edited" icon="edit" accent="ink" />
        <StatCard label="Unverified categories" value={totalDataGaps} sub="Data gaps across villages" icon="info" accent="saffron" />
      </div>

      <div className="card overflow-hidden">
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Village</th>
                <th>Block / Panchayat</th>
                <th>Assessment status</th>
                <th className="text-right">Verified gaps</th>
                <th className="text-right">Unverified</th>
                <th>Priority</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {villages.map((v) => (
                <tr key={v.id}>
                  <td>
                    <Link href={`/villages/${v.id}`} className="font-medium text-ink-900 hover:text-teal-600">
                      {v.name}
                    </Link>
                    <div className="num text-[10.5px] text-ink-600">{v.code}</div>
                  </td>
                  <td className="text-[12px]">
                    <div>{v.block}</div>
                    <div className="text-ink-600">{v.panchayat} Panchayat</div>
                  </td>
                  <td>
                    <span className={`badge ${v.assessmentStatus === 'approved' ? 'badge-moss' : v.assessmentStatus === 'draft' ? 'badge-ink' : v.assessmentStatus === 'submitted' ? 'badge-teal' : 'badge-ink'}`}>
                      {v.assessmentStatus ? ASSESSMENT_STATUS_LABELS[v.assessmentStatus] ?? v.assessmentStatus : 'Not assessed'}
                    </span>
                    {v.assessmentRound ? <span className="ml-1.5 text-[10.5px] text-ink-600">Round {v.assessmentRound}</span> : null}
                  </td>
                  <td className="num text-right font-medium">{v.verifiedGaps}</td>
                  <td className="num text-right">{v.dataGaps > 0 ? <span className="text-saffron-600">{v.dataGaps}</span> : <span className="text-ink-600/50">0</span>}</td>
                  <td>
                    <BandBadge band={v.band} score={v.score} />
                  </td>
                  <td className="text-right">
                    <Link href={`/assessments/${v.id}`} className="btn-secondary btn-sm">
                      Open sheet <Icon name="arrowRight" className="h-3 w-3" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="mt-3 text-[11px] text-ink-600">
        Last refreshed {formatDate(new Date())}. Scores shown are the latest computed values ({formatScore(villages[0]?.score)} is the highest in view).
      </p>
    </>
  );
}
