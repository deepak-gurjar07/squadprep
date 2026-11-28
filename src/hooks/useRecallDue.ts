import { useEffect, useState } from 'react';
import type { RecallCard } from '@/lib/recall/types';

/**
 * Number of recall cards currently due, read from the same localStorage doc
 * the Recall page maintains. Used by the site header as a daily-review
 * nudge, so it must stay cheap: cards are re-parsed only when the doc
 * actually changes (recall:changed custom event same-tab, storage event
 * cross-tab); the passage of time is handled by a once-a-minute recount of
 * the in-memory copy.
 */
export function useRecallDueCount(): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let cards: RecallCard[] = [];
    const read = () => {
      try {
        const v = localStorage.getItem('recall:cards');
        cards = v ? (JSON.parse(v) as RecallCard[]) : [];
      } catch {
        cards = [];
      }
    };
    const recount = () => {
      const now = Date.now();
      setCount(cards.filter((c) => (c.due ?? 0) <= now).length);
    };
    const reload = () => {
      read();
      recount();
    };
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === 'recall:cards') reload();
    };

    reload();
    const t = window.setInterval(recount, 60000);
    window.addEventListener('recall:changed', reload);
    window.addEventListener('storage', onStorage);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('recall:changed', reload);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return count;
}
