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
    defaultModel: 'gemini-2.5-flash',
    models: [
      { value: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Recommended)' },
      { value: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite (Fast)' },
      { value: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen' },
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
    defaultModel: 'llama-3.3-70b-versatile',
    models: [
      { value: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile (Recommended)' },
      { value: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant (Fastest)' },
    ],
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter (Multi-Model)',
    shortLabel: 'OpenRouter',
    description: 'Access Gemini, Llama, DeepSeek, and free community models from one key.',
    keyUrl: 'https://openrouter.ai/keys',
    keyUrlLabel: 'Get an OpenRouter key',
    keyPlaceholder: 'sk-or-v1-...',
    requiresKey: true,
    defaultModel: 'google/gemini-2.5-flash',
    models: [
      { value: 'google/gemini-2.5-flash', label: 'Google Gemini 2.5 Flash' },
      { value: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Llama 3.3 70B (Free)' },
      { value: 'deepseek/deepseek-chat-v3-0324:free', label: 'DeepSeek V3 (Free)' },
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
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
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
    apiKey: (config.apiKey || '').trim(),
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

export interface CompletionRequest {
  systemPrompt?: string;
  userPrompt: string;
  jsonMode?: boolean;
  config?: ByokConfig;
  signal?: AbortSignal;
}

function normalizeHttpError(status: number, bodyText: string, providerLabel: string): string {
  const lower = bodyText.toLowerCase();
  if (status === 401 || status === 403 || lower.includes('api_key_invalid') || lower.includes('invalid api key')) {
    return `${providerLabel} rejected this API key (${status}). Double-check that your key is active and copied completely.`;
  }
  if (status === 404 || lower.includes('not found') || lower.includes('model')) {
    return `${providerLabel} could not find the selected model (${status}). Try switching to another model preset in AI Settings.`;
  }
  if (status === 429 || lower.includes('rate limit') || lower.includes('quota') || lower.includes('resource_exhausted')) {
    return `${providerLabel} rate limit reached (429). Wait a minute and try again, or switch to a lighter model.`;
  }
  return `${providerLabel} returned error ${status}. Please try again or use the External AI copy option.`;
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
      const modelName = encodeURIComponent(config.model.trim() || meta.defaultModel);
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
          'x-goog-api-key': config.apiKey.trim(),
        },
        body: JSON.stringify(payload),
        signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(normalizeHttpError(res.status, errText, 'Gemini'));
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
      throw new Error(normalizeHttpError(res.status, errText, meta.shortLabel));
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
        `Could not reach ${meta.shortLabel} from the browser (network or CORS issue). Check your connection or use the External AI copy option.`,
      );
    }
    throw err instanceof Error ? err : new Error('AI request failed.');
  }
}

export async function testByokConnection(
  config: ByokConfig,
): Promise<{ ok: true; latencyMs: number } | { ok: false; error: string }> {
  const started = Date.now();
  try {
    await callByokCompletion({
      userPrompt: 'Reply with only the word: OK',
      config,
    });
    return { ok: true, latencyMs: Date.now() - started };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Connection failed.',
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
