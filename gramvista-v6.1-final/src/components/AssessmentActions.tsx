'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/Icon';

export function AssessmentActions({
  villageId,
  status,
  canSubmit,
  canDecide,
  canEdit,
}: {
  villageId: number;
  status: string | null;
  canSubmit: boolean;
  canDecide: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  async function run(action: 'submit' | 'approve' | 'reopen', label: string) {
    setBusy(action);
    setMsg(null);
    try {
      const res = await fetch(`/api/assessments/${villageId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setMsg({ ok: false, text: data.error ?? `Could not ${label}.` });
      else {
        setMsg({ ok: true, text: data.message ?? 'Done.' });
        router.refresh();
      }
    } catch {
      setMsg({ ok: false, text: 'Network error. Try again.' });
    } finally {
      setBusy(null);
    }
  }

  const buttons: { action: 'submit' | 'approve' | 'reopen'; label: string; icon: string; cls: string }[] = [];
  if (status === 'draft' && canSubmit) buttons.push({ action: 'submit', label: 'Submit for review', icon: 'arrowRight', cls: 'btn-primary' });
  if (status === 'submitted' && canDecide) buttons.push({ action: 'approve', label: 'Approve assessment', icon: 'check', cls: 'btn-moss' });
  if ((status === 'submitted' || status === 'approved') && canEdit) buttons.push({ action: 'reopen', label: 'Reopen as draft', icon: 'edit', cls: 'btn-secondary' });
  if ((status === 'submitted' || status === 'under_review') && canEdit && !canDecide) buttons.push({ action: 'reopen', label: 'Withdraw to draft', icon: 'edit', cls: 'btn-secondary' });

  if (buttons.length === 0 && !msg) return null;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {buttons.map((b) => (
        <button key={b.action} type="button" className={b.cls} disabled={busy !== null} onClick={() => run(b.action, b.label)}>
          <Icon name={busy === b.action ? 'refresh' : b.icon} className={`h-4 w-4 ${busy === b.action ? 'animate-spin' : ''}`} />
          {busy === b.action ? 'Working…' : b.label}
        </button>
      ))}
      {msg ? (
        <span className={`text-xs ${msg.ok ? 'text-moss-600' : 'text-clay-600'}`} role="status">
          {msg.text}
        </span>
      ) : null}
    </div>
  );
}
