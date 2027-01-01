'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/Icon';

const DEMO_ACCOUNTS = [
  { role: 'District Officer', name: 'Rakesh Verma', email: 'district@gramvista.demo', note: 'Kanniyakumari + Tirunelveli: full district workflow, switching, reports' },
  { role: 'District Officer (Tirunelveli only)', name: 'Kavitha Rajan', email: 'district2@gramvista.demo', note: 'Jurisdiction locked to Tirunelveli District' },
  { role: 'Block Development Officer', name: 'Meera Patil', email: 'bdo@gramvista.demo', note: 'Agastheeswaram Block: assessments, recommendations, approvals' },
  { role: 'Panchayat Officer', name: 'Suresh Yadav', email: 'panchayat@gramvista.demo', note: 'Kottaram Panchayat: field assessments and proposals' },
  { role: 'Super Administrator', name: 'Ananya Sharma', email: 'superadmin@gramvista.demo', note: 'Users, AI settings, priority weights, audit log' },
];

const DEMO_PASSWORD = 'GramVista@2026';

export function LoginForm({ showDemoAccounts = false }: { showDemoAccounts?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState(showDemoAccounts ? 'district@gramvista.demo' : '');
  const [password, setPassword] = useState(showDemoAccounts ? DEMO_PASSWORD : '');
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, rememberMe }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? 'Sign-in failed. Try again.');
        setBusy(false);
        return;
      }
      router.push('/dashboard');
      router.refresh();
    } catch {
      setError('Could not reach the server. Check that the app is running.');
      setBusy(false);
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-paper-50">
      {/* Gold band behind the upper half */}
      <div aria-hidden className="absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(circle_at_36%_45%,#ffd66b_0%,#d98a0b_16%,#5a3403_40%,#120c03_72%)] lg:h-[58%]" />

      <div className="relative mx-auto grid min-h-screen max-w-6xl content-center gap-10 px-5 py-10 lg:grid-cols-[1fr_440px]">
        <div className="flex flex-col justify-between gap-12 text-white">
          <div>
            <div className="flex items-center gap-2.5 text-xl font-semibold">
              <Icon name="village" className="h-6 w-6 text-saffron-300" /> GRAMVISTA
            </div>
            <h1 className="mt-14 text-4xl font-semibold leading-tight">
              Sign in to<br />
              <span className="font-normal">your village intelligence</span>
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/80">
              Find infrastructure gaps, rank development work and record officer decisions across Tamil Nadu.
            </p>
          </div>

          {showDemoAccounts ? (
            <div>
              <div className="mb-3 text-sm text-ink-800">Demo accounts (non-production mode)</div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {DEMO_ACCOUNTS.map((a) => (
                  <button
                    key={a.email}
                    type="button"
                    title={a.note}
                    aria-pressed={email === a.email}
                    onClick={() => {
                      setEmail(a.email);
                      setPassword(DEMO_PASSWORD);
                      setError(null);
                    }}
                    className={`rounded-2xl border p-3 text-center transition ${email === a.email ? 'border-saffron-400 bg-saffron-50' : 'border-white/10 bg-surface hover:border-saffron-400/50'}`}
                  >
                    <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br from-saffron-300 to-amber-700 text-sm font-semibold text-night-950">
                      {a.name.split(' ').map((w) => w[0]).join('')}
                    </span>
                    <span className="mt-2 block text-[13px] font-medium text-ink-900">{a.name}</span>
                    <span className="block text-[11px] leading-snug text-ink-600">{a.role}</span>
                  </button>
                ))}
              </div>
              <p className="mt-3 text-[11px] text-ink-600">
                Demonstration accounts and synthetic data, not government statistics. Password for all: <span className="num">{DEMO_PASSWORD}</span>
              </p>
            </div>
          ) : (
            <div className="max-w-sm rounded-2xl border border-white/10 bg-surface/60 p-4 text-xs leading-relaxed text-ink-700 backdrop-blur-sm">
              <div className="font-semibold text-ink-900">Authorised government access</div>
              <p className="mt-1">
                Sign in with your assigned official credentials. All sessions, geographical access, and administrative actions are audited.
              </p>
            </div>
          )}
        </div>

        <form onSubmit={submit} className="card self-center !rounded-[2.25rem] p-8 shadow-lift sm:p-10">
          <div className="text-base text-ink-800">
            Welcome to <span className="font-semibold text-saffron-300">GRAMVISTA</span>
          </div>
          <h2 className="h-display mt-1 text-5xl">Sign in</h2>
          <div className="mt-5">
            <label className="mb-2 mt-5 block text-sm text-ink-800" htmlFor="email">
              Enter your official email
            </label>
            <input
              id="email"
              type="email"
              className="input !rounded-xl !py-3.5"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              placeholder="name@department.gov.in"
              required
            />
            <label className="mb-2 mt-5 block text-sm text-ink-800" htmlFor="password">
              Enter your password
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                className="input !rounded-xl !py-3.5 !pr-12"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-600 hover:text-saffron-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-saffron-400"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                <Icon name={showPassword ? 'eye-off' : 'eye'} className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-2 text-xs">
            <label className="flex cursor-pointer items-center gap-2 text-ink-700">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-paper-300 text-saffron-400"
              />
              Remember me (7 days)
            </label>
            <Link href="/forgot-password" className="link">
              Forgot password?
            </Link>
          </div>

          {error ? (
            <div role="alert" className="mt-4 flex items-start gap-2 rounded-lg border border-clay-500/30 bg-clay-50 px-3 py-2 text-xs text-clay-300">
              <Icon name="alert" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}
          <button type="submit" className="btn-primary mt-7 w-full !rounded-xl !py-3.5" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
