'use client';

import { useEffect, useState } from 'react';
import { formatDateTime } from '@/lib/format';

interface SessionItem {
  id: number;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
  expires_at: string;
  isCurrent: boolean;
}

export function SessionList() {
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch('/api/auth/sessions');
      if (res.ok) {
        const data = await res.json();
        setSessions(Array.isArray(data.sessions) ? data.sessions : []);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function revoke(id: number) {
    const res = await fetch('/api/auth/sessions', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: id }),
    });
    if (res.ok) {
      const data = await res.json();
      setSessions(Array.isArray(data.sessions) ? data.sessions : []);
      setMsg('Session revoked.');
    }
  }

  async function revokeOthers() {
    const res = await fetch('/api/auth/sessions', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ othersOnly: true }),
    });
    if (res.ok) {
      const data = await res.json();
      setSessions(Array.isArray(data.sessions) ? data.sessions : []);
      setMsg(`Revoked ${data.removed ?? 0} other active session(s).`);
    }
  }

  const hasOthers = sessions.some((s) => !s.isCurrent);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-ink-600">{loading ? 'Loading sessions…' : `${sessions.length} active session(s)`}</span>
        {hasOthers ? (
          <button type="button" onClick={revokeOthers} className="btn-secondary btn-sm">
            Sign out all other devices
          </button>
        ) : null}
      </div>
      {msg ? <div className="text-xs text-moss-300">{msg}</div> : null}
      <div className="space-y-2">
        {sessions.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-paper-200 bg-paper-50/50 px-3.5 py-2.5 text-xs">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="num font-medium text-ink-900">{s.ip ?? 'Local / unknown IP'}</span>
                {s.isCurrent ? <span className="badge-moss">This device</span> : null}
              </div>
              <div className="truncate text-[11px] text-ink-600">{s.user_agent ?? 'Unknown browser'}</div>
              <div className="num text-[10.5px] text-ink-600">
                Started {formatDateTime(s.created_at)} · Expires {formatDateTime(s.expires_at)}
              </div>
            </div>
            {!s.isCurrent ? (
              <button type="button" onClick={() => revoke(s.id)} className="btn-ghost btn-sm text-clay-300">
                Revoke
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
