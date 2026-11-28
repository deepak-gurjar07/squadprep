/**
 * Storage-compatibility tests: the React Recall page must read/write the
 * exact same localStorage keys and shapes the static page used, including
 * the legacy "lapse:*" codename migration — existing users' decks and
 * review history must survive the port untouched.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecallCard, RecallData } from '../types';

class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string) {
    return this.m.has(k) ? (this.m.get(k) as string) : null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v));
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  clear() {
    this.m.clear();
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  get length() {
    return this.m.size;
  }
}

/* Re-import per test so the module's in-memory cache starts clean. */
async function freshStore() {
  vi.resetModules();
  return await import('../store');
}

const card = (over: Partial<RecallCard> = {}): RecallCard => ({
  id: 'c1',
  deckId: 'd1',
  question: 'Q',
  answer: 'A',
  explanation: '',
  category: 'General',
  difficulty: 1,
  addedAt: 0,
  state: 'new',
  interval: 0,
  reps: 0,
  lapses: 0,
  due: 0,
  lastReview: null,
  S: null,
  D: null,
  ...over,
});

beforeEach(() => {
  vi.stubGlobal('localStorage', new MemStorage());
});

describe('recall store persistence', () => {
  it('round-trips the document under the same recall:* keys the static page used', async () => {
    const s = await freshStore();
    const data: RecallData = {
      cards: [card()],
      decks: [{ id: 'd1', name: 'Polity' }],
      log: [{ id: 'c1', ts: 123, g: 3, dt: null }],
      settings: { retention: 0.92, currentDeck: 'd1', weights: null },
    };
    s.persistRecallState(data);
    expect(JSON.parse(localStorage.getItem('recall:cards') as string)).toEqual(data.cards);
    expect(JSON.parse(localStorage.getItem('recall:decks') as string)).toEqual(data.decks);
    expect(JSON.parse(localStorage.getItem('recall:log') as string)).toEqual(data.log);
    expect(JSON.parse(localStorage.getItem('recall:settings') as string)).toEqual(data.settings);
    expect(s.loadRecallState()).toEqual(data);
  });

  it('carries forward data stored under the legacy lapse:* keys', async () => {
    localStorage.setItem('lapse:cards', JSON.stringify([card({ question: 'Legacy Q' })]));
    localStorage.setItem('lapse:decks', JSON.stringify([{ id: 'd1', name: 'Old deck' }]));
    localStorage.setItem('lapse:log', JSON.stringify([{ id: 'c1', ts: 1, g: 3, dt: null }]));
    localStorage.setItem('lapse:settings', JSON.stringify({ retention: 0.85 }));
    const s = await freshStore();
    const d = s.loadRecallState();
    expect(d.decks).toEqual([{ id: 'd1', name: 'Old deck' }]);
    expect(d.cards[0].question).toBe('Legacy Q');
    expect(d.log).toHaveLength(1);
    expect(d.settings.retention).toBe(0.85);
    expect(d.settings.currentDeck).toBe('all'); // default fills the gap
  });

  it('migrates the pre-multideck flat lapse:deck list into a "My cards" deck', async () => {
    localStorage.setItem('lapse:deck', JSON.stringify([{ id: 'c1', question: 'Q', answer: 'A' }]));
    const s = await freshStore();
    const d = s.loadRecallState();
    expect(d.decks).toHaveLength(1);
    expect(d.decks[0].name).toBe('My cards');
    expect(d.cards[0].deckId).toBe(d.decks[0].id);
  });

  it('re-homes cards whose deck no longer exists', async () => {
    localStorage.setItem('recall:cards', JSON.stringify([card({ deckId: 'ghost' })]));
    localStorage.setItem('recall:decks', JSON.stringify([]));
    const s = await freshStore();
    const d = s.loadRecallState();
    expect(d.decks).toHaveLength(1);
    expect(d.decks[0].name).toBe('My cards');
    expect(d.cards[0].deckId).toBe(d.decks[0].id);
  });
});

describe('import merge + study queue', () => {
  it('dedupes pasted cards against the target deck by normalized question', async () => {
    const s = await freshStore();
    const existing = [card({ question: '  What is X? ' })];
    const res = s.mergeCards(
      existing,
      [
        { question: 'what is x?', answer: 'dup' },
        { question: 'New Q', answer: 'A2', difficulty: '4' },
        { answer: 'no question — invalid' },
      ],
      'd1',
    );
    expect(res).not.toBeNull();
    expect(res?.added).toBe(1);
    expect(res?.dup).toBe(1);
    expect(res?.cards).toHaveLength(2);
    const added = res?.cards[1] as RecallCard;
    expect(added.state).toBe('new');
    expect(added.difficulty).toBe(4);
    expect(added.category).toBe('General');
    expect(added.deckId).toBe('d1');
  });

  it('returns null when nothing in the paste is a valid card', async () => {
    const s = await freshStore();
    expect(s.mergeCards([], [{}, { question: 'no answer' }], 'd1')).toBeNull();
  });

  it('queues learning cards first, then reviews by due date, then new cards', async () => {
    const s = await freshStore();
    const cards = [
      card({ id: 'new1', state: 'new', due: 0 }),
      card({ id: 'rev1', state: 'review', due: 5 }),
      card({ id: 'learn1', state: 'relearning', due: 9 }),
      card({ id: 'rev2', state: 'review', due: 1 }),
      card({ id: 'future', state: 'review', due: 100 }),
    ];
    const { queue, counts } = s.buildQueue(cards, 'all', 50);
    expect(queue.map((c) => c.id)).toEqual(['learn1', 'rev2', 'rev1', 'new1']);
    expect(counts).toEqual({ total: 5, neu: 1, learn: 1, review: 2, due: 4 });
  });
});
