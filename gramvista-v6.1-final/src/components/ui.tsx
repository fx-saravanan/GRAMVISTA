import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { FACTOR_KEYS, FACTOR_META, PRIORITY_BANDS, PRIORITY_BAND_LABEL, GAP_TYPE_LABELS, type FactorKey, type PriorityBand } from '@/lib/constants';
import type { FactorBreakdown } from '@/lib/engines/vulnerability';
import { num } from '@/lib/format';

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow: string; title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <div className="eyebrow mb-1.5">{eyebrow}</div>
        <h1 className="h-display text-[26px] leading-tight md:text-[32px]">{title}</h1>
        {description ? <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-600">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function BandBadge({ band, score }: { band: PriorityBand | string | null | undefined; score?: number | string | null }) {
  const b = PRIORITY_BANDS.find((x) => x.key === band);
  const cls = band === 'critical' ? 'badge-clay' : band === 'high' ? 'badge-saffron' : band === 'moderate' ? 'badge-teal' : band === 'low' ? 'badge-moss' : 'badge-ink';
  return (
    <span className={cls}>
      <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: b?.color ?? '#9ca3af' }} />
      {b ? PRIORITY_BAND_LABEL[b.key] : 'Not scored'}
      {score !== undefined && score !== null && score !== '' ? <span className="num ml-0.5 opacity-80">{num(score).toFixed(1)}</span> : null}
    </span>
  );
}

export function GapTypeBadge({ type }: { type: string }) {
  const cls = type === 'missing' ? 'badge-clay' : type === 'damaged' ? 'badge-saffron' : type === 'insufficient' ? 'badge-teal' : type === 'poor_maintenance' ? 'badge-ink' : 'badge-ink';
  return <span className={cls}>{GAP_TYPE_LABELS[type as keyof typeof GAP_TYPE_LABELS] ?? type}</span>;
}

export function StatCard({
  label,
  value,
  sub,
  icon,
  accent = 'teal',
  href,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon?: string;
  accent?: 'teal' | 'saffron' | 'clay' | 'moss' | 'ink';
  href?: string;
}) {
  const accents: Record<string, string> = {
    teal: 'bg-teal-50 text-teal-600',
    saffron: 'bg-saffron-50 text-saffron-600',
    clay: 'bg-clay-50 text-clay-600',
    moss: 'bg-moss-50 text-moss-600',
    ink: 'bg-paper-100 text-ink-700',
  };
  const inner = (
    <div className="card h-full p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="eyebrow">{label}</div>
          <div className="kpi-value mt-1.5">{value}</div>
          {sub ? <div className="mt-0.5 text-[11.5px] leading-snug text-ink-600">{sub}</div> : null}
        </div>
        {icon ? (
          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${accents[accent]}`}>
            <Icon name={icon} className="h-4 w-4" />
          </span>
        ) : null}
      </div>
    </div>
  );
  return href ? (
    <Link href={href} className="block h-full transition hover:-translate-y-0.5">
      {inner}
    </Link>
  ) : (
    inner
  );
}

export function EmptyState({ icon = 'info', title, text, action }: { icon?: string; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-paper-300 bg-paper-50/60 px-6 py-10 text-center">
      <span className="grid h-10 w-10 place-items-center rounded-full bg-paper-100 text-ink-600">
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <div className="text-sm font-semibold text-ink-900">{title}</div>
      {text ? <div className="max-w-md text-xs leading-relaxed text-ink-600">{text}</div> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/** Factor contribution bars for a priority score breakdown. */
export function FactorBars({ factors, weightsVersion }: { factors: FactorBreakdown | null | undefined; weightsVersion?: number | null }) {
  if (!factors) return <div className="text-xs text-ink-600">No factor breakdown available.</div>;
  return (
    <div className="space-y-3">
      {FACTOR_KEYS.map((k: FactorKey) => {
        const f = factors[k];
        if (!f) return null;
        const pctOfMax = f.weight > 0 ? Math.min(100, (f.contribution / f.weight) * 100) : 0;
        return (
          <div key={k}>
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-medium text-ink-800">{FACTOR_META[k].label}</span>
              <span className="num whitespace-nowrap text-ink-600">
                <span className="font-medium text-ink-900">{f.contribution.toFixed(1)}</span> pts
                <span className="ml-1.5 text-[10.5px] text-ink-600/70">
                  ({f.raw.toFixed(1)} × {f.weight}%)
                </span>
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-paper-100">
              <div className="h-full rounded-full bg-gradient-to-r from-teal-500 to-teal-400" style={{ width: `${pctOfMax}%` }} />
            </div>
          </div>
        );
      })}
      {weightsVersion !== undefined && weightsVersion !== null ? (
        <div className="pt-1 text-[10.5px] text-ink-600/80">Criteria weights version {weightsVersion}. Deterministic engine, reproducible results.</div>
      ) : null}
    </div>
  );
}

export function SeverityDots({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" title={`Severity ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={`inline-block h-1.5 w-1.5 rounded-full ${i <= value ? (value >= 4 ? 'bg-clay-500' : 'bg-saffron-400') : 'bg-paper-200'}`} />
      ))}
      <span className="num ml-1 text-[11px] text-ink-600">{value}/5</span>
    </span>
  );
}

export function SectionTitle({ icon, title, sub, action }: { icon?: string; title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div className="flex items-center gap-2">
        {icon ? <Icon name={icon} className="h-4 w-4 text-teal-600" /> : null}
        <div>
          <h2 className="text-sm font-semibold text-ink-900">{title}</h2>
          {sub ? <p className="text-[11.5px] text-ink-600">{sub}</p> : null}
        </div>
      </div>
      {action}
    </div>
  );
}

export function KeyValue({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map((it) => (
        <div key={it.label} className="min-w-0">
          <dt className="eyebrow">{it.label}</dt>
          <dd className="mt-0.5 break-words text-sm text-ink-900">{it.value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
