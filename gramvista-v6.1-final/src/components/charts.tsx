import { Icon } from '@/components/Icon';
import { PRIORITY_BANDS, PRIORITY_BAND_LABEL } from '@/lib/constants';

export interface HBarItem {
  label: string;
  value: number;
  display?: string;
  color?: string;
  icon?: string;
  href?: string;
  sub?: string;
}

export function HBarList({ items, max, color = '#2DD4BF' }: { items: HBarItem[]; max?: number; color?: string }) {
  const top = max ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="space-y-2.5">
      {items.map((it) => (
        <div key={it.label} className="group">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="flex min-w-0 items-center gap-1.5 font-medium text-ink-800">
              {it.icon ? <Icon name={it.icon} className="h-3.5 w-3.5 text-ink-600" /> : null}
              <span className="truncate">{it.label}</span>
            </span>
            <span className="num shrink-0 text-[11px] text-ink-600">
              {it.display ?? it.value}
              {it.sub ? <span className="ml-1 text-ink-600/60">{it.sub}</span> : null}
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-paper-100">
            <div className="h-full rounded-full transition-all" style={{ width: `${Math.max(2, (it.value / top) * 100)}%`, background: it.color ?? color }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function BandStack({ counts, total }: { counts: { critical: number; high: number; moderate: number; low: number; none?: number }; total: number }) {
  const flow = total - counts.critical - counts.high - counts.moderate - counts.low - (counts.none ?? 0);
  const parts: { key: string; label: string; value: number; color: string }[] = [
    ...PRIORITY_BANDS.map((b) => ({ key: b.key, label: PRIORITY_BAND_LABEL[b.key], value: counts[b.key as 'critical' | 'high' | 'moderate' | 'low'], color: b.color })),
    ...(flow > 0 ? [{ key: 'none', label: 'Not scored', value: flow, color: '#3a3a3a' }] : []),
  ];
  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-paper-100">
        {parts.map((p) =>
          p.value > 0 ? <div key={p.key} style={{ width: `${(p.value / Math.max(1, total)) * 100}%`, background: p.color }} title={`${p.label}: ${p.value}`} /> : null,
        )}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5">
        {parts.map((p) => (
          <div key={p.key} className="flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1.5 text-ink-600">
              <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
              {p.label}
            </span>
            <span className="num font-medium text-ink-900">{p.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ScoreGauge({ score, color = '#2DD4BF', size = 120 }: { score: number; color?: string; size?: number }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const filled = (Math.min(100, Math.max(0, score)) / 100) * c;
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} className="shrink-0">
      <circle cx="60" cy="60" r={r} fill="none" stroke="#262626" strokeWidth="10" />
      <circle
        cx="60"
        cy="60"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={`${filled} ${c - filled}`}
        transform="rotate(-90 60 60)"
      />
      <text x="60" y="58" textAnchor="middle" className="fill-ink-900" style={{ font: '600 26px "IBM Plex Mono", monospace' }}>
        {score.toFixed(1)}
      </text>
      <text x="60" y="76" textAnchor="middle" className="fill-ink-600" style={{ font: '500 9px "Inter Variable", sans-serif', letterSpacing: '0.12em' }}>
        OF 100
      </text>
    </svg>
  );
}
