import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Loader2, Settings2, Sparkles, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { createDeck, deckName, mergeCards } from '@/lib/recall/store';
import { PROMPT } from '@/lib/recall/prompt';
import type { RecallData } from '@/lib/recall/types';
import { parseRecallCardsJson, type RecallQuestion } from '@/lib/recall-export';
import {
  BYOK_CONFIG_EVENT,
  BYOK_PROVIDERS,
  callByokCompletion,
  convertMistakesWithByok,
  getByokConfig,
  isByokConfigured,
  type BatchConvertProgress,
} from '@/lib/ai/byokClient';
import ByokSettingsCard from '@/components/ai/ByokSettingsCard';
import { FIELD_LABEL, PANEL, PANEL_H3, PANEL_SUB, SELECT_CLS } from './ui';

interface AddTabProps {
  data: RecallData;
  mutate: (fn: (cur: RecallData) => RecallData) => void;
  /** Called after a successful import so the page can jump to Study. */
  onImported: () => void;
}

const PLACEHOLDER = `[
  {
    "question": "[Polity · 1976 Emergency] Which Amendment added the Fundamental Duties?",
    "answer": "**42nd Amendment (1976)**\\nMemory: 4+2 = 6 -> 197**6**; 4+4 = 8 -> 197**8** (44th).\\nTrap: 44th Amendment (1978) moved Right to Property, not Duties.",
    "explanation": "Inserted Article 51A under Part IV-A on the Swaran Singh Committee's recommendation.",
    "category": "Polity > Amendments",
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

  // BYOK raw-mistakes converter state
  const [byokConfig, setByokConfig] = useState(() => getByokConfig());
  const [showByokSettings, setShowByokSettings] = useState(false);
  const [rawMistakesText, setRawMistakesText] = useState('');
  const [converting, setConverting] = useState(false);
  const [batchProgress, setBatchProgress] = useState<BatchConvertProgress | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const sync = () => setByokConfig(getByokConfig());
    window.addEventListener(BYOK_CONFIG_EVENT, sync);
    return () => {
      window.removeEventListener(BYOK_CONFIG_EVENT, sync);
      abortRef.current?.abort();
    };
  }, []);

  // A deck deleted (or merged away) while this tab is open falls back to "new".
  const safeChoose = choose === '__new__' || data.decks.some((d) => d.id === choose) ? choose : '__new__';
  const byokReady = isByokConfigured(byokConfig);

  const importText = (text: string) => {
    const parsed = parseRecallCardsJson(text);
    if (parsed.error || parsed.cards.length === 0) {
      toast.error(parsed.error || 'No valid cards — need question + answer fields.');
      return;
    }

    let deckId = safeChoose;
    let decks = data.decks;
    if (deckId === '__new__') {
      const d = createDeck(decks, newName);
      decks = [...decks, d];
      deckId = d.id;
    }
    const res = mergeCards(data.cards, parsed.cards, deckId);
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

  const handleConvertRawMistakes = async () => {
    const input = rawMistakesText.trim();
    if (!input) {
      toast.error('Paste your raw mistakes JSON or notes first.');
      return;
    }
    const cfg = getByokConfig();
    if (!isByokConfigured(cfg)) {
      setShowByokSettings(true);
      toast.error('Add your personal AI key first.');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setConverting(true);
    setBatchProgress(null);

    try {
      // If user pasted a valid JSON array of raw mistakes, use automatic batching
      let rawArray: RecallQuestion[] | null = null;
      try {
        const parsed = JSON.parse(input);
        if (Array.isArray(parsed) && parsed.length > 0 && parsed[0]?.question) {
          rawArray = parsed as RecallQuestion[];
        }
      } catch {
        // Plain-text notes / pasted MCQs — convert in a single call
      }

      if (rawArray) {
        const result = await convertMistakesWithByok(rawArray, {
          batchSize: 15,
          config: cfg,
          onProgress: (p) => setBatchProgress(p),
          signal: controller.signal,
        });
        const cleanJson = JSON.stringify(
          result.cards.map(({ question, answer, explanation, category, difficulty }) => ({
            question,
            answer,
            explanation,
            category,
            difficulty,
          })),
          null,
          2,
        );
        setPaste(cleanJson);
        toast.success(
          `Generated ${result.cards.length} flashcard${result.cards.length === 1 ? '' : 's'} — review in the JSON box above and click "Add to deck".`,
        );
      } else {
        const raw = await callByokCompletion({
          userPrompt: `${PROMPT.trim()}\n\n${input}`,
          jsonMode: true,
          config: cfg,
          signal: controller.signal,
        });
        const parsed = parseRecallCardsJson(raw);
        if (parsed.error || parsed.cards.length === 0) {
          throw new Error(parsed.error || 'AI did not return valid flashcards.');
        }
        const cleanJson = JSON.stringify(
          parsed.cards.map(({ question, answer, explanation, category, difficulty }) => ({
            question,
            answer,
            explanation,
            category,
            difficulty,
          })),
          null,
          2,
        );
        setPaste(cleanJson);
        toast.success(
          `Generated ${parsed.cards.length} flashcard${parsed.cards.length === 1 ? '' : 's'} — review in the JSON box above and click "Add to deck".`,
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Conversion failed.');
    } finally {
      setConverting(false);
      setBatchProgress(null);
      abortRef.current = null;
    }
  };

  return (
    <div>
      <div className={PANEL}>
        <h3 className={PANEL_H3}>Add cards</h3>
        <p className={PANEL_SUB}>
          Choose which deck to add to (or make a new one), then paste the JSON your AI produced. Markdown code fences are cleaned automatically.
        </p>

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
            placeholder="Name your new deck (e.g. CDS · Polity)"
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

      {/* ─── Optional BYOK Converter directly inside Recall ─── */}
      <div className={PANEL}>
        <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
          <div>
            <h3 className={`${PANEL_H3} flex items-center gap-1.5`}>
              <Sparkles className="w-4 h-4 text-primary" />
              Convert raw mistakes with your AI key (BYOK)
            </h3>
            <p className={PANEL_SUB}>
              Paste raw quiz mistakes JSON or plain notes to convert them into Recall flashcards automatically using your own personal key.
            </p>
          </div>
          {byokReady && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setShowByokSettings((s) => !s)}
              className="h-7 px-2 text-xs gap-1 text-muted-foreground"
            >
              <Settings2 className="w-3.5 h-3.5" />
              {showByokSettings ? 'Hide AI settings' : `${BYOK_PROVIDERS[byokConfig.provider].shortLabel} · Change`}
            </Button>
          )}
        </div>

        {!byokReady || showByokSettings ? (
          <ByokSettingsCard
            compact
            onSaved={(cfg) => {
              setByokConfig(cfg);
              if (isByokConfigured(cfg)) setShowByokSettings(false);
            }}
          />
        ) : (
          <div className="space-y-2.5">
            <Textarea
              value={rawMistakesText}
              onChange={(e) => setRawMistakesText(e.target.value)}
              placeholder="Paste raw mistakes JSON exported from a test, or paste notes / wrong questions here..."
              className="min-h-[100px] font-mono text-xs"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              {converting && batchProgress ? (
                <span className="text-xs text-muted-foreground">
                  Converting batch {batchProgress.currentBatch} of {batchProgress.totalBatches} ({batchProgress.cardsSoFar} cards)…
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">
                  Using {BYOK_PROVIDERS[byokConfig.provider].shortLabel} ({byokConfig.model})
                </span>
              )}
              <div className="flex items-center gap-2">
                {converting && (
                  <Button type="button" size="sm" variant="outline" onClick={() => abortRef.current?.abort()}>
                    Cancel
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  onClick={handleConvertRawMistakes}
                  disabled={converting || !rawMistakesText.trim()}
                  className="gap-1.5"
                >
                  {converting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                  {converting ? 'Converting…' : 'Convert to Cards JSON'}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className={PANEL}>
        <h3 className={PANEL_H3}>Master prompt (for external AI chats)</h3>
        <p className={PANEL_SUB}>Paste this into ChatGPT, Gemini, or Claude, then your quiz mistakes underneath it.</p>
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
