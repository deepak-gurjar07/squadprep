/**
 * FSRS-4.5 scheduler — VERBATIM port of the math from the original static
 * page (public/recall/index.html). The only structural change is that the
 * active weights are passed as a parameter instead of read from a module
 * global. Do not "clean up" expressions: operation order is part of the
 * contract — the golden tests in __tests__/fsrs.test.ts assert numeric
 * equivalence with the original implementation.
 */
import type { CardState, Grade, GradeKey, RecallCard, RecallSettings } from './types';

export const MIN = 60000;
export const DAY = 86400000;

/** FSRS-4.5 default (population-average) weights. */
export const W = [
  0.4072, 1.1829, 3.1262, 15.4722, 7.2102, 0.5316, 1.0651, 0.0234, 1.616, 0.1544,
  1.0824, 1.9813, 0.0953, 0.2975, 2.2042, 0.2407, 2.9466, 0.5034, 0.6567,
];

const DECAY = -0.5;
const FACTOR = 19 / 81;

const clampS = (s: number) => Math.min(36500, Math.max(0.01, s));
const clampD = (d: number) => Math.min(10, Math.max(1, d));

/** Retrievability after t days for a memory of stability S. */
export const fsrsR = (t: number, S: number) => Math.pow(1 + (FACTOR * t) / S, DECAY);
const fsrsIv = (S: number, req: number) => (S / FACTOR) * (Math.pow(req, 1 / DECAY) - 1);
const initS = (w: number[], G: Grade) => w[G - 1];
const initD = (w: number[], G: Grade) => clampD(w[4] - Math.exp(w[5] * (G - 1)) + 1);
function nextD(w: number[], D: number, G: Grade) {
  const n = D - w[6] * (G - 3);
  return clampD(w[7] * initD(w, 4) + (1 - w[7]) * n);
}
function recallS(w: number[], D: number, S: number, R: number, G: Grade) {
  const hard = G === 2 ? w[15] : 1,
    easy = G === 4 ? w[16] : 1;
  return clampS(S * (Math.exp(w[8]) * (11 - D) * Math.pow(S, -w[9]) * (Math.exp(w[10] * (1 - R)) - 1) * hard * easy + 1));
}
function forgetS(w: number[], D: number, S: number, R: number) {
  return clampS(Math.min(S, w[11] * Math.pow(D, -w[12]) * (Math.pow(S + 1, w[13]) - 1) * Math.exp(w[14] * (1 - R))));
}

export const GRADE_KEYS: GradeKey[] = ['again', 'hard', 'good', 'easy'];
export const GRADE_NUM: Record<GradeKey, Grade> = { again: 1, hard: 2, good: 3, easy: 4 };

/** Fields projectFSRS reads off a card; a full RecallCard always satisfies it. */
export type SchedInput = Pick<RecallCard, 'S' | 'D' | 'lastReview' | 'reps' | 'lapses'>;

export interface SchedPatch {
  S: number;
  D: number;
  state: CardState;
  interval: number;
  due: number;
  lastReview: number;
  reps: number;
  lapses: number;
}

export interface GradeProjection {
  label: string;
  patch: SchedPatch;
}

export type Projections = Record<GradeKey, GradeProjection>;

/** For each of the four grades, the next schedule the card would get. */
export function projectFSRS(card: SchedInput, now: number, req: number, w: number[] = W): Projections {
  const fresh = card.S == null;
  const out = {} as Projections;
  for (const key of GRADE_KEYS) {
    const G = GRADE_NUM[key];
    let S: number, D: number, due: number, state: CardState, interval: number;
    if (fresh) {
      S = initS(w, G);
      D = initD(w, G);
    } else {
      const elapsed = Math.max(0, (now - (card.lastReview || now)) / DAY);
      const R = fsrsR(elapsed, card.S as number);
      D = nextD(w, card.D as number, G);
      S = G === 1 ? forgetS(w, card.D as number, card.S as number, R) : recallS(w, card.D as number, card.S as number, R, G);
    }
    if (G === 1) {
      state = 'relearning';
      interval = 0;
      due = now + 10 * MIN;
    } else {
      state = 'review';
      interval = Math.max(1, Math.round(fsrsIv(S, req)));
      due = now + interval * DAY;
    }
    out[key] = {
      label: fmtDelta(due - now),
      patch: {
        S, D, state, interval, due, lastReview: now,
        reps: (card.reps || 0) + (G > 1 ? 1 : 0),
        lapses: (card.lapses || 0) + (G === 1 ? 1 : 0),
      },
    };
  }
  return out;
}

/** The weights the scheduler should run with: personalized if valid, else default. */
export function activeWeights(settings: RecallSettings): number[] {
  return settings.weights && settings.weights.length === W.length ? settings.weights.slice() : W.slice();
}

/* ---------- formatting ---------- */
export function fmtMins(m: number): string {
  if (m < 1) return '<1m';
  if (m < 60) return Math.round(m) + 'm';
  const h = m / 60;
  if (h < 24) return Math.round(h) + 'h';
  const d = h / 24;
  if (d < 30) return Math.round(d) + 'd';
  const mo = d / 30;
  if (mo < 12) return mo.toFixed(mo < 10 ? 1 : 0) + 'mo';
  return (d / 365).toFixed(1) + 'y';
}
export const fmtDelta = (ms: number) => fmtMins(ms / MIN);

/* ---------- card maturity (for the progress meter) ---------- */
export function maturity(c: Pick<RecallCard, 'state' | 'interval'> | null | undefined): { label: string; pct: number } {
  if (!c) return { label: '—', pct: 0 };
  if (!c.state || c.state === 'new') return { label: 'new', pct: 0 };
  if (c.state === 'learning') return { label: 'learning', pct: 18 };
  if (c.state === 'relearning') return { label: 'relearning', pct: 28 };
  const d = c.interval || 0;
  if (d < 21) return { label: 'young', pct: Math.min(60, 30 + d * 1.4) };
  return { label: 'mature', pct: Math.min(100, 62 + Math.log2(Math.max(2, d)) * 5) };
}

/** Scheduling fields for a brand-new (never studied) card. */
export function newSched() {
  return { state: 'new' as CardState, interval: 0, reps: 0, lapses: 0, due: 0, lastReview: null, S: null, D: null };
}
