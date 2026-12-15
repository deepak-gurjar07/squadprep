import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import LatexRenderer from '@/components/LatexRenderer';
import SEO from '@/components/SEO';
import AskAiQuestionButton from '@/components/ai/AskAiQuestionButton';
import ReportModal from '@/components/ReportModal';
import { CheckCircle, XCircle, ChevronRight, Loader2, BookOpen, Pencil, Flag } from 'lucide-react';
import { getStemImageUrls, getOptionImageUrl, getTransformedImageUrl, onTransformError } from '@/lib/question-images';
import {
  buildMetaDescription,
  buildPageTitle,
  type QuestionLdInput,
} from '@/lib/seo/jsonLd';
import { db, type StoredQuestion } from '@/lib/offline/db';
import { ensureQuestionsForExamSubject } from '@/lib/offline/githubSync';
import type { ExamType, Question } from '@/types/exam';

const VALID_CODE = /^[A-Za-z0-9_-]{1,64}$/;

const SECTION_FOR_EXAM: Record<string, string> = {
  CDS: 'pyq-topic-wise',
  NDA: 'pyq-topic-wise',
  AFCAT: 'pyq-topic-wise',
  CAPF: 'pyq-topic-wise',
};

interface QuestionRow {
  id: string;
  question_code: string;
  exam: string;
  subject: string;
  topic: string;
  subtopic: string | null;
  difficulty: string;
  passage: string | null;
  question: string;
  options: string[];
  correct_answer: number;
  explanation: string;
  pyq_year: number | null;
  updated_at: string | null;
  image_url: string | null;
  passage_image_url: string | null;
  explanation_image_url: string | null;
  question_image_urls: string[] | null;
  option_image_urls: (string | null)[] | null;
}

interface SiblingRow {
  question_code: string;
  question: string;
  exam: string;
  subject: string;
  topic: string;
}

type Phase = 'idle' | 'selected' | 'revealed';

function toQuestionRow(q: StoredQuestion): QuestionRow {
  return {
    id: q.id,
    question_code: q.questionCode || q.id,
    exam: q.exam,
    subject: q.subject,
    topic: q.topic,
    subtopic: q.subtopic ?? null,
    difficulty: q.difficulty,
    passage: q.passage ?? null,
    question: q.question,
    options: q.options,
    correct_answer: q.correctAnswer,
    explanation: q.explanation,
    pyq_year: q.pyqYear ?? null,
    updated_at: null,
    image_url: q.image_url ?? null,
    passage_image_url: q.passage_image_url ?? null,
    explanation_image_url: q.explanation_image_url ?? null,
    question_image_urls: q.question_image_urls ?? null,
    option_image_urls: q.option_image_urls ?? null,
  };
}

function inferExamFromCode(code: string): ExamType | null {
  const upper = code.toUpperCase();
  if (upper.startsWith('CDS')) return 'CDS';
  if (upper.startsWith('NDA')) return 'NDA';
  if (upper.startsWith('AFCAT')) return 'AFCAT';
  if (upper.startsWith('CAPF')) return 'CAPF';
  return null;
}

export default function QuestionDetail() {
  const { questionCode } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const code = questionCode ?? '';
  const codeIsValid = VALID_CODE.test(code);

  const [row, setRow] = useState<QuestionRow | null>(null);
  const [siblings, setSiblings] = useState<SiblingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [selected, setSelected] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [showReport, setShowReport] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setRow(null);
    setSiblings([]);
    setNotFound(false);
    setSelected(null);
    setPhase('idle');
    setShowReport(false);

    if (!codeIsValid) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    setLoading(true);

    (async () => {
      const upper = code.toUpperCase();
      let found: StoredQuestion | undefined =
        (await db.questions.where('questionCode').equalsIgnoreCase(upper).first()) ||
        (await db.questions.get(code));

      if (!found) {
        const inferredExam = inferExamFromCode(upper);
        const examsToHydrate: ExamType[] = inferredExam ? [inferredExam] : ['CDS', 'NDA', 'AFCAT'];
        for (const ex of examsToHydrate) {
          try {
            const hydrated = await ensureQuestionsForExamSubject(ex);
            found = hydrated.find(
              (q) =>
                (q.questionCode && q.questionCode.toUpperCase() === upper) ||
                q.id.toUpperCase() === upper,
            );
            if (found) break;
          } catch {
            // continue
          }
        }
      }

      if (cancelled) return;

      if (!found) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      const fetched = toQuestionRow(found);
      setRow(fetched);
      setLoading(false);

      const sameTopic = await db.questions
        .where('[exam+topic]')
        .equals([found.exam, found.topic])
        .toArray();

      if (!cancelled) {
        const sibList: SiblingRow[] = sameTopic
          .filter((s) => s.id !== found!.id && s.subject === found!.subject)
          .map((s) => ({
            question_code: s.questionCode || s.id,
            question: s.question,
            exam: s.exam,
            subject: s.subject,
            topic: s.topic,
          }));
        for (let i = sibList.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [sibList[i], sibList[j]] = [sibList[j], sibList[i]];
        }
        setSiblings(sibList.slice(0, 20));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [code, codeIsValid]);

  if (loading) {
    return (
      <div className="container mx-auto px-4 py-12 max-w-3xl flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (notFound || !row) {
    return (
      <div className="container mx-auto px-4 py-12 max-w-2xl text-center">
        <SEO title="Question not available" description="This question is not available in your local bank." />
        <h1 className="text-2xl font-bold text-foreground mb-2">Question not available</h1>
        <p className="text-muted-foreground mb-6">
          This question isn&apos;t in your local offline question bank yet. Sync packs in Offline Library or browse practice tests.
        </p>
        <div className="flex justify-center gap-3">
          <Button asChild variant="outline">
            <Link to="/offline-exams">Open Offline Library</Link>
          </Button>
          <Button asChild>
            <Link to="/exams">Browse practice tests</Link>
          </Button>
        </div>
      </div>
    );
  }

  const ldInput: QuestionLdInput = {
    questionCode: row.question_code,
    question: row.question,
    options: row.options,
    correctAnswer: row.correct_answer,
    explanation: row.explanation,
    exam: row.exam,
    subject: row.subject,
    topic: row.topic,
    subtopic: row.subtopic,
    pyqYear: row.pyq_year,
    updatedAt: row.updated_at,
  };

  const isCorrect = selected !== null && selected === row.correct_answer;
  const examLower = row.exam.toLowerCase();
  const sectionSlug = SECTION_FOR_EXAM[row.exam.toUpperCase()] ?? 'pyq-topic-wise';
  const practiceLink = `/exams/${examLower}/${sectionSlug}`;

  return (
    <div className="container mx-auto px-4 py-8 max-w-3xl">
      <SEO title={buildPageTitle(ldInput)} description={buildMetaDescription(ldInput)} />

      <nav aria-label="breadcrumb" className="text-xs text-muted-foreground mb-3">
        <Link to="/exams" className="hover:underline">Exams</Link>
        <span className="mx-1">/</span>
        <Link to={`/exams/${examLower}`} className="hover:underline">{row.exam}</Link>
        <span className="mx-1">/</span>
        <span>{row.subject}</span>
        <span className="mx-1">/</span>
        <span>{row.topic}</span>
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold px-2.5 py-1 bg-muted text-muted-foreground rounded-md border border-border">
            {row.exam}
          </span>
          {row.pyq_year != null && (
            <span className="text-xs font-medium px-2 py-1 bg-secondary/50 text-secondary-foreground rounded">
              PYQ {row.pyq_year}
            </span>
          )}
          <span className="text-xs font-medium px-2 py-1 bg-secondary/50 text-secondary-foreground rounded capitalize">
            {row.difficulty}
          </span>
          <span className="text-xs font-medium text-muted-foreground">{row.subject}</span>
          {row.subtopic && (
            <span className="text-xs font-bold px-2 py-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 rounded">
              {row.subtopic}
            </span>
          )}
        </div>
        <Button asChild variant="ghost" size="sm" className="h-7 text-xs gap-1.5 text-muted-foreground">
          <Link
            to={`/contribute?edit=${encodeURIComponent(row.id)}`}
            state={{
              returnTo: `${location.pathname}${location.search}`,
              editQuestion: {
                id: row.id,
                questionCode: row.question_code,
                exam: row.exam as ExamType,
                subject: row.subject as Question['subject'],
                topic: row.topic,
                subtopic: row.subtopic ?? undefined,
                difficulty: (row.difficulty || 'medium') as Question['difficulty'],
                passage: row.passage ?? undefined,
                question: row.question,
                options: row.options,
                correctAnswer: row.correct_answer,
                explanation: row.explanation,
                pyqYear: row.pyq_year ?? undefined,
                image_url: row.image_url ?? undefined,
                passage_image_url: row.passage_image_url ?? undefined,
                explanation_image_url: row.explanation_image_url ?? undefined,
                question_image_urls: row.question_image_urls ?? undefined,
                option_image_urls: row.option_image_urls ?? undefined,
              } satisfies Question,
            }}
          >
            <Pencil className="w-3.5 h-3.5" />
            Suggest Fix
          </Link>
        </Button>
      </div>

      <article>
        {row.passage_image_url && (
          <img
            src={getTransformedImageUrl(row.passage_image_url, 800)}
            onError={onTransformError}
            alt="Passage diagram"
            loading="lazy"
            decoding="async"
            className="max-w-full lg:max-w-2xl rounded-md border border-border mb-4 bg-white"
          />
        )}
        {row.passage && (
          <LatexRenderer
            content={row.passage}
            className="bg-muted/50 p-4 rounded-md mb-4 text-sm text-foreground border-l-4 border-primary/50 leading-relaxed italic"
          />
        )}
        <h1 className="text-foreground text-lg font-semibold leading-relaxed mb-2">
          <LatexRenderer content={row.question} as="span" className="inline" />
        </h1>
        {getStemImageUrls(row).map((url, i) => (
          <img
            key={i}
            src={getTransformedImageUrl(url, 800)}
            onError={onTransformError}
            alt={`Question diagram ${i + 1}`}
            loading="lazy"
            decoding="async"
            className="max-w-full lg:max-w-2xl rounded-md border border-border mt-4 bg-white"
          />
        ))}

        <form
          className="space-y-2 my-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (selected !== null) setPhase('revealed');
          }}
        >
          {row.options.map((opt, i) => {
            const optImg = getOptionImageUrl(row, i);
            const isSelected = selected === i;
            const isAnswer = i === row.correct_answer;
            const isWrongPick = phase === 'revealed' && isSelected && !isAnswer;

            let cls = 'border-border text-foreground hover:bg-muted';
            if (phase !== 'revealed' && isSelected) {
              cls = 'border-primary bg-accent text-foreground font-medium';
            } else if (phase === 'revealed' && isAnswer) {
              cls = 'border-success bg-success/10 text-foreground font-medium';
            } else if (phase === 'revealed' && isWrongPick) {
              cls = 'border-destructive bg-destructive/10 text-foreground';
            }

            return (
              <button
                key={i}
                type="button"
                onClick={() => {
                  if (phase === 'revealed') return;
                  setSelected(i);
                  setPhase('selected');
                }}
                disabled={phase === 'revealed'}
                className={`exam-text w-full text-left px-4 py-3 border rounded-md text-sm transition-colors flex items-start gap-2 ${cls}`}
              >
                <span className="font-medium text-muted-foreground shrink-0">
                  {String.fromCharCode(65 + i)}.
                </span>
                <span className="flex-1">
                  {optImg && (
                    <img
                      src={getTransformedImageUrl(optImg, 600)}
                      onError={onTransformError}
                      alt={`Option ${String.fromCharCode(65 + i)}`}
                      loading="lazy"
                      decoding="async"
                      className="inline-block max-h-32 max-w-full rounded border border-border bg-white align-middle"
                    />
                  )}
                  {opt && <LatexRenderer content={opt} className="inline-block" as="span" />}
                </span>
                {phase === 'revealed' && isAnswer && (
                  <CheckCircle className="w-4 h-4 text-success shrink-0 mt-0.5" />
                )}
                {phase === 'revealed' && isWrongPick && (
                  <XCircle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
                )}
              </button>
            );
          })}

          {phase !== 'revealed' && (
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button type="submit" disabled={selected === null}>
                Submit Answer
              </Button>
              <button
                type="button"
                onClick={() => setPhase('revealed')}
                className="text-sm text-muted-foreground hover:text-foreground underline-offset-4 hover:underline"
              >
                Show solution
              </button>
            </div>
          )}
        </form>

        {phase === 'revealed' && (
          <>
            <div
              className={`p-3 rounded-md mb-4 text-sm font-medium border ${
                isCorrect
                  ? 'bg-success/10 border-success/30 text-success'
                  : 'bg-destructive/10 border-destructive/30 text-destructive'
              }`}
            >
              {isCorrect
                ? 'Correct!'
                : `Not quite — the correct answer is ${String.fromCharCode(65 + row.correct_answer)}.`}
            </div>

            <section className="bg-muted p-4 rounded-md mb-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Explanation
                </p>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowReport(true)}
                    title="Report an issue or wrong answer key"
                    className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive gap-1"
                  >
                    <Flag className="w-3.5 h-3.5 shrink-0" />
                    Report
                  </Button>
                  <AskAiQuestionButton
                    question={{
                      id: row.id,
                      questionCode: row.question_code,
                      exam: row.exam,
                      subject: row.subject,
                      topic: row.topic,
                      subtopic: row.subtopic,
                      passage: row.passage,
                      question: row.question,
                      options: row.options,
                      correctAnswer: row.correct_answer,
                      explanation: row.explanation,
                    }}
                    selectedAnswer={selected}
                  />
                </div>
              </div>
              {row.explanation_image_url && (
                <img
                  src={getTransformedImageUrl(row.explanation_image_url, 800)}
                  onError={onTransformError}
                  alt="Explanation diagram"
                  loading="lazy"
                  decoding="async"
                  className="max-w-full lg:max-w-2xl rounded-md border border-border mb-3 bg-white p-1"
                />
              )}
              {row.explanation ? (
                <LatexRenderer content={row.explanation} className="text-sm text-foreground leading-relaxed" />
              ) : !row.explanation_image_url ? (
                <p className="text-sm italic text-muted-foreground">No explanation available for this question yet.</p>
              ) : null}
            </section>

            <div className="flex flex-wrap gap-3 mb-8">
              <Button
                variant="outline"
                onClick={() => {
                  if (siblings.length === 0) return;
                  const next = siblings[Math.floor(Math.random() * siblings.length)];
                  navigate(`/questions/${next.question_code.toLowerCase()}`);
                }}
                disabled={siblings.length === 0}
              >
                <BookOpen className="w-4 h-4 mr-2" />
                Try Another Question
              </Button>
              <Button asChild>
                <Link to={practiceLink}>
                  Practice this Topic <ChevronRight className="w-4 h-4 ml-1" />
                </Link>
              </Button>
            </div>
          </>
        )}
      </article>

      {siblings.length > 0 && (
        <aside className="border-t border-border pt-6 mt-8">
          <h2 className="text-sm font-semibold text-foreground mb-3">More from {row.topic}</h2>
          <ul className="space-y-2">
            {siblings.slice(0, 5).map((s) => (
              <li key={s.question_code}>
                <Link
                  to={`/questions/${s.question_code.toLowerCase()}`}
                  className="block p-3 border border-border rounded-md hover:bg-muted text-sm text-foreground"
                >
                  <span className="text-xs text-muted-foreground mr-2">{s.exam}</span>
                  <LatexRenderer content={s.question.slice(0, 140)} as="span" className="inline" />
                  {s.question.length > 140 && '...'}
                </Link>
              </li>
            ))}
          </ul>
        </aside>
      )}
      {showReport && row && (
        <ReportModal
          question={
            {
              id: row.id,
              questionCode: row.question_code,
              exam: row.exam as ExamType,
              subject: row.subject as Question['subject'],
              topic: row.topic,
              subtopic: row.subtopic ?? undefined,
              difficulty: (row.difficulty || 'medium') as Question['difficulty'],
              passage: row.passage ?? undefined,
              question: row.question,
              options: row.options,
              correctAnswer: row.correct_answer,
              explanation: row.explanation,
              pyqYear: row.pyq_year ?? undefined,
            } satisfies Question
          }
          onClose={() => setShowReport(false)}
        />
      )}
    </div>
  );
}
