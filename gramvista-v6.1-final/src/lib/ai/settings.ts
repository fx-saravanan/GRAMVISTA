import { one, query } from '@/lib/db/client';
import { decryptSecret, encryptSecret, maskKey, appSecretWeak } from '@/lib/ai/crypto';
import { PROVIDERS, PROVIDER_IDS, AiProviderError, chatCompletion, type ProviderId } from '@/lib/ai/providers';
import { logAudit } from '@/lib/services/audit';
import type { SessionUser } from '@/lib/auth/session';

// AI configuration is stored server-side in app_settings under key 'ai'.
// API keys are encrypted at rest and never returned to the browser.

interface ProviderStored {
  apiKeyEnc?: string;
  baseUrl?: string;
  model?: string;
  lastTestedAt?: string;
  lastTestOk?: boolean;
  lastTestMessage?: string;
}

interface AiStored {
  activeProvider?: ProviderId | null;
  providers?: Partial<Record<ProviderId, ProviderStored>>;
}

export interface ResolvedAi {
  provider: ProviderId | null;
  providerLabel: string | null;
  model: string | null;
  baseUrl: string | null;
  apiKey: string;
  source: 'database' | 'environment' | 'none';
}

async function readStored(): Promise<AiStored> {
  const row = await one<{ value: AiStored }>(`SELECT value FROM app_settings WHERE key = 'ai'`);
  return row?.value ?? {};
}

function isProviderId(v: unknown): v is ProviderId {
  return typeof v === 'string' && (PROVIDER_IDS as string[]).includes(v);
}

function envKeyFor(provider: ProviderId): string {
  return (process.env[PROVIDERS[provider].envKey] ?? '').trim();
}

export async function resolveAi(): Promise<ResolvedAi> {
  const stored = await readStored();
  let provider: ProviderId | null = isProviderId(stored.activeProvider) ? stored.activeProvider : null;

  if (!provider) {
    const envProvider = (process.env.AI_PROVIDER ?? '').trim();
    if (isProviderId(envProvider)) provider = envProvider;
    else {
      for (const id of PROVIDER_IDS) {
        if (envKeyFor(id)) {
          provider = id;
          break;
        }
      }
    }
  }
  if (!provider) {
    return { provider: null, providerLabel: null, model: null, baseUrl: null, apiKey: '', source: 'none' };
  }

  const meta = PROVIDERS[provider];
  const p = stored.providers?.[provider] ?? {};
  const dbKey = decryptSecret(p.apiKeyEnc);
  const envKey = envKeyFor(provider);
  const apiKey = dbKey || envKey;
  const source: ResolvedAi['source'] = dbKey ? 'database' : envKey ? 'environment' : 'none';
  const model = (p.model ?? '').trim() || (process.env.AI_MODEL ?? '').trim() || meta.defaultModel;
  const baseUrl = (p.baseUrl ?? '').trim() || (provider === 'openai_compatible' || provider === 'openai' ? (process.env.AI_BASE_URL ?? '').trim() : '') || meta.defaultBaseUrl;

  return { provider, providerLabel: meta.label, model, baseUrl, apiKey, source };
}

export interface AiStatusView {
  activeProvider: ProviderId | null;
  resolved: { provider: ProviderId | null; providerLabel: string | null; model: string | null; baseUrl: string | null; hasKey: boolean; source: ResolvedAi['source'] };
  providers: Record<ProviderId, { label: string; model: string; baseUrl: string; hasStoredKey: boolean; maskedKey: string; hasEnvKey: boolean; lastTestedAt: string | null; lastTestOk: boolean | null; lastTestMessage: string | null; defaultModel: string; models: string[] }>;
  appSecretWeak: boolean;
}

export async function getAiStatus(): Promise<AiStatusView> {
  const stored = await readStored();
  const resolved = await resolveAi();
  const providersOut = {} as AiStatusView['providers'];
  for (const id of PROVIDER_IDS) {
    const meta = PROVIDERS[id];
    const p = stored.providers?.[id] ?? {};
    const plain = decryptSecret(p.apiKeyEnc);
    providersOut[id] = {
      label: meta.label,
      model: (p.model ?? '').trim() || meta.defaultModel,
      baseUrl: (p.baseUrl ?? '').trim() || meta.defaultBaseUrl,
      hasStoredKey: plain.length > 0,
      maskedKey: maskKey(plain),
      hasEnvKey: envKeyFor(id).length > 0,
      lastTestedAt: p.lastTestedAt ?? null,
      lastTestOk: p.lastTestOk ?? null,
      lastTestMessage: p.lastTestMessage ?? null,
      defaultModel: meta.defaultModel,
      models: meta.models,
    };
  }
  return {
    activeProvider: isProviderId(stored.activeProvider) ? stored.activeProvider : null,
    resolved: {
      provider: resolved.provider,
      providerLabel: resolved.providerLabel,
      model: resolved.model,
      baseUrl: resolved.baseUrl,
      hasKey: resolved.apiKey.length > 0,
      source: resolved.source,
    },
    providers: providersOut,
    appSecretWeak: appSecretWeak(),
  };
}

export interface SaveAiInput {
  activeProvider: ProviderId | null;
  provider: ProviderId;
  model: string;
  baseUrl?: string | null;
  apiKey?: string | null;
  clearKey?: boolean;
}

export async function saveAiSettings(input: SaveAiInput, actor: SessionUser): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  if (input.activeProvider !== null && !isProviderId(input.activeProvider)) return { ok: false, error: 'Unknown active provider.' };
  if (!isProviderId(input.provider)) return { ok: false, error: 'Unknown provider.' };
  const model = (input.model ?? '').trim();
  if (!model) return { ok: false, error: 'Model name is required.' };
  if (model.length > 120) return { ok: false, error: 'Model name is too long.' };
  const baseUrl = (input.baseUrl ?? '').trim();
  if (baseUrl) {
    let ok = false;
    try {
      const u = new URL(baseUrl);
      ok = u.protocol === 'https:' || u.protocol === 'http:';
      if (input.provider !== 'openai_compatible' && u.protocol !== 'https:') ok = false;
    } catch {
      ok = false;
    }
    if (!ok) return { ok: false, error: 'Base URL must be a valid http(s) URL (https is required for hosted providers).' };
  }
  const rawKey = (input.apiKey ?? '').trim();
  if (rawKey && rawKey.length > 400) return { ok: false, error: 'API key is too long.' };

  const stored = await readStored();
  const providers = { ...(stored.providers ?? {}) };
  const prev = { ...(providers[input.provider] ?? {}) } as ProviderStored;
  const next: ProviderStored = { ...prev, model, baseUrl };
  if (input.clearKey) {
    delete next.apiKeyEnc;
    next.lastTestedAt = undefined;
    next.lastTestOk = undefined;
    next.lastTestMessage = undefined;
  } else if (rawKey) {
    next.apiKeyEnc = encryptSecret(rawKey);
    next.lastTestedAt = undefined;
    next.lastTestOk = undefined;
    next.lastTestMessage = 'Key saved. Run "Test connection" to verify it.';
  }
  providers[input.provider] = next;
  const activeProvider = input.activeProvider === null ? null : input.activeProvider;

  await query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ('ai', $1::jsonb, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [JSON.stringify({ activeProvider, providers }), actor.id],
  );

  await logAudit(
    actor,
    'settings.ai.updated',
    'app_settings',
    'ai',
    `AI settings updated. Active provider: ${activeProvider ?? 'none'}; ${PROVIDERS[input.provider].label} model set to ${model}.`,
    { activeProvider, provider: input.provider, model, baseUrl: baseUrl || null, keyChanged: Boolean(rawKey), keyCleared: Boolean(input.clearKey) },
  );
  return { ok: true, message: 'AI settings saved.' };
}

export async function testProvider(provider: ProviderId, actor: SessionUser): Promise<{ ok: boolean; message: string }> {
  if (!isProviderId(provider)) return { ok: false, message: 'Unknown provider.' };
  const stored = await readStored();
  const p = stored.providers?.[provider] ?? {};
  const meta = PROVIDERS[provider];
  const apiKey = decryptSecret(p.apiKeyEnc) || envKeyFor(provider);
  const model = (p.model ?? '').trim() || (process.env.AI_MODEL ?? '').trim() || meta.defaultModel;
  const baseUrl = (p.baseUrl ?? '').trim() || (provider === 'openai_compatible' || provider === 'openai' ? (process.env.AI_BASE_URL ?? '').trim() : '') || meta.defaultBaseUrl;

  let ok = false;
  let message = '';
  if (!apiKey) {
    message = `No API key saved and ${meta.envKey} is not set.`;
  } else {
    try {
      const res = await chatCompletion({
        provider,
        apiKey,
        model,
        baseUrl,
        messages: [
          { role: 'system', content: 'You are a connectivity test. Reply with exactly: OK' },
          { role: 'user', content: 'Reply with OK.' },
        ],
        maxTokens: 16,
        temperature: 0,
      });
      ok = res.text.length > 0;
      message = ok ? `Connected. ${meta.label} responded using model ${res.model}.` : 'Provider returned an empty response.';
    } catch (e) {
      const msg = e instanceof AiProviderError ? e.message : e instanceof Error ? e.message : String(e);
      message = `Connection failed: ${msg}`;
    }
  }

  const providers = { ...(stored.providers ?? {}) };
  providers[provider] = {
    ...(providers[provider] ?? {}),
    model,
    baseUrl,
    lastTestedAt: new Date().toISOString(),
    lastTestOk: ok,
    lastTestMessage: message.slice(0, 400),
  };
  await query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ('ai', $1::jsonb, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [JSON.stringify({ activeProvider: isProviderId(stored.activeProvider) ? stored.activeProvider : null, providers }), actor.id],
  );
  await logAudit(actor, 'settings.ai.tested', 'app_settings', 'ai', `AI connection test for ${meta.label} (${model}): ${ok ? 'success' : 'failed'}.`, { provider, model, ok, message });
  return { ok, message };
}
