import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, Sun, Moon, User as UserIcon } from 'lucide-react';

interface Marks { pos: string; neg: string }

interface ExamInstructionsProps {
  examLabel: string;
  testTitle: string;
  candidateName: string;
  questionCount: number;
  /** Total exam minutes, or null for an untimed practice run. */
  durationMin: number | null;
  learnMode?: boolean;
  marks: Marks;
  theme?: string;
  onToggleTheme: () => void;
  onBegin: () => void;
  onCancel: () => void;
  cancelLabel?: string;
}

// A small shape-coded palette swatch, reused from the quiz palette classes so
// the legend in the instructions matches the live screen exactly.
function Swatch({ shape, n, tick }: { shape: string; n: number; tick?: boolean }) {
  return (
    <span className={`relative shrink-0 w-6 h-6 text-[11px] font-semibold inline-flex items-center justify-center ${shape}`}>
      {n}
      {tick && (
        <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-success border border-card flex items-center justify-center">
          <svg viewBox="0 0 8 8" className="w-2 h-2 text-white" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M1 4l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </span>
      )}
    </span>
  );
}

/**
 * Two-step pre-test instructions screen, styled after the EdCIL / DigiALM
 * console AFCAT candidates see. Step 1 = general instructions + palette legend;
 * Step 2 = marking scheme + the "I have read..." agreement gate.
 */
export default function ExamInstructions({
  examLabel,
  testTitle,
  candidateName,
  questionCount,
  durationMin,
  learnMode = false,
  marks,
  theme,
  onToggleTheme,
  onBegin,
  onCancel,
  cancelLabel = 'Back to test setup',
}: ExamInstructionsProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [agreed, setAgreed] = useState(false);

  return (
    <div className="h-screen bg-background flex flex-col overflow-hidden">
      {/* Header — theme-aware surface (light in light mode, dark in dark
          mode), mirroring the quiz header so the transition feels seamless. */}
      <header className="shrink-0 bg-card border-b border-border text-foreground">
        <div className="flex items-stretch justify-between">
          <div className="flex items-center gap-4 px-4 py-2 min-w-0">
            <span className="font-heading text-base sm:text-lg font-semibold tracking-tight text-heading truncate">
              {testTitle}
            </span>
          </div>
          <div className="flex items-center gap-3 sm:gap-4 px-3 shrink-0">
            <button
              onClick={onToggleTheme}
              title="Toggle theme"
              className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <div className="flex items-center gap-2 pl-2 sm:pl-3 border-l border-border">
              <div className="text-right leading-tight hidden sm:block">
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Candidate</div>
                <div className="text-sm font-semibold text-foreground truncate max-w-[9rem]">{candidateName}</div>
              </div>
              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded bg-muted border border-border flex items-center justify-center shrink-0">
                <UserIcon className="w-5 h-5 sm:w-6 sm:h-6 text-muted-foreground" />
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Sub-title bar */}
      <div className="shrink-0 bg-accent/60 border-b border-border px-4 py-2">
        <h1 className="font-heading text-lg font-semibold text-heading">
          {step === 1 ? 'Instructions' : 'Other Important Instructions'}
        </h1>
      </div>

      {/* Body: scrollable instruction column + candidate rail (desktop) */}
      <div className="flex-1 min-h-0 flex">
        <div className="flex-1 min-w-0 overflow-y-auto px-4 sm:px-8 py-5">
          <div className="max-w-3xl mx-auto exam-text text-[0.95rem] leading-relaxed text-foreground">
            {step === 1 ? (
              <StepOne questionCount={questionCount} durationMin={durationMin} learnMode={learnMode} />
            ) : (
              <StepTwo marks={marks} examLabel={examLabel} questionCount={questionCount} learnMode={learnMode} />
            )}
          </div>
        </div>

        {/* Candidate rail — mirrors the console's right column */}
        <aside className="hidden lg:flex w-56 shrink-0 border-l border-border bg-card flex-col items-center pt-8 px-4">
          <div className="w-24 h-24 rounded bg-muted border border-border flex items-center justify-center">
            <UserIcon className="w-12 h-12 text-muted-foreground" />
          </div>
          <div className="mt-3 text-center font-semibold text-primary">{candidateName}</div>
        </aside>
      </div>

      {/* Footer: agreement (step 2) + navigation */}
      <div className="shrink-0 border-t border-border bg-background px-4 py-3">
        {step === 2 && (
          <label className="flex items-start gap-2 mb-3 max-w-3xl mx-auto cursor-pointer">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[hsl(var(--primary))]"
            />
            <span className="text-sm text-foreground">
              I have read and understood the instructions and agree to adhere to them.
            </span>
          </label>
        )}
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
          {step === 1 ? (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-md px-2 py-1 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              <span className="inline-flex items-center gap-1">
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                {cancelLabel}
              </span>
            </button>
          ) : (
            <Button variant="outline" onClick={() => setStep(1)} className="gap-1">
              <ChevronLeft className="w-4 h-4" /> Previous
            </Button>
          )}

          {step === 1 ? (
            <Button onClick={() => setStep(2)} className="gap-1">
              Next <ChevronRight className="w-4 h-4" />
            </Button>
          ) : (
            <Button onClick={onBegin} disabled={!agreed} className="min-w-[11rem]">
              I am ready to begin
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function StepOne({ questionCount, durationMin, learnMode }: { questionCount: number; durationMin: number | null; learnMode: boolean }) {
  if (learnMode) {
    return (
      <>
        <h2 className="text-center font-bold underline mb-1">LEARN MODE</h2>
        <p className="text-center font-semibold mb-4">Review each answer while you work through the session.</p>
        <ol className="space-y-3 list-decimal pl-5">
          <li>
            This session contains <strong>{questionCount} questions</strong> and has no countdown or auto-submit.
          </li>
          <li>
            Select an option, then click <strong>Check Answer</strong>. The correct answer and explanation will appear for that question only.
          </li>
          <li>
            Once an answer is checked it is locked. Study the explanation, then continue to the next question.
          </li>
          <li>
            The Question Palette tracks your progress:
            <div className="mt-3 space-y-2.5">
              <div className="flex items-center gap-3"><Swatch shape="exam-shape-notvisit" n={1} /><span>You have <strong>not visited</strong> the question yet.</span></div>
              <div className="flex items-center gap-3"><Swatch shape="exam-shape-notans" n={2} /><span>The question is still <strong>pending</strong>.</span></div>
              <div className="flex items-center gap-3"><Swatch shape="exam-shape-answered" n={3} /><span>You have <strong>checked</strong> the answer and viewed its explanation.</span></div>
            </div>
          </li>
          <li>
            You can revisit checked questions and explanations at any time before finishing.
          </li>
        </ol>
      </>
    );
  }

  return (
    <>
      <h2 className="text-center font-bold underline mb-1">INSTRUCTIONS TO CANDIDATES</h2>
      <p className="text-center font-semibold mb-4">Please read the following instructions carefully.</p>

      <ol className="space-y-3 list-decimal pl-5">
        <li>
          {durationMin != null ? (
            <>Total duration of the test is <strong>{durationMin} minutes</strong> to attempt <strong>{questionCount} questions</strong>.</>
          ) : (
            <>This is a <strong>Learn session</strong> with <strong>{questionCount} questions</strong>. Take your time.</>
          )}
        </li>
        <li>
          {durationMin != null ? (
            <>The countdown timer at the top of the screen shows the remaining time. When it reaches zero, the test ends and submits automatically — you don't have to submit manually.</>
          ) : (
            <>A timer at the top counts up so you can track how long you spend. There is no countdown or auto-submit.</>
          )}
        </li>
        <li>
          The <strong>Question Palette</strong> on the right shows the status of every question using these symbols:
          <div className="mt-3 space-y-2.5">
            <div className="flex items-center gap-3"><Swatch shape="exam-shape-notvisit" n={1} /><span>You have <strong>not visited</strong> the question yet.</span></div>
            <div className="flex items-center gap-3"><Swatch shape="exam-shape-notans" n={2} /><span>You have <strong>not answered</strong> the question.</span></div>
            <div className="flex items-center gap-3"><Swatch shape="exam-shape-answered" n={3} /><span>You have <strong>answered</strong> the question.</span></div>
            <div className="flex items-center gap-3"><Swatch shape="exam-shape-marked" n={4} /><span>You have <strong>not answered</strong> the question, but have <strong>marked it for review</strong>.</span></div>
            <div className="flex items-center gap-3"><Swatch shape="exam-shape-marked" n={5} tick /><span>You have answered the question and <strong>marked it for review</strong> — it <strong>will</strong> be considered for evaluation.</span></div>
          </div>
        </li>
        <li>
          The <strong>Marked for Review</strong> status simply flags a question you'd like to look at again. It does not affect evaluation unless the question is also answered.
        </li>
        <li>
          One question is shown at a time. Use the <strong>Question Palette</strong> to jump to any question, or the navigation buttons at the bottom.
        </li>
        <li>
          To answer a question, click one of the options. Click <strong>Save &amp; Next</strong> to move on, or <strong>Mark for Review &amp; Next</strong> to flag it and continue. Use <strong>Clear Response</strong> to deselect.
        </li>
        <li>
          You can move between questions freely at any time during the test.
        </li>
      </ol>
    </>
  );
}

function StepTwo({ marks, examLabel, questionCount, learnMode }: { marks: Marks; examLabel: string; questionCount: number; learnMode: boolean }) {
  if (learnMode) {
    return (
      <>
        <h2 className="font-bold underline mb-3">Learn Mode Instructions:</h2>
        <ol className="space-y-3 list-decimal pl-5">
          <li>
            The marking scheme is <strong>+{marks.pos}</strong> for a correct answer and <strong>-{marks.neg}</strong> for a wrong answer.
          </li>
          <li>
            This {examLabel} session has <strong>{questionCount} questions</strong>. Select one option and check it before moving on.
          </li>
          <li>
            After you check an answer, the correct option and explanation are shown immediately and your choice is locked.
          </li>
          <li>
            Complete every question, then click <strong>Finish Learning</strong> to save the attempt and view your result.
          </li>
        </ol>
        <p className="mt-5 text-sm text-muted-foreground">
          Tick the box below to confirm you have read these instructions, then begin.
        </p>
      </>
    );
  }

  return (
    <>
      <h2 className="font-bold underline mb-3">Other Important Instructions:</h2>
      <ol className="space-y-3 list-decimal pl-5">
        <li>
          Marking scheme for this test:
          <ul className="mt-1.5 list-disc pl-5 space-y-1">
            <li><strong>+{marks.pos}</strong> mark{marks.pos === '1' ? '' : 's'} for every correct answer.</li>
            <li><strong>&minus;{marks.neg}</strong> mark{marks.neg === '1' ? '' : 's'} for every wrong answer.</li>
            <li><strong>No marks</strong> for an un-attempted question.</li>
          </ul>
        </li>
        <li>
          This {examLabel} test has <strong>{questionCount} questions</strong>. Each question has 4 options, out of which only one is correct.
        </li>
        <li>
          Questions that are <strong>“answered and marked for review”</strong> will be considered as <strong>ANSWERED</strong> and will be evaluated.
        </li>
        <li>
          Keep an eye on the remaining <strong>time</strong> shown on your screen — the test submits automatically when the time is up.
        </li>
        <li>
          You may use rough paper for working. Do not rely on any calculator or external help — attempt the test honestly to get a realistic measure of your preparation.
        </li>
        <li>
          Once you click <strong>Submit</strong> (or the timer ends), the test is final and your result is shown immediately.
        </li>
      </ol>
      <p className="mt-5 text-sm text-muted-foreground">
        Tick the box below to confirm you've read these instructions, then begin.
      </p>
    </>
  );
}
