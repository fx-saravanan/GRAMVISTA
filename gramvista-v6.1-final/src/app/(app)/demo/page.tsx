import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { query } from '@/lib/db/client';
import { PageHeader, StatCard, SectionTitle } from '@/components/ui';
import { Icon } from '@/components/Icon';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Hackathon Demo Mode' };

const DEMO_STEPS = [
  { step: 1, title: 'Tamil Nadu 38-district overview', href: '/districts', desc: 'Show all 38 districts with Tamil script names, LGD snapshot reference counts, and strict data-provenance badges.' },
  { step: 2, title: 'District Intelligence Profile', href: '/districts/11', desc: 'Open Kanniyakumari District profile showing operational DB vs LGD counts, gap sectors, and active projects.' },
  { step: 3, title: 'Village Intelligence & Evidence', href: '/villages', desc: 'Explore Kottaram and other villages with verified gaps, unverified data gaps, and Google Maps companion links.' },
  { step: 4, title: 'Interactive GIS Intelligence Map', href: '/map', desc: 'Filter village priority markers, gap layers, and assets across Tamil Nadu using verified point coordinates.' },
  { step: 5, title: 'Deterministic Priority Engine', href: '/priority', desc: 'Inspect explainable 6-factor village scores and versioned weights — zero black-box AI scoring.' },
  { step: 6, title: 'V6 Predictive Risk Radar', href: '/risk', desc: 'Review transparent rule-based water, road, drainage, maintenance, and project delay risk indicators.' },
  { step: 7, title: 'AI Planning Copilot', href: '/assistant', desc: 'Ask scoped questions against permitted records with explicit evidence citations and honest rules-based fallback.' },
  { step: 8, title: 'Multi-Strategy Budget Optimizer', href: '/budget', desc: 'Compare 6 deterministic allocation strategies: Balanced, Urgency, Population, Equity, Basic Services, Cost-Efficient.' },
  { step: 9, title: 'Development Projects Tracker', href: '/projects', desc: 'Create, update, and track sanctioned works, expenditure vs approved outlay, and progress timelines.' },
  { step: 10, title: 'Multi-District Governance & Security', href: '/profile', desc: 'Inspect active sessions, revoke devices, review RBAC permissions, and confirm cross-district HTTP 403 isolation.' },
];

export default async function DemoPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const [d, v, g, p, pr] = await Promise.all([
    query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM districts WHERE state_code = 'TN'`),
    query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM villages`),
    query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM infrastructure_gaps WHERE status = 'open' AND is_data_gap = false`),
    query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM development_proposals`),
    query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM development_projects`),
  ]);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="V6 Presenter Console · Guided Walkthrough"
        title="Hackathon demonstration mode"
        description="A structured 10-step live demo launcher backed by real database queries, deterministic engines, and explicit provenance disclosures."
        actions={<Link href="/dashboard" className="btn-primary">Start at dashboard →</Link>}
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatCard label="TN districts" value={String(d[0]?.c ?? 0)} sub="With Tamil names & LGD ref" icon="map" accent="teal" />
        <StatCard label="Demo villages" value={String(v[0]?.c ?? 0)} sub="KKD + TNL synthetic demo" icon="village" accent="saffron" />
        <StatCard label="Verified gaps" value={String(g[0]?.c ?? 0)} sub="Open infrastructure deficits" icon="alert" accent="clay" />
        <StatCard label="Proposals" value={String(p[0]?.c ?? 0)} sub="Costed recommendations" icon="target" accent="teal" />
        <StatCard label="Tracked projects" value={String(pr[0]?.c ?? 0)} sub="Active & completed works" icon="check" accent="moss" />
      </div>

      <div className="card p-5">
        <SectionTitle icon="sparkles" title="10-step judge presentation flow" sub="Click any step to launch that live module directly" />
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {DEMO_STEPS.map((s) => (
            <Link
              key={s.step}
              href={s.href}
              className="group flex items-start gap-3 rounded-2xl border border-paper-200 bg-paper-50/50 p-4 transition hover:border-saffron-400/50 hover:bg-surface"
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-saffron-400/20 font-mono text-xs font-bold text-saffron-300 ring-1 ring-saffron-400/30">
                {String(s.step).padStart(2, '0')}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-ink-900 group-hover:text-saffron-300">{s.title}</span>
                  <Icon name="arrowRight" className="h-3.5 w-3.5 shrink-0 text-ink-600 group-hover:text-saffron-300" />
                </div>
                <p className="mt-1 text-xs leading-relaxed text-ink-600">{s.desc}</p>
              </div>
            </Link>
          ))}
        </div>
      </div>

      <div className="notice">
        <span>
          <span className="font-semibold text-ink-900">Resetting demo data:</span> Stop the server, delete the local <code>.data/gramvista</code> directory, and run{' '}
          <code>npm run setup</code> to restore the clean deterministic dataset (38 TN districts + Tamil names, KKD &amp; TNL demo villages, 6 projects, and starter notifications).
        </span>
      </div>
    </div>
  );
}
