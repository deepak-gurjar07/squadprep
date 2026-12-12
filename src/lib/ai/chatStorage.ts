import type { ByokChatMessage } from '@/lib/ai/byokClient';

/**
 * Lightweight, bounded local cache for Ask AI per-question chat threads.
 *
 * Performance & safety guarantees:
 * - Lazy-loaded: reads localStorage only the first time Ask AI is actually
 *   opened (zero cost on Home, Exams, Quiz, or Dashboard page loads).
 * - Automatic TTL expiry (7 days) so old threads never accumulate forever.
 * - Strict LRU caps: max 25 questions, max 16 messages per question, and a
 *   hard ~180 KB storage ceiling so localStorage stays tiny and instant.
 * - Stored outside IndexedDB so chat transcripts never bloat progress backups.
 */
const STORAGE_KEY = 'squadprep_ask_ai_chats_v1';
export const CHAT_RETENTION_DAYS = 7;
const TTL_MS = CHAT_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const MAX_THREADS = 25;
const MAX_MESSAGES_PER_THREAD = 16;
const MAX_STORAGE_BYTES = 180_000;

interface StoredThread {
  updatedAt: number;
  messages: ByokChatMessage[];
}

type StoredPayload = Record<string, StoredThread>;

let memoryCache: Map<string, StoredThread> | null = null;

function isValidMessage(value: unknown): value is ByokChatMessage {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<ByokChatMessage>;
  return (
    (candidate.role === 'user' || candidate.role === 'assistant') &&
    typeof candidate.content === 'string' &&
    candidate.content.trim().length > 0
  );
}

function pruneMap(map: Map<string, StoredThread>, now: number): boolean {
  let changed = false;
  for (const [id, thread] of map.entries()) {
    if (!thread || now - thread.updatedAt > TTL_MS || thread.messages.length === 0) {
      map.delete(id);
      changed = true;
    }
  }
  while (map.size > MAX_THREADS) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
    changed = true;
  }
  return changed;
}

function persistMap(map: Map<string, StoredThread>): void {
  if (typeof window === 'undefined') return;
  try {
    const now = Date.now();
    pruneMap(map, now);

    if (map.size === 0) {
      localStorage.removeItem(STORAGE_KEY);
      return;
    }

    const serialize = () => {
      const obj: StoredPayload = {};
      for (const [id, thread] of map.entries()) {
        obj[id] = thread;
      }
      return JSON.stringify(obj);
    };

    let json = serialize();
    // Enforce hard byte ceiling by evicting oldest threads first
    while (json.length > MAX_STORAGE_BYTES && map.size > 1) {
      const oldestKey = map.keys().next().value;
      if (oldestKey === undefined) break;
      map.delete(oldestKey);
      json = serialize();
    }

    localStorage.setItem(STORAGE_KEY, json);
  } catch {
    // Storage unavailable or quota exceeded — keep in-memory cache working cleanly
  }
}

function ensureLoaded(): Map<string, StoredThread> {
  if (memoryCache) return memoryCache;

  const map = new Map<string, StoredThread>();
  const now = Date.now();
  let needsRewrite = false;

  try {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object') {
          const entries = Object.entries(parsed as Record<string, unknown>)
            .map(([id, val]) => {
              if (!val || typeof val !== 'object') return null;
              const t = val as Partial<StoredThread>;
              const updatedAt = typeof t.updatedAt === 'number' ? t.updatedAt : 0;
              if (now - updatedAt > TTL_MS) {
                needsRewrite = true;
                return null;
              }
              const msgs = Array.isArray(t.messages)
                ? t.messages.filter(isValidMessage).slice(-MAX_MESSAGES_PER_THREAD)
                : [];
              if (msgs.length === 0) {
                needsRewrite = true;
                return null;
              }
              return [id, { updatedAt, messages: msgs }] as const;
            })
            .filter((entry): entry is readonly [string, StoredThread] => entry !== null)
            .sort((a, b) => a[1].updatedAt - b[1].updatedAt);

          for (const [id, thread] of entries) {
            map.set(id, thread);
          }
        }
      }
    }
  } catch {
    // Corrupted JSON — start clean
    needsRewrite = true;
  }

  if (pruneMap(map, now) || needsRewrite) {
    persistMap(map);
  }

  memoryCache = map;
  return map;
}

export function loadQuestionChat(questionId: string): ByokChatMessage[] {
  if (!questionId) return [];
  const map = ensureLoaded();
  const thread = map.get(questionId);
  if (!thread) return [];
  if (Date.now() - thread.updatedAt > TTL_MS) {
    map.delete(questionId);
    persistMap(map);
    return [];
  }
  return thread.messages;
}

export function saveQuestionChat(questionId: string, messages: ByokChatMessage[]): void {
  if (!questionId) return;
  const map = ensureLoaded();
  const trimmed = messages.filter(isValidMessage).slice(-MAX_MESSAGES_PER_THREAD);

  if (map.has(questionId)) {
    map.delete(questionId);
  }
  if (trimmed.length > 0) {
    map.set(questionId, {
      updatedAt: Date.now(),
      messages: trimmed,
    });
  }
  persistMap(map);
}
