'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/Icon';

export function GenerateRecsButton({
  villageId,
  label = 'Generate recommendations',
  className = 'btn-accent',
}: {
  villageId?: number;
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  async function run() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/recommendations/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(villageId ? { villageId } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg({ ok: false, text: data.error ?? 'Could not generate recommendations.' });
      } else {
        setMsg({ ok: true, text: data.message ?? 'Recommendations generated.' });
        router.refresh();
      }
    } catch {
      setMsg({ ok: false, text: 'Network error. Check that the app is running.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button type="button" onClick={run} disabled={busy} className={className}>
        <Icon name="refresh" className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
        {busy ? 'Generating…' : label}
      </button>
      {msg ? (
        <span className={`max-w-xs text-[11px] leading-snug ${msg.ok ? 'text-moss-600' : 'text-clay-600'}`} role="status">
          {msg.text}
        </span>
      ) : null}
    </div>
  );
}
