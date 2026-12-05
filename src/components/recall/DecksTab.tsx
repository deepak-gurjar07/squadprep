import { useState } from 'react';
import { toast } from 'sonner';
import { ChevronDown, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import { maturity, newSched } from '@/lib/recall/fsrs';
import {
  countsFor, createDeck, deckById, deckName, dueLabel, exportCardsFile, scopeCards, slugify,
} from '@/lib/recall/store';
import { plainText } from '@/lib/recall/richtext';
import type { RecallCard, RecallData } from '@/lib/recall/types';
import { FIELD_LABEL, MINI_DANGER, MINI_DEFAULT, MINI_GO, PANEL, PANEL_H3, PANEL_SUB, SELECT_CLS } from './ui';

interface DecksTabProps {
  data: RecallData;
  mutate: (fn: (cur: RecallData) => RecallData) => void;
  now: number;
  goStudy: () => void;
}

/** The editable content fields of a card — scheduling is never touched here. */
interface CardPatch {
  question: string;
  answer: string;
  explanation: string;
  category: string;
  difficulty: number;
}

export default function DecksTab({ data, mutate, now, goStudy }: DecksTabProps) {
  const all = countsFor(data.cards, 'all', now);
  const [deckQuery, setDeckQuery] = useState('');
  const [openDeckId, setOpenDeckId] = useState<string | null>(null);
  const [editing, setEditing] = useState<RecallCard | null>(null);
  const [deckDialog, setDeckDialog] = useState<
    { mode: 'create'; value: string } | { mode: 'rename'; id: string; value: string } | null
  >(null);
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'delete-deck'; id: string; name: string; total: number }
    | { kind: 'reset-progress' }
    | { kind: 'clear-all' }
    | null
  >(null);
  const filteredDecks = data.decks.filter((d) => d.name.toLowerCase().includes(deckQuery.trim().toLowerCase()));

  const newDeck = () => {
    setDeckDialog({ mode: 'create', value: '' });
  };

  const renameDeck = (id: string) => {
    const d = deckById(data.decks, id);
    if (!d) return;
    setDeckDialog({ mode: 'rename', id, value: d.name });
  };

  const submitDeckDialog = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!deckDialog) return;
    const trimmed = deckDialog.value.trim();
    if (deckDialog.mode === 'create') {
      const d = createDeck(data.decks, trimmed);
      mutate((cur) => ({ ...cur, decks: [...cur.decks, d] }));
      setOpenDeckId(d.id);
      toast.success('Deck created.');
    } else if (trimmed) {
      const targetId = deckDialog.id;
      mutate((cur) => ({ ...cur, decks: cur.decks.map((x) => (x.id === targetId ? { ...x, name: trimmed } : x)) }));
      toast.success('Deck renamed.');
    }
    setDeckDialog(null);
  };

  const deleteDeck = (id: string) => {
    const d = deckById(data.decks, id);
    if (!d) return;
    const c = countsFor(data.cards, id, now);
    setConfirmAction({ kind: 'delete-deck', id, name: d.name, total: c.total });
  };

  const studyDeck = (id: string) => {
    mutate((cur) => ({ ...cur, settings: { ...cur.settings, currentDeck: id } }));
    goStudy();
  };

  const deleteCard = (id: string) => {
    mutate((cur) => ({ ...cur, cards: cur.cards.filter((x) => x.id !== id) }));
  };

  const saveCard = (id: string, patch: CardPatch) => {
    mutate((cur) => ({ ...cur, cards: cur.cards.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
    setEditing(null);
    toast.success('Card updated.');
  };

  const resetProgress = () => {
    setConfirmAction({ kind: 'reset-progress' });
  };

  const clearAll = () => {
    setConfirmAction({ kind: 'clear-all' });
  };

  const executeConfirmAction = () => {
    const action = confirmAction;
    setConfirmAction(null);
    if (!action) return;
    if (action.kind === 'delete-deck') {
      mutate((cur) => ({
        ...cur,
        cards: cur.cards.filter((x) => x.deckId !== action.id),
        decks: cur.decks.filter((x) => x.id !== action.id),
      }));
      if (openDeckId === action.id) setOpenDeckId(null);
      toast.success('Deck deleted.');
    } else if (action.kind === 'reset-progress') {
      mutate((cur) => ({ ...cur, cards: cur.cards.map((c) => ({ ...c, ...newSched() })) }));
      toast.success('Scheduling reset.');
    } else if (action.kind === 'clear-all') {
      mutate((cur) => ({ ...cur, cards: [], decks: [] }));
      setOpenDeckId(null);
      toast.success('Everything cleared.');
    }
  };

  return (
    <div>
      <div className={PANEL}>
        <h3 className={PANEL_H3}>Your decks</h3>
        <p className={cn(PANEL_SUB, 'mb-2')}>
          Tap a deck to browse its cards — tap a card to view or edit it. Each deck studies on its own.
        </p>

        <div className="mb-3 flex flex-wrap gap-2">
          <Button variant="outline" onClick={newDeck}>+ New deck</Button>
          <Button
            variant="outline"
            disabled={!all.total}
            onClick={() => exportCardsFile(data.cards, 'squadprep-all.json')}
          >
            Export all
          </Button>
          <Button variant="outline" disabled={!all.total} onClick={resetProgress}>
            Reset progress
          </Button>
          <Button
            variant="outline"
            disabled={!all.total}
            className="text-destructive hover:border-destructive hover:text-destructive"
            onClick={clearAll}
          >
            Clear all
          </Button>
        </div>

        {data.decks.length > 0 && (
          <div className="relative mb-3">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={deckQuery}
              onChange={(e) => setDeckQuery(e.target.value)}
              placeholder="Search decks…"
              aria-label="Search decks"
              className="pl-9"
            />
          </div>
        )}

        <div className="overflow-hidden rounded-xl border border-border bg-card">
          {!data.decks.length ? (
            <div className="px-4 py-3.5 text-xs text-muted-foreground">No decks yet. Create one, or add cards from the Add tab.</div>
          ) : !filteredDecks.length ? (
            <div className="px-4 py-3.5 text-xs text-muted-foreground">No decks match “{deckQuery.trim()}”.</div>
          ) : (
            filteredDecks.map((d) => {
              const c = countsFor(data.cards, d.id, now);
              const open = openDeckId === d.id;
              const deckCards = open ? scopeCards(data.cards, d.id) : [];
              return (
                <div key={d.id} className="border-t border-border/60 first:border-t-0">
                  <div className="flex flex-col gap-2.5 p-3.5 min-[480px]:flex-row min-[480px]:items-center min-[480px]:px-4">
                    <button
                      type="button"
                      onClick={() => setOpenDeckId(open ? null : d.id)}
                      aria-expanded={open}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <ChevronDown
                        className={cn('h-4 w-4 flex-none text-muted-foreground transition-transform', open && 'rotate-180')}
                      />
                      <span className="min-w-0">
                        <b className="block truncate font-heading text-[15px] font-semibold text-heading">{d.name}</b>
                        <small className="text-xs text-muted-foreground">
                          {c.total} card{c.total === 1 ? '' : 's'} · {c.due} due
                        </small>
                      </span>
                    </button>
                    <div className="grid grid-cols-2 gap-1.5 min-[480px]:flex min-[480px]:flex-wrap min-[480px]:justify-end">
                      <button type="button" className={MINI_GO} onClick={() => studyDeck(d.id)}>Study</button>
                      <button type="button" className={MINI_DEFAULT} onClick={() => renameDeck(d.id)}>Rename</button>
                      <button
                        type="button"
                        className={MINI_DEFAULT}
                        onClick={() => exportCardsFile(scopeCards(data.cards, d.id), `squadprep-${slugify(d.name)}.json`)}
                      >
                        Export
                      </button>
                      <button type="button" className={MINI_DANGER} onClick={() => deleteDeck(d.id)}>Delete</button>
                    </div>
                  </div>

                  {open && (
                    <div className="border-t border-border/60 bg-muted/20 px-3.5 min-[480px]:px-4">
                      {deckCards.length ? (
                        deckCards.map((card) => (
                          <div key={card.id} className="flex items-center gap-2.5 border-t border-border/40 py-2.5 first:border-t-0">
                            <button
                              type="button"
                              onClick={() => setEditing(card)}
                              title="View & edit card"
                              className="min-w-0 flex-1 text-left"
                            >
                              <span className="block truncate text-[13px] text-foreground">{plainText(card.question)}</span>
                              <small className="block text-[11px] text-muted-foreground">
                                {card.category || 'General'} · {maturity(card).label} · {dueLabel(card.due ?? 0, now)}
                              </small>
                            </button>
                            <span className="whitespace-nowrap text-[11px] font-bold text-muted-foreground">{card.reps || 0}×</span>
                            <button
                              type="button"
                              title="Delete card"
                              className="rounded-md px-2 py-1 text-[15px] leading-none text-muted-foreground hover:bg-muted hover:text-destructive"
                              onClick={() => deleteCard(card.id)}
                            >
                              ✕
                            </button>
                          </div>
                        ))
                      ) : (
                        <div className="py-3 text-xs text-muted-foreground">No cards in this deck yet — add some from the Add tab.</div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

      </div>

      <div className="mb-4 grid grid-cols-3 gap-2.5">
        {[
          { v: data.decks.length, l: 'decks' },
          { v: all.total, l: 'cards' },
          { v: data.cards.reduce((a, c) => a + (c.lapses || 0), 0), l: 'lapses' },
        ].map((s) => (
          <div key={s.l} className="rounded-xl border border-border bg-card px-3.5 py-4 text-center">
            <b className="block font-heading text-[28px] font-semibold leading-none text-heading">{s.v}</b>
            <span className="mt-2 block text-[11px] font-bold uppercase tracking-widest text-muted-foreground">{s.l}</span>
          </div>
        ))}
      </div>

      {editing && (
        <CardEditDialog
          key={editing.id}
          card={editing}
          deckLabel={deckName(data.decks, editing.deckId)}
          now={now}
          onClose={() => setEditing(null)}
          onSave={(patch) => saveCard(editing.id, patch)}
        />
      )}

      <Dialog open={Boolean(deckDialog)} onOpenChange={(open) => { if (!open) setDeckDialog(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="font-heading text-xl font-semibold text-heading">
              {deckDialog?.mode === 'rename' ? 'Rename deck' : 'Name your new deck'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={submitDeckDialog} className="space-y-4">
            <Input
              autoFocus
              value={deckDialog?.value ?? ''}
              onChange={(e) => setDeckDialog((prev) => (prev ? { ...prev, value: e.target.value } : prev))}
              placeholder="e.g. Modern History"
              aria-label="Deck name"
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDeckDialog(null)}>Cancel</Button>
              <Button type="submit" className="bg-cta text-cta-foreground hover:bg-cta/90">
                {deckDialog?.mode === 'rename' ? 'Rename' : 'Create deck'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(confirmAction)} onOpenChange={(open) => { if (!open) setConfirmAction(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAction?.kind === 'delete-deck'
                ? `Delete deck "${confirmAction.name}"?`
                : confirmAction?.kind === 'reset-progress'
                  ? 'Reset scheduling progress?'
                  : 'Delete every card in every deck?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAction?.kind === 'delete-deck'
                ? `This will permanently delete "${confirmAction.name}" and its ${confirmAction.total} card${confirmAction.total === 1 ? '' : 's'}. This can't be undone.`
                : confirmAction?.kind === 'reset-progress'
                  ? 'Every card in every deck will go back to "new". Your review history is kept.'
                  : "This will permanently delete every card and deck in Recall. This can't be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={executeConfirmAction}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {confirmAction?.kind === 'reset-progress' ? 'Reset' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function CardEditDialog({
  card, deckLabel, now, onSave, onClose,
}: {
  card: RecallCard;
  deckLabel: string;
  now: number;
  onSave: (patch: CardPatch) => void;
  onClose: () => void;
}) {
  const [question, setQuestion] = useState(card.question);
  const [answer, setAnswer] = useState(card.answer);
  const [explanation, setExplanation] = useState(card.explanation ?? '');
  const [category, setCategory] = useState(card.category ?? 'General');
  const [difficulty, setDifficulty] = useState(String(card.difficulty ?? 1));

  const m = maturity(card);
  const reps = card.reps || 0;

  const save = () => {
    if (!question.trim() || !answer.trim()) {
      toast.error('Question and answer are required.');
      return;
    }
    onSave({
      question,
      answer,
      explanation,
      category: category.trim() || 'General',
      difficulty: Number(difficulty) || 1,
    });
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader className="text-left">
          <DialogTitle className="font-heading text-xl font-semibold text-heading">Edit card</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <label htmlFor="card-question" className={FIELD_LABEL}>Question</label>
            <Textarea id="card-question" value={question} onChange={(e) => setQuestion(e.target.value)} className="min-h-[70px] text-sm" />
          </div>
          <div>
            <label htmlFor="card-answer" className={FIELD_LABEL}>Answer</label>
            <Textarea id="card-answer" value={answer} onChange={(e) => setAnswer(e.target.value)} className="min-h-[70px] text-sm" />
          </div>
          <div>
            <label htmlFor="card-explanation" className={FIELD_LABEL}>Why (explanation)</label>
            <Textarea id="card-explanation" value={explanation} onChange={(e) => setExplanation(e.target.value)} className="min-h-[60px] text-sm" />
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="min-w-[160px] flex-1">
              <label htmlFor="card-category" className={FIELD_LABEL}>Category</label>
              <Input id="card-category" value={category} onChange={(e) => setCategory(e.target.value)} />
            </div>
            <div>
              <label htmlFor="card-difficulty" className={FIELD_LABEL}>Difficulty</label>
              <select id="card-difficulty" className={SELECT_CLS} value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {deckLabel} · {m.label} · {dueLabel(card.due ?? 0, now)} · {reps} review{reps === 1 ? '' : 's'} — editing text
            never changes the review schedule.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button className="bg-cta text-cta-foreground hover:bg-cta/90" onClick={save}>Save changes</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
