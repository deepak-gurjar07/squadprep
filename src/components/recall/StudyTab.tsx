import { useEffect, useState, type MutableRefObject } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { DAY, GRADE_KEYS, GRADE_NUM, activeWeights, maturity, projectFSRS } from '@/lib/recall/fsrs';
import { buildQueue, deckName, scopeCards } from '@/lib/recall/store';
import { parseAnswerSections, parseQuestionParts, rich } from '@/lib/recall/richtext';
import type { GradeKey, RecallData } from '@/lib/recall/types';
import { BADGE, OLIVE_TEXT, RICH_BODY, RICH_NEUTRAL } from './ui';
import DeckPicker from './DeckPicker';

interface StudyTabProps {
  data: RecallData;
  mutate: (fn: (cur: RecallData) => RecallData) => void;
  /** Validated deck scope ("all" or an existing deck id). */
  scope: string;
  now: number;
  setNow: (n: number) => void;
  reviewed: number;
  onReviewed: () => void;
  /** Owned by the page: pauses the due-count tick while a card is flipped. */
  flippedRef: MutableRefObject<boolean>;
  /** False while the How-to dialog is open so Space/1-4 don't grade underneath it. */
  hotkeysEnabled: boolean;
  goAdd: () => void;
}

const FACE =
  'absolute inset-0 flex flex-col overflow-auto rounded-xl border border-border bg-card p-6 shadow-sm [backface-visibility:hidden] sm:p-7';
const METER_TAG = 'whitespace-nowrap text-[11px] font-bold uppercase tracking-wider text-muted-foreground';
const GRADE_LABEL: Record<GradeKey, string> = { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' };
const GRADE_TOP: Record<GradeKey, string> = {
  again: 'border-t-destructive',
  hard: 'border-t-warning',
  good: 'border-t-primary',
  easy: 'border-t-success',
};
const GRADE_TEXT: Record<GradeKey, string> = {
  again: 'text-destructive',
  hard: 'text-warning',
  good: 'text-primary',
  easy: 'text-success',
};

export default function StudyTab({
  data, mutate, scope, now, setNow, reviewed, onReviewed, flippedRef, hotkeysEnabled, goAdd,
}: StudyTabProps) {
  const [flipped, setFlippedState] = useState(false);
  const [whyOpen, setWhyOpen] = useState(false);

  const aw = activeWeights(data.settings);
  const { queue, counts } = buildQueue(data.cards, scope, now);
  const card = queue[0];
  const cardId = card?.id;

  const setFlipped = (f: boolean) => {
    setFlippedState(f);
    flippedRef.current = f;
  };

  // Never leave the page-level tick paused after this tab unmounts.
  useEffect(() => {
    const ref = flippedRef;
    return () => {
      ref.current = false;
    };
  }, [flippedRef]);

  // A different card coming to the front always starts question-side up.
  useEffect(() => {
    setFlippedState(false);
    flippedRef.current = false;
    setWhyOpen(false);
  }, [cardId, flippedRef]);

  const doFlip = () => {
    if (card) setFlipped(!flipped);
  };

  const grade = (key: GradeKey) => {
    if (!card) return;
    const t = Date.now();
    const proj = projectFSRS(card, t, data.settings.retention, aw);
    const patch = proj[key].patch;
    const dt = card.lastReview ? (t - card.lastReview) / DAY : null;
    mutate((cur) => {
      let log = [...cur.log, { id: card.id, ts: t, g: GRADE_NUM[key], dt }];
      if (log.length > 20000) log = log.slice(-20000);
      return {
        ...cur,
        cards: cur.cards.map((c) => (c.id === card.id ? { ...c, ...patch } : c)),
        log,
      };
    });
    onReviewed();
    setFlipped(false);
    setWhyOpen(false);
    setNow(t);
  };

  // space/enter = flip · 1-4 = grade · w = why (ignored while typing or in dialogs)
  useEffect(() => {
    if (!hotkeysEnabled) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /input|textarea|select/i.test(t.tagName)) return;
      if (!card) return;
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        doFlip();
      } else if (flipped && (e.key === 'w' || e.key === 'W')) {
        e.preventDefault();
        setWhyOpen((o) => !o);
      } else if (flipped && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        grade(GRADE_KEYS[+e.key - 1]);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const deckbar = (
    <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
      {data.decks.length ? (
        <DeckPicker
          decks={data.decks}
          cards={data.cards}
          now={now}
          value={scope}
          onChange={(id) => mutate((cur) => ({ ...cur, settings: { ...cur.settings, currentDeck: id } }))}
        />
      ) : (
        <span />
      )}
      <span className={BADGE}>FSRS · {Math.round(data.settings.retention * 100)}%</span>
    </div>
  );

  const countsRow = (
    <div className="mb-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[15px] font-bold text-heading">
      <span className={cn('inline-flex items-center gap-1.5', !counts.neu && 'text-muted-foreground opacity-50')}>
        <i className="h-2 w-2 rounded-full bg-primary" />
        {counts.neu} new
      </span>
      <span className={cn('inline-flex items-center gap-1.5', !counts.learn && 'text-muted-foreground opacity-50')}>
        <i className="h-2 w-2 rounded-full bg-destructive" />
        {counts.learn} learning
      </span>
      <span className={cn('inline-flex items-center gap-1.5', !counts.review && 'text-muted-foreground opacity-50')}>
        <i className="h-2 w-2 rounded-full bg-success" />
        {counts.review} due
      </span>
    </div>
  );

  if (!card) {
    const noDecks = data.decks.length === 0;
    const scopeEmpty = scopeCards(data.cards, scope).length === 0;
    let h: string, p: string;
    if (noDecks) {
      h = 'No decks yet';
      p = 'Generate cards from your quiz mistakes in any AI chat, then paste the JSON in the Add tab and name your first deck.';
    } else if (scopeEmpty) {
      h = 'This deck is empty';
      p = 'Add cards to it from the Add tab, or pick another deck above.';
    } else {
      h = 'All caught up';
      p = 'Nothing is due in this selection right now. Learning cards return on their own — check back shortly, or switch decks.';
    }
    return (
      <div>
        {deckbar}
        {countsRow}
        <div className="rounded-xl border border-dashed border-input px-6 py-12 text-center">
          <h3 className="mb-2 font-heading text-xl font-semibold text-heading">{h}</h3>
          <p className="mx-auto mb-5 max-w-md text-sm leading-relaxed text-muted-foreground">{p}</p>
          <Button onClick={goAdd} className="bg-cta text-cta-foreground hover:bg-cta/90">
            Add cards
          </Button>
        </div>
      </div>
    );
  }

  const m = maturity(card);
  const projections = flipped ? projectFSRS(card, now, data.settings.retention, aw) : null;
  const backTag = `S ${card.S ? card.S.toFixed(1) : '—'}d · D ${card.D ? card.D.toFixed(1) : '—'}`;
  const qParts = parseQuestionParts(card.question);
  const aParts = parseAnswerSections(card.answer);

  return (
    <div>
      {deckbar}
      {countsRow}

      <div className="mb-4 [perspective:1800px]">
        <div
          aria-live="polite"
          className={cn(
            'relative min-h-[360px] cursor-pointer transition-transform [transition-duration:550ms] [transition-timing-function:cubic-bezier(.2,.72,.18,1)] [transform-style:preserve-3d] motion-reduce:transition-none',
            flipped && '[transform:rotateY(180deg)]',
          )}
          onClick={() => {
            // Flips both ways — but never while the user is selecting text
            // to copy an answer.
            if (window.getSelection()?.toString()) return;
            doFlip();
          }}
        >
          {/* front */}
          <div className={FACE}>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary">
                {deckName(data.decks, card.deckId)}
              </span>
              <span className="rounded-md border border-border bg-muted px-2.5 py-1 text-[11px] font-bold text-heading">
                {card.category || 'General'}
              </span>
              <span className="ml-auto flex gap-1" title={`Difficulty ${card.difficulty || 1}/5`}>
                {[1, 2, 3, 4, 5].map((i) => (
                  <i
                    key={i}
                    className={cn('h-1.5 w-1.5 rounded-full', i <= (card.difficulty || 1) ? 'bg-secondary dark:bg-[hsl(70_40%_52%)]' : 'bg-border')}
                  />
                ))}
              </span>
            </div>
            <div className="my-auto">
              {qParts.context && (
                <div className={cn('mb-2 text-[11px] font-bold uppercase tracking-[0.14em]', OLIVE_TEXT)}>
                  {qParts.context}
                </div>
              )}
              <div
                className={cn('font-heading text-[21px] font-medium leading-[1.35] text-heading sm:text-[23px]', RICH_NEUTRAL)}
                dangerouslySetInnerHTML={{ __html: rich(qParts.body) }}
              />
            </div>
            <div className="mt-auto flex items-center gap-2.5 pt-4">
              <span className={METER_TAG}>{m.label}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-secondary dark:bg-[hsl(70_40%_45%)]" style={{ width: `${m.pct}%` }} />
              </div>
            </div>
          </div>

          {/* back */}
          <div className={cn(FACE, '[transform:rotateY(180deg)]')}>
            <div
              className={cn(
                "mb-3 inline-flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.16em] after:h-px after:w-6 after:bg-secondary/40 after:content-['']",
                OLIVE_TEXT,
              )}
            >
              Answer
            </div>
            <div
              className="mb-3 font-heading text-base italic leading-snug text-muted-foreground [&_strong]:text-foreground"
              dangerouslySetInnerHTML={{ __html: rich(qParts.body) }}
            />
            <div
              className={cn('text-[16px] leading-[1.62] text-foreground', RICH_BODY)}
              dangerouslySetInnerHTML={{ __html: rich(aParts.core) }}
            />
            {(aParts.memory || aParts.trap) && (
              <div className="mt-3.5 space-y-2">
                {aParts.memory && (
                  <div className="rounded-lg border border-secondary/30 bg-secondary/10 px-3 py-2 text-[13.5px] leading-relaxed text-foreground">
                    <span className={cn('mr-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em]', OLIVE_TEXT)}>
                      Memory
                    </span>
                    <span className={RICH_NEUTRAL} dangerouslySetInnerHTML={{ __html: rich(aParts.memory) }} />
                  </div>
                )}
                {aParts.trap && (
                  <div className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-[13.5px] leading-relaxed text-foreground">
                    <span className="mr-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-warning">
                      Trap
                    </span>
                    <span className={RICH_NEUTRAL} dangerouslySetInnerHTML={{ __html: rich(aParts.trap) }} />
                  </div>
                )}
              </div>
            )}
            {card.explanation ? (
              // Reading or toggling the explanation must never flip the card.
              <div className="mt-4 cursor-auto border-t border-dashed border-border pt-3.5" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className={cn('inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] hover:brightness-125', OLIVE_TEXT)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setWhyOpen((o) => !o);
                  }}
                >
                  <span className={cn('text-[9px] transition-transform', whyOpen && 'rotate-90')}>▸</span> Why?
                </button>
                {whyOpen && (
                  <div
                    className={cn('mt-2.5 text-sm leading-[1.62] text-foreground [&_strong]:text-heading', RICH_NEUTRAL)}
                    dangerouslySetInnerHTML={{ __html: rich(card.explanation) }}
                  />
                )}
              </div>
            ) : null}
            <div className="mt-auto flex items-center gap-2.5 pt-4">
              <span className={METER_TAG}>{backTag}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-secondary dark:bg-[hsl(70_40%_45%)]" style={{ width: `${m.pct}%` }} />
              </div>
              <span className={METER_TAG}>{card.reps || 0} reviews</span>
            </div>
          </div>
        </div>
      </div>

      {!flipped ? (
        <Button className="h-auto w-full py-3.5 text-[15px]" onClick={doFlip}>
          Show answer <span className="ml-1 text-xs font-normal opacity-70">space</span>
        </Button>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {GRADE_KEYS.map((k, i) => (
            <button
              key={k}
              type="button"
              onClick={() => grade(k)}
              className={cn(
                'flex flex-col items-center gap-0.5 rounded-lg border border-border border-t-[3px] bg-card px-1.5 pb-2.5 pt-2 transition hover:-translate-y-px hover:bg-muted active:translate-y-0',
                GRADE_TOP[k],
              )}
            >
              <b className={cn('text-sm font-bold', GRADE_TEXT[k])}>{GRADE_LABEL[k]}</b>
              <span className="text-xs font-semibold text-muted-foreground">{projections?.[k].label}</span>
              <kbd className="mt-0.5 rounded border border-border px-1 text-[9px] text-muted-foreground">{i + 1}</kbd>
            </button>
          ))}
        </div>
      )}

      <div className="mt-3.5 text-center text-[11px] text-muted-foreground">
        tap or space to flip · 1–4 to grade{card.explanation ? ' · w for why' : ''} · {reviewed} reviewed this session
      </div>
    </div>
  );
}
