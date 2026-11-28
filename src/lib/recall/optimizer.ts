/**
 * FSRS weight optimizer — VERBATIM port from the original static page.
 * Fits the first 17 FSRS-4.5 weights to the user's own review log by
 * minimizing log-loss with finite-difference gradients + Adam.
 *
 * Only structural change: the review log and current weights are passed in
 * instead of read from a global `state`. Golden tests assert the fitted
 * weights match the original implementation exactly.
 */
import { W } from './fsrs';
import type { ReviewLogEntry } from './types';

const DECAY = -0.5;
const FACTOR = 19 / 81;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/* Per-weight fit bounds (17 tuned weights; the last 2 of W are untouched). */
const LO = [0.01, 0.01, 0.01, 0.01, 1, 0.01, 0.01, 0.01, 0, 0, 0.01, 0.01, 0.01, 0.01, 0, 0, 1];
const HI = [100, 100, 100, 100, 10, 4, 4, 0.75, 4.5, 0.8, 3.5, 5, 0.25, 0.9, 4, 1, 6];
const clampW = (j: number, x: number) => Math.min(HI[j], Math.max(LO[j], x));

const _R = (t: number, S: number) => Math.pow(1 + (FACTOR * t) / S, DECAY);
const _initS = (w: number[], G: number) => w[G - 1];
const _initD = (w: number[], G: number) => clamp(w[4] - Math.exp(w[5] * (G - 1)) + 1, 1, 10);
function _nextD(w: number[], D: number, G: number) {
  const n = D - w[6] * (G - 3);
  const t0 = clamp(w[4] - Math.exp(w[5] * 3) + 1, 1, 10);
  return clamp(w[7] * t0 + (1 - w[7]) * n, 1, 10);
}
function _recallS(w: number[], D: number, S: number, R: number, G: number) {
  const h = G === 2 ? w[15] : 1,
    e = G === 4 ? w[16] : 1;
  return clamp(S * (Math.exp(w[8]) * (11 - D) * Math.pow(S, -w[9]) * (Math.exp(w[10] * (1 - R)) - 1) * h * e + 1), 0.01, 36500);
}
function _forgetS(w: number[], D: number, S: number, R: number) {
  return clamp(Math.min(S, w[11] * Math.pow(D, -w[12]) * (Math.pow(S + 1, w[13]) - 1) * Math.exp(w[14] * (1 - R))), 0.01, 36500);
}

export interface SeqStep {
  g: number;
  t: number | null;
}

/** Group the flat review log into one grade/elapsed-time sequence per card. */
export function buildSeqs(log: ReviewLogEntry[]): SeqStep[][] {
  const byId: Record<string, ReviewLogEntry[]> = {};
  for (const e of log) {
    (byId[e.id] || (byId[e.id] = [])).push(e);
  }
  const seqs: SeqStep[][] = [];
  for (const id in byId) {
    const arr = byId[id].slice().sort((a, b) => a.ts - b.ts);
    seqs.push(arr.map((e) => ({ g: e.g, t: e.dt })));
  }
  return seqs;
}

export interface EvalResult {
  /** Mean log-loss over scorable reviews (lower = better predictions). */
  loss: number;
  /** Number of scorable reviews (spaced >= 1 day apart). */
  n: number;
  /** Measured recall rate on those reviews. */
  act: number;
  /** Model-predicted recall rate on those reviews. */
  pred: number;
}

export function evaluate(w: number[], seqs: SeqStep[][]): EvalResult {
  let L = 0, n = 0, act = 0, pred = 0;
  for (const seq of seqs) {
    if (!seq.length) continue;
    let S = _initS(w, seq[0].g),
      D = _initD(w, seq[0].g);
    for (let i = 1; i < seq.length; i++) {
      const t = seq[i].t, G = seq[i].g;
      const r = clamp(_R(t == null ? 0 : t, S), 1e-4, 1 - 1e-4);
      if (t != null && t >= 1) {
        const y = G === 1 ? 0 : 1;
        L += -(y * Math.log(r) + (1 - y) * Math.log(1 - r));
        act += y; pred += r; n++;
      }
      if (G === 1) S = _forgetS(w, D, S, r);
      else S = _recallS(w, D, S, r, G);
      D = _nextD(w, D, G);
    }
  }
  return { loss: n ? L / n : Infinity, n, act: n ? act / n : 0, pred: n ? pred / n : 0 };
}

export function scorableCount(seqs: SeqStep[][]): number {
  let n = 0;
  for (const s of seqs) {
    for (let i = 1; i < s.length; i++) {
      if (s[i].t != null && (s[i].t as number) >= 1) n++;
    }
  }
  return n;
}

export interface OptimizeResult {
  weights: number[];
  startLoss: number;
  endLoss: number;
  n: number;
}

export async function optimize(
  log: ReviewLogEntry[],
  currentWeights: number[] | null,
  onProgress?: (p: number, cur: number, start: number) => void,
): Promise<OptimizeResult> {
  const seqs = buildSeqs(log);
  const n = scorableCount(seqs);
  const p = (currentWeights ? currentWeights : W).slice();
  let best = p.slice(),
    bestLoss = evaluate(p, seqs).loss;
  const startLoss = bestLoss;
  const m = new Array(17).fill(0),
    v = new Array(17).fill(0);
  const b1 = 0.9, b2 = 0.999, lr = 0.08, iters = 70;
  for (let it = 1; it <= iters; it++) {
    const baseLoss = evaluate(p, seqs).loss;
    const grad = new Array(17).fill(0);
    for (let j = 0; j < 17; j++) {
      const e = 1e-4 * (Math.abs(p[j]) + 1);
      const old = p[j];
      p[j] = clampW(j, old + e);
      grad[j] = (evaluate(p, seqs).loss - baseLoss) / e;
      p[j] = old;
    }
    for (let j = 0; j < 17; j++) {
      m[j] = b1 * m[j] + (1 - b1) * grad[j];
      v[j] = b2 * v[j] + (1 - b2) * grad[j] * grad[j];
      const mh = m[j] / (1 - Math.pow(b1, it)),
        vh = v[j] / (1 - Math.pow(b2, it));
      p[j] = clampW(j, p[j] - (lr * mh) / (Math.sqrt(vh) + 1e-8));
    }
    const cur = evaluate(p, seqs).loss;
    if (cur < bestLoss) {
      bestLoss = cur;
      best = p.slice();
    }
    if (onProgress) onProgress(it / iters, cur, startLoss);
    if (it % 3 === 0) await new Promise((r) => setTimeout(r));
  }
  return { weights: best, startLoss, endLoss: bestLoss, n };
}
