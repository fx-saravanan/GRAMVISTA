'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { GeoProvider, useGeo } from '@/components/GeoContext';
import { LocationSelector } from '@/components/LocationSelector';
import { NotificationBell } from '@/components/NotificationBell';
import { SYNTHETIC_DATA_NOTICE } from '@/lib/constants';

export interface NavGroup {
  label: string;
  items: { href: string; label: string; icon: string }[];
}

export interface ShellUser {
  name: string;
  email: string;
  roleLabel: string;
  scopeLabel: string;
  initials: string;
}

function isActive(pathname: string, href: string): boolean {
  if (href === '/dashboard') return pathname === '/dashboard' || pathname === '/';
  return pathname === href || pathname.startsWith(href + '/');
}

/** Quick global search over the villages visible to the signed-in officer. */
function GlobalSearch() {
  const geo = useGeo();
  const router = useRouter();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const matches = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return [];
    return geo.options.villages
      .filter((v) => `${v.name} ${v.code}`.toLowerCase().includes(needle))
      .slice(0, 8);
  }, [q, geo.options.villages]);

  const go = (id: number) => {
    setOpen(false);
    setQ('');
    router.push(`/villages/${id}`);
  };

  return (
    <div ref={wrapRef} className="relative hidden md:block">
      <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-600" />
      <input
        className="input h-9 w-[200px] rounded-full py-1.5 pl-8 pr-3 text-xs lg:w-[260px]"
        placeholder="Search villages or codes…"
        aria-label="Global village search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
          if (e.key === 'Enter' && matches[0]) go(matches[0].id);
        }}
      />
      {open && q.trim() ? (
        <div className="absolute left-0 right-0 z-50 mt-1.5 overflow-hidden rounded-xl border border-paper-300 bg-surface p-1 shadow-lift">
          {matches.length === 0 ? (
            <div className="px-2.5 py-2 text-xs text-ink-600">No village matches “{q}”.</div>
          ) : (
            matches.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => go(v.id)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-800 hover:bg-paper-100"
              >
                <span className="truncate font-medium text-ink-900">{v.name}</span>
                <span className="num shrink-0 text-[10.5px] text-ink-600">{v.code}</span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

function ThemeToggle() {
  const [theme, setTheme] = useState<'midnight' | 'charcoal'>('midnight');
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('gramvista.theme');
      if (saved === 'charcoal' || saved === 'midnight') {
        setTheme(saved);
        document.documentElement.setAttribute('data-theme', saved);
      }
    } catch {
      /* ignore */
    }
  }, []);
  const toggle = () => {
    const next = theme === 'midnight' ? 'charcoal' : 'midnight';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    try {
      window.localStorage.setItem('gramvista.theme', next);
    } catch {
      /* ignore */
    }
  };
  return (
    <button
      type="button"
      onClick={toggle}
      className="grid h-9 w-9 place-items-center rounded-full border border-paper-300 bg-surface text-ink-700 transition hover:text-saffron-300"
      title={theme === 'midnight' ? 'Switch to charcoal theme' : 'Switch to midnight navy theme'}
      aria-label="Toggle colour theme"
    >
      <Icon name={theme === 'midnight' ? 'sparkles' : 'other'} className="h-4 w-4" />
    </button>
  );
}

function TopBar({ onOpenNav }: { onOpenNav: () => void }) {
  return (
    <header className="sticky top-0 z-40 flex h-16 items-center justify-between gap-2 border-b border-paper-200 bg-paper-50/85 px-4 backdrop-blur-md md:px-6">
      <div className="flex min-w-0 items-center gap-2">
        <button
          onClick={onOpenNav}
          className="grid h-9 w-9 place-items-center rounded-lg border border-paper-300 bg-surface text-ink-700 lg:hidden"
          aria-label="Open navigation"
        >
          <Icon name="menu" className="h-4 w-4" />
        </button>
        <LocationSelector />
      </div>
      <div className="flex items-center gap-2">
        <GlobalSearch />
        <NotificationBell />
        <ThemeToggle />
        <Link
          href="/profile"
          className="hidden h-9 w-9 place-items-center rounded-full border border-paper-300 bg-surface text-ink-700 transition hover:text-saffron-300 sm:grid"
          title="My profile & jurisdiction"
          aria-label="My profile & jurisdiction"
        >
          <Icon name="users" className="h-4 w-4" />
        </Link>
      </div>
    </header>
  );
}

function ShellInner({ user, nav, children }: { user: ShellUser; nav: NavGroup[]; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem('gramvista.sidebar.collapsed') === '1') setCollapsed(true);
    } catch {
      /* ignore */
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      const next = !c;
      try {
        window.localStorage.setItem('gramvista.sidebar.collapsed', next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  async function signOut() {
    setSigningOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      // Drop the saved location so the next officer starts at their own default district.
      try {
        window.localStorage.removeItem('gramvista.geo.context.v2');
      } catch {
        // Storage can be blocked; the server still validates the URL district.
      }
      router.push('/login');
      router.refresh();
    }
  }

  const sidebar = (isCollapsed: boolean) => (
    <div className="topo-dark flex h-full flex-col bg-night-900 text-night-100">
      <div className={`flex items-center border-b border-white/[0.06] ${isCollapsed ? 'justify-center px-3 py-5' : 'justify-between px-5 py-5'}`}>
        <Link href="/dashboard" className="flex items-center gap-2.5" onClick={() => setOpen(false)} aria-label="GRAMVISTA dashboard">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-saffron-300 to-saffron-500 text-night-950 shadow-glow">
            <Icon name="village" className="h-5 w-5" strokeWidth={2} />
          </span>
          {!isCollapsed ? (
            <span>
              <span className="block font-display text-[19px] font-bold leading-none tracking-tight text-white">
                GRAM<span className="text-saffron-400">VISTA</span>
              </span>
              <span className="mt-1 block text-[9px] font-medium uppercase tracking-[0.2em] text-night-300">
                Infrastructure Intelligence
              </span>
            </span>
          ) : null}
        </Link>
        {!isCollapsed ? (
          <button
            type="button"
            onClick={toggleCollapsed}
            className="hidden h-7 w-7 place-items-center rounded-lg text-night-300 transition hover:bg-surface/10 hover:text-white lg:grid"
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            «
          </button>
        ) : null}
      </div>

      {isCollapsed ? (
        <button
          type="button"
          onClick={toggleCollapsed}
          className="mx-auto mt-3 hidden h-7 w-7 place-items-center rounded-lg text-night-300 hover:bg-surface/10 hover:text-white lg:grid"
          title="Expand sidebar"
          aria-label="Expand sidebar"
        >
          »
        </button>
      ) : null}

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {nav.map((group) => (
          <div key={group.label}>
            {!isCollapsed ? (
              <div className="mb-1.5 px-3 text-[9px] font-semibold uppercase tracking-[0.22em] text-night-500">{group.label}</div>
            ) : (
              <div className="mx-auto mb-2 h-px w-6 bg-surface/10" />
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = isActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setOpen(false)}
                      title={isCollapsed ? item.label : undefined}
                      className={`group relative flex items-center rounded-xl text-[12.5px] font-medium transition ${
                        isCollapsed ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-3 py-2'
                      } ${
                        active
                          ? 'bg-gradient-to-r from-saffron-400 to-saffron-300 text-night-950 shadow-glow'
                          : 'text-night-200/80 hover:bg-surface/[0.06] hover:text-white'
                      }`}
                    >
                      <Icon name={item.icon} className={`h-[17px] w-[17px] shrink-0 ${active ? 'text-night-950' : 'text-night-300 group-hover:text-saffron-300'}`} />
                      {!isCollapsed ? <span className="truncate">{item.label}</span> : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/[0.06] p-3">
        <div className={`flex items-center gap-2.5 rounded-xl bg-surface/[0.04] p-2.5 ${isCollapsed ? 'flex-col' : ''}`}>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-teal-500/25 text-xs font-semibold text-teal-300 ring-1 ring-teal-400/40">
            {user.initials}
          </span>
          {!isCollapsed ? (
            <div className="min-w-0 flex-1">
              <div className="truncate text-[12.5px] font-semibold text-white">{user.name}</div>
              <div className="truncate text-[10.5px] text-night-300">{user.roleLabel}</div>
              <div className="truncate text-[10px] text-night-500">{user.scopeLabel}</div>
            </div>
          ) : null}
          <button
            onClick={signOut}
            disabled={signingOut}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-night-300 transition hover:bg-clay-500/20 hover:text-clay-300 disabled:opacity-50"
            title="Logout"
            aria-label="Logout"
          >
            <Icon name="logout" className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      <aside className={`fixed inset-y-0 left-0 z-40 hidden lg:block ${collapsed ? 'w-[76px]' : 'w-[272px]'}`}>
        {sidebar(collapsed)}
      </aside>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-night-950/70 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[268px] shadow-lift">{sidebar(false)}</div>
        </div>
      ) : null}

      <div className={collapsed ? 'lg:pl-[76px]' : 'lg:pl-[272px]'}>
        <TopBar onOpenNav={() => setOpen(true)} />
        <main className="mx-auto w-full max-w-[1480px] px-4 py-6 md:px-6 md:py-7">{children}</main>
        <footer className="mx-auto w-full max-w-[1480px] px-4 pb-8 text-[10.5px] leading-relaxed text-ink-600/80 md:px-6">
          GRAMVISTA · Tamil Nadu multi-district intelligence · {SYNTHETIC_DATA_NOTICE}
        </footer>
      </div>
    </div>
  );
}

export function AppShell({ user, nav, children }: { user: ShellUser; nav: NavGroup[]; children: React.ReactNode }) {
  return (
    <GeoProvider>
      <ShellInner user={user} nav={nav}>
        {children}
      </ShellInner>
    </GeoProvider>
  );
}
