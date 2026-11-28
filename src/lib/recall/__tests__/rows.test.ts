/**
 * Split-table sync core: row ⟷ document converters must round-trip with
 * full fidelity (a card's FSRS scheduling state survives the trip), and the
 * diff engine must emit exactly the minimal row operations for a change.
 */
import { describe, expect, it } from 'vitest';
import {
  applyLogClear, cardToRow, chunk, deckToRow, diffDocs, reviewToRow, rowToCard, rowToDeck,
  rowToLogEntry, unionLogs,
} from '../rows';
import type { RecallCard, RecallData, ReviewLogEntry } from '../types';

const USER = 'user-1';
const NOW_ISO = '2026-07-10T10:00:00.000Z';

const card = (over: Partial<RecallCard> = {}): RecallCard => ({
  id: 'c1',
  deckId: 'd1',
  question: 'Q?',
  answer: '**A**',
  explanation: 'because',
  category: 'Polity > Rights',
  difficulty: 3,
  addedAt: 1750000000000,
  state: 'review',
  interval: 12,
  reps: 4,
  lapses: 1,
  due: 1751036800000,
  lastReview: 1750000000000,
  S: 12.34,
  D: 6.5,
  ...over,
});

const doc = (over: Partial<RecallData> = {}): RecallData => ({
  cards: [card()],
  decks: [{ id: 'd1', name: 'Polity' }],
  log: [{ id: 'c1', ts: 1750000000000, g: 3, dt: null }],
  settings: { retention: 0.9, currentDeck: 'all', weights: null },
  ...over,
});

describe('row converters', () => {
  it('card round-trips with full scheduling fidelity', () => {
    const c = card();
    expect(rowToCard(cardToRow(c, USER, NOW_ISO))).toEqual(c);
  });

  it('fresh card (null scheduling) round-trips', () => {
    const c = card({ state: 'new', interval: 0, reps: 0, lapses: 0, due: 0, lastReview: null, S: null, D: null });
    expect(rowToCard(cardToRow(c, USER, NOW_ISO))).toEqual(c);
  });

  it('deck and review entries round-trip', () => {
    const d = { id: 'd1', name: 'Maths' };
    expect(rowToDeck(deckToRow(d, USER, NOW_ISO))).toEqual(d);
    const e: ReviewLogEntry = { id: 'c1', ts: 123, g: 1, dt: 2.5 };
    expect(rowToLogEntry(reviewToRow(e, USER))).toEqual(e);
    const first: ReviewLogEntry = { id: 'c1', ts: 1, g: 4, dt: null };
    expect(rowToLogEntry(reviewToRow(first, USER))).toEqual(first);
  });
});

describe('log helpers', () => {
  it('unionLogs dedupes by (card, ts) and sorts by time', () => {
    const a: ReviewLogEntry[] = [
      { id: 'x', ts: 5, g: 3, dt: 1 },
      { id: 'x', ts: 1, g: 3, dt: null },
    ];
    const b: ReviewLogEntry[] = [
      { id: 'x', ts: 5, g: 3, dt: 1 }, // duplicate
      { id: 'y', ts: 3, g: 1, dt: null },
    ];
    expect(unionLogs(a, b).map((e) => `${e.id}|${e.ts}`)).toEqual(['x|1', 'y|3', 'x|5']);
  });

  it('applyLogClear drops entries at or before the stamp', () => {
    const log: ReviewLogEntry[] = [
      { id: 'x', ts: 1, g: 3, dt: null },
      { id: 'x', ts: 2, g: 3, dt: 1 },
      { id: 'x', ts: 3, g: 3, dt: 1 },
    ];
    expect(applyLogClear(log, 2).map((e) => e.ts)).toEqual([3]);
  });
});

describe('diffDocs', () => {
  it('first sync (no baseline): everything upserts, nothing deletes', () => {
    const d = diffDocs(null, doc());
    expect(d.cardUpserts).toHaveLength(1);
    expect(d.deckUpserts).toHaveLength(1);
    expect(d.newReviews).toHaveLength(1);
    expect(d.settingsChanged).toBe(true);
    expect(d.cardDeletes).toEqual([]);
    expect(d.deckDeletes).toEqual([]);
    expect(d.reviewsCleared).toBe(false);
    expect(d.empty).toBe(false);
  });

  it('identical docs produce an empty diff', () => {
    expect(diffDocs(doc(), doc()).empty).toBe(true);
  });

  it('grading a card emits exactly one card upsert plus its review', () => {
    const prev = doc();
    const next = doc({
      cards: [card({ S: 20.1, D: 6.1, interval: 21, due: 1752000000000, reps: 5, lastReview: 1750100000000 })],
      log: [...prev.log, { id: 'c1', ts: 1750100000000, g: 3, dt: 1.2 }],
    });
    const d = diffDocs(prev, next);
    expect(d.cardUpserts.map((c) => c.id)).toEqual(['c1']);
    expect(d.newReviews).toHaveLength(1);
    expect(d.newReviews[0].ts).toBe(1750100000000);
    expect(d.deckUpserts).toEqual([]);
    expect(d.settingsChanged).toBe(false);
    expect(d.reviewsCleared).toBe(false);
  });

  it('deleting a deck with its cards emits tombstones for both', () => {
    const prev = doc();
    const next = doc({ cards: [], decks: [] });
    const d = diffDocs(prev, next);
    expect(d.cardDeletes).toEqual(['c1']);
    expect(d.deckDeletes).toEqual(['d1']);
    expect(d.cardUpserts).toEqual([]);
    expect(d.reviewsCleared).toBe(false); // log untouched by deck deletion
  });

  it('renaming a deck upserts only that deck', () => {
    const d = diffDocs(doc(), doc({ decks: [{ id: 'd1', name: 'Polity (renamed)' }] }));
    expect(d.deckUpserts).toEqual([{ id: 'd1', name: 'Polity (renamed)' }]);
    expect(d.cardUpserts).toEqual([]);
  });

  it('clearing the review log sets reviewsCleared', () => {
    const d = diffDocs(doc(), doc({ log: [] }));
    expect(d.reviewsCleared).toBe(true);
    expect(d.newReviews).toEqual([]);
    expect(d.empty).toBe(false);
  });

  it('retention and weights changes are settings changes; currentDeck is not', () => {
    expect(diffDocs(doc(), doc({ settings: { retention: 0.85, currentDeck: 'all', weights: null } })).settingsChanged).toBe(true);
    expect(diffDocs(doc(), doc({ settings: { retention: 0.9, currentDeck: 'all', weights: [1, 2] } })).settingsChanged).toBe(true);
    const deviceOnly = diffDocs(doc(), doc({ settings: { retention: 0.9, currentDeck: 'd1', weights: null } }));
    expect(deviceOnly.settingsChanged).toBe(false);
    expect(deviceOnly.empty).toBe(true);
  });

  it('content edits change the card fingerprint', () => {
    const d = diffDocs(doc(), doc({ cards: [card({ answer: '**B**' })] }));
    expect(d.cardUpserts.map((c) => c.id)).toEqual(['c1']);
  });
});

describe('chunk', () => {
  it('splits into fixed-size parts', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 10)).toEqual([]);
  });
});
