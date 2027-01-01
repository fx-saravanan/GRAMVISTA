'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/Icon';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; devToken?: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setMsg({ ok: false, text: data.error ?? 'Could not process request.' });
      else setMsg({ ok: true, text: data.message, devToken: data.devResetToken });
    } catch {
      setMsg({ ok: false, text: 'Network error. Please try again.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative grid min-h-screen place-items-center bg-paper-50 px-5 py-10">
      <div className="card w-full max-w-md !rounded-[2rem] p-8 shadow-lift">
        <div className="flex items-center gap-2 text-sm font-semibold text-saffron-300">
          <Icon name="village" className="h-5 w-5" /> GRAMVISTA
        </div>
        <h1 className="h-display mt-3 text-3xl">Reset your password</h1>
        <p className="mt-2 text-xs leading-relaxed text-ink-600">
          Enter your official email address. For security, we return the same confirmation regardless of whether an account exists.
        </p>

        <form onSubmit={submit} className="mt-6 space-y-4">
          <div>
            <label className="label" htmlFor="fp-email">Official email</label>
            <input
              id="fp-email"
              type="email"
              className="input !rounded-xl !py-3"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@department.gov.in"
              required
            />
          </div>
          {msg ? (
            <div className={`rounded-xl border px-3.5 py-2.5 text-xs ${msg.ok ? 'border-moss-500/30 bg-moss-50 text-moss-300' : 'border-clay-500/30 bg-clay-50 text-clay-300'}`}>
              <p>{msg.text}</p>
              {msg.devToken ? (
                <div className="mt-2 border-t border-moss-500/20 pt-2">
                  <span className="font-semibold">Local dev token:</span>{' '}
                  <Link href={`/reset-password?token=${encodeURIComponent(msg.devToken)}`} className="link break-all">
                    Open reset page →
                  </Link>
                </div>
              ) : null}
            </div>
          ) : null}
          <button type="submit" className="btn-primary w-full !rounded-xl !py-3" disabled={busy}>
            {busy ? 'Submitting…' : 'Send reset instructions'}
          </button>
        </form>

        <div className="mt-5 text-center text-xs">
          <Link href="/login" className="link">← Back to sign in</Link>
        </div>
      </div>
    </div>
  );
}
