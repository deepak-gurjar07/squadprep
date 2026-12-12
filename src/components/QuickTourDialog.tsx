import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Compass,
  HardDrive,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { getByokConfig, isByokConfigured } from '@/lib/ai/byokClient';

const OPEN_TOUR_EVENT = 'squadprep:open-quick-tour';

export function openQuickTour(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_TOUR_EVENT));
  }
}

interface TourStep {
  id: string;
  tag: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  points: { title: string; detail: string }[];
  note?: string;
  actionLabel: string;
  actionTo: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'offline-first',
    tag: 'Step 1 of 4 · Privacy & Storage',
    title: '100% Free, Offline-First — No Login Needed',
    description:
      'Your mock scores, bookmarks, streaks, and downloaded papers stay privately on your own device so SquadPrep works fast even without internet.',
    icon: HardDrive,
    points: [
      {
        title: 'iPhone / iPad (Safari) users',
        detail:
          'Tap Share → “Add to Home Screen” to install SquadPrep as an app. This stops Safari from clearing browser data after 7 days of inactivity.',
      },
      {
        title: 'Download occasional backups',
        detail:
          'Save a 1-click .json backup file from Profile → Backup & Data before switching phones or clearing browser history.',
      },
      {
        title: 'Offline question packs',
        detail:
          'Download exam packs once in Offline Library to practice on trains, flights, or low-network areas.',
      },
    ],
    actionLabel: 'Open Backup Settings',
    actionTo: '/profile?tab=backup',
  },
  {
    id: 'practice-modes',
    tag: 'Step 2 of 4 · Practice & Exams',
    title: 'Real Exam Mocks, PYQs & Learn Mode',
    description:
      'Choose how you want to study across CDS, NDA, AFCAT, and CAPF previous-year papers and topic drills.',
    icon: Target,
    points: [
      {
        title: 'Exam-style timed mocks',
        detail:
          'Real test console with section timer, question palette shapes, mark-for-review, and official negative marking.',
      },
      {
        title: 'Learn Mode (instant check)',
        detail:
          'Check your answer and read the detailed explanation right after each question—ideal for first-time topic study.',
      },
      {
        title: 'Topic-wise & weak-area drills',
        detail:
          'Filter by subject and topic so you spend time fixing high-weightage weak spots instead of repeating easy questions.',
      },
    ],
    actionLabel: 'Browse Exams',
    actionTo: '/exams',
  },
  {
    id: 'revision-vault',
    tag: 'Step 3 of 4 · Fix Mistakes Faster',
    title: 'Revision Vault, Analytics & Recall Cards',
    description:
      'Every wrong answer automatically builds a personal revision loop so you stop losing marks on the same concepts.',
    icon: RotateCcw,
    points: [
      {
        title: 'Automatic Revision Vault',
        detail:
          'Missed and bookmarked questions collect automatically in Revision Vault so you can review or re-drill them anytime.',
      },
      {
        title: 'Dashboard accuracy signals',
        detail:
          'Track subject-wise accuracy, speed per question, and streak consistency on your local Dashboard.',
      },
      {
        title: 'Spaced-repetition Recall flashcards',
        detail:
          'Turn tough GK facts, formulas, or vocabulary mistakes into active-recall flashcards in the Recall tab.',
      },
    ],
    actionLabel: 'Open Revision Vault',
    actionTo: '/mistakes',
  },
  {
    id: 'ask-ai',
    tag: 'Step 4 of 4 · Optional AI Tutor',
    title: 'Ask AI Right Inside Any Explanation',
    description:
      'Still confused after reading an explanation? Open the Ask AI sidebar on any reviewed question to ask follow-up doubts.',
    icon: Sparkles,
    points: [
      {
        title: 'Full question context attached',
        detail:
          'The question, options, your attempt, and official explanation are automatically included—plus smart quick prompts tailored to Maths, English, Reasoning, or GK.',
      },
      {
        title: 'Bring Your Own Free Key (₹0)',
        detail:
          'To keep SquadPrep 100% free with zero server fees, Ask AI uses your own free personal key (Google Gemini or Groq), stored only in your browser.',
      },
      {
        title: '7-day local chat memory',
        detail:
          'Your recent question chats stay saved locally for 7 days across reloads without slowing down the app.',
      },
    ],
    actionLabel: 'Set up Free AI Key',
    actionTo: '/profile?tab=ai',
  },
];

export default function QuickTourDialog() {
  const [open, setOpen] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [aiConfigured, setAiConfigured] = useState(() => isByokConfigured(getByokConfig()));

  useEffect(() => {
    const onOpen = () => {
      setAiConfigured(isByokConfigured(getByokConfig()));
      setStepIdx(0);
      setOpen(true);
    };
    window.addEventListener(OPEN_TOUR_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_TOUR_EVENT, onOpen);
  }, []);

  const step = TOUR_STEPS[stepIdx];
  const Icon = step.icon;
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TOUR_STEPS.length - 1;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-lg max-h-[88vh] overflow-y-auto">
        <DialogHeader className="space-y-2 text-left">
          {/* Top progress bar & clickable step pills */}
          <div className="flex items-center justify-between gap-2 pr-6">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-primary">
              <Compass className="w-3.5 h-3.5" />
              {step.tag}
            </span>
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Tour steps">
              {TOUR_STEPS.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === stepIdx}
                  aria-label={`Go to step ${idx + 1}: ${item.title}`}
                  onClick={() => setStepIdx(idx)}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === stepIdx
                      ? 'w-6 bg-primary'
                      : idx < stepIdx
                        ? 'w-2.5 bg-primary/45 hover:bg-primary/70'
                        : 'w-2.5 bg-border hover:bg-muted-foreground/40'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="flex items-start gap-3 pt-1">
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
              <Icon className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <DialogTitle className="text-base sm:text-lg leading-snug">
                {step.title}
              </DialogTitle>
              <DialogDescription className="text-xs sm:text-sm leading-relaxed">
                {step.description}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Step details */}
        <div className="space-y-2.5 py-1">
          {step.points.map((pt, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-border/80 bg-muted/25 px-3.5 py-2.5 space-y-0.5"
            >
              <p className="text-xs sm:text-[13px] font-semibold text-foreground flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
                {pt.title}
              </p>
              <p className="text-xs text-muted-foreground leading-relaxed pl-5">
                {pt.detail}
              </p>
            </div>
          ))}

          {step.id === 'ask-ai' && aiConfigured && (
            <div className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-xs text-success flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Your AI key is already connected on this device—Ask AI is ready to use!</span>
            </div>
          )}
        </div>

        <DialogFooter className="flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-border/60">
          <Button
            asChild
            variant="ghost"
            size="sm"
            onClick={() => setOpen(false)}
            className="text-xs text-primary hover:text-primary justify-center sm:justify-start px-2"
          >
            <Link to={step.actionTo} className="inline-flex items-center gap-1.5">
              <BookOpenCheck className="w-3.5 h-3.5" />
              {step.id === 'ask-ai' && aiConfigured ? 'Manage AI Key' : step.actionLabel}
            </Link>
          </Button>

          <div className="flex items-center justify-end gap-2">
            {!isFirst ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </Button>
            ) : (
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
                Close
              </Button>
            )}

            {!isLast ? (
              <Button
                type="button"
                size="sm"
                onClick={() => setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
                className="gap-1"
              >
                Next
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            ) : (
              <Button
                asChild
                size="sm"
                onClick={() => setOpen(false)}
                className="gap-1.5 bg-cta text-cta-foreground hover:bg-cta/90"
              >
                <Link to="/exams">
                  Start Practicing
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
