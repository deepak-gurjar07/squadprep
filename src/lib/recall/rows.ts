/**
 * Row ⟷ document converters and the change-diff engine for the split-table
 * backend (recall_decks / recall_cards / recall_reviews / recall_settings).
 *
 * Everything here is pure and unit-tested. The local document (RecallData in
 * localStorage) keeps the exact shape the FSRS scheduler has always used.
 */
import type { CardState, Grade, RecallCard, RecallData, RecallDeck, ReviewLogEntry } from './types';

/* ---------------- row shapes (column names as in the migration) ---------------- */

export interface DeckRow {
  user_id: string;
  id: string;
  name: string;
  deleted_at: string | null;
  updated_at?: string;
}

export interface CardRow {
  user_id: string;
  id: string;
  deck_id: string;
  question: string;
  answer: string;
  explanation: string;
  category: string;
  difficulty: number;
  added_at: number | null;
  state: string;
  interval_days: number;
  reps: number;
  lapses: number;
  due: number;
  last_review: number | null;
  s: number | null;
  d: number | null;
  deleted_at: string | null;
  updated_at?: string;
}

export interface ReviewRow {
  user_id: string;
  card_id: string;
  ts: number;
  grade: number;
  elapsed_days: number | null;
  created_at?: string;
}

export interface SettingsRow {
  user_id: string;
  retention: number;
  weights: number[] | null;
  log_cleared_at: number | null;
  updated_at?: string;
}

/* ---------------- converters ---------------- */

export function rowToDeck(r: DeckRow): RecallDeck {
  return { id: r.id, name: r.name };
}

export function deckToRow(d: RecallDeck, userId: string, nowIso: string): DeckRow {
  return { user_id: userId, id: d.id, name: d.name, deleted_at: null, updated_at: nowIso };
}

export function rowToCard(r: CardRow): RecallCard {
  return {
    id: r.id,
    deckId: r.deck_id,
    question: r.question,
    answer: r.answer,
    explanation: r.explanation ?? '',
    category: r.category ?? 'General',
    difficulty: r.difficulty ?? 1,
    addedAt: r.added_at ?? 0,
    state: (r.state ?? 'new') as CardState,
    interval: r.interval_days ?? 0,
    reps: r.reps ?? 0,
    lapses: r.lapses ?? 0,
    due: r.due ?? 0,
    lastReview: r.last_review ?? null,
    S: r.s ?? null,
    D: r.d ?? null,
  };
}

export function cardToRow(c: RecallCard, userId: string, nowIso: string): CardRow {
  return {
    user_id: userId,
    id: c.id,
    deck_id: c.deckId,
    question: c.question,
    answer: c.answer,
    explanation: c.explanation ?? '',
    category: c.category ?? 'General',
    difficulty: c.difficulty ?? 1,
    added_at: c.addedAt ?? null,
    state: c.state ?? 'new',
    interval_days: c.interval ?? 0,
    reps: c.reps ?? 0,
    lapses: c.lapses ?? 0,
    due: c.due ?? 0,
    last_review: c.lastReview ?? null,
    s: c.S ?? null,
    d: c.D ?? null,
    deleted_at: null,
    updated_at: nowIso,
  };
}

/** A review row's card_id maps back to the log entry's `id` field. */
export function rowToLogEntry(r: ReviewRow): ReviewLogEntry {
  return { id: r.card_id, ts: r.ts, g: r.grade as Grade, dt: r.elapsed_days ?? null };
}

export function reviewToRow(e: ReviewLogEntry, userId: string): ReviewRow {
  return { user_id: userId, card_id: e.id, ts: e.ts, grade: e.g, elapsed_days: e.dt ?? null };
}

/* ---------------- log helpers ---------------- */

export const reviewKey = (e: ReviewLogEntry): string => e.id + '|' + e.ts;

/** Union two logs, deduped by (card id, ts) and sorted by time. */
export function unionLogs(a: ReviewLogEntry[], b: ReviewLogEntry[]): ReviewLogEntry[] {
  const seen = new Set<string>();
  const out: ReviewLogEntry[] = [];
  for (const e of a.concat(b)) {
    const k = reviewKey(e);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  out.sort((x, y) => x.ts - y.ts);
  return out;
}

/** Apply a propagated "Clear review log": drop entries at or before the stamp. */
export function applyLogClear(log: ReviewLogEntry[], clearedAt: number): ReviewLogEntry[] {
  return log.filter((e) => e.ts > clearedAt);
}

/* ---------------- diff engine ---------------- */

export interface DocDiff {
  deckUpserts: RecallDeck[];
  deckDeletes: string[];
  cardUpserts: RecallCard[];
  cardDeletes: string[];
  newReviews: ReviewLogEntry[];
  /** The user cleared their review log: delete all rows + stamp log_cleared_at. */
  reviewsCleared: boolean;
  settingsChanged: boolean;
  empty: boolean;
}

/** Everything about a card that syncs; compared as a tuple so object key
    order can never produce phantom diffs. addedAt/id are immutable. */
function cardFingerprint(c: RecallCard): string {
  return JSON.stringify([
    c.deckId, c.question, c.answer, c.explanation, c.category, c.difficulty,
    c.state ?? 'new', c.interval ?? 0, c.reps ?? 0, c.lapses ?? 0,
    c.due ?? 0, c.lastReview ?? null, c.S ?? null, c.D ?? null,
  ]);
}

/**
 * What must be written to the backend to take it from `prev` to `next`.
 * `prev === null` means "the backend has nothing for this user yet":
 * everything upserts, nothing deletes.
 */
export function diffDocs(prev: RecallData | null, next: RecallData): DocDiff {
  const p: RecallData = prev ?? { cards: [], decks: [], log: [], settings: next.settings };

  const prevDecks = new Map(p.decks.map((d) => [d.id, d]));
  const nextDecks = new Map(next.decks.map((d) => [d.id, d]));
  const deckUpserts = next.decks.filter((d) => {
    const o = prevDecks.get(d.id);
    return !o || o.name !== d.name;
  });
  const deckDeletes = p.decks.filter((d) => !nextDecks.has(d.id)).map((d) => d.id);

  const prevCards = new Map(p.cards.map((c) => [c.id, c]));
  const nextCards = new Map(next.cards.map((c) => [c.id, c]));
  const cardUpserts = next.cards.filter((c) => {
    const o = prevCards.get(c.id);
    return !o || cardFingerprint(o) !== cardFingerprint(c);
  });
  const cardDeletes = p.cards.filter((c) => !nextCards.has(c.id)).map((c) => c.id);

  // Reviews are append-only; the log-trim cap keeps the newest 20k, so an
  // emptied log can only mean the user's explicit "Clear review log".
  const prevKeys = new Set(p.log.map(reviewKey));
  const newReviews = next.log.filter((e) => !prevKeys.has(reviewKey(e)));
  const reviewsCleared = p.log.length > 0 && next.log.length === 0;

  const settingsChanged =
    prev === null ||
    p.settings.retention !== next.settings.retention ||
    JSON.stringify(p.settings.weights ?? null) !== JSON.stringify(next.settings.weights ?? null);

  return {
    deckUpserts,
    deckDeletes,
    cardUpserts,
    cardDeletes,
    newReviews,
    reviewsCleared,
    settingsChanged,
    empty:
      !deckUpserts.length && !deckDeletes.length && !cardUpserts.length && !cardDeletes.length &&
      !newReviews.length && !reviewsCleared && !settingsChanged,
  };
}

export function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}
