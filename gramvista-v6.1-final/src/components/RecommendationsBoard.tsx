'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BandBadge, GapTypeBadge, EmptyState } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { ACTION_LABELS, availableActions, needsComment, type DecisionAction } from '@/lib/approval-rules';
import { DECISION_LABELS, GAP_TYPE_LABELS, PROPOSAL_STATUS_LABELS, PRIORITY_BANDS, ROLE_LABELS, type Role } from '@/lib/constants';
import { formatDateTime, formatInr, formatInt, formatScore } from '@/lib/format';
import type { ApprovalRecordRow, ProposalRow } from '@/lib/queries/villages';

const STATUSES = ['proposed', 'submitted', 'under_review', 'approved', 'rejected', 'revision_requested'];

function statusClass(status: string): string {
  switch (status) {
    case 'approved':
      return 'badge-moss';
    case 'rejected':
      return 'badge-clay';
    case 'revision_requested':
      return 'badge-saffron';
    case 'submitted':
    case 'under_review':
      return 'badge-teal';
    default:
      return 'badge-ink';
  }
}

export function RecommendationsBoard({
  proposals,
  approvals,
  focusId,
  villageFilter,
  canGenerate,
  canSubmit,
  canDecide,
  currentUserId,
  role,
}: {
  proposals: ProposalRow[];
  approvals: ApprovalRecordRow[];
  focusId?: number;
  villageFilter?: number;
  canGenerate: boolean;
  canSubmit: boolean;
  canDecide: boolean;
  currentUserId: number;
  role: Role;
}) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [band, setBand] = useState('all');
  const [village, setVillage] = useState<string>(villageFilter ? String(villageFilter) : 'all');
  const [selectedId, setSelectedId] = useState<number | null>(focusId ?? proposals[0]?.id ?? null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  const villages = useMemo(() => {
    const m = new Map<number, string>();
    for (const p of proposals) if (p.villageName) m.set(p.villageId, p.villageName);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [proposals]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return proposals.filter((p) => {
      if (status !== 'all' && p.status !== status) return false;
      if (band !== 'all' && p.priorityBand !== band) return false;
      if (village !== 'all' && String(p.villageId) !== village) return false;
      if (needle && !`${p.code} ${p.title} ${p.villageName ?? ''} ${p.categoryName}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [proposals, q, status, band, village]);

  const selected = proposals.find((p) => p.id === selectedId) ?? rows[0] ?? proposals[0] ?? null;
  const history = selected ? approvals.filter((a) => a.proposalId === selected.id) : [];
  const statusCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of proposals) m[p.status] = (m[p.status] ?? 0) + 1;
    return m;
  }, [proposals]);

  const isGenerator = selected ? selected.generatedBy === currentUserId : false;
  const actions = selected ? availableActions(selected.status, isGenerator, canDecide, canSubmit) : [];

  async function decide(action: DecisionAction) {
    if (!selected) return;
    if (needsComment(action) && comment.trim().length < 5) {
      setMsg({ ok: false, text: `A written comment of at least 5 characters is required to ${ACTION_LABELS[action].toLowerCase()}.` });
      return;
    }
    setBusy(action);
    setMsg(null);
    try {
      const res = await fetch(`/api/proposals/${selected.id}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, comment: comment.trim() || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setMsg({ ok: false, text: data.error ?? 'The decision could not be recorded.' });
      else {
        setMsg({ ok: true, text: data.message ?? 'Decision recorded.' });
        setComment('');
        router.refresh();
      }
    } catch {
      setMsg({ ok: false, text: 'Network error. The decision was not recorded.' });
    } finally {
      setBusy(null);
    }
  }

  async function generateAll() {
    setBusy('generate');
    setMsg(null);
    try {
      const res = await fetch('/api/recommendations/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setMsg({ ok: false, text: data.error ?? 'Generation failed.' });
      else {
        setMsg({ ok: true, text: data.message ?? 'Recommendations generated.' });
        router.refresh();
      }
    } catch {
      setMsg({ ok: false, text: 'Network error. Try again.' });
    } finally {
      setBusy(null);
    }
  }

  if (proposals.length === 0) {
    return (
      <div className="card p-6">
        <EmptyState
          icon="target"
          title="No development recommendations yet"
          text="Recommendations are generated from verified infrastructure gaps in the latest assessments. Once a village has verified gaps, generate its proposals here."
          action={
            canGenerate ? (
              <button type="button" className="btn-accent" onClick={generateAll} disabled={busy === 'generate'}>
                <Icon name="refresh" className={`h-4 w-4 ${busy === 'generate' ? 'animate-spin' : ''}`} /> Generate for all villages
              </button>
            ) : (
              <span className="text-xs text-ink-600">Ask an officer with the right role to generate recommendations.</span>
            )
          }
        />
        {msg ? <div className={`mt-3 text-center text-xs ${msg.ok ? 'text-moss-600' : 'text-clay-600'}`}>{msg.text}</div> : null}
      </div>
    );
  }

  return (
    <>
      {msg ? (
        <div className={`mb-4 rounded-xl border px-4 py-2.5 text-xs ${msg.ok ? 'border-moss-100 bg-moss-50 text-moss-600' : 'border-clay-100 bg-clay-50 text-clay-600'}`} role="status">
          {msg.text}
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[1.05fr_1fr]">
        {/* List */}
        <div className="card overflow-hidden">
          <div className="space-y-2.5 border-b border-paper-200 bg-paper-50/60 p-3.5">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="relative sm:col-span-2">
                <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-600/50" />
                <input className="input pl-8" placeholder="Search code, work, village, category…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search proposals" />
              </div>
              <select className="input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
                <option value="all">All statuses ({proposals.length})</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {PROPOSAL_STATUS_LABELS[s]} ({statusCounts[s] ?? 0})
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <select className="input" value={band} onChange={(e) => setBand(e.target.value)} aria-label="Filter by priority band">
                  <option value="all">All bands</option>
                  {PRIORITY_BANDS.map((b) => (
                    <option key={b.key} value={b.key}>{b.label}</option>
                  ))}
                </select>
                <select className="input" value={village} onChange={(e) => setVillage(e.target.value)} aria-label="Filter by village">
                  <option value="all">All villages</option>
                  {villages.map(([id, name]) => (
                    <option key={id} value={id}>{name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex items-center justify-between text-[11px] text-ink-600">
              <span>
                Showing <span className="num font-medium text-ink-900">{rows.length}</span> of <span className="num">{proposals.length}</span> proposals · sorted by priority score
              </span>
              {canGenerate ? (
                <button type="button" className="btn-secondary btn-sm" onClick={generateAll} disabled={busy === 'generate'}>
                  <Icon name="refresh" className={`h-3.5 w-3.5 ${busy === 'generate' ? 'animate-spin' : ''}`} /> Refresh from gaps
                </button>
              ) : null}
            </div>
          </div>
          <div className="max-h-[760px] divide-y divide-paper-100 overflow-y-auto">
            {rows.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSelectedId(p.id);
                  setComment('');
                  setMsg(null);
                }}
                className={`block w-full px-4 py-3 text-left transition ${selected?.id === p.id ? 'bg-teal-50/60' : 'hover:bg-paper-50'}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="num text-[10.5px] text-ink-600">{p.code}</span>
                      <span className={statusClass(p.status)}>{PROPOSAL_STATUS_LABELS[p.status] ?? p.status}</span>
                    </div>
                    <div className="mt-1 text-[13px] font-medium leading-snug text-ink-900">{p.title}</div>
                    <div className="mt-0.5 text-[11.5px] text-ink-600">
                      {p.villageName} · {p.categoryName}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <BandBadge band={p.priorityBand} score={p.priorityScore} />
                    <div className="num mt-1.5 text-[12px] font-medium text-ink-800">{formatInr(p.estimatedCostInr)}</div>
                    <div className="num text-[10.5px] text-ink-600">{formatInt(p.expectedBeneficiaries)} people</div>
                  </div>
                </div>
              </button>
            ))}
            {rows.length === 0 ? <div className="px-4 py-10 text-center text-xs text-ink-600">No proposals match the current filters.</div> : null}
          </div>
        </div>

        {/* Detail */}
        {selected ? (
          <div className="card overflow-hidden">
            <div className="border-b border-paper-200 bg-paper-50/60 px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="num text-[11px] text-ink-600">{selected.code}</span>
                <span className={statusClass(selected.status)}>{PROPOSAL_STATUS_LABELS[selected.status] ?? selected.status}</span>
                <BandBadge band={selected.priorityBand} score={selected.priorityScore} />
                <span className="ml-auto flex items-center gap-2 text-[11.5px] text-ink-600">
                  <Link href={`/villages/${selected.villageId}`} className="link">
                    {selected.villageName}
                  </Link>
                  <a href={`/api/reports?type=proposals&format=csv${selected.villageId ? `&villageId=${selected.villageId}` : ''}`} className="link">
                    CSV
                  </a>
                </span>
              </div>
              <h2 className="h-display mt-2 text-[20px] leading-snug">{selected.title}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-ink-600">
                <span>{selected.categoryName}</span>
                {selected.gapType ? <GapTypeBadge type={selected.gapType} /> : null}
                <span>Generated by {selected.generatedByName ?? 'system'} on {formatDateTime(selected.generatedAt)}</span>
              </div>
            </div>

            <div className="space-y-4 p-5">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl bg-paper-50 px-3 py-2.5">
                  <div className="eyebrow">Estimated cost</div>
                  <div className="num mt-0.5 text-base font-medium text-ink-900">{formatInr(selected.estimatedCostInr)}</div>
                  <div className="text-[10px] text-ink-600">Indicative, not sanctioned</div>
                </div>
                <div className="rounded-xl bg-paper-50 px-3 py-2.5">
                  <div className="eyebrow">Beneficiaries</div>
                  <div className="num mt-0.5 text-base font-medium text-ink-900">{formatInt(selected.expectedBeneficiaries)}</div>
                  <div className="text-[10px] text-ink-600">{formatInt(selected.householdsBenefited)} households</div>
                </div>
                <div className="rounded-xl bg-paper-50 px-3 py-2.5">
                  <div className="eyebrow">Priority score</div>
                  <div className="num mt-0.5 text-base font-medium text-ink-900">{formatScore(selected.priorityScore)}</div>
                  <div className="text-[10px] text-ink-600">{PRIORITY_BANDS.find((b) => b.key === selected.priorityBand)?.label} band</div>
                </div>
              </div>

              <div>
                <div className="eyebrow mb-1">Identified problem</div>
                <p className="text-[12.5px] leading-relaxed text-ink-800">{selected.problemStatement}</p>
              </div>
              <div>
                <div className="eyebrow mb-1">Evidence</div>
                <p className="rounded-xl border border-paper-200 bg-paper-50/70 px-3 py-2 text-[12px] leading-relaxed text-ink-700">{selected.evidence}</p>
              </div>
              <div>
                <div className="eyebrow mb-1">Proposed intervention</div>
                <p className="text-[12.5px] leading-relaxed text-ink-800">{selected.intervention}</p>
              </div>
              <div>
                <div className="eyebrow mb-1">Expected impact</div>
                <p className="text-[12.5px] leading-relaxed text-ink-800">{selected.expectedImpact}</p>
              </div>
              <div>
                <div className="eyebrow mb-1">Why this priority (deterministic engine)</div>
                <p className="text-[11.5px] leading-relaxed text-ink-600">{selected.explanation}</p>
              </div>

              {/* Review workflow */}
              <div className="rounded-xl border border-paper-200 p-4">
                <div className="mb-2 flex items-center gap-2">
                  <Icon name="shield" className="h-4 w-4 text-teal-600" />
                  <h3 className="text-[13px] font-semibold text-ink-900">Officer review</h3>
                  <span className="badge-ink ml-auto">{ROLE_LABELS[role]}</span>
                </div>

                {isGenerator && (selected.status === 'submitted' || selected.status === 'under_review') ? (
                  <div className="mb-3 rounded-lg bg-saffron-50 px-3 py-2 text-[11.5px] leading-relaxed text-saffron-600">
                    You generated this proposal. Another authorised officer must review and decide it.
                  </div>
                ) : null}

                {actions.length > 0 ? (
                  <>
                    <label className="label" htmlFor="decision-comment">
                      Officer comment {actions.some((a) => needsComment(a)) ? '(required for reject / request revision)' : '(optional)'}
                    </label>
                    <textarea
                      id="decision-comment"
                      className="input text-xs"
                      rows={2}
                      maxLength={2000}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Record the reason, conditions or follow-up for this decision."
                    />
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {actions.map((a) => (
                        <button
                          key={a}
                          type="button"
                          disabled={busy !== null}
                          onClick={() => decide(a)}
                          className={a === 'approve' ? 'btn-moss btn-sm' : a === 'reject' ? 'btn-danger btn-sm' : a === 'submit' ? 'btn-primary btn-sm' : a === 'request_revision' ? 'btn-accent btn-sm' : 'btn-secondary btn-sm'}
                        >
                          {busy === a ? 'Working…' : ACTION_LABELS[a]}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="text-[11.5px] leading-relaxed text-ink-600">
                    {selected.status === 'approved'
                      ? 'This proposal is approved. The decision is recorded below.'
                      : selected.status === 'rejected'
                        ? 'This proposal is rejected. It stays on record with the officer’s reason.'
                        : selected.status === 'revision_requested'
                          ? 'Revision requested. Use “Refresh from gaps” in the list after the assessment is updated to regenerate this draft.'
                          : selected.status === 'proposed'
                            ? canSubmit
                              ? 'Submit this proposal for review to start the officer decision workflow.'
                              : 'Waiting to be submitted by an officer.'
                            : 'No action is available to your role at this stage.'}
                  </p>
                )}

                {history.length > 0 ? (
                  <div className="mt-4 border-t border-paper-100 pt-3">
                    <div className="eyebrow mb-2">Decision history</div>
                    <ol className="space-y-2.5">
                      {history.map((h) => (
                        <li key={h.id} className="text-[11.5px] leading-relaxed">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                            <span className="font-medium text-ink-900">
                              {DECISION_LABELS[h.decision] ?? h.decision} · {h.officerName} <span className="font-normal text-ink-600">({ROLE_LABELS[h.officerRole as Role] ?? h.officerRole})</span>
                            </span>
                            <span className="num text-[10.5px] text-ink-600">{formatDateTime(h.decidedAt)}</span>
                          </div>
                          {h.comment ? <p className="mt-0.5 italic text-ink-600">“{h.comment}”</p> : null}
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : (
                  <p className="mt-3 text-[11px] text-ink-600/70">No workflow activity recorded yet.</p>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </>
  );
}
