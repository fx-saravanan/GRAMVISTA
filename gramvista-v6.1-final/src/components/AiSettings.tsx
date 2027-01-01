'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { PROVIDERS, PROVIDER_IDS, type ProviderId } from '@/lib/ai/providers';
import type { AiStatusView } from '@/lib/ai/settings';
import { formatDateTime } from '@/lib/format';

export function AiSettings({ status }: { status: AiStatusView }) {
  const router = useRouter();
  const initial: ProviderId = status.resolved.provider ?? status.activeProvider ?? 'openai';
  const [selected, setSelected] = useState<ProviderId>(initial);
  const p = status.providers[selected];
  const meta = PROVIDERS[selected];
  const [model, setModel] = useState(p.model);
  const [baseUrl, setBaseUrl] = useState(p.baseUrl);
  const [apiKey, setApiKey] = useState('');
  const [makeActive, setMakeActive] = useState(status.resolved.provider === selected);
  const [clearKey, setClearKey] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  function choose(id: ProviderId) {
    setSelected(id);
    const sp = status.providers[id];
    setModel(sp.model);
    setBaseUrl(sp.baseUrl);
    setApiKey('');
    setClearKey(false);
    setMakeActive(status.resolved.provider === id);
    setMsg(null);
  }

  async function save(deactivate = false) {
    setBusy(deactivate ? 'deactivate' : 'save');
    setMsg(null);
    try {
      const activeProvider = deactivate ? null : makeActive ? selected : status.activeProvider;
      const res = await fetch('/api/settings/ai', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activeProvider,
          provider: selected,
          model: model.trim(),
          baseUrl: baseUrl.trim() || null,
          apiKey: apiKey.trim() || null,
          clearKey,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setMsg({ ok: false, text: data.error ?? 'Could not save AI settings.' });
      else {
        setMsg({ ok: true, text: deactivate ? 'AI deactivated. The assistant will show rules-based database briefings until a provider is activated again.' : `${data.message ?? 'Saved.'} ${apiKey.trim() ? 'Run “Test connection” to verify the key.' : ''}` });
        setApiKey('');
        setClearKey(false);
        router.refresh();
      }
    } catch {
      setMsg({ ok: false, text: 'Network error. Settings were not saved.' });
    } finally {
      setBusy(null);
    }
  }

  async function test() {
    setBusy('test');
    setMsg(null);
    try {
      const res = await fetch('/api/settings/ai/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider: selected }) });
      const data = await res.json().catch(() => ({}));
      setMsg({ ok: Boolean(data.ok), text: data.message ?? data.error ?? 'Test finished.' });
      router.refresh();
    } catch {
      setMsg({ ok: false, text: 'Network error while testing the provider.' });
    } finally {
      setBusy(null);
    }
  }

  const resolved = status.resolved;

  return (
    <div>
      {/* Current resolution */}
      <div className={`mb-4 rounded-xl border px-4 py-3 text-xs leading-relaxed ${resolved.provider && resolved.hasKey ? 'border-moss-100 bg-moss-50 text-moss-600' : 'border-saffron-200 bg-saffron-50 text-saffron-600'}`}>
        <div className="flex items-start gap-2">
          <Icon name={resolved.provider && resolved.hasKey ? 'check' : 'info'} className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            {resolved.provider && resolved.hasKey ? (
              <>
                <span className="font-semibold">AI answers are enabled.</span> Provider <span className="font-semibold">{resolved.providerLabel}</span>, model <span className="num font-semibold">{resolved.model}</span>, key
                source: <span className="font-semibold">{resolved.source === 'database' ? 'encrypted database key' : 'environment variable'}</span>. Base URL: <span className="num">{resolved.baseUrl}</span>.
              </>
            ) : resolved.provider ? (
              <>
                <span className="font-semibold">Provider “{resolved.providerLabel}” is selected but has no API key.</span> The assistant will show rules-based database briefings until a key is saved or
                the provider environment variable is set.
              </>
            ) : (
              <>
                <span className="font-semibold">No AI provider is active.</span> The assistant currently returns deterministic database briefings. Save a key and activate a provider below to enable
                AI-generated answers.
              </>
            )}
          </div>
        </div>
      </div>

      {status.appSecretWeak ? (
        <div className="mb-4 rounded-xl border border-clay-100 bg-clay-50 px-4 py-2.5 text-xs leading-relaxed text-clay-600">
          <span className="font-semibold">APP_SECRET is weak or missing.</span> Saved API keys are encrypted with a key derived from APP_SECRET. Set a long random APP_SECRET in <span className="num">.env.local</span> before saving real keys.
        </div>
      ) : null}

      {/* Provider cards */}
      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {PROVIDER_IDS.map((id) => {
          const sp = status.providers[id];
          const isResolved = resolved.provider === id;
          const hasKey = sp.hasStoredKey || sp.hasEnvKey;
          return (
            <button
              key={id}
              type="button"
              onClick={() => choose(id)}
              className={`rounded-xl border p-3 text-left transition ${selected === id ? 'border-teal-500 bg-teal-50/50 ring-1 ring-teal-500/30' : 'border-paper-200 bg-surface hover:border-paper-300'}`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[12.5px] font-semibold text-ink-900">{sp.label}</span>
                {isResolved ? <span className="badge-moss">active</span> : null}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                <span className={hasKey ? 'badge-teal' : 'badge-ink'}>{sp.hasStoredKey ? 'Key saved' : sp.hasEnvKey ? 'Env key' : 'No key'}</span>
                {sp.lastTestOk === true ? <span className="badge-moss">Tested OK</span> : sp.lastTestOk === false ? <span className="badge-clay">Test failed</span> : null}
              </div>
              <div className="num mt-1.5 truncate text-[10.5px] text-ink-600">{sp.model}</div>
            </button>
          );
        })}
      </div>

      {/* Editor */}
      <div className="rounded-xl border border-paper-200 bg-paper-50/60 p-4">
        <div className="mb-3">
          <div className="text-[13px] font-semibold text-ink-900">{meta.label}</div>
          <p className="text-[11.5px] leading-relaxed text-ink-600">{meta.description}</p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="label" htmlFor="ai-model">Model</label>
            <input id="ai-model" className="input text-xs" list="ai-model-list" value={model} onChange={(e) => setModel(e.target.value)} placeholder={meta.defaultModel} />
            <datalist id="ai-model-list">
              {meta.models.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
            <p className="mt-1 text-[10.5px] text-ink-600">Suggestions: {meta.models.join(', ')}. You can type any model your account can use.</p>
          </div>
          <div>
            <label className="label" htmlFor="ai-base">Base URL</label>
            <input id="ai-base" className="input text-xs" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={meta.defaultBaseUrl} />
            <p className="mt-1 text-[10.5px] text-ink-600">
              {selected === 'openai_compatible' ? 'Example: http://localhost:11434/v1 (Ollama) or your gateway URL.' : `Default: ${meta.defaultBaseUrl}`}
            </p>
          </div>
          <div className="md:col-span-2">
            <label className="label" htmlFor="ai-key">API key {p.hasStoredKey ? <span className="font-normal text-ink-600">— saved: <span className="num">{p.maskedKey}</span> (leave blank to keep it)</span> : p.hasEnvKey ? <span className="font-normal text-ink-600">— environment key detected ({meta.envKey})</span> : null}</label>
            <input id="ai-key" type="password" className="input text-xs" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={meta.keyHint} autoComplete="off" disabled={clearKey} />
            <p className="mt-1 text-[10.5px] text-ink-600">Keys are encrypted with AES-256-GCM before storage and are never sent back to the browser. This field only sends a new key when you type one.</p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
          <label className="flex items-center gap-2 text-xs font-medium text-ink-800">
            <input type="checkbox" checked={makeActive} onChange={(e) => setMakeActive(e.target.checked)} disabled={clearKey} className="h-4 w-4 rounded border-paper-300 text-teal-600" />
            Use this provider for the planning assistant
          </label>
          {p.hasStoredKey ? (
            <label className="flex items-center gap-2 text-xs font-medium text-clay-600">
              <input type="checkbox" checked={clearKey} onChange={(e) => setClearKey(e.target.checked)} className="h-4 w-4 rounded border-paper-300 text-clay-600" />
              Remove the saved key for this provider
            </label>
          ) : null}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" className="btn-primary btn-sm" onClick={() => save(false)} disabled={busy !== null || !model.trim()}>
            <Icon name={busy === 'save' ? 'refresh' : 'check'} className={`h-3.5 w-3.5 ${busy === 'save' ? 'animate-spin' : ''}`} /> {busy === 'save' ? 'Saving…' : 'Save settings'}
          </button>
          <button type="button" className="btn-secondary btn-sm" onClick={test} disabled={busy !== null}>
            <Icon name={busy === 'test' ? 'refresh' : 'bolt'} className={`h-3.5 w-3.5 ${busy === 'test' ? 'animate-spin' : ''}`} /> {busy === 'test' ? 'Testing…' : 'Test connection'}
          </button>
          {resolved.provider ? (
            <button type="button" className="btn-ghost btn-sm" onClick={() => save(true)} disabled={busy !== null}>
              Deactivate AI
            </button>
          ) : null}
          <span className="text-[10.5px] text-ink-600">“Test connection” calls the provider from the server with a one-word prompt and stores the result.</span>
        </div>

        {p.lastTestedAt ? (
          <div className={`mt-3 rounded-lg px-3 py-2 text-[11.5px] leading-relaxed ${p.lastTestOk ? 'bg-moss-50 text-moss-600' : 'bg-clay-50 text-clay-600'}`}>
            <span className="font-semibold">Last test {formatDateTime(p.lastTestedAt)}:</span> {p.lastTestMessage ?? (p.lastTestOk ? 'Success' : 'Failed')}
          </div>
        ) : null}
        {msg ? (
          <div className={`mt-3 rounded-lg px-3 py-2 text-[11.5px] leading-relaxed ${msg.ok ? 'bg-moss-50 text-moss-600' : 'bg-clay-50 text-clay-600'}`} role="status">
            {msg.text}
          </div>
        ) : null}
      </div>
    </div>
  );
}
