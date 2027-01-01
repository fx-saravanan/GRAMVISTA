'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/Icon';

export function RollbackButton({ importId }: { importId: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function rollback() {
    if (!window.confirm(`Roll back import #${importId}? Villages created by this import that have no assessment will be removed, and updated villages will be restored to their previous values.`)) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch(`/api/data/imports/${importId}/rollback`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) setErr(data?.error ?? `Failed (HTTP ${res.status}).`);
      else {
        setMsg(data.message ?? 'Rolled back.');
        router.refresh();
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button type="button" onClick={rollback} disabled={busy} className="btn-secondary btn-sm" title="Undo this import">
        <Icon name="refresh" className="h-3.5 w-3.5" /> {busy ? 'Rolling back…' : 'Roll back'}
      </button>
      {msg ? <span className="max-w-[220px] text-right text-[10.5px] text-moss-300">{msg}</span> : null}
      {err ? <span className="max-w-[220px] text-right text-[10.5px] text-clay-300">{err}</span> : null}
    </span>
  );
}
