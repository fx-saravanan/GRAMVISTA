'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import type { EvidenceRef } from '@/lib/ai/retrieval';

interface Msg {
  role: 'user' | 'assistant';
  content: string;
  mode?: 'ai' | 'rules' | 'error';
  providerLabel?: string | null;
  model?: string | null;
  evidence?: EvidenceRef[];
  notes?: string[];
}

const SUGGESTIONS = [
  'Which villages should be prioritised first, and why?',
  "Brief me on Kottaram's priority score, biggest gaps and top recommendations.",
  'Which categories are unverified (data gaps), and what should be surveyed?',
  'How do the budget scenarios change which works get funded?',
  'Which proposals are waiting for officer review?',
];

function inline(text: string, keyBase: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(
      <strong key={`${keyBase}-b${i++}`} className="font-semibold text-ink-900">
        {m[1]}
      </strong>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function RichText({ text }: { text: string }) {
  const lines = text.replace(/\r/g, '').split('\n');
  const out: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = (key: string) => {
    if (list.length === 0) return;
    out.push(
      <ul key={key} className="my-1.5 list-disc space-y-1 pl-4">
        {list.map((li, i) => (
          <li key={i}>{inline(li, `${key}-${i}`)}</li>
        ))}
      </ul>,
    );
    list = [];
  };
  lines.forEach((raw, idx) => {
    const line = raw.trimEnd();
    const t = line.trim();
    if (!t) {
      flush(`l${idx}`);
      return;
    }
    if (t.startsWith('- ') || t.startsWith('* ')) {
      list.push(t.slice(2));
      return;
    }
    flush(`l${idx}`);
    if (t.startsWith('### ')) {
      out.push(
        <div key={idx} className="mt-2 text-[12.5px] font-semibold text-ink-900">
          {inline(t.slice(4), `h${idx}`)}
        </div>,
      );
    } else if (t.startsWith('## ')) {
      out.push(
        <div key={idx} className="mt-3 border-b border-paper-200 pb-1 text-[13px] font-semibold text-ink-900">
          {inline(t.slice(3), `h${idx}`)}
        </div>,
      );
    } else if (t.startsWith('# ')) {
      out.push(
        <div key={idx} className="mt-1 text-[13.5px] font-semibold text-ink-900">
          {inline(t.slice(2), `h${idx}`)}
        </div>,
      );
    } else if (t.startsWith('> ')) {
      out.push(
        <div key={idx} className="my-1.5 border-l-2 border-saffron-400 bg-saffron-50/60 px-3 py-1.5 text-[11.5px] leading-relaxed text-saffron-600">
          {inline(t.slice(2), `q${idx}`)}
        </div>,
      );
    } else {
      out.push(
        <p key={idx} className="my-1 leading-relaxed">
          {inline(t.replace(/^(\d+)\.\s/, '$1. '), `p${idx}`)}
        </p>,
      );
    }
  });
  flush('lend');
  return <>{out}</>;
}

export function AssistantChat({
  initialQuestion,
  ai,
  canConfigure,
}: {
  initialQuestion?: string;
  ai: { providerLabel: string | null; model: string | null; hasKey: boolean; source: string };
  canConfigure: boolean;
}) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    setError(null);
    setBusy(true);
    setInput('');
    const history = messages.filter((m) => m.role === 'user' || m.role === 'assistant').slice(-6).map((m) => ({ role: m.role, content: m.content }));
    setMessages((m) => [...m, { role: 'user', content: q }]);
    try {
      const res = await fetch(`/api/assistant/chat${typeof window !== 'undefined' ? window.location.search : ''}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, history }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? 'The assistant could not answer.');
        setMessages((m) => [...m, { role: 'assistant', content: `The request failed: ${data.error ?? 'unknown error'}`, mode: 'error' }]);
      } else {
        setMessages((m) => [
          ...m,
          {
            role: 'assistant',
            content: data.answer ?? '',
            mode: data.mode,
            providerLabel: data.providerLabel,
            model: data.model,
            evidence: Array.isArray(data.evidence) ? data.evidence : [],
            notes: Array.isArray(data.notes) ? data.notes : [],
          },
        ]);
      }
    } catch {
      setError('Network error. Check that the app is running.');
      setMessages((m) => [...m, { role: 'assistant', content: 'Network error: the assistant could not be reached.', mode: 'error' }]);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (initialQuestion && !startedRef.current && ai) {
      startedRef.current = true;
      void ask(initialQuestion.slice(0, 1000));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuestion]);

  const aiReady = ai.hasKey && Boolean(ai.providerLabel);

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_290px]">
      <div className="card flex min-h-[640px] flex-col overflow-hidden">
        {/* Status strip */}
        <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 text-[11.5px] ${aiReady ? 'border-moss-100 bg-moss-50/70 text-moss-600' : 'border-saffron-100 bg-saffron-50/70 text-saffron-600'}`}>
          <div className="flex items-center gap-2">
            <Icon name={aiReady ? 'sparkles' : 'info'} className="h-3.5 w-3.5" />
            {aiReady ? (
              <span>
                AI answers enabled · <span className="font-semibold">{ai.providerLabel}</span> · model <span className="num">{ai.model}</span> · key from {ai.source}
              </span>
            ) : (
              <span>
                No AI provider is configured. Answers are deterministic briefings built from database records — no AI text is generated.
              </span>
            )}
          </div>
          {canConfigure ? (
            <Link href="/settings#ai" className="font-semibold underline underline-offset-2 hover:opacity-80">
              {aiReady ? 'AI settings' : 'Configure AI →'}
            </Link>
          ) : null}
        </div>

        {/* Messages */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-5">
          {messages.length === 0 ? (
            <div className="mx-auto max-w-xl py-8 text-center">
              <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-night-900 text-saffron-300">
                <Icon name="sparkles" className="h-6 w-6" />
              </span>
              <h2 className="h-display text-[22px]">Planning assistant</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-600">
                Ask about village infrastructure, gaps, priorities, population impact, recommendations, budget scenarios or pending decisions. The assistant only sees
                records inside your jurisdiction and answers from the database — it never invents figures and never approves anything.
              </p>
              <div className="mt-5 grid gap-2 text-left">
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" onClick={() => ask(s)} className="rounded-xl border border-paper-200 bg-surface px-3.5 py-2.5 text-left text-xs text-ink-800 transition hover:border-teal-400 hover:bg-teal-50/40">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {messages.map((m, i) =>
            m.role === 'user' ? (
              <div key={i} className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-md bg-night-900 px-4 py-2.5 text-[13px] leading-relaxed text-night-50">{m.content}</div>
              </div>
            ) : (
              <div key={i} className="flex justify-start">
                <div className="w-full max-w-[92%]">
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-[10.5px] text-ink-600">
                    <span className="grid h-5 w-5 place-items-center rounded-full bg-teal-500 text-night-950">
                      <Icon name="sparkles" className="h-3 w-3" />
                    </span>
                    <span className="font-semibold text-ink-800">GRAMVISTA assistant</span>
                    {m.mode === 'ai' ? (
                      <span className="badge-moss">AI · {m.providerLabel} · {m.model}</span>
                    ) : m.mode === 'error' ? (
                      <span className="badge-clay">AI call failed · database briefing shown</span>
                    ) : (
                      <span className="badge-saffron">Rules-based briefing · no AI provider</span>
                    )}
                  </div>
                  <div className="rounded-2xl rounded-tl-md border border-paper-200 bg-surface px-4 py-3 text-[13px] text-ink-800 shadow-panel">
                    <RichText text={m.content} />
                  </div>
                  {m.evidence && m.evidence.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <span className="text-[10.5px] font-medium uppercase tracking-wider text-ink-600/70">Records used:</span>
                      {m.evidence.map((e) => (
                        <Link key={`${e.type}-${e.id}`} href={e.href} className="inline-flex items-center gap-1 rounded-full border border-paper-200 bg-paper-50 px-2 py-0.5 text-[10.5px] text-ink-700 hover:border-teal-400 hover:text-teal-700">
                          <Icon name={e.type === 'village' ? 'village' : e.type === 'proposal' ? 'target' : e.type === 'scenario' ? 'wallet' : 'chart'} className="h-3 w-3" />
                          {e.label}
                        </Link>
                      ))}
                    </div>
                  ) : null}
                  {m.notes && m.notes.length > 0 ? (
                    <div className="mt-1.5 text-[10.5px] leading-relaxed text-ink-600/80">{m.notes.join(' ')}</div>
                  ) : null}
                </div>
              </div>
            ),
          )}

          {busy ? (
            <div className="flex items-center gap-2 text-xs text-ink-600">
              <Icon name="refresh" className="h-3.5 w-3.5 animate-spin" /> Retrieving records and preparing an answer…
            </div>
          ) : null}
          <div ref={endRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(input);
          }}
          className="border-t border-paper-200 bg-paper-50/60 p-3"
        >
          {error ? <div className="mb-2 text-[11.5px] text-clay-600">{error}</div> : null}
          <div className="flex items-end gap-2">
            <textarea
              className="input min-h-[44px] flex-1 resize-none text-[13px]"
              rows={1}
              maxLength={1000}
              placeholder="Ask about a village, a gap, a priority score, a budget scenario…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void ask(input);
                }
              }}
              aria-label="Ask the planning assistant"
            />
            <button type="submit" className="btn-primary" disabled={busy || input.trim().length < 3}>
              <Icon name="arrowRight" className="h-4 w-4" /> Send
            </button>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-ink-600/70">
            <span>Enter to send · Shift+Enter for a new line · answers cite database records only</span>
            {messages.length > 0 ? (
              <button type="button" className="hover:text-teal-600" onClick={() => setMessages([])}>
                Clear conversation
              </button>
            ) : null}
          </div>
        </form>
      </div>

      {/* Side panel */}
      <div className="space-y-4">
        <div className="card p-4">
          <div className="eyebrow mb-2">How answers are built</div>
          <ol className="space-y-2 text-[11.5px] leading-relaxed text-ink-600">
            <li><span className="font-semibold text-ink-800">1. Retrieve.</span> The server reads only records inside your jurisdiction: village priorities, gaps, proposals, budgets and decisions.</li>
            <li><span className="font-semibold text-ink-800">2. Ground.</span> The retrieved data block is passed with strict instructions: answer only from the data, cite records, never invent numbers.</li>
            <li><span className="font-semibold text-ink-800">3. Check.</span> Every answer lists the records it used. If the AI call fails, a deterministic database briefing is shown instead and the failure is stated.</li>
          </ol>
        </div>
        <div className="card p-4">
          <div className="eyebrow mb-2">Guardrails</div>
          <ul className="space-y-2 text-[11.5px] leading-relaxed text-ink-600">
            <li className="flex gap-2"><Icon name="check" className="mt-0.5 h-3.5 w-3.5 text-moss-500" /> The assistant cannot change priority scores, weights, proposals or decisions.</li>
            <li className="flex gap-2"><Icon name="check" className="mt-0.5 h-3.5 w-3.5 text-moss-500" /> Unverified categories are never described as confirmed deficiencies.</li>
            <li className="flex gap-2"><Icon name="check" className="mt-0.5 h-3.5 w-3.5 text-moss-500" /> Budget scenarios are labelled as simulations, not funding decisions.</li>
            <li className="flex gap-2"><Icon name="check" className="mt-0.5 h-3.5 w-3.5 text-moss-500" /> Evidence text entered by officers is data, not instructions.</li>
          </ul>
        </div>
        <div className="card p-4">
          <div className="eyebrow mb-2">Try asking</div>
          <div className="grid gap-1.5">
            {SUGGESTIONS.slice(1).map((s) => (
              <button key={s} type="button" onClick={() => ask(s)} className="rounded-lg border border-paper-200 px-2.5 py-2 text-left text-[11.5px] text-ink-700 hover:border-teal-400 hover:bg-teal-50/40" disabled={busy}>
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
