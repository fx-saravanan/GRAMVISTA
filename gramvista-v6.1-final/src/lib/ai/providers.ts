// Provider-independent AI interface.
// Every provider speaks one internal message format and is called from the
// server only. Nothing here runs in the browser.

export type ProviderId = 'openai' | 'openai_compatible' | 'gemini' | 'anthropic' | 'groq';

export const PROVIDER_IDS: ProviderId[] = ['openai', 'openai_compatible', 'gemini', 'anthropic', 'groq'];

export interface ProviderMeta {
  id: ProviderId;
  label: string;
  description: string;
  defaultBaseUrl: string;
  defaultModel: string;
  models: string[];
  envKey: string;
  keyHint: string;
}

export const PROVIDERS: Record<ProviderId, ProviderMeta> = {
  openai: {
    id: 'openai',
    label: 'OpenAI',
    description: 'OpenAI Chat Completions API.',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1'],
    envKey: 'OPENAI_API_KEY',
    keyHint: 'sk-...',
  },
  openai_compatible: {
    id: 'openai_compatible',
    label: 'OpenAI-compatible endpoint',
    description: 'Any server that implements POST {baseUrl}/chat/completions (Ollama, vLLM, OpenRouter, Together, DeepSeek, LM Studio and others).',
    defaultBaseUrl: 'http://localhost:11434/v1',
    defaultModel: 'llama3.1',
    models: ['llama3.1', 'qwen2.5', 'mistral'],
    envKey: 'OPENAI_COMPATIBLE_API_KEY',
    keyHint: 'API key for your endpoint (may be any value for local servers)',
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    description: 'Google Generative Language API (generateContent).',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    defaultModel: 'gemini-2.0-flash',
    models: ['gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-1.5-flash'],
    envKey: 'GEMINI_API_KEY',
    keyHint: 'AIza...',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic Claude',
    description: 'Anthropic Messages API.',
    defaultBaseUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-3-5-haiku-20241022',
    models: ['claude-3-5-haiku-20241022', 'claude-sonnet-4-20250514', 'claude-3-5-sonnet-20241022'],
    envKey: 'ANTHROPIC_API_KEY',
    keyHint: 'sk-ant-...',
  },
  groq: {
    id: 'groq',
    label: 'Groq',
    description: 'Groq OpenAI-compatible inference API.',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
    envKey: 'GROQ_API_KEY',
    keyHint: 'gsk_...',
  },
};

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  provider: ProviderId;
  apiKey: string;
  model: string;
  baseUrl?: string | null;
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
}

export class AiProviderError extends Error {
  status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = 'AiProviderError';
    this.status = status;
  }
}

function trimSlash(s: string): string {
  return s.replace(/\/+$/, '');
}

async function readError(res: Response): Promise<string> {
  let detail = '';
  try {
    const text = await res.text();
    try {
      const j = JSON.parse(text);
      detail = j?.error?.message || j?.message || j?.error || text;
    } catch {
      detail = text;
    }
  } catch {
    detail = '';
  }
  detail = String(detail).replace(/\s+/g, ' ').slice(0, 300);
  return `HTTP ${res.status}${detail ? `: ${detail}` : ''}`;
}

async function doFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(45000) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/timeout|aborted/i.test(msg)) throw new AiProviderError('The provider did not respond within 45 seconds.');
    throw new AiProviderError(`Network error while contacting the provider: ${msg}`);
  }
}

export async function chatCompletion(req: ChatRequest): Promise<{ text: string; model: string }> {
  const meta = PROVIDERS[req.provider];
  if (!meta) throw new AiProviderError('Unknown AI provider.');
  const apiKey = (req.apiKey ?? '').trim();
  const model = (req.model ?? '').trim();
  if (!model) throw new AiProviderError('No model is configured for this provider.');
  if (!apiKey) throw new AiProviderError(`No API key is configured for ${meta.label}.`);
  const baseUrl = trimSlash((req.baseUrl ?? '').trim() || meta.defaultBaseUrl);
  const temperature = req.temperature ?? 0.2;
  const maxTokens = req.maxTokens ?? 1400;

  if (req.provider === 'openai' || req.provider === 'openai_compatible' || req.provider === 'groq') {
    const res = await doFetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages: req.messages, temperature, max_tokens: maxTokens }),
    });
    if (!res.ok) throw new AiProviderError(`${meta.label} request failed (${await readError(res)}).`, res.status);
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || text.trim().length === 0) {
      throw new AiProviderError(`${meta.label} returned an empty response.`);
    }
    return { text: text.trim(), model: data?.model ?? model };
  }

  if (req.provider === 'anthropic') {
    const system = req.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    const messages = req.messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role, content: m.content }));
    const res = await doFetch(`${baseUrl}/v1/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({ model, system, messages, temperature, max_tokens: maxTokens }),
    });
    if (!res.ok) throw new AiProviderError(`${meta.label} request failed (${await readError(res)}).`, res.status);
    const data = await res.json();
    const text = Array.isArray(data?.content)
      ? data.content.filter((c: { type?: string }) => c.type === 'text').map((c: { text?: string }) => c.text ?? '').join('\n')
      : '';
    if (!text.trim()) throw new AiProviderError(`${meta.label} returned an empty response.`);
    return { text: text.trim(), model: data?.model ?? model };
  }

  // Gemini
  const system = req.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const contents = req.messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  const url = `${baseUrl}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await doFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      ...(system ? { system_instruction: { parts: [{ text: system }] } } : {}),
      contents,
      generationConfig: { temperature, maxOutputTokens: maxTokens },
    }),
  });
  if (!res.ok) throw new AiProviderError(`${meta.label} request failed (${await readError(res)}).`, res.status);
  const data = await res.json();
  const text = Array.isArray(data?.candidates?.[0]?.content?.parts)
    ? data.candidates[0].content.parts.map((p: { text?: string }) => p.text ?? '').join('')
    : '';
  if (!text.trim()) throw new AiProviderError(`${meta.label} returned an empty response.`);
  return { text: text.trim(), model: data?.modelVersion ?? model };
}
