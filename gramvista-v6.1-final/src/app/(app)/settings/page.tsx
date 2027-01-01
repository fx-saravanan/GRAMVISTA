import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/permissions';
import { getAiStatus } from '@/lib/ai/settings';
import { getActiveConfig } from '@/lib/services/recompute';
import { query } from '@/lib/db/client';
import { PageHeader, SectionTitle } from '@/components/ui';
import { AiSettings } from '@/components/AiSettings';
import { Icon } from '@/components/Icon';
import { FACTOR_KEYS, FACTOR_META, ROLE_LABELS, type Role } from '@/lib/constants';
import { formatDateTime, num } from '@/lib/format';
import { dataDir } from '@/lib/db/client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'System settings' };

export default async function SettingsPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const aiStatus = await getAiStatus();
  const active = await getActiveConfig();
  const canAi = can(user.role, 'settings.ai');
  const canAudit = can(user.role, 'audit.view');

  let audit: { id: number; created_at: string; user_name: string | null; user_role: string | null; action: string; summary: string }[] = [];
  if (canAudit) {
    audit = await query<{ id: number; created_at: string; user_name: string | null; user_role: string | null; action: string; summary: string }>(
      `SELECT id, created_at, user_name, user_role, action, summary FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT 40`,
    );
  }

  return (
    <>
      <PageHeader
        eyebrow="System settings"
        title="Settings"
        description="AI provider configuration, active scoring criteria, data provenance and the audit trail. AI keys can only be managed by a Super Administrator and are stored encrypted on the server."
      />

      {/* AI settings */}
      <section id="ai" className="card mb-5 p-5">
        <SectionTitle
          icon="sparkles"
          title="AI planning assistant"
          sub="Provider-independent configuration: OpenAI, OpenAI-compatible endpoints, Google Gemini, Anthropic Claude and Groq"
          action={<span className="badge-ink">{ROLE_LABELS[user.role]}</span>}
        />
        {canAi ? (
          <AiSettings status={aiStatus} />
        ) : (
          <div className="flex items-start gap-2 rounded-xl bg-paper-50 px-3.5 py-3 text-xs leading-relaxed text-ink-600">
            <Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Only a Super Administrator can view or change AI provider settings. Current state:{' '}
              {aiStatus.resolved.provider && aiStatus.resolved.hasKey ? (
                <>
                  <span className="font-medium text-moss-600">AI enabled</span> — {aiStatus.resolved.providerLabel}, model <span className="num">{aiStatus.resolved.model}</span>.
                </>
              ) : (
                <span className="font-medium text-saffron-600">no AI provider active</span>
              )}{' '}
              The assistant shows rules-based database briefings when no provider is active.
            </span>
          </div>
        )}
        <details className="mt-4 rounded-xl border border-paper-200 p-3.5 text-[11.5px] leading-relaxed text-ink-600">
          <summary className="cursor-pointer font-medium text-ink-800">Environment-variable fallback (for deployment without the Settings screen)</summary>
          <div className="mt-2 space-y-1">
            <div><span className="num text-ink-800">AI_PROVIDER</span> = openai | openai_compatible | gemini | anthropic | groq</div>
            <div><span className="num text-ink-800">AI_MODEL</span> = model name (optional)</div>
            <div><span className="num text-ink-800">AI_BASE_URL</span> = base URL for openai / openai_compatible (optional)</div>
            <div><span className="num text-ink-800">OPENAI_API_KEY</span>, <span className="num text-ink-800">OPENAI_COMPATIBLE_API_KEY</span>, <span className="num text-ink-800">GEMINI_API_KEY</span>, <span className="num text-ink-800">ANTHROPIC_API_KEY</span>, <span className="num text-ink-800">GROQ_API_KEY</span></div>
            <div>A key saved in the database always takes precedence over the environment variable for that provider. Environment variables are read on the server only.</div>
          </div>
        </details>
      </section>

      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        {/* Priority */}
        <section className="card p-5">
          <SectionTitle icon="chart" title="Active scoring criteria" sub={`Version ${active.version} · ${active.name}`} action={<Link href="/priority" className="link text-xs">Open priority analysis →</Link>} />
          <div className="grid gap-2 sm:grid-cols-2">
            {FACTOR_KEYS.map((k) => (
              <div key={k} className="rounded-xl bg-paper-50 px-3 py-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-ink-800">{FACTOR_META[k].label}</span>
                  <span className="num font-medium text-ink-900">{active.weights[k]}%</span>
                </div>
                <div className="mt-1 h-1 overflow-hidden rounded-full bg-paper-200">
                  <div className="h-full rounded-full bg-teal-500" style={{ width: `${active.weights[k]}%` }} />
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-ink-600">
            Priority bands: critical ≥ 80, high ≥ 65, moderate ≥ 50, low &lt; 50. Weights are validated to total 100. The engine is deterministic and is never influenced by AI.
          </p>
        </section>

        {/* Data & provenance */}
        <section className="card p-5">
          <SectionTitle icon="info" title="Data engine and provenance" sub="What this deployment runs on" />
          <dl className="space-y-2.5 text-[11.5px] leading-relaxed">
            {[
              ['Database engine', 'Embedded PostgreSQL (PGlite, PostgreSQL compiled to WebAssembly) with on-disk persistence. SQL migrations in db/migrations run automatically at start-up.'],
              ['Data directory', dataDir()],
              ['Geo data', 'WGS84 decimal degrees (lat, lng) on every district, village, habitation and asset. Spatial filters and distance work in portable SQL. An optional PostGIS migration (db/postgis.sql) is provided for full PostgreSQL servers.'],
              ['Dataset', 'GRAMVISTA synthetic demonstration dataset v1 — 1 district, 4 blocks, 8 panchayats, 16 villages, 41 habitations, 12 infrastructure categories. Seeded deterministically.'],
              ['Synthetic flag', 'Every village, habitation and scenario is marked synthetic; all coordinates carry geo_source = synthetic_demo and geo_verified = false.'],
              ['Persistence', 'Data survives restarts in the data directory. Re-run npm run setup only on an empty directory; delete the folder to reseed from scratch.'],
            ].map(([k, v]) => (
              <div key={k} className="grid gap-1 sm:grid-cols-[130px_1fr]">
                <dt className="font-semibold text-ink-800">{k}</dt>
                <dd className={k === 'Data directory' ? 'num break-all text-ink-600' : 'text-ink-600'}>{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      {/* Audit log */}
      {canAudit ? (
        <section className="card overflow-hidden">
          <div className="border-b border-paper-200 px-5 py-3.5">
            <SectionTitle icon="shield" title="Audit log" sub="Last 40 actions: sign-ins, assessment changes, weight changes, decisions, budget scenarios, AI settings and report downloads" />
          </div>
          <div className="table-wrap max-h-[520px] overflow-y-auto">
            <table className="tbl">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th>When</th>
                  <th>Who</th>
                  <th>Action</th>
                  <th>Summary</th>
                </tr>
              </thead>
              <tbody>
                {audit.map((a) => (
                  <tr key={a.id}>
                    <td className="num whitespace-nowrap text-[11px] text-ink-600">{formatDateTime(a.created_at)}</td>
                    <td className="whitespace-nowrap text-[11.5px]">
                      {a.user_name ?? 'System'}
                      <div className="text-[10.5px] text-ink-600">{a.user_role ? ROLE_LABELS[a.user_role as Role] ?? a.user_role : 'system'}</div>
                    </td>
                    <td>
                      <span className="num rounded bg-paper-100 px-1.5 py-0.5 text-[10.5px] text-ink-700">{a.action}</span>
                    </td>
                    <td className="max-w-[620px] text-[11.5px] leading-snug text-ink-600">{a.summary}</td>
                  </tr>
                ))}
                {audit.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-xs text-ink-600">
                      No audit records yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <div className="rounded-xl border border-paper-200 bg-surface px-4 py-3 text-xs text-ink-600">
          Audit log access is limited to Super Administrators and District Officers. {num(audit.length)} records shown.
        </div>
      )}
    </>
  );
}
