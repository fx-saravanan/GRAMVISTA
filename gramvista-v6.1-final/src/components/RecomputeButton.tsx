'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/Icon';

export function RecomputeButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  async function run() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/priority/recompute', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setMsg({ ok: false, text: data.error ?? 'Recalculation failed.' });
      else {
        setMsg({ ok: true, text: data.message ?? 'Recalculated.' });
        router.refresh();
      }
    } catch {
      setMsg({ ok: false, text: 'Network error. Try again.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button type="button" className="btn-secondary" onClick={run} disabled={busy}>
        <Icon name="refresh" className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} /> {busy ? 'Recalculating…' : 'Recalculate all villages'}
      </button>
      {msg ? (
        <span className={`max-w-xs text-[11px] leading-snug ${msg.ok ? 'text-moss-600' : 'text-clay-600'}`} role="status">
          {msg.text}
        </span>
      ) : null}
    </div>
  );
}
