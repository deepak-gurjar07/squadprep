/**
 * Pure Recall document merge helper used for Smart-Merge JSON backup imports.
 * No I/O or external dependencies.
 *
 * The union logic for cards / decks / review log is ported unchanged from
 * the original static page (and still golden-tested against it):
 * - cards: union by id; local wins on strictly newer lastReview, or equal
 *   time with more reps
 * - decks: union by id; the cloud's name wins for decks both sides have
 * - log: concat + dedupe by (id, ts) — append-only, review history is never lost
 *
 * Two DELIBERATE divergences from the original make the model backend-first:
 * 1. `changed` now means "the merged doc differs from what THIS DEVICE has".
 *    The original compared against the CLOUD copy, so a fresh device that
 *    pulled a full cloud doc computed changed=false and never displayed it —
 *    the classic "sync isn't working" symptom.
 * 2. Settings prefer the CLOUD copy (retention, weights) since the backend is
 *    the source of truth. `currentDeck` stays per-device, and local
 *    personalized weights are kept only when the cloud has none — and are
 *    then flagged for push.
 */
import type { RecallData } from './types';

export interface MergeResult extends RecallData {
  /** Does the merged doc differ from this device's copy (needs applying)? */
  changed: boolean;
  /** Did local contribute anything the cloud lacked (needs a push)? */
  localNewer: boolean;
}

export function smartMerge(local: RecallData, cloud: Partial<RecallData>): MergeResult {
  const out = { changed: false, localNewer: false } as MergeResult;
  // cards
  const byId: Record<string, RecallData['cards'][number]> = {};
  (cloud.cards || []).forEach((c) => {
    if (c && c.id) byId[c.id] = c;
  });
  (local.cards || []).forEach((c) => {
    if (!c || !c.id) return;
    const ex = byId[c.id];
    if (!ex) {
      byId[c.id] = c;
      out.localNewer = true;
      return;
    }
    const a = c.lastReview || 0,
      b = ex.lastReview || 0;
    if (a > b || (a === b && (c.reps || 0) > (ex.reps || 0))) {
      byId[c.id] = c;
      out.localNewer = true;
    }
  });
  out.cards = Object.values(byId);
  // decks (union by id; keep existing name, fill from local if missing)
  const dById: Record<string, RecallData['decks'][number]> = {};
  (cloud.decks || []).forEach((d) => {
    if (d && d.id) dById[d.id] = d;
  });
  (local.decks || []).forEach((d) => {
    if (d && d.id && !dById[d.id]) {
      dById[d.id] = d;
      out.localNewer = true;
    }
  });
  out.decks = Object.values(dById);
  // log: concat + dedupe by id|ts (append-only => never lose review history)
  const seen = new Set<string>();
  const log: RecallData['log'] = [];
  ([] as RecallData['log']).concat(cloud.log || [], local.log || []).forEach((e) => {
    if (!e) return;
    const k = (e.id || '') + '|' + (e.ts || '');
    if (seen.has(k)) return;
    seen.add(k);
    log.push(e);
  });
  log.sort((x, y) => (x.ts || 0) - (y.ts || 0));
  if (log.length !== (cloud.log || []).length) out.localNewer = out.localNewer || log.length > (cloud.log || []).length;
  out.log = log;
  // settings: backend-first — the cloud copy wins (retention, weights),
  // except currentDeck which is a per-device preference. Local personalized
  // weights survive only when the cloud has none, and then need a push.
  out.settings = { ...local.settings, ...(cloud.settings || {}) };
  if (local.settings.currentDeck) out.settings.currentDeck = local.settings.currentDeck;
  if (!out.settings.weights && local.settings.weights) {
    out.settings.weights = local.settings.weights;
    out.localNewer = true;
  }
  // does the merged result differ from what this device currently shows?
  out.changed =
    JSON.stringify(out.cards) !== JSON.stringify(local.cards || []) ||
    JSON.stringify(out.decks) !== JSON.stringify(local.decks || []) ||
    out.log.length !== (local.log || []).length ||
    JSON.stringify(out.settings) !== JSON.stringify(local.settings || {});
  return out;
}
