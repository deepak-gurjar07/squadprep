import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Globe2,
  Building2,
  Shield,
  Microscope,
  Trophy,
  Flame,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Link2,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import {
  CA_CATEGORIES,
  CA_CATEGORY_LABEL,
  type CACategory,
  type CAExamTag,
} from '@/lib/currentAffairsPublic';

const CATEGORY_ICON: Record<CACategory, typeof Globe2> = {
  national: Building2,
  international: Globe2,
  defence: Shield,
  sci_tech: Microscope,
  awards_sports: Trophy,
  obituaries: Flame,
};

type Item = {
  id: string;
  category: CACategory;
  headline: string;
  context: string;
  static_hook?: string | null;
  exam_tags?: CAExamTag[] | null;
  why_it_matters: string | null;
  source_url?: string | null;
};

function getSourceHost(url: string): string {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/**
 * Subtle colour coding for the source chip:
 *   - Primary government sources (PIB, MEA, MoD, ISRO, DRDO, PRS) → emerald
 *   - Trusted Indian/international news (The Hindu, Indian Express, Reuters,
 *     AP, BBC, Olympics.com) → blue
 *   - Coaching aggregators / Wikipedia / unknown → muted
 *
 * Intent: at-a-glance signal of how directly the source is sourced, not a
 * value judgement. Wikipedia is fine for obituaries; Drishti IAS is fine as
 * a secondary explainer — they just shouldn't *look* the same as PIB.
 */
function sourceChipClass(host: string): string {
  const h = host.toLowerCase();
  const isGov =
    h.endsWith('pib.gov.in') ||
    h.endsWith('mea.gov.in') ||
    h.endsWith('mod.gov.in') ||
    h.endsWith('isro.gov.in') ||
    h.endsWith('drdo.gov.in') ||
    h.endsWith('prsindia.org') ||
    h.endsWith('rbi.org.in') ||
    h.endsWith('niti.gov.in') ||
    h.endsWith('newsonair.gov.in') ||
    h.endsWith('.gov.in');
  const isMajorNews =
    h === 'thehindu.com' ||
    h === 'indianexpress.com' ||
    h === 'reuters.com' ||
    h === 'apnews.com' ||
    h === 'bbc.com' ||
    h === 'bbc.co.uk' ||
    h === 'olympics.com';
  if (isGov) return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
  if (isMajorNews) return 'bg-blue-500/10 text-blue-700 dark:text-blue-400';
  return 'bg-muted text-muted-foreground';
}

/**
 * Headline-only cards in the list; tapping any card opens a modal with the
 * full context. The modal has Prev/Next buttons so the user can step through
 * the digest without returning to the list. Order matches the on-page order:
 * grouped by category (in CA_CATEGORIES sequence), preserving display_order
 * within each category.
 */
export default function DigestView({ items }: { items: Item[] }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Whenever the active item changes (Prev/Next), snap the modal body back
  // to the top so each card opens at the headline.
  useEffect(() => {
    if (activeIndex !== null && scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [activeIndex]);

  // Flatten in the same order the list renders: group by category in the
  // canonical category sequence, items already sorted by display_order.
  const ordered = useMemo(() => {
    const seq: Item[] = [];
    for (const c of CA_CATEGORIES) {
      for (const it of items) if (it.category === c) seq.push(it);
    }
    return seq;
  }, [items]);

  if (ordered.length === 0) {
    return (
      <p className="text-sm text-muted-foreground py-8 text-center">
        This week's digest has no entries yet.
      </p>
    );
  }

  const grouped = CA_CATEGORIES.map((c) => ({
    category: c,
    rows: ordered.filter((it) => it.category === c),
  })).filter((g) => g.rows.length > 0);

  const active = activeIndex !== null ? ordered[activeIndex] : null;
  const canPrev = activeIndex !== null && activeIndex > 0;
  const canNext = activeIndex !== null && activeIndex < ordered.length - 1;

  return (
    <>
      <div className="space-y-8">
        {grouped.map(({ category, rows }) => {
          const Icon = CATEGORY_ICON[category];
          return (
            <section key={category}>
              <h2 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
                <Icon className="w-4 h-4 text-muted-foreground" />
                {CA_CATEGORY_LABEL[category]}
                <span className="text-xs text-muted-foreground font-normal">({rows.length})</span>
              </h2>
              <ul className="space-y-2">
                {rows.map((it) => {
                  const host = it.source_url ? getSourceHost(it.source_url) : null;
                  return (
                    <li key={it.id}>
                      <button
                        onClick={() => setActiveIndex(ordered.findIndex((x) => x.id === it.id))}
                        className="w-full text-left border border-border rounded-md bg-card hover:bg-muted/30 transition-colors px-4 py-3 flex items-start gap-3"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-[15px] font-medium text-foreground leading-snug">
                            {it.headline}
                          </p>
                          {host && (
                            <span
                              className={`inline-block mt-1.5 text-[10px] font-medium px-1.5 py-0.5 rounded-sm ${sourceChipClass(host)}`}
                            >
                              {host}
                            </span>
                          )}
                        </div>
                        <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <Dialog open={active !== null} onOpenChange={(open) => !open && setActiveIndex(null)}>
        <DialogContent className="w-[95vw] sm:w-[85vw] md:w-[75vw] lg:w-[65vw] xl:w-[55vw] max-w-3xl max-h-[90vh] flex flex-col p-0">
          {active && (
            <>
              <div ref={scrollRef} className="overflow-y-auto px-6 pt-6 pb-4 flex-1">
                <ItemModalBody item={active} />
              </div>
              <div className="border-t border-border px-6 py-3 flex items-center justify-between gap-2 bg-background/95">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => canPrev && setActiveIndex((i) => (i ?? 0) - 1)}
                  disabled={!canPrev}
                >
                  <ChevronLeft className="w-3.5 h-3.5 mr-1" /> Prev
                </Button>
                <span className="text-xs text-muted-foreground">
                  {(activeIndex ?? 0) + 1} of {ordered.length}
                </span>
                <Button
                  size="sm"
                  onClick={() => canNext && setActiveIndex((i) => (i ?? 0) + 1)}
                  disabled={!canNext}
                >
                  Next <ChevronRight className="w-3.5 h-3.5 ml-1" />
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ItemModalBody({ item }: { item: Item }) {
  const Icon = CATEGORY_ICON[item.category];
  return (
    <>
      <DialogHeader>
        <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold flex items-center gap-1.5 mb-1">
          <Icon className="w-3.5 h-3.5" />
          {CA_CATEGORY_LABEL[item.category]}
        </p>
        <DialogTitle className="text-lg leading-snug">{item.headline}</DialogTitle>
      </DialogHeader>
      {item.exam_tags && item.exam_tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {item.exam_tags.map((tag) => (
            <span
              key={tag}
              className="text-[10px] font-semibold tracking-wide px-1.5 py-0.5 rounded-sm bg-primary/10 text-primary"
            >
              {tag}
            </span>
          ))}
        </div>
      )}
      <div className="mt-3 space-y-3">
        <p className="text-[15px] text-foreground/85 leading-relaxed whitespace-pre-wrap">
          {item.context}
        </p>
        {item.static_hook && (
          <div className="rounded-md border border-amber-500/25 bg-amber-500/5 px-3 py-2.5">
            <p className="text-[11px] uppercase tracking-wider font-semibold text-amber-700 dark:text-amber-500 flex items-center gap-1.5 mb-1">
              <Link2 className="w-3.5 h-3.5" />
              Static GK link
            </p>
            <p className="text-sm text-foreground/85 leading-relaxed">{item.static_hook}</p>
          </div>
        )}
        {item.why_it_matters && (
          <p className="text-sm text-primary/90 leading-relaxed border-t border-border pt-3">
            <span className="font-semibold">Why it matters: </span>
            {item.why_it_matters}
          </p>
        )}
        {item.source_url && (
          <div className="border-t border-border pt-3">
            <a
              href={item.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Read source
              <span className="text-xs text-muted-foreground">({getSourceHost(item.source_url)})</span>
            </a>
          </div>
        )}
      </div>
    </>
  );
}
