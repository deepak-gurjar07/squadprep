import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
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
import { useExam } from '@/context/ExamContext';
import { examSlugToType, examTypeToSlug, quizConfigToSectionSlug } from '@/lib/exam-routing';
import { useAuth } from '@/context/AuthContext';
import { fetchLatestResult } from '@/lib/quiz-utils';
import { encodeQuizConfig } from '@/lib/quiz-url-state';
import SEO from '@/components/SEO';
import JsonLd, { buildBreadcrumbJsonLd } from '@/components/JsonLd';
import ExamInfoSection from '@/components/ExamInfoSection';
import HistoricalCutoffSection, { type CutoffPrefillState } from '@/components/exams/HistoricalCutoffSection';
import { getFormulaSheet } from '@/data/formulas';
import { listOfflineQuizzes, deleteOfflineQuiz, type OfflineQuiz } from '@/lib/offline-storage';
import { ArrowRight, CheckCircle2, Clock, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

const SECTION_GROUPS = [
  {
    title: 'Previous Year Questions (PYQ)',
    items: [
      { slug: 'pyq-year-wise', title: 'Year-wise Papers', desc: 'Full PYQ papers by year and session.' },
      { slug: 'pyq-topic-wise', title: 'Topic-wise PYQs', desc: 'Historical PYQs filtered by topic.' },
    ],
  },
  {
    title: 'Mock Tests',
    items: [
      { slug: 'full-mocks', title: 'Full-Length Mocks', desc: 'Complete timed exam simulation.' },
      { slug: 'topic-wise-mocks', title: 'Topic-wise Mocks', desc: 'Targeted practice by topic.' },
    ],
  },
];

export default function ExamHubPage() {
  const { examSlug } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { selectedExam, setSelectedExam } = useExam();
  const { user, loading: authLoading } = useAuth();
  const [lastAttempt, setLastAttempt] = useState<Awaited<ReturnType<typeof fetchLatestResult>>>(null);
  const [offlineQuizzes, setOfflineQuizzes] = useState<OfflineQuiz[]>([]);
  const [quizToDelete, setQuizToDelete] = useState<OfflineQuiz | null>(null);
  const cutoffPrefill = (location.state as { cutoffPrefill?: CutoffPrefillState } | null)?.cutoffPrefill ?? null;
  const scrollToCutoffs = location.hash === '#cutoffs';

  const resolvedExam = useMemo(() => examSlugToType(examSlug) ?? selectedExam, [examSlug, selectedExam]);
  const canonicalSlug = examTypeToSlug(resolvedExam);
  const formulaSheet = useMemo(() => getFormulaSheet(resolvedExam), [resolvedExam]);

  useEffect(() => {
    let active = true;
    listOfflineQuizzes().then(list => {
      if (active) {
        setOfflineQuizzes(list.filter(q => q.config.exam === resolvedExam));
      }
    });
    return () => { active = false; };
  }, [resolvedExam]);

  const attemptOfflineQuiz = (quiz: OfflineQuiz) => {
    const section = quizConfigToSectionSlug(quiz.config);
    const c = encodeQuizConfig(quiz.config);
    navigate(`/exams/${canonicalSlug}/${section}/session?c=${c}`, { state: { config: quiz.config } });
  };

  const confirmRemoveOfflineQuiz = async () => {
    const target = quizToDelete;
    if (!target) return;
    setQuizToDelete(null);

    try {
      await deleteOfflineQuiz(target.config);
      const list = await listOfflineQuizzes();
      setOfflineQuizzes(list.filter(q => q.config.exam === resolvedExam));
      window.dispatchEvent(new Event('squadprep:storage-updated'));
      toast.success('Offline download removed.');
    } catch (err) {
      console.error('Failed to remove download:', err);
      toast.error('Failed to remove download.');
    }
  };

  useEffect(() => {
    if (examSlug !== canonicalSlug) {
      navigate(`/exams/${canonicalSlug}`, { replace: true });
      return;
    }
    setSelectedExam(resolvedExam);
  }, [examSlug, canonicalSlug, navigate, resolvedExam, setSelectedExam]);

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    setLastAttempt(null);
    fetchLatestResult(user?.id, resolvedExam).then(result => {
      if (active) setLastAttempt(result);
    });
    return () => { active = false; };
  }, [authLoading, user?.id, resolvedExam]);

  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-8">
      <SEO
        title={`${resolvedExam} Mock Tests, PYQs & Practice`}
        description={`Free ${resolvedExam} preparation: full-length mock tests, topic-wise practice and previous year questions with detailed performance analytics.`}
        keywords={`${resolvedExam} mock test, ${resolvedExam} PYQ, ${resolvedExam} preparation, ${resolvedExam} practice questions, ${resolvedExam} previous year questions, ${resolvedExam} syllabus, ${resolvedExam} eligibility, ${resolvedExam} exam pattern, free ${resolvedExam} mocks, SquadPrep, Squad Prep, Defence Mock`}
      />
      <JsonLd
        id={`breadcrumb-exam-${canonicalSlug}`}
        data={buildBreadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Exams', path: '/exams' },
          { name: resolvedExam, path: `/exams/${canonicalSlug}` },
        ])}
      />
      <div className="container mx-auto px-4 max-w-5xl">
        <div className="mb-8">
          <p className="text-xs uppercase tracking-wide text-muted-foreground mb-2">Exam Hub</p>
          <h1 className="text-3xl font-bold text-heading">{resolvedExam} Mock Tests, PYQs & Practice</h1>
        </div>

        {lastAttempt && (
          <div className="border border-border rounded-lg p-5 bg-card mb-8">
            <h2 className="text-lg font-semibold text-heading mb-2">Last Attempted</h2>
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-foreground">
                  {lastAttempt.config.subject || 'Mixed'} - {lastAttempt.config.mode === 'pyq' ? 'PYQ' : 'Mock'}
                </p>
                <p className="text-xs text-muted-foreground">
                  {new Date(lastAttempt.date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} · Score {lastAttempt.score}/{lastAttempt.questions.length} ({lastAttempt.accuracy}%)
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    const section = quizConfigToSectionSlug(lastAttempt.config);
                    const c = encodeQuizConfig(lastAttempt.config);
                    navigate(`/exams/${canonicalSlug}/${section}/session?c=${c}`, { state: { config: lastAttempt.config } });
                  }}
                >
                  Attempt Again
                </Button>
                <Button
                  onClick={() => navigate(`/results/${lastAttempt.id}`, { state: { result: lastAttempt } })}
                >
                  View Result
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Offline Ready Tests Section */}
        {offlineQuizzes.length > 0 && (
          <div className="border border-border rounded-lg p-5 bg-card mb-8">
            <h2 className="text-lg font-semibold text-heading mb-2 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-success fill-success/10" />
              Offline Ready Tests
            </h2>
            <p className="text-xs text-muted-foreground mb-4">
              The following downloaded {resolvedExam} papers are ready for offline practice on this device.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {offlineQuizzes.map((quiz) => (
                <div key={quiz.key} className="border border-border/50 rounded-lg p-4 bg-muted/20 flex flex-col justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-foreground mb-1 leading-snug">{quiz.title}</h3>
                    <p className="text-[11px] text-muted-foreground mb-3">
                      {quiz.totalQuestions} Questions · {quiz.config.subject || 'All Subjects'}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      onClick={() => attemptOfflineQuiz(quiz)}
                      className="flex-1 text-xs h-8"
                      size="sm"
                    >
                      Attempt Offline
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => setQuizToDelete(quiz)}
                      className="text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0 h-8 w-8"
                      title="Remove download"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <AlertDialog
              open={Boolean(quizToDelete)}
              onOpenChange={(open) => {
                if (!open) setQuizToDelete(null);
              }}
            >
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Remove offline download?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Remove &ldquo;{quizToDelete?.title}&rdquo; from offline downloads on this device?
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={confirmRemoveOfflineQuiz}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    Remove
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        )}

        {resolvedExam === 'CAPF' ? (
          <section className="border border-border rounded-xl bg-card p-6 sm:p-7">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                <Clock className="w-5 h-5" />
              </div>
              <div className="space-y-2 flex-1">
                <p className="text-xs font-medium text-muted-foreground">
                  Coming soon · CAPF (AC) Paper I Question Bank
                </p>
                <h2 className="text-xl font-semibold text-heading">
                  CAPF PYQ Papers &amp; Mock Tests are on the way
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl">
                  We&apos;re curating verified UPSC CAPF (Assistant Commandants) Paper I previous year papers and topic-wise drills so you never land on empty sections. In the meantime, use the interactive Paper I cutoff checker and exam guide below—or practice UPSC-level GS with CDS General Knowledge.
                </p>
                <div className="pt-2 flex flex-wrap items-center gap-2.5">
                  <Button asChild size="sm" className="gap-1.5">
                    <Link to="/exams/cds">
                      Practice CDS GK &amp; English
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link to="/contribute">Contribute CAPF Questions</Link>
                  </Button>
                </div>
              </div>
            </div>
          </section>
        ) : (
          <div className="space-y-8">
            {SECTION_GROUPS.map((group) => (
              <section key={group.title}>
                <h2 className="text-xl font-semibold text-heading mb-3">{group.title}</h2>
                <div className="grid gap-4 md:grid-cols-2">
                  {group.items.map((item) => {
                      return (
                    <Link
                      key={item.slug}
                      to={`/exams/${canonicalSlug}/${item.slug}`}
                      className="border border-border rounded-lg p-5 bg-card hover:border-primary/50 transition-colors"
                    >
                      <h3 className="text-base font-semibold text-heading mb-1">{item.title}</h3>
                      <p className="text-sm text-muted-foreground">{item.desc}</p>
                    </Link>
                      );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}

        {formulaSheet && (
          <section className="mt-8">
            <h2 className="text-xl font-semibold text-heading mb-3">Study Resources</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <Link
                to={`/exams/${canonicalSlug}/formulas`}
                className="border border-border rounded-lg p-5 bg-card hover:border-primary/50 transition-colors"
              >
                <h3 className="text-base font-semibold text-heading mb-1">Formula Sheet</h3>
                <p className="text-sm text-muted-foreground">
                  {formulaSheet.formulas.length} {formulaSheet.subject} formulas by topic. Print it or save as PDF.
                </p>
              </Link>
            </div>
          </section>
        )}

        <HistoricalCutoffSection
          exam={resolvedExam}
          prefill={cutoffPrefill}
          scrollOnMount={scrollToCutoffs}
        />

        <ExamInfoSection exam={resolvedExam} />
      </div>
    </div>
  );
}
