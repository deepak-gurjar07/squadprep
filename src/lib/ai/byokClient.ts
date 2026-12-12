import { PROMPT } from '@/lib/recall/prompt';
import {
  parseRecallCardsJson,
  type DraftRecallCard,
  type RecallQuestion,
} from '@/lib/recall-export';

export type ByokProvider = 'gemini' | 'groq' | 'openrouter' | 'custom';

export interface ByokConfig {
  provider: ByokProvider;
  apiKey: string;
  model: string;
  /** Only used when provider === 'custom' (e.g. Ollama http://localhost:11434/v1/chat/completions). */
  customEndpoint?: string;
}

export interface ProviderMeta {
  id: ByokProvider;
  label: string;
  shortLabel: string;
  description: string;
  keyUrl?: string;
  keyUrlLabel?: string;
  keyPlaceholder: string;
  requiresKey: boolean;
  defaultModel: string;
  models: { value: string; label: string }[];
}

export const BYOK_PROVIDERS: Record<ByokProvider, ProviderMeta> = {
  gemini: {
    id: 'gemini',
    label: 'Google Gemini (Free Tier)',
    shortLabel: 'Gemini',
    description: 'Works directly from your browser with a free personal key from Google AI Studio.',
    keyUrl: 'https://aistudio.google.com/app/apikey',
    keyUrlLabel: 'Get a free Gemini key',
    keyPlaceholder: 'AIza...',
    requiresKey: true,
    defaultModel: 'gemini-3.5-flash-lite',
    models: [
      { value: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (Recommended · Free Tier)' },
      { value: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Higher Quality)' },
      { value: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
      { value: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash Lite' },
    ],
  },
  groq: {
    id: 'groq',
    label: 'Groq (Fast Free Tier)',
    shortLabel: 'Groq',
    description: 'Very fast open-weight models with a generous free personal tier.',
    keyUrl: 'https://console.groq.com/keys',
    keyUrlLabel: 'Get a free Groq key',
    keyPlaceholder: 'gsk_...',
    requiresKey: true,
    defaultModel: 'openai/gpt-oss-20b',
    models: [
      { value: 'openai/gpt-oss-20b', label: 'GPT OSS 20B (Recommended · Fast & Smart)' },
      { value: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant (Fastest · High Quota)' },
      { value: 'openai/gpt-oss-120b', label: 'GPT OSS 120B (Strongest Reasoning)' },
      { value: 'qwen/qwen3-32b', label: 'Qwen 3 32B (Great for Maths & Logic)' },
      { value: 'meta-llama/llama-4-scout-17b-16e-instruct', label: 'Llama 4 Scout 17B' },
      { value: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile' },
    ],
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter (Multi-Model)',
    shortLabel: 'OpenRouter',
    description: 'Access Gemini, Llama, Gemma, and free community models from one key.',
    keyUrl: 'https://openrouter.ai/keys',
    keyUrlLabel: 'Get an OpenRouter key',
    keyPlaceholder: 'sk-or-v1-...',
    requiresKey: true,
    defaultModel: 'openrouter/free',
    models: [
      { value: 'openrouter/free', label: 'Auto Free Models Router (Recommended · Always Free)' },
      { value: 'google/gemini-2.5-flash', label: 'Google Gemini 2.5 Flash' },
      { value: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Llama 3.3 70B (Free)' },
      { value: 'google/gemma-3-27b-it:free', label: 'Gemma 3 27B (Free)' },
    ],
  },
  custom: {
    id: 'custom',
    label: 'Custom / Local AI (Ollama, LM Studio)',
    shortLabel: 'Custom / Local',
    description: 'Connect any OpenAI-compatible API endpoint, including 100% offline local Ollama.',
    keyPlaceholder: 'Optional for local Ollama (sk-... for hosted APIs)',
    requiresKey: false,
    defaultModel: 'llama3.2',
    models: [
      { value: 'llama3.2', label: 'llama3.2 (Ollama)' },
      { value: 'qwen2.5:7b', label: 'qwen2.5:7b (Ollama)' },
    ],
  },
};

/**
 * Stored strictly in localStorage (NOT in IndexedDB db.meta) so personal API
 * keys are never accidentally bundled into exported progress backup JSON files.
 */
const STORAGE_KEY = 'squadprep_byok_ai_v1';
export const BYOK_CONFIG_EVENT = 'squadprep:ai-config-updated';

export const DEFAULT_BYOK_CONFIG: ByokConfig = {
  provider: 'gemini',
  apiKey: '',
  model: BYOK_PROVIDERS.gemini.defaultModel,
  customEndpoint: 'http://localhost:11434/v1/chat/completions',
};

function notifyConfigUpdated(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(BYOK_CONFIG_EVENT));
    }
  } catch {
    // ignore
  }
}

export function getByokConfig(): ByokConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BYOK_CONFIG };
    const parsed = JSON.parse(raw) as Partial<ByokConfig>;
    const provider: ByokProvider =
      parsed.provider && parsed.provider in BYOK_PROVIDERS ? parsed.provider : 'gemini';
    const meta = BYOK_PROVIDERS[provider];
    return {
      provider,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.replace(/\s+/g, '') : '',
      model: typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : meta.defaultModel,
      customEndpoint:
        typeof parsed.customEndpoint === 'string' && parsed.customEndpoint.trim()
          ? parsed.customEndpoint.trim()
          : DEFAULT_BYOK_CONFIG.customEndpoint,
    };
  } catch {
    return { ...DEFAULT_BYOK_CONFIG };
  }
}

export function saveByokConfig(config: ByokConfig): ByokConfig {
  const provider: ByokProvider = config.provider in BYOK_PROVIDERS ? config.provider : 'gemini';
  const meta = BYOK_PROVIDERS[provider];
  const normalized: ByokConfig = {
    provider,
    apiKey: (config.apiKey || '').replace(/\s+/g, ''),
    model: (config.model || '').trim() || meta.defaultModel,
    customEndpoint: (config.customEndpoint || '').trim() || DEFAULT_BYOK_CONFIG.customEndpoint,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // storage blocked or full
  }
  notifyConfigUpdated();
  return normalized;
}

export function clearByokConfig(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  notifyConfigUpdated();
}

export function isByokConfigured(config: ByokConfig = getByokConfig()): boolean {
  const meta = BYOK_PROVIDERS[config.provider];
  if (!meta.requiresKey) {
    return Boolean(config.customEndpoint && config.customEndpoint.trim() && config.model.trim());
  }
  return Boolean(config.apiKey && config.apiKey.trim().length >= 8 && config.model.trim());
}

export interface ByokChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatCompletionRequest {
  systemPrompt?: string;
  messages: ByokChatMessage[];
  config?: ByokConfig;
  signal?: AbortSignal;
}

export interface CompletionRequest {
  systemPrompt?: string;
  userPrompt: string;
  jsonMode?: boolean;
  config?: ByokConfig;
  signal?: AbortSignal;
}

export type ByokErrorCode =
  | 'rate_limit'
  | 'proxy_blocked'
  | 'invalid_key'
  | 'referrer_blocked'
  | 'model_unavailable'
  | 'region_blocked'
  | 'network'
  | 'unknown';

export interface ByokErrorLink {
  label: string;
  href: string;
}

export interface ByokErrorDetails {
  code: ByokErrorCode;
  title: string;
  summary: string;
  tips: string[];
  links: ByokErrorLink[];
  rawDetail?: string;
}

export class ByokRequestError extends Error {
  readonly details: ByokErrorDetails;

  constructor(details: ByokErrorDetails) {
    super(details.summary);
    this.name = 'ByokRequestError';
    this.details = details;
  }
}

function extractProviderErrorMessage(bodyText: string): string {
  const trimmed = bodyText.trim();
  if (!trimmed) return '';
  try {
    const parsed = JSON.parse(trimmed) as {
      error?: { message?: string };
      message?: string;
    };
    const msg = parsed?.error?.message || parsed?.message || '';
    if (typeof msg === 'string' && msg.trim()) {
      return msg.trim().slice(0, 260);
    }
  } catch {
    // Non-JSON response body
  }
  const plain = trimmed.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return plain.slice(0, 260);
}

function getProviderDocs(provider: ByokProvider): {
  keysUrl?: string;
  rateLimitUrl?: string;
  modelsUrl?: string;
  keyDocsUrl?: string;
} {
  switch (provider) {
    case 'gemini':
      return {
        keysUrl: 'https://aistudio.google.com/app/apikey',
        rateLimitUrl: 'https://ai.google.dev/gemini-api/docs/rate-limits',
        modelsUrl: 'https://ai.google.dev/gemini-api/docs/models',
        keyDocsUrl: 'https://ai.google.dev/gemini-api/docs/api-key',
      };
    case 'groq':
      return {
        keysUrl: 'https://console.groq.com/keys',
        rateLimitUrl: 'https://console.groq.com/docs/rate-limits',
        modelsUrl: 'https://console.groq.com/docs/models',
        keyDocsUrl: 'https://console.groq.com/docs/quickstart',
      };
    case 'openrouter':
      return {
        keysUrl: 'https://openrouter.ai/keys',
        rateLimitUrl: 'https://openrouter.ai/docs/api-reference/limits',
        modelsUrl: 'https://openrouter.ai/models',
        keyDocsUrl: 'https://openrouter.ai/docs/quickstart',
      };
    case 'custom':
      return {
        keyDocsUrl: 'https://ollama.com/docs',
      };
  }
}

function buildHttpError(
  status: number,
  bodyText: string,
  provider: ByokProvider,
  modelName?: string,
): ByokRequestError {
  const meta = BYOK_PROVIDERS[provider] ?? BYOK_PROVIDERS.gemini;
  const providerLabel = meta.shortLabel;
  const docs = getProviderDocs(provider);
  const lower = bodyText.toLowerCase();
  const detail = extractProviderErrorMessage(bodyText);
  const rawDetail = detail ? `HTTP ${status}: ${detail}` : `HTTP ${status}`;

  if (lower.includes('proxy_generation_disabled')) {
    return new ByokRequestError({
      code: 'proxy_blocked',
      title: 'Gemini is blocked in this preview window',
      summary:
        'This preview window blocks direct connections to Google Gemini. Your API key is fine—it is only a restriction of the preview sandbox.',
      tips: [
        'Use SquadPrep on its regular live website (outside this preview) to chat with your Gemini key.',
        'To test right here in preview, switch to a free Groq or OpenRouter key in Profile → AI Key.',
        'You can still click “Save Key Locally” in Profile → AI Key so your Gemini key is saved for the live site.',
      ],
      links: [
        { label: 'Get a free Groq key (works in preview)', href: 'https://console.groq.com/keys' },
        { label: 'Get an OpenRouter key', href: 'https://openrouter.ai/keys' },
        { label: 'Gemini API key guide', href: 'https://ai.google.dev/gemini-api/docs/api-key' },
      ],
      rawDetail,
    });
  }

  if (status === 429 || lower.includes('rate limit') || lower.includes('quota') || lower.includes('resource_exhausted')) {
    const links: ByokErrorLink[] = [];
    if (provider === 'gemini') {
      links.push({ label: 'Check your Gemini usage', href: 'https://aistudio.google.com/app/usage' });
    }
    if (docs.rateLimitUrl) {
      links.push({ label: `${providerLabel} free-tier limits guide`, href: docs.rateLimitUrl });
    }
    if (provider !== 'groq') {
      links.push({ label: 'Try a free Groq backup key', href: 'https://console.groq.com/keys' });
    }

    return new ByokRequestError({
      code: 'rate_limit',
      title: 'Free AI limit reached for now (429)',
      summary:
        provider === 'gemini'
          ? 'Your free Gemini key hit a short per-minute cooldown, or the selected model has no free quota left right now.'
          : `Your free ${providerLabel} key hit a temporary speed or daily usage limit.`,
      tips: [
        'Wait 30–60 seconds and click Retry—per-minute limits reset automatically.',
        provider === 'gemini'
          ? 'In Profile → AI Key, select “Gemini 3.5 Flash Lite” for the highest free-tier allowance.'
          : 'Try switching to a lighter free model preset in Profile → AI Key.',
        provider === 'gemini'
          ? 'Need to keep studying right away? Add a free Groq key in Profile → AI Key (takes 1 minute, no card needed).'
          : 'If your daily quota is used up, switch to another free provider in Profile → AI Key.',
      ],
      links,
      rawDetail,
    });
  }

  if (lower.includes('api_key_http_referrer_blocked') || lower.includes('requests from referer')) {
    return new ByokRequestError({
      code: 'referrer_blocked',
      title: 'This website is blocked by your key settings',
      summary:
        'Your Google API key has website restrictions enabled, so Google blocked requests coming from this address.',
      tips: [
        'Open your API key settings in Google AI Studio / Google Cloud Console.',
        'Set Website / Application restrictions to “None” (or add this website’s address).',
        'Wait 1–2 minutes for Google to save the change, then click Retry.',
      ],
      links: [
        { label: 'Open Gemini API keys', href: 'https://aistudio.google.com/app/apikey' },
        { label: 'API key settings guide', href: 'https://ai.google.dev/gemini-api/docs/api-key' },
      ],
      rawDetail,
    });
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key')
  ) {
    const links: ByokErrorLink[] = [];
    if (docs.keysUrl) links.push({ label: `Open ${providerLabel} API keys`, href: docs.keysUrl });
    if (docs.keyDocsUrl) links.push({ label: 'How API keys work', href: docs.keyDocsUrl });

    return new ByokRequestError({
      code: 'invalid_key',
      title: `Your ${providerLabel} API key wasn’t accepted`,
      summary: `${providerLabel} could not verify this key. A character may have been missed while copying, or the key was revoked.`,
      tips: [
        'Open Profile → AI Key and paste your full key again without extra spaces.',
        `If it still fails, create a brand-new key in ${providerLabel} and paste it here.`,
      ],
      links,
      rawDetail,
    });
  }

  if (
    status === 404 ||
    lower.includes('not found') ||
    lower.includes('not supported for generatecontent') ||
    lower.includes('does not exist') ||
    lower.includes('do not have access') ||
    lower.includes('decommissioned') ||
    lower.includes('unknown model') ||
    lower.includes('invalid model')
  ) {
    const m = modelName ? ` “${modelName}”` : '';
    const alternate = meta.models.find((item) => item.value !== modelName)?.value || meta.defaultModel;
    const isAlreadyDefault = modelName === meta.defaultModel;
    const links: ByokErrorLink[] = [];
    if (docs.modelsUrl) links.push({ label: `Supported ${providerLabel} models`, href: docs.modelsUrl });

    return new ByokRequestError({
      code: 'model_unavailable',
      title: 'Selected AI model isn’t available',
      summary: `${providerLabel} could not use model${m} on this key. It may be retired, renamed, or disabled for your account.`,
      tips: [
        isAlreadyDefault
          ? `Open Profile → AI Key and switch to another model preset (such as ${alternate}).`
          : `Open Profile → AI Key and pick another model preset (such as ${meta.defaultModel} or ${alternate}).`,
        'Click “Load live models” next to the Model dropdown to fetch the exact working models enabled on your key.',
        'Click “Test & Save”, then come back and click Retry.',
      ],
      links,
      rawDetail,
    });
  }

  if (lower.includes('user location is not supported')) {
    return new ByokRequestError({
      code: 'region_blocked',
      title: `${providerLabel} isn’t available from this location`,
      summary: `Your current network or VPN region isn’t supported by ${providerLabel}.`,
      tips: [
        'Turn off any VPN or proxy and click Retry.',
        'Or switch to a free Groq or OpenRouter key in Profile → AI Key.',
      ],
      links: [
        { label: 'Gemini supported regions', href: 'https://ai.google.dev/gemini-api/docs/available-regions' },
        { label: 'Get a free Groq key', href: 'https://console.groq.com/keys' },
      ],
      rawDetail,
    });
  }

  const fallbackLinks: ByokErrorLink[] = [];
  if (docs.keyDocsUrl) fallbackLinks.push({ label: `${providerLabel} help docs`, href: docs.keyDocsUrl });
  if (docs.keysUrl) fallbackLinks.push({ label: `Open ${providerLabel} dashboard`, href: docs.keysUrl });

  return new ByokRequestError({
    code: 'unknown',
    title: `${providerLabel} couldn’t reply right now (Error ${status})`,
    summary: `Something unexpected happened while contacting ${providerLabel}.`,
    tips: [
      'Wait a few seconds and click Retry.',
      'Open Profile → AI Key to double-check your API key and selected model.',
    ],
    links: fallbackLinks,
    rawDetail,
  });
}

export function getByokErrorDetails(err: unknown, provider: ByokProvider = getByokConfig().provider): ByokErrorDetails {
  if (err instanceof ByokRequestError) {
    return err.details;
  }
  const meta = BYOK_PROVIDERS[provider] ?? BYOK_PROVIDERS.gemini;
  const docs = getProviderDocs(provider);
  const message = err instanceof Error ? err.message : 'Something went wrong while contacting AI.';
  const lower = message.toLowerCase();

  if (lower.includes('network') || lower.includes('cors') || lower.includes('could not reach')) {
    return {
      code: 'network',
      title: `Couldn’t connect to ${meta.shortLabel}`,
      summary: `Your browser couldn’t reach ${meta.shortLabel}. Ask AI requires an active internet connection.`,
      tips:
        provider === 'custom'
          ? [
              'Make sure your local AI server (like Ollama or LM Studio) is running.',
              'Enable browser access (for Ollama, start it with OLLAMA_ORIGINS=*).',
            ]
          : [
              'Check your Wi-Fi or mobile data connection and click Retry.',
              'If your college or office Wi-Fi blocks AI services, try mobile data.',
            ],
      links: docs.keyDocsUrl ? [{ label: `${meta.shortLabel} setup guide`, href: docs.keyDocsUrl }] : [],
      rawDetail: message,
    };
  }

  return {
    code: 'unknown',
    title: 'AI request couldn’t complete',
    summary: message,
    tips: [
      'Click Retry to try asking again.',
      'Check your key and selected model in Profile → AI Key.',
    ],
    links: docs.keyDocsUrl ? [{ label: `${meta.shortLabel} setup guide`, href: docs.keyDocsUrl }] : [],
  };
}

function normalizeGeminiModelName(model: string, fallback: string): string {
  const cleaned = model.trim().replace(/^models\//i, '');
  return cleaned || fallback;
}

function buildGeminiContents(
  messages: ByokChatMessage[],
): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> {
  const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
  for (const m of messages) {
    const text = m.content.trim();
    if (!text) continue;
    const role: 'user' | 'model' = m.role === 'assistant' ? 'model' : 'user';
    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      prev.parts.push({ text });
    } else {
      contents.push({ role, parts: [{ text }] });
    }
  }
  // Gemini requires multi-turn contents to begin with a user turn.
  while (contents.length > 0 && contents[0].role !== 'user') {
    contents.shift();
  }
  return contents;
}

function normalizeCustomEndpoint(endpoint: string): string {
  const trimmed = endpoint.trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/chat/completions')) return trimmed;
  if (trimmed.endsWith('/v1')) return `${trimmed}/chat/completions`;
  return trimmed;
}

/**
 * Reusable local BYOK text/JSON completion call.
 * Designed so future optional AI tools in SquadPrep can share the exact same
 * user-configured provider and key.
 */
export async function callByokCompletion({
  systemPrompt,
  userPrompt,
  jsonMode = false,
  config: overrideConfig,
  signal,
}: CompletionRequest): Promise<string> {
  const config = overrideConfig ?? getByokConfig();
  const meta = BYOK_PROVIDERS[config.provider];

  if (meta.requiresKey && !config.apiKey.trim()) {
    throw new Error(`Add your ${meta.shortLabel} API key first.`);
  }

  try {
    if (config.provider === 'gemini') {
      const cleanModel = normalizeGeminiModelName(config.model, meta.defaultModel);
      const modelName = encodeURIComponent(cleanModel);
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`;

      const payload: Record<string, unknown> = {
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
      };

      if (systemPrompt) {
        payload.systemInstruction = {
          parts: [{ text: systemPrompt }],
        };
      }

      if (jsonMode) {
        payload.generationConfig = {
          responseMimeType: 'application/json',
        };
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': config.apiKey.replace(/\s+/g, ''),
        },
        body: JSON.stringify(payload),
        signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw buildHttpError(res.status, errText, 'gemini', cleanModel);
      }

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text =
        data.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim() || '';

      if (!text) {
        throw new Error('Gemini returned an empty response. Try again with a smaller batch.');
      }
      return text;
    }

    // OpenAI-compatible path: Groq, OpenRouter, or Custom/Local (Ollama/LM Studio)
    const endpoint =
      config.provider === 'groq'
        ? 'https://api.groq.com/openai/v1/chat/completions'
        : config.provider === 'openrouter'
          ? 'https://openrouter.ai/api/v1/chat/completions'
          : normalizeCustomEndpoint(config.customEndpoint || DEFAULT_BYOK_CONFIG.customEndpoint || '');

    if (!endpoint) {
      throw new Error('Enter your custom OpenAI-compatible endpoint URL.');
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (config.apiKey.trim()) {
      headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    }
    if (config.provider === 'openrouter') {
      headers['HTTP-Referer'] = typeof window !== 'undefined' ? window.location.origin : 'https://squadprep.vercel.app';
      headers['X-Title'] = 'SquadPrep Recall Converter';
    }

    const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
    if (systemPrompt) {
      messages.push({ role: 'system', content: systemPrompt });
    }
    messages.push({ role: 'user', content: userPrompt });

    const body: Record<string, unknown> = {
      model: config.model.trim() || meta.defaultModel,
      messages,
      temperature: 0.2,
    };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw buildHttpError(res.status, errText, config.provider, config.model.trim() || meta.defaultModel);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = (data.choices?.[0]?.message?.content || '').trim();
    if (!text) {
      throw new Error(`${meta.shortLabel} returned an empty response. Try again.`);
    }
    return text;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Conversion cancelled.');
    }
    if (err instanceof TypeError && err.message.toLowerCase().includes('fetch')) {
      throw new Error(
        `Could not reach ${meta.shortLabel} from the browser (network or CORS issue). Check your connection or AI Key settings.`,
      );
    }
    throw err instanceof Error ? err : new Error('AI request failed.');
  }
}

/**
 * Multi-turn chat completion using the user's configured BYOK provider.
 * Sends full conversation history with an optional question-context system prompt.
 */
export async function callByokChat({
  systemPrompt,
  messages,
  config: overrideConfig,
  signal,
}: ChatCompletionRequest): Promise<string> {
  const config = overrideConfig ?? getByokConfig();
  const meta = BYOK_PROVIDERS[config.provider];

  if (meta.requiresKey && !config.apiKey.trim()) {
    throw new Error(`Add your ${meta.shortLabel} API key in Profile → AI Key first.`);
  }

  const sanitized = messages.filter((m) => m.content.trim().length > 0);
  if (sanitized.length === 0) {
    throw new Error('Enter a question to ask AI.');
  }

  try {
    if (config.provider === 'gemini') {
      const cleanModel = normalizeGeminiModelName(config.model, meta.defaultModel);
      const modelName = encodeURIComponent(cleanModel);
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`;

      const contents = buildGeminiContents(sanitized);
      if (contents.length === 0) {
        throw new Error('Enter a question to ask AI.');
      }

      const payload: Record<string, unknown> = {
        contents,
      };

      if (systemPrompt) {
        payload.systemInstruction = {
          parts: [{ text: systemPrompt }],
        };
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': config.apiKey.replace(/\s+/g, ''),
        },
        body: JSON.stringify(payload),
        signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw buildHttpError(res.status, errText, 'gemini', cleanModel);
      }

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text =
        data.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim() || '';

      if (!text) {
        throw new Error('Gemini returned an empty reply. Please try asking again.');
      }
      return text;
    }

    // OpenAI-compatible path: Groq, OpenRouter, or Custom/Local (Ollama/LM Studio)
    const endpoint =
      config.provider === 'groq'
        ? 'https://api.groq.com/openai/v1/chat/completions'
        : config.provider === 'openrouter'
          ? 'https://openrouter.ai/api/v1/chat/completions'
          : normalizeCustomEndpoint(config.customEndpoint || DEFAULT_BYOK_CONFIG.customEndpoint || '');

    if (!endpoint) {
      throw new Error('Enter your custom OpenAI-compatible endpoint URL in Profile → AI Key.');
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (config.apiKey.trim()) {
      headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    }
    if (config.provider === 'openrouter') {
      headers['HTTP-Referer'] =
        typeof window !== 'undefined' ? window.location.origin : 'https://squadprep.vercel.app';
      headers['X-Title'] = 'SquadPrep Ask AI';
    }

    const apiMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];
    if (systemPrompt) {
      apiMessages.push({ role: 'system', content: systemPrompt });
    }
    for (const m of sanitized) {
      apiMessages.push({ role: m.role, content: m.content });
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: config.model.trim() || meta.defaultModel,
        messages: apiMessages,
        temperature: 0.4,
      }),
      signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw buildHttpError(res.status, errText, config.provider, config.model.trim() || meta.defaultModel);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = (data.choices?.[0]?.message?.content || '').trim();
    if (!text) {
      throw new Error(`${meta.shortLabel} returned an empty reply. Please try asking again.`);
    }
    return text;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Request stopped.');
    }
    if (err instanceof TypeError && err.message.toLowerCase().includes('fetch')) {
      throw new Error(
        `Could not reach ${meta.shortLabel} from the browser (network or CORS issue). Check your internet connection or AI Key settings.`,
      );
    }
    throw err instanceof Error ? err : new Error('AI request failed.');
  }
}

export interface ByokModelOption {
  value: string;
  label: string;
}

const NON_CHAT_MODEL_RE =
  /(whisper|tts|audio|speech|embed|moderation|guard|safeguard|prompt-guard|playai|orpheus|allam|imagen|veo|lyria|transcribe|live-translate)/i;

/**
 * Fetches live chat-capable models enabled on the user's selected provider/key
 * so students can always pick a guaranteed working model even if presets rotate.
 */
export async function fetchProviderModels(
  config: ByokConfig,
): Promise<{ ok: true; models: ByokModelOption[] } | { ok: false; error: string }> {
  const provider = config.provider;
  const apiKey = (config.apiKey || '').replace(/\s+/g, '');

  try {
    if (provider === 'groq') {
      if (!apiKey) return { ok: false, error: 'Paste your Groq API key first to load your models.' };
      const res = await fetch('https://api.groq.com/openai/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const err = buildHttpError(res.status, errText, 'groq');
        return { ok: false, error: err.details.summary };
      }
      const data = (await res.json()) as {
        data?: Array<{ id?: string; active?: boolean }>;
      };
      const ids = (data.data || [])
        .filter((m) => m.id && m.active !== false && !NON_CHAT_MODEL_RE.test(m.id))
        .map((m) => m.id as string)
        .sort((a, b) => a.localeCompare(b));
      if (ids.length === 0) {
        return { ok: false, error: 'No chat models were returned for this Groq key.' };
      }
      return { ok: true, models: ids.map((id) => ({ value: id, label: id })) };
    }

    if (provider === 'openrouter') {
      const headers: Record<string, string> = {};
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      const res = await fetch('https://openrouter.ai/api/v1/models', { headers });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const err = buildHttpError(res.status, errText, 'openrouter');
        return { ok: false, error: err.details.summary };
      }
      const data = (await res.json()) as {
        data?: Array<{ id?: string; name?: string; pricing?: { prompt?: string; completion?: string } }>;
      };
      const all = (data.data || []).filter((m) => m.id && !NON_CHAT_MODEL_RE.test(m.id));
      const freeModels = all.filter(
        (m) =>
          m.id?.endsWith(':free') ||
          (m.pricing?.prompt === '0' && m.pricing?.completion === '0'),
      );
      const picked = freeModels.slice(0, 35);
      const options: ByokModelOption[] = [
        { value: 'openrouter/free', label: 'openrouter/free (Auto Free Router · Recommended)' },
        ...picked
          .filter((m) => m.id !== 'openrouter/free')
          .map((m) => ({
            value: m.id as string,
            label: `${m.name || m.id} (Free)`,
          })),
      ];
      return { ok: true, models: options };
    }

    if (provider === 'gemini') {
      if (!apiKey) return { ok: false, error: 'Paste your Gemini API key first to load your models.' };
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
        headers: { 'x-goog-api-key': apiKey },
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const err = buildHttpError(res.status, errText, 'gemini');
        return { ok: false, error: err.details.summary };
      }
      const data = (await res.json()) as {
        models?: Array<{ name?: string; displayName?: string; supportedGenerationMethods?: string[] }>;
      };
      const items = (data.models || [])
        .filter(
          (m) =>
            m.name &&
            Array.isArray(m.supportedGenerationMethods) &&
            m.supportedGenerationMethods.includes('generateContent') &&
            !NON_CHAT_MODEL_RE.test(m.name),
        )
        .map((m) => {
          const cleanId = (m.name as string).replace(/^models\//i, '');
          return {
            value: cleanId,
            label: m.displayName ? `${m.displayName} (${cleanId})` : cleanId,
          };
        })
        .slice(0, 30);
      if (items.length === 0) {
        return { ok: false, error: 'No chat models were returned for this Gemini key.' };
      }
      return { ok: true, models: items };
    }

    const base = (config.customEndpoint || DEFAULT_BYOK_CONFIG.customEndpoint || '').trim();
    if (!base) return { ok: false, error: 'Enter your custom endpoint URL first.' };
    const modelsUrl = base.replace(/\/chat\/completions\/?$/i, '/models').replace(/\/v1\/?$/i, '/v1/models');
    const headers: Record<string, string> = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const res = await fetch(modelsUrl, { headers });
    if (!res.ok) {
      return { ok: false, error: `Could not fetch models from ${modelsUrl} (${res.status}).` };
    }
    const data = (await res.json()) as { data?: Array<{ id?: string }> };
    const ids = (data.data || []).map((m) => m.id).filter((id): id is string => Boolean(id));
    if (ids.length === 0) return { ok: false, error: 'No models were returned by your local server.' };
    return { ok: true, models: ids.map((id) => ({ value: id, label: id })) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not load available models right now.',
    };
  }
}

export async function testByokConnection(
  config: ByokConfig,
): Promise<
  | { ok: true; latencyMs: number }
  | { ok: false; error: string; errorDetails: ByokErrorDetails }
> {
  const started = Date.now();
  try {
    await callByokCompletion({
      userPrompt: 'Reply with only the word: OK',
      config,
    });
    return { ok: true, latencyMs: Date.now() - started };
  } catch (err) {
    const errorDetails = getByokErrorDetails(err, config.provider);
    return {
      ok: false,
      error: errorDetails.summary,
      errorDetails,
    };
  }
}

export interface BatchConvertProgress {
  currentBatch: number;
  totalBatches: number;
  processedQuestions: number;
  totalQuestions: number;
  cardsSoFar: number;
}

export interface BatchConvertResult {
  cards: DraftRecallCard[];
  failedBatches: number;
  warnings: string[];
}

/**
 * Converts a list of raw missed questions into Recall flashcards in safe
 * batches (default 15 questions per request) so large mock tests never truncate.
 */
export async function convertMistakesWithByok(
  items: RecallQuestion[],
  opts: {
    batchSize?: number;
    config?: ByokConfig;
    onProgress?: (p: BatchConvertProgress) => void;
    signal?: AbortSignal;
  } = {},
): Promise<BatchConvertResult> {
  const batchSize = opts.batchSize ?? 15;
  const totalBatches = Math.max(1, Math.ceil(items.length / batchSize));
  const collected: DraftRecallCard[] = [];
  const seenQuestions = new Set<string>();
  const warnings: string[] = [];
  let failedBatches = 0;

  for (let b = 0; b < totalBatches; b++) {
    if (opts.signal?.aborted) {
      throw new Error('Conversion cancelled.');
    }

    const slice = items.slice(b * batchSize, (b + 1) * batchSize);
    opts.onProgress?.({
      currentBatch: b + 1,
      totalBatches,
      processedQuestions: b * batchSize,
      totalQuestions: items.length,
      cardsSoFar: collected.length,
    });

    const userPrompt = `${PROMPT.trim()}\n\n${JSON.stringify(slice, null, 2)}`;

    try {
      const raw = await callByokCompletion({
        userPrompt,
        jsonMode: true,
        config: opts.config,
        signal: opts.signal,
      });

      const parsed = parseRecallCardsJson(raw);
      if (parsed.error || parsed.cards.length === 0) {
        failedBatches++;
        warnings.push(`Batch ${b + 1}: ${parsed.error || 'No valid cards returned.'}`);
        continue;
      }

      for (const card of parsed.cards) {
        const key = card.question.trim().toLowerCase();
        if (!seenQuestions.has(key)) {
          seenQuestions.add(key);
          collected.push(card);
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Batch failed.';
      // If user cancelled or key is invalid on the very first batch, abort immediately.
      if (message === 'Conversion cancelled.' || (b === 0 && (message.includes('rejected') || message.includes('Add your')))) {
        throw err;
      }
      failedBatches++;
      warnings.push(`Batch ${b + 1}: ${message}`);
    }
  }

  opts.onProgress?.({
    currentBatch: totalBatches,
    totalBatches,
    processedQuestions: items.length,
    totalQuestions: items.length,
    cardsSoFar: collected.length,
  });

  if (collected.length === 0 && warnings.length > 0) {
    throw new Error(warnings[0]);
  }

  return { cards: collected, failedBatches, warnings };
}
