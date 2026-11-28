import { useRef, useState, type ChangeEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { createDeck, deckName, mergeCards } from '@/lib/recall/store';
import { PROMPT } from '@/lib/recall/prompt';
import type { RecallData } from '@/lib/recall/types';
import { FIELD_LABEL, PANEL, PANEL_H3, PANEL_SUB, SELECT_CLS } from './ui';

interface AddTabProps {
  data: RecallData;
  mutate: (fn: (cur: RecallData) => RecallData) => void;
  /** Called after a successful import so the page can jump to Study. */
  onImported: () => void;
}

const PLACEHOLDER = `[
  {
    "question": "A clear, self-contained recall prompt.",
    "answer": "The answer, with **bold** key term.\\nTrap: the mistake to avoid.",
    "explanation": "A sentence or two on why this is correct.",
    "category": "Subject > Topic",
    "difficulty": 3
  }
]`;

export default function AddTab({ data, mutate, onImported }: AddTabProps) {
  const validCurrent =
    data.settings.currentDeck !== 'all' && data.decks.some((d) => d.id === data.settings.currentDeck);
  const [choose, setChoose] = useState<string>(() =>
    validCurrent ? data.settings.currentDeck : data.decks[0]?.id ?? '__new__',
  );
  const [newName, setNewName] = useState('');
  const [paste, setPaste] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  // A deck deleted (or merged away) while this tab is open falls back to "new".
  const safeChoose = choose === '__new__' || data.decks.some((d) => d.id === choose) ? choose : '__new__';

  const importText = (text: string) => {
    if (!text || !text.trim()) {
      toast.error('Paste some JSON first.');
      return;
    }
    let arr: unknown[];
    try {
      const parsed: unknown = JSON.parse(text);
      arr = Array.isArray(parsed) ? parsed : (parsed as { cards?: unknown[] })?.cards ?? [parsed];
    } catch {
      toast.error("That isn't valid JSON. Paste the array your AI returned.");
      return;
    }
    let deckId = safeChoose;
    let decks = data.decks;
    if (deckId === '__new__') {
      const d = createDeck(decks, newName);
      decks = [...decks, d];
      deckId = d.id;
    }
    const res = mergeCards(data.cards, arr, deckId);
    if (!res) {
      toast.error('No valid cards — need question + answer fields.');
      return;
    }
    mutate((cur) => ({ ...cur, cards: res.cards, decks, settings: { ...cur.settings, currentDeck: deckId } }));
    toast.success(
      `Added ${res.added} card${res.added === 1 ? '' : 's'} to ${deckName(decks, deckId)}${
        res.dup ? ` (${res.dup} duplicate skipped)` : ''
      }.`,
    );
    onImported();
  };

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => importText(String(r.result));
    r.readAsText(f);
    e.target.value = '';
  };

  return (
    <div>
      <div className={PANEL}>
        <h3 className={PANEL_H3}>Add cards</h3>
        <p className={PANEL_SUB}>Choose which deck to add to (or make a new one), then paste the JSON your AI chat produced.</p>

        <label htmlFor="recall-deck-choose" className={FIELD_LABEL}>
          Deck
        </label>
        <select
          id="recall-deck-choose"
          className={`${SELECT_CLS} w-full`}
          value={safeChoose}
          onChange={(e) => setChoose(e.target.value)}
        >
          {data.decks.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
          <option value="__new__">+ Create new deck</option>
        </select>
        {safeChoose === '__new__' && (
          <Input
            className="mt-2.5"
            placeholder="Name your new deck (e.g. Organic Chemistry)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
        )}

        <label htmlFor="recall-paste" className={`${FIELD_LABEL} mt-3.5`}>
          Cards JSON
        </label>
        <Textarea
          id="recall-paste"
          className="min-h-[150px] font-mono text-xs leading-relaxed"
          placeholder={PLACEHOLDER}
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button className="bg-cta text-cta-foreground hover:bg-cta/90" onClick={() => importText(paste)}>
            Add to deck
          </Button>
          <Button variant="outline" onClick={() => fileRef.current?.click()}>
            Upload file
          </Button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={onFile} />
        </div>
      </div>

      <div className={PANEL}>
        <h3 className={PANEL_H3}>Master prompt</h3>
        <p className={PANEL_SUB}>Paste this into any AI chat, then your quiz mistakes underneath it.</p>
        <pre className="m-0 max-h-60 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/50 p-3.5 font-mono text-[11.5px] leading-relaxed text-foreground">
          {PROMPT}
        </pre>
        <div className="mt-3">
          <Button
            variant="outline"
            onClick={() => {
              navigator.clipboard?.writeText(PROMPT);
              toast.success('Prompt copied.');
            }}
          >
            Copy prompt
          </Button>
        </div>
      </div>
    </div>
  );
}
