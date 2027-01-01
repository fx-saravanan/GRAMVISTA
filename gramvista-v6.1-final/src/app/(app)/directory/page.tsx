import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { PageHeader } from '@/components/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tamil Nadu directory' };

type Tree = Record<string, Record<string, Record<string, Record<string, string>>>>;
let cache: Tree | null = null;
const load = (): Tree => (cache ??= JSON.parse(gunzipSync(readFileSync(join(process.cwd(), 'data/reference/lgd-tn.json.gz'))).toString()));

export default async function DirectoryPage({ searchParams }: { searchParams: Promise<{ d?: string; b?: string; p?: string }> }) {
  if (!(await getSessionUser())) redirect('/login');
  const tree = load();
  const q = await searchParams;
  const pick = <T,>(o: Record<string, T>, k?: string) => (k && Object.hasOwn(o, k) ? k : '');
  const d = pick(tree, q.d);
  const b = d ? pick(tree[d], q.b) : '';
  const p = b ? pick(tree[d][b], q.p) : '';
  const villages = Object.entries(tree)
    .filter(([n]) => !d || n === d)
    .flatMap(([dn, blocks]) => Object.entries(blocks).filter(([n]) => !b || n === b)
      .flatMap(([bn, ps]) => Object.entries(ps).filter(([n]) => !p || n === p)
        .flatMap(([pn, vs]) => Object.entries(vs).map(([code, name]) => ({ code, name, dn, bn, pn })))));

  const level = (name: string, label: string, options: string[], value: string, keep: Record<string, string>) => (
    <form key={name + value + JSON.stringify(keep)} className="flex items-end gap-2">
      {Object.entries(keep).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <label className="min-w-0 flex-1">
        <span className="label">{label}</span>
        <select name={name} defaultValue={value} className="input">
          <option value="">All</option>
          {[...options].sort().map((o) => <option key={o}>{o}</option>)}
        </select>
      </label>
      <button className="btn-secondary">Show</button>
    </form>
  );

  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Reference data" title="Tamil Nadu directory" description="Blocks, village panchayats and revenue villages for every district." />
      <div className="notice">LGD snapshot of 8 December 2026 from a third-party mirror, not yet verified. Habitations, coordinates and population are awaiting official data. Chennai has no rural records in this snapshot.</div>
      <div className="card grid gap-3 p-4 md:grid-cols-3">
        {level('d', 'District', Object.keys(tree), d, {})}
        {d ? level('b', 'Block', Object.keys(tree[d]), b, { d }) : null}
        {b ? level('p', 'Village panchayat', Object.keys(tree[d][b]), p, { d, b }) : null}
      </div>
      <div className="card table-wrap p-2">
        <table className="tbl">
          <thead><tr><th>Revenue village</th><th>LGD code</th><th>Village panchayat</th><th>Block</th><th>District</th></tr></thead>
          <tbody>
            {villages.slice(0, 200).map((v, i) => (
              <tr key={i}><td>{v.name}</td><td className="num">{v.code}</td><td>{v.pn}</td><td>{v.bn}</td><td>{v.dn}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="p-3 text-xs text-ink-600">
          {villages.length === 0 ? 'No records for this selection.' : `Showing ${Math.min(200, villages.length)} of ${villages.length} rows. Narrow the selection to see the rest.`}
        </p>
      </div>
    </div>
  );
}
