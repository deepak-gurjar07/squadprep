/**
 * Golden-equivalence tests: the fixture fsrs.golden.json is produced by
 * scripts/recall-golden-generator.mjs, which contains the ORIGINAL recall
 * implementation extracted verbatim from the retired static page. These
 * tests assert the TypeScript port computes numerically identical
 * schedules, losses, fitted weights and merges.
 */
import { describe, expect, it } from 'vitest';
import goldenJson from './fsrs.golden.json';
import { DAY, MIN, W, fmtMins, maturity, projectFSRS, type Projections, type SchedInput } from '../fsrs';
import { buildSeqs, evaluate, optimize, scorableCount, type SeqStep } from '../optimizer';
import { smartMerge } from '../merge';
import type { RecallCard, RecallData, ReviewLogEntry } from '../types';

interface GoldenPatch {
  S: number; D: number; state: string; interval: number; due: number;
  lastReview: number; reps: number; lapses: number;
}
interface GoldenProj { label: string; patch: GoldenPatch; }

const golden = goldenJson as unknown as {
  now: number;
  W: number[];
  proj: Record<string, Record<'again' | 'hard' | 'good' | 'easy', GoldenProj>>;
  seqs: SeqStep[][];
  ev: { loss: number; n: number; act: number; pred: number };
  sc: number;
  bs: SeqStep[][];
  fmts: string[];
  mats: { label: string; pct: number }[];
  optLog: ReviewLogEntry[];
  opt: { weights: number[]; startLoss: number; endLoss: number; n: number };
  mergeA: { cards: unknown[]; decks: unknown[]; log: unknown[] };
};

const now = golden.now;

/* Same card scenarios the golden generator used. */
const CARDS: Record<string, SchedInput> = {
  fresh: {},
  young: { S: 5.5, D: 6.2, lastReview: now - 3.7 * DAY, reps: 3, lapses: 1 },
  mature: { S: 48.2, D: 3.1, lastReview: now - 50 * DAY, reps: 12 },
  relearn: { S: 2.0, D: 8.4, lastReview: now - 10 * MIN, reps: 4, lapses: 2 },
  maxS: { S: 36500, D: 1, lastReview: now - 365 * DAY, reps: 30 },
};

function assertProj(got: Projections, want: Record<'again' | 'hard' | 'good' | 'easy', GoldenProj>) {
  for (const k of ['again', 'hard', 'good', 'easy'] as const) {
    expect(got[k].label).toBe(want[k].label);
    const gp = got[k].patch;
    const wp = want[k].patch;
    expect(gp.S).toBeCloseTo(wp.S, 10);
    expect(gp.D).toBeCloseTo(wp.D, 10);
    expect(gp.state).toBe(wp.state);
    expect(gp.interval).toBe(wp.interval);
    expect(gp.due).toBe(wp.due);
    expect(gp.lastReview).toBe(wp.lastReview);
    expect(gp.reps).toBe(wp.reps);
    expect(gp.lapses).toBe(wp.lapses);
  }
}

describe('FSRS-4.5 port vs original implementation (golden)', () => {
  it('ships the same default weights', () => {
    expect(W).toEqual(golden.W);
  });

  it('projects identical schedules for fresh, young, mature, relearning and clamped cards', () => {
    for (const name of ['fresh', 'young', 'mature', 'relearn', 'maxS'] as const) {
      assertProj(projectFSRS(CARDS[name], now, 0.9, W), golden.proj[name]);
    }
  });

  it('applies the desired-retention parameter identically (80% and 97%)', () => {
    assertProj(projectFSRS(CARDS.young, now, 0.8, W), golden.proj.young80);
    assertProj(projectFSRS(CARDS.young, now, 0.97, W), golden.proj.young97);
  });

  it('evaluates review sequences to the same log-loss and recall stats', () => {
    const ev = evaluate(golden.W, golden.seqs);
    expect(ev.loss).toBeCloseTo(golden.ev.loss, 10);
    expect(ev.n).toBe(golden.ev.n);
    expect(ev.act).toBeCloseTo(golden.ev.act, 10);
    expect(ev.pred).toBeCloseTo(golden.ev.pred, 10);
    expect(scorableCount(golden.seqs)).toBe(golden.sc);
  });

  it('groups the review log into per-card sequences identically', () => {
    const log: ReviewLogEntry[] = [
      { id: 'a', ts: 1000, g: 3, dt: null },
      { id: 'b', ts: 1500, g: 4, dt: null },
      { id: 'a', ts: 2000, g: 1, dt: 2.5 },
      { id: 'a', ts: 1200, g: 3, dt: 0.5 },
      { id: 'b', ts: 9000, g: 3, dt: 7.5 },
    ];
    expect(buildSeqs(log)).toEqual(golden.bs);
  });

  it('formats intervals identically', () => {
    const inputs = [0.4, 1, 59, 60, 61, 90, 1439, 1440, 1441, 10000, 43200, 44640, 300000, 525600, 600000];
    expect(inputs.map(fmtMins)).toEqual(golden.fmts);
  });

  it('computes card maturity identically', () => {
    const inputs: Array<Pick<RecallCard, 'state' | 'interval'> | null> = [
      null, { state: 'new' }, {}, { state: 'learning' }, { state: 'relearning' },
      { state: 'review', interval: 5 }, { state: 'review', interval: 20 },
      { state: 'review', interval: 21 }, { state: 'review', interval: 100 },
      { state: 'review', interval: 3650 },
    ];
    inputs.forEach((c, i) => {
      const got = maturity(c);
      expect(got.label).toBe(golden.mats[i].label);
      expect(got.pct).toBeCloseTo(golden.mats[i].pct, 10);
    });
  });

  it('optimizer fits identical weights on the same review history (70 iterations of Adam)', async () => {
    const res = await optimize(golden.optLog, null);
    expect(res.n).toBe(golden.opt.n);
    expect(res.startLoss).toBeCloseTo(golden.opt.startLoss, 10);
    expect(res.endLoss).toBeCloseTo(golden.opt.endLoss, 10);
    expect(res.weights).toHaveLength(golden.opt.weights.length);
    res.weights.forEach((w, i) => expect(w).toBeCloseTo(golden.opt.weights[i], 8));
  });
});

/**
 * smartMerge: the union logic for cards/decks/log is still asserted against
 * the original implementation's golden output. `changed` and the settings
 * preference DELIBERATELY diverge from the original — the model is
 * backend-first now (see the header of merge.ts for the rationale).
 */
describe('cloud smartMerge (backend-first)', () => {
  const localA = () =>
    ({
      cards: [
        { id: 'x', q: 'q1', lastReview: 200, reps: 3 },
        { id: 'y', q: 'q2', lastReview: 50, reps: 1 },
      ],
      decks: [{ id: 'd1', name: 'Local name' }],
      log: [
        { id: 'x', ts: 1, g: 3 },
        { id: 'x', ts: 5, g: 1 },
      ],
      settings: { retention: 0.9, currentDeck: 'd1', weights: null },
    }) as unknown as RecallData;
  const cloudA = () =>
    ({
      cards: [
        { id: 'x', q: 'q1', lastReview: 100, reps: 5 },
        { id: 'z', q: 'q3', lastReview: 80, reps: 2 },
      ],
      decks: [
        { id: 'd1', name: 'Cloud name' },
        { id: 'd2', name: 'Cloud only' },
      ],
      log: [
        { id: 'x', ts: 1, g: 3 },
        { id: 'z', ts: 3, g: 4 },
      ],
      settings: { retention: 0.85, currentDeck: 'all', weights: [1, 2, 3] },
    }) as unknown as Partial<RecallData>;

  it('unions cards, decks and review log exactly like the original implementation (golden)', () => {
    const m = smartMerge(localA(), cloudA());
    expect(m.cards).toEqual(golden.mergeA.cards);
    expect(m.decks).toEqual(golden.mergeA.decks);
    expect(m.log).toEqual(golden.mergeA.log);
    expect(m.localNewer).toBe(true);
    expect(m.changed).toBe(true);
  });

  it('prefers cloud settings (backend-first) while deck selection stays per-device', () => {
    const m = smartMerge(localA(), cloudA());
    expect(m.settings.retention).toBe(0.85); // cloud wins
    expect(m.settings.weights).toEqual([1, 2, 3]); // cloud wins
    expect(m.settings.currentDeck).toBe('d1'); // this device keeps its selection
  });

  it('hydrates a fresh device from the cloud (the original model never displayed it)', () => {
    const local = {
      cards: [], decks: [], log: [],
      settings: { retention: 0.9, currentDeck: 'all', weights: null },
    } as unknown as RecallData;
    const cloud = {
      cards: [{ id: 'x', q: 'q1', lastReview: 100, reps: 5 }],
      decks: [{ id: 'd1', name: 'Cloud' }],
      log: [{ id: 'x', ts: 1, g: 3 }],
      settings: { retention: 0.92, currentDeck: 'd1', weights: [9, 8, 7] },
    } as unknown as Partial<RecallData>;
    const m = smartMerge(local, cloud);
    expect(m.changed).toBe(true); // ← the fix: the cloud doc must be applied
    expect(m.localNewer).toBe(false); // nothing to push back
    expect(m.cards).toEqual(cloud.cards);
    expect(m.decks).toEqual(cloud.decks);
    expect(m.log).toEqual(cloud.log);
    expect(m.settings.retention).toBe(0.92);
    expect(m.settings.weights).toEqual([9, 8, 7]);
    expect(m.settings.currentDeck).toBe('all'); // per-device
  });

  it('keeps local personalized weights when the cloud has none, and flags a push', () => {
    const local = {
      cards: [], decks: [], log: [],
      settings: { retention: 0.9, currentDeck: 'all', weights: [5, 6, 7] },
    } as unknown as RecallData;
    const cloud = {
      cards: [], decks: [], log: [],
      settings: { retention: 0.9, currentDeck: 'all', weights: null },
    } as unknown as Partial<RecallData>;
    const m = smartMerge(local, cloud);
    expect(m.settings.weights).toEqual([5, 6, 7]);
    expect(m.localNewer).toBe(true);
  });

  it('reports no change when device and cloud are identical', () => {
    const doc = () => ({
      cards: [{ id: 'x', q: 'q1', lastReview: 1, reps: 1 }],
      decks: [{ id: 'd1', name: 'A' }],
      log: [{ id: 'x', ts: 1, g: 3 }],
      settings: { retention: 0.9, currentDeck: 'all', weights: null },
    });
    const m = smartMerge(doc() as unknown as RecallData, doc() as unknown as Partial<RecallData>);
    expect(m.changed).toBe(false);
    expect(m.localNewer).toBe(false);
  });
});
