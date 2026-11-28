/**
 * Recall persistence + deck/queue helpers — ported from the original static
 * page. Storage keys and shapes are UNCHANGED (`recall:*`, with a one-time
 * fallback to the legacy `lapse:*` codename keys), so existing users' decks,
 * scheduling and review history load exactly as before.
 */
import { DAY, MIN, fmtMins, newSched } from './fsrs';
import type { RecallCard, RecallData, RecallDeck, RecallSettings, ReviewLogEntry } from './types';

/* localStorage wrapper with an in-memory fallback (private mode / quota). */
const _mem: Record<string, unknown> = {};
export const Store = {
  get<T>(k: string, fb: T): T {
    try {
      const v = localStorage.getItem(k);
      return v == null ? (k in _mem ? (_mem[k] as T) : fb) : (JSON.parse(v) as T);
    } catch {
      return k in _mem ? (_mem[k] as T) : fb;
    }
  },
  set(k: string, v: unknown): void {
    _mem[k] = v;
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* storage full or blocked — the in-memory copy keeps the session alive */
    }
  },
};

export const uid = (): string =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'c' + Math.random().toString(36).slice(2) + Date.now().toString(36);

/**
 * Load cards + decks, carrying forward data written under the previous
 * "lapse:" codename keys and the legacy pre-multideck flat list.
 */
export function migrate(): { cards: RecallCard[]; decks: RecallDeck[] } {
  let cards = Store.get<RecallCard[] | null>('recall:cards', null);
  let decks = Store.get<RecallDeck[] | null>('recall:decks', null);
  if (cards == null) {
    cards = Store.get<RecallCard[] | null>('lapse:cards', null);
    decks = Store.get<RecallDeck[] | null>('lapse:decks', null);
  }
  if (cards == null) {
    const old = Store.get<RecallCard[]>('lapse:deck', []);
    if (old && old.length) {
      const did = uid();
      decks = [{ id: did, name: 'My cards' }];
      cards = old.map((c) => ({ ...c, deckId: c.deckId || did }));
    } else {
      cards = [];
    }
  }
  const deckList: RecallDeck[] = Array.isArray(decks) ? decks : [];
  const ids = new Set(deckList.map((d) => d.id));
  let fallback: RecallDeck | null = null;
  cards.forEach((c) => {
    if (!c.deckId || !ids.has(c.deckId)) {
      if (!fallback) {
        fallback = { id: uid(), name: 'My cards' };
        deckList.push(fallback);
        ids.add(fallback.id);
      }
      c.deckId = fallback.id;
    }
  });
  return { cards, decks: deckList };
}

export function loadRecallState(): RecallData {
  const m = migrate();
  const log = Store.get<ReviewLogEntry[]>('recall:log', Store.get<ReviewLogEntry[]>('lapse:log', []));
  const settings: RecallSettings = {
    retention: 0.9,
    currentDeck: 'all',
    weights: null,
    ...Store.get<Partial<RecallSettings>>('recall:settings', Store.get<Partial<RecallSettings>>('lapse:settings', {})),
  };
  return { cards: m.cards, decks: m.decks, log, settings };
}

export function persistRecallState(s: RecallData): void {
  Store.set('recall:cards', s.cards);
  Store.set('recall:decks', s.decks);
  Store.set('recall:log', s.log);
  Store.set('recall:settings', s.settings);
  // Same-tab signal for listeners outside the page (the header's due-count
  // badge); cross-tab updates arrive via the native storage event.
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('recall:changed'));
  } catch {
    /* ignore */
  }
}

/* ---------- decks ---------- */
export function deckById(decks: RecallDeck[], id: string): RecallDeck | undefined {
  return decks.find((d) => d.id === id);
}
export function deckName(decks: RecallDeck[], id: string): string {
  const d = deckById(decks, id);
  return d ? d.name : '—';
}
export function createDeck(decks: RecallDeck[], name?: string): RecallDeck {
  return { id: uid(), name: (name && name.trim()) || 'Deck ' + (decks.length + 1) };
}
export function slugify(s: string): string {
  return (s || 'deck').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'deck';
}

/* ---------- scope + study queue ---------- */
export function scopeCards(cards: RecallCard[], scope: string): RecallCard[] {
  return scope === 'all' ? cards : cards.filter((c) => c.deckId === scope);
}

export interface ScopeCounts {
  total: number;
  neu: number;
  learn: number;
  review: number;
  due: number;
}

export function countsFor(cards: RecallCard[], scope: string, now: number): ScopeCounts {
  const cs = scopeCards(cards, scope);
  return {
    total: cs.length,
    neu: cs.filter((c) => (!c.state || c.state === 'new') && (c.due ?? 0) <= now).length,
    learn: cs.filter((c) => (c.state === 'learning' || c.state === 'relearning') && (c.due ?? 0) <= now).length,
    review: cs.filter((c) => c.state === 'review' && (c.due ?? 0) <= now).length,
    due: cs.filter((c) => (c.due ?? 0) <= now).length,
  };
}

export function buildQueue(cards: RecallCard[], scope: string, now: number): { queue: RecallCard[]; counts: ScopeCounts } {
  const due = scopeCards(cards, scope).filter((c) => (c.due ?? 0) <= now);
  const rank = (c: RecallCard) => (c.state === 'learning' || c.state === 'relearning' ? 0 : c.state === 'review' ? 1 : 2);
  due.sort((a, b) => rank(a) - rank(b) || (a.due ?? 0) - (b.due ?? 0));
  return { queue: due, counts: countsFor(cards, scope, now) };
}

/* ---------- import / export ---------- */
type RawCard = Record<string, unknown>;

/**
 * Validate + normalize pasted cards and append them, skipping questions that
 * already exist in the target deck (case-insensitive). Returns null when
 * nothing in the input was a valid card.
 */
export function mergeCards(
  existing: RecallCard[],
  arr: unknown[],
  deckId: string,
): { cards: RecallCard[]; added: number; dup: number } | null {
  const incoming: RecallCard[] = arr
    .filter((x): x is RawCard => !!x && typeof x === 'object' && !!(x as RawCard).question && !!(x as RawCard).answer)
    .map((x) => ({
      id: uid(),
      deckId,
      question: String(x.question),
      answer: String(x.answer),
      explanation: x.explanation ? String(x.explanation) : '',
      category: x.category ? String(x.category) : 'General',
      difficulty: Number(x.difficulty) || 1,
      addedAt: Date.now(),
      ...newSched(),
    }));
  if (!incoming.length) return null;
  const inDeck = new Set(existing.filter((c) => c.deckId === deckId).map((c) => c.question.trim().toLowerCase()));
  const fresh = incoming.filter((c) => !inDeck.has(c.question.trim().toLowerCase()));
  return { cards: existing.concat(fresh), added: fresh.length, dup: incoming.length - fresh.length };
}

/** Download cards as pretty-printed JSON (content fields only, no scheduling). */
export function exportCardsFile(cards: RecallCard[], filename: string): void {
  const slim = cards.map(({ question, answer, explanation, category, difficulty }) => ({
    question, answer, explanation, category, difficulty,
  }));
  const blob = new Blob([JSON.stringify(slim, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- activity / streaks (Tune tab) ---------- */
export interface ActivityDay {
  date: Date;
  key: number;
  count: number;
  isToday: boolean;
}

export interface ActivityData {
  arr: ActivityDay[];
  streak: number;
  best: number;
  maxCount: number;
  windowTotal: number;
  nDays: number;
}

export function activityData(log: ReviewLogEntry[], now: number, nDays: number): ActivityData {
  const counts: Record<number, number> = {};
  for (const e of log) {
    const d = new Date(e.ts);
    d.setHours(0, 0, 0, 0);
    const k = d.getTime();
    counts[k] = (counts[k] || 0) + 1;
  }
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const arr: ActivityDay[] = [];
  for (let i = nDays - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const k = d.getTime();
    arr.push({ date: d, key: k, count: counts[k] || 0, isToday: i === 0 });
  }
  // current streak (counting back from today, or yesterday if today is empty)
  let streak = 0;
  const cur = new Date(today);
  if (!(counts[today.getTime()] > 0)) cur.setDate(cur.getDate() - 1);
  while (counts[cur.getTime()] > 0) {
    streak++;
    cur.setDate(cur.getDate() - 1);
  }
  // best streak across all history
  const keys = Object.keys(counts).map(Number).sort((a, b) => a - b);
  let best = 0, run = 0, prev: number | null = null;
  for (const k of keys) {
    if (prev !== null) {
      const dd = new Date(prev);
      dd.setDate(dd.getDate() + 1);
      run = k === dd.getTime() ? run + 1 : 1;
    } else run = 1;
    best = Math.max(best, run);
    prev = k;
  }
  const maxCount = Math.max(1, ...arr.map((d) => d.count));
  const windowTotal = arr.reduce((a, d) => a + d.count, 0);
  return { arr, streak, best, maxCount, windowTotal, nDays };
}

/** "due now" / "in 3d" helper for the browse list. */
export function dueLabel(due: number, now: number): string {
  return due <= now ? 'due now' : 'in ' + fmtMins((due - now) / MIN);
}

export { DAY, MIN };
