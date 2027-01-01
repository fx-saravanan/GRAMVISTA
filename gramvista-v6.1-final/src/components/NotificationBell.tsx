'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';

interface NotificationItem {
  id: number;
  type: string;
  title: string;
  message: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

const TYPE_COLOR: Record<string, string> = {
  assignment: 'bg-saffron-400',
  proposal: 'bg-teal-400',
  approval: 'bg-moss-400',
  import: 'bg-teal-400',
  project: 'bg-saffron-400',
  security: 'bg-clay-400',
  info: 'bg-ink-500',
};

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const d = Math.floor(hr / 24);
  return `${d}d ago`;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  async function refresh() {
    try {
      const res = await fetch('/api/notifications');
      if (!res.ok) return;
      const data = await res.json();
      setItems(Array.isArray(data.items) ? data.items : []);
      setUnread(Number(data.unreadCount ?? 0));
      setLoaded(true);
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  async function markAllRead() {
    try {
      const res = await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ all: true }),
      });
      if (res.ok) {
        const data = await res.json();
        setItems(Array.isArray(data.items) ? data.items : []);
        setUnread(0);
      }
    } catch {
      /* ignore */
    }
  }

  async function markOne(id: number) {
    try {
      await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [id] }),
      });
      setItems((prev) => prev.map((it) => (it.id === id ? { ...it, is_read: true } : it)));
      setUnread((c) => Math.max(0, c - 1));
    } catch {
      /* ignore */
    }
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) refresh();
        }}
        className="relative grid h-9 w-9 place-items-center rounded-full border border-paper-300 bg-surface text-ink-700 transition hover:text-saffron-300"
        title="Notifications"
        aria-label="Notifications"
      >
        <Icon name="alert" className="h-4 w-4" />
        {unread > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-[16px] place-items-center rounded-full bg-saffron-400 px-1 text-[9.5px] font-bold text-night-950">
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 z-50 mt-2 w-[320px] overflow-hidden rounded-2xl border border-paper-300 bg-surface shadow-lift sm:w-[360px]">
          <div className="flex items-center justify-between border-b border-paper-200 px-4 py-3">
            <div>
              <div className="text-xs font-semibold text-ink-900">Notifications</div>
              <div className="text-[10.5px] text-ink-600">{unread > 0 ? `${unread} unread` : 'All caught up'}</div>
            </div>
            {unread > 0 ? (
              <button type="button" onClick={markAllRead} className="link text-[11px]">
                Mark all read
              </button>
            ) : null}
          </div>
          <div className="max-h-[340px] overflow-y-auto divide-y divide-paper-200/70">
            {!loaded ? (
              <div className="px-4 py-6 text-center text-xs text-ink-600">Loading notifications…</div>
            ) : items.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-ink-600">No notifications yet. Activity updates appear here.</div>
            ) : (
              items.map((n) => {
                const body = (
                  <div
                    className={`flex gap-2.5 px-4 py-3 transition hover:bg-paper-100/70 ${n.is_read ? 'opacity-70' : 'bg-saffron-50/40'}`}
                    onClick={() => {
                      if (!n.is_read) markOne(n.id);
                      if (n.link) setOpen(false);
                    }}
                  >
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.is_read ? 'bg-paper-300' : (TYPE_COLOR[n.type] ?? 'bg-saffron-400')}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-ink-900">{n.title}</span>
                        <span className="num shrink-0 text-[10px] text-ink-600">{timeAgo(n.created_at)}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-ink-700">{n.message}</p>
                    </div>
                  </div>
                );
                return n.link ? (
                  <Link key={n.id} href={n.link} className="block">
                    {body}
                  </Link>
                ) : (
                  <div key={n.id}>{body}</div>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
