import { useCallback, useEffect, useRef, useState } from 'react';
import { HelpCircle, Loader2 } from 'lucide-react';
import SEO from '@/components/SEO';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { Store, loadRecallState, persistRecallState } from '@/lib/recall/store';
import { useRecallSync, type MergeResult } from '@/lib/recall/sync';
import type { RecallData } from '@/lib/recall/types';
import AddTab from '@/components/recall/AddTab';
import DecksTab from '@/components/recall/DecksTab';
import HowToModal from '@/components/recall/HowToModal';
import StudyTab from '@/components/recall/StudyTab';
import SyncPill from '@/components/recall/SyncPill';
import TuneTab, { type TuneResult } from '@/components/recall/TuneTab';

type TabKey = 'study' | 'add' | 'decks' | 'tune';

/**
 * Recall — FSRS spaced repetition. Local-first: the document lives in
 * localStorage (same keys as the original static page), with optional cloud
 * mirroring for signed-in users. All state changes flow through `mutate`,
 * which persists synchronously and schedules a debounced cloud push.
 */
export default function RecallPage() {
  const { user, loading: authLoading } = useAuth();
  const [data, setData] = useState<RecallData>(() => loadRecallState());
  const [tab, setTab] = useState<TabKey>('study');
  const [howOpen, setHowOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [reviewed, setReviewed] = useState(0);
  const [tuning, setTuning] = useState(false);
  const [tuneResult, setTuneResult] = useState<TuneResult | null>(null);

  const dataRef = useRef(data);
  dataRef.current = data;
  /** Set by StudyTab while a card is flipped — pauses the due-count tick so
      the queue can't shift under an open answer. */
  const flippedRef = useRef(false);

  const applyMerged = useCallback((m: MergeResult) => {
    // Cloud merge keeps this device's deck selection (per-device preference).
    const currentDeck = dataRef.current.settings.currentDeck;
    const next: RecallData = {
      cards: m.cards,
      decks: m.decks,
      log: m.log,
      settings: { ...m.settings, currentDeck },
    };
    setData(next);
    persistRecallState(next);
  }, []);

  const { status, loading: syncLoading, onSave } = useRecallSync(user?.id, () => dataRef.current, applyMerged);

  const mutate = useCallback(
    (fn: (cur: RecallData) => RecallData) => {
      const next = fn(dataRef.current);
      dataRef.current = next;
      setData(next);
      persistRecallState(next);
      onSave();
    },
    [onSave],
  );

  // Refresh due counts every 15s (as the static page did), except mid-card.
  useEffect(() => {
    const t = window.setInterval(() => {
      if (!flippedRef.current) setNow(Date.now());
    }, 15000);
    const onRestored = () => {
      const fresh = loadRecallState();
      dataRef.current = fresh;
      setData(fresh);
    };
    window.addEventListener('squadprep:data-restored', onRestored);
    window.addEventListener('recall:changed', onRestored);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('squadprep:data-restored', onRestored);
      window.removeEventListener('recall:changed', onRestored);
    };
  }, []);

  // First visit with no decks: open the How-to guide once (after the
  // backend-first load settles, so a synced account isn't greeted as new).
  const howtoChecked = useRef(false);
  useEffect(() => {
    if (authLoading || syncLoading || howtoChecked.current) return;
    howtoChecked.current = true;
    if (dataRef.current.decks.length === 0 && !Store.get('recall:howtoSeen', false)) {
      Store.set('recall:howtoSeen', true);
      setHowOpen(true);
    }
  }, [authLoading, syncLoading]);

  // The deck selection must always point at a real deck (deletes, cloud merges).
  const scope =
    data.settings.currentDeck !== 'all' && !data.decks.some((d) => d.id === data.settings.currentDeck)
      ? 'all'
      : data.settings.currentDeck;

  // Backend-first: for signed-in users, hold the first paint until the cloud
  // copy has been fetched and merged (falls back to local if it fails).
  // Signed-out users render their local data immediately.
  if (authLoading || syncLoading) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] py-8">
        <SEO
          title="Recall — Spaced Repetition Flashcards"
          description="Turn the questions you miss into the answers you keep. Free FSRS-based spaced repetition flashcards for CDS, NDA & AFCAT preparation."
        />
        <div className="container mx-auto flex max-w-3xl flex-col items-center gap-3 px-4 py-24">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Loading your cards…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-8">
      <SEO
        title="Recall — Spaced Repetition Flashcards"
        description="Turn the questions you miss into the answers you keep. Free FSRS-based spaced repetition flashcards for CDS, NDA & AFCAT preparation."
      />
      <div className="container mx-auto max-w-3xl px-4">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Recall</h1>
            <p className="mt-1 text-sm text-muted-foreground">Turn the questions you miss into the answers you keep.</p>
          </div>
          <div className="flex items-center gap-2">
            <SyncPill status={status} />
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setHowOpen(true)}>
              <HelpCircle className="h-4 w-4" />
              How to use
            </Button>
          </div>
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}>
          <TabsList className="mb-5 grid w-full grid-cols-4">
            <TabsTrigger value="study">Study</TabsTrigger>
            <TabsTrigger value="add">Add</TabsTrigger>
            <TabsTrigger value="decks">Decks</TabsTrigger>
            <TabsTrigger value="tune">Tune</TabsTrigger>
          </TabsList>

          <TabsContent value="study">
            <StudyTab
              data={data}
              mutate={mutate}
              scope={scope}
              now={now}
              setNow={setNow}
              reviewed={reviewed}
              onReviewed={() => setReviewed((r) => r + 1)}
              flippedRef={flippedRef}
              hotkeysEnabled={!howOpen}
              goAdd={() => setTab('add')}
            />
          </TabsContent>
          <TabsContent value="add">
            <AddTab data={data} mutate={mutate} onImported={() => setTab('study')} />
          </TabsContent>
          <TabsContent value="decks">
            <DecksTab data={data} mutate={mutate} now={now} goStudy={() => setTab('study')} />
          </TabsContent>
          <TabsContent value="tune">
            <TuneTab
              data={data}
              mutate={mutate}
              now={now}
              tuning={tuning}
              setTuning={setTuning}
              tuneResult={tuneResult}
              setTuneResult={setTuneResult}
            />
          </TabsContent>
        </Tabs>
      </div>

      <HowToModal open={howOpen} onOpenChange={setHowOpen} />
    </div>
  );
}
