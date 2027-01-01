'use client';

import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Icon } from '@/components/Icon';

function ResetForm() {
  const params = useSearchParams();
  const [token, setToken] = useState(params.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setMsg({ ok: false, text: data.error ?? 'Could not reset password.' });
      else {
        setMsg({ ok: true, text: data.message });
        setPassword('');
      }
    } catch {
      setMsg({ ok: false, text: 'Network error. Please try again.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-4">
      <div>
        <label className="label" htmlFor="rp-token">Reset token</label>
        <input id="rp-token" className="input num !rounded-xl !py-3 text-xs" value={token} onChange={(e) => setToken(e.target.value)} required />
      </div>
      <div>
        <label className="label" htmlFor="rp-pass">New password</label>
        <input
          id="rp-pass"
          type="password"
          className="input !rounded-xl !py-3"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="At least 8 characters with a letter and number"
          minLength={8}
          required
        />
      </div>
      {msg ? (
        <div className={`rounded-xl border px-3.5 py-2.5 text-xs ${msg.ok ? 'border-moss-500/30 bg-moss-50 text-moss-300' : 'border-clay-500/30 bg-clay-50 text-clay-300'}`}>
          {msg.text}
        </div>
      ) : null}
      <button type="submit" className="btn-primary w-full !rounded-xl !py-3" disabled={busy}>
        {busy ? 'Updating password…' : 'Set new password'}
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="relative grid min-h-screen place-items-center bg-paper-50 px-5 py-10">
      <div className="card w-full max-w-md !rounded-[2rem] p-8 shadow-lift">
        <div className="flex items-center gap-2 text-sm font-semibold text-saffron-300">
          <Icon name="village" className="h-5 w-5" /> GRAMVISTA
        </div>
        <h1 className="h-display mt-3 text-3xl">Choose a new password</h1>
        <p className="mt-2 text-xs leading-relaxed text-ink-600">
          Resetting your password immediately revokes all existing signed-in sessions on every device.
        </p>
        <Suspense fallback={<div className="mt-6 text-xs text-ink-600">Loading reset form…</div>}>
          <ResetForm />
        </Suspense>
        <div className="mt-5 text-center text-xs">
          <Link href="/login" className="link">← Back to sign in</Link>
        </div>
      </div>
    </div>
  );
}
