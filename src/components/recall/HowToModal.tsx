import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { NOTE, OLIVE_TEXT } from './ui';

interface HowToModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const CODE = 'rounded bg-muted px-1 py-0.5 font-mono text-[0.9em] text-heading';

const STEPS: { title: string; body: ReactNode }[] = [
  {
    title: 'Capture real mistakes',
    body: (
      <>
        After any quiz or mock test, click <b>Copy mistakes</b> to collect the questions you answered incorrectly or
        left unattempted. Those gaps are exactly what is worth remembering.
      </>
    ),
  },
  {
    title: 'Turn them into cards',
    body: (
      <>
        Open the <b>Add</b> tab and copy the master prompt. Paste it into any AI chat, then paste your mistakes
        underneath. It returns clean flashcards as JSON - each with a key answer, the trap to avoid, and a short{' '}
        <b>Why</b>.
      </>
    ),
  },
  {
    title: 'Load into a deck',
    body: (
      <>
        Paste that JSON back into the Add tab and choose a deck, or name a new one (e.g. <code className={CODE}>Polity</code>,{' '}
        <code className={CODE}>Time &amp; Work</code>). Keep separate subjects in separate decks so you can study them on their own.
      </>
    ),
  },
  {
    title: 'Review every day',
    body: (
      <>
        In <b>Study</b>, try to recall the answer <i>before</i> flipping. Then rate honestly: <b>Again</b> if you
        blanked, up to <b>Easy</b> if it was effortless. Tap <b>Why?</b> to understand the reasoning, not just memorise
        the words. The schedule does the rest - hard cards come back soon, easy ones drift further out.
      </>
    ),
  },
  {
    title: 'Tune it to you',
    body: (
      <>
        Every review is logged. After a few hundred, the <b>Tune</b> tab shows your real recall rate and can re-fit the
        FSRS scheduler to how <i>you</i> forget - fewer wasted reviews for the same retention.
      </>
    ),
  },
];

interface GlossaryItem {
  term: ReactNode;
  def: ReactNode;
}
interface GlossaryGroup {
  eyebrow: string;
  items: GlossaryItem[];
}

const TAG = 'font-semibold text-primary';

const GLOSSARY: GlossaryGroup[] = [
  {
    eyebrow: 'How memory is modelled',
    items: [
      {
        term: (
          <>
            Stability <span className={TAG}>S</span>
          </>
        ),
        def: (
          <>
            How <b>durable</b> a memory is, in days — roughly how long a card can wait before you'd start forgetting
            it. It grows with every success. Shown on a card's back as, e.g., <b>S 12.3d</b>.
          </>
        ),
      },
      {
        term: (
          <>
            Difficulty <span className={TAG}>D</span>
          </>
        ),
        def: (
          <>
            How <b>hard a card is for you</b>, on a 1–10 scale. Harder cards come back more often. This is separate
            from the 1–5 difficulty tag on the card itself, which just describes the content.
          </>
        ),
      },
      {
        term: 'Retrievability',
        def: (
          <>
            Your <b>predicted chance of recalling a card right now</b>. It falls as time passes since your last review;
            when it reaches your target, the card is shown again.
          </>
        ),
      },
      {
        term: 'Desired retention',
        def: (
          <>
            The recall chance you're <b>aiming for</b> when a card falls due (default 90%). Higher means shorter
            intervals and more reviews, but less forgetting.
          </>
        ),
      },
    ],
  },
  {
    eyebrow: "A card's life",
    items: [
      { term: 'New', def: <>A card you've never studied.</> },
      { term: 'Learning', def: <>A new card being learnt for the first time, shown in short steps until it graduates.</> },
      { term: 'Review', def: <>A graduated card that's now scheduled in days.</> },
      { term: 'Relearning', def: <>A card you'd learnt but forgot (a lapse), now being relearnt.</> },
      {
        term: 'Lapse',
        def: (
          <>
            <b>Forgetting a card you'd already learnt</b> — pressing Again on a review card. The Decks tab counts how
            many times this has happened.
          </>
        ),
      },
      {
        term: 'Young & Mature',
        def: (
          <>
            A learnt card is <b>young</b> while its interval is under 21 days, and <b>mature</b> once it's 21+ days —
            the usual marker of something well-learnt.
          </>
        ),
      },
    ],
  },
  {
    eyebrow: 'When you review',
    items: [
      {
        term: 'Again · Hard · Good · Easy',
        def: (
          <>
            Your honest rating after flipping a card: <b>Again</b> = forgot, <b>Hard</b> = recalled with a struggle,{' '}
            <b>Good</b> = recalled normally, <b>Easy</b> = effortless. Each choice sets the next interval shown on the
            button.
          </>
        ),
      },
      { term: 'Interval', def: <>The gap, in days, until a card is next due.</> },
      { term: 'Reps', def: <>How many times you've successfully reviewed a card.</> },
    ],
  },
  {
    eyebrow: 'In the Tune tab',
    items: [
      {
        term: 'FSRS',
        def: (
          <>
            The <b>Free Spaced Repetition Scheduler</b> — the algorithm that decides when each card returns, using
            Stability, Difficulty and Retrievability.
          </>
        ),
      },
      {
        term: 'Measured recall',
        def: (
          <>
            The percentage you <b>actually got right</b> on cards that were genuinely overdue (a day or more apart) —
            your real retention.
          </>
        ),
      },
      {
        term: 'Log-loss',
        def: (
          <>
            A score (<b>lower is better</b>) of how closely the model's predictions matched your real results.
            Optimising lowers it to fit FSRS to how you forget.
          </>
        ),
      },
    ],
  },
];

export default function HowToModal({ open, onOpenChange }: HowToModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader className="text-left">
          <DialogTitle className="font-heading text-2xl font-semibold text-heading">
            Get the most out of Recall
          </DialogTitle>
          <DialogDescription>
            A five-step loop that turns the questions you miss into the answers you keep.
          </DialogDescription>
        </DialogHeader>

        <div>
          {STEPS.map((s, i) => (
            <div key={s.title} className="flex gap-3.5 border-t border-border/60 py-3.5 first:border-t-0 first:pt-1">
              <div className="grid h-[30px] w-[30px] flex-none place-items-center rounded-lg bg-primary/10 font-heading text-[15px] font-bold text-primary">
                {i + 1}
              </div>
              <div>
                <h4 className="mb-0.5 text-sm font-bold text-heading">{s.title}</h4>
                <p className="text-[13px] leading-relaxed text-foreground [&_b]:text-heading">{s.body}</p>
              </div>
            </div>
          ))}
        </div>

        <div className={NOTE}>
          <b>Make it stick:</b> rate yourself honestly and be quick to press Again, review a little daily, keep one
          idea per card, and if reviews pile up faster than you clear them, lower <b>Desired retention</b> in Tune.
        </div>

        <details className="group rounded-xl border border-border bg-muted/40 px-4 py-1">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3 [&::-webkit-details-marker]:hidden">
            <span className="font-heading text-base font-semibold text-heading">What the terms mean</span>
            <ChevronDown className="h-4 w-4 flex-none text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <div className="pb-3.5">
            {GLOSSARY.map((g) => (
              <div key={g.eyebrow} className="mt-3.5 first:mt-1">
                <div
                  className={cn(
                    "inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] after:h-px after:w-5 after:bg-secondary/40 after:content-['']",
                    OLIVE_TEXT,
                  )}
                >
                  {g.eyebrow}
                </div>
                <dl>
                  {g.items.map((it, i) => (
                    <div key={i} className="border-t border-border/60 py-2.5 first:border-t-0">
                      <dt className="mb-0.5 text-[13.5px] font-bold text-heading">{it.term}</dt>
                      <dd className="m-0 text-[13px] leading-relaxed text-foreground [&_b]:font-bold [&_b]:text-heading">
                        {it.def}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </details>
      </DialogContent>
    </Dialog>
  );
}
