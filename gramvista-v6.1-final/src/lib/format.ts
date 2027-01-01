// Formatting helpers (client + server safe)

export function num(v: unknown, fallback = 0): number {
  if (v === null || v === undefined) return fallback;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function formatInt(v: unknown): string {
  return Math.round(num(v)).toLocaleString('en-IN');
}

export function formatInr(v: unknown): string {
  const n = Math.round(num(v));
  const sign = n < 0 ? '-' : '';
  const a = Math.abs(n);
  if (a >= 1_00_00_000) return `${sign}₹${(a / 1_00_00_000).toFixed(2)} Cr`;
  if (a >= 1_00_000) return `${sign}₹${(a / 1_00_000).toFixed(2)} L`;
  return `${sign}₹${a.toLocaleString('en-IN')}`;
}

export function formatInrPdf(v: unknown): string {
  const n = Math.round(num(v));
  const sign = n < 0 ? '-' : '';
  const a = Math.abs(n);
  if (a >= 1_00_00_000) return `${sign}Rs. ${(a / 1_00_00_000).toFixed(2)} crore`;
  if (a >= 1_00_000) return `${sign}Rs. ${(a / 1_00_000).toFixed(2)} lakh`;
  return `${sign}Rs. ${a.toLocaleString('en-IN')}`;
}

export function formatPct(v: unknown, digits = 0): string {
  if (v === null || v === undefined) return '—';
  return `${num(v).toFixed(digits)}%`;
}

export function formatScore(v: unknown): string {
  if (v === null || v === undefined) return '—';
  return num(v).toFixed(1);
}

export function formatDate(v: unknown): string {
  if (!v) return '—';
  const d = v instanceof Date ? v : new Date(String(v));
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(v: unknown): string {
  if (!v) return '—';
  const d = v instanceof Date ? v : new Date(String(v));
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`;
}

export function titleCase(s: string): string {
  return s
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function roundTo(v: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round((v + Number.EPSILON) * f) / f;
}
