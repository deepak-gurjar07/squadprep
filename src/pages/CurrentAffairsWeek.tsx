import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Loader2, ChevronLeft, ArrowDown, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import SEO from '@/components/SEO';
import DigestView from '@/components/current-affairs/DigestView';
import InlineQuiz from '@/components/current-affairs/InlineQuiz';
import {
  formatWeekRangeDisplay,
  getItemsForWeek,
  getQuestionsForWeek,
  getWeekBySlug,
  type PublicItem,
  type PublicQuestion,
  type PublicWeek,
} from '@/lib/currentAffairsPublic';

export default function CurrentAffairsWeekPage() {
  const { weekSlug } = useParams();
  const [week, setWeek] = useState<PublicWeek | null>(null);
  const [items, setItems] = useState<PublicItem[]>([]);
  const [questions, setQuestions] = useState<PublicQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quizStarted, setQuizStarted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!weekSlug) return;
      setLoading(true);
      try {
        const w = await getWeekBySlug(weekSlug);
        if (cancelled) return;
        if (!w) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        const [its, qs] = await Promise.all([
          getItemsForWeek(w.id),
          getQuestionsForWeek(w.id),
        ]);
        if (cancelled) return;
        setWeek(w);
        setItems(its);
        setQuestions(qs);
      } catch (e: unknown) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Failed to load week');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [weekSlug]);

  function scrollToQuiz() {
    document.getElementById('week-quiz')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] py-8 flex items-center justify-center">
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] py-8">
        <div className="container mx-auto px-4 max-w-3xl text-center">
          <h1 className="text-xl font-semibold text-foreground mb-2">Week not found</h1>
          <p className="text-sm text-muted-foreground mb-4">
            This week's digest may not be published yet, or it has been removed after the 60-day window.
          </p>
          <Button asChild variant="outline" size="sm">
            <Link to="/current-affairs">
              <ChevronLeft className="w-3.5 h-3.5 mr-1" /> Back to all weeks
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] py-8">
        <div className="container mx-auto px-4 max-w-3xl">
          <p className="text-sm text-destructive border border-destructive/20 bg-destructive/5 rounded-md p-3">
            {error}
          </p>
        </div>
      </div>
    );
  }

  if (!week) return null;

  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-8">
      <SEO
        title={`${week.title} — Weekly Current Affairs`}
        description={`Curated current-affairs digest for ${formatWeekRangeDisplay(week.week_start, week.week_end)} with a ${questions.length}-question quiz.`}
      />
      <div className="container mx-auto px-4 max-w-3xl">
        <Link
          to="/current-affairs"
          className="inline-flex items-center text-xs text-muted-foreground hover:text-foreground mb-3"
        >
          <ChevronLeft className="w-3.5 h-3.5 mr-0.5" /> All weeks
        </Link>

        <h1 className="text-2xl font-bold text-foreground">{week.title}</h1>
        <p className="text-sm text-muted-foreground mt-1 mb-6">
          {formatWeekRangeDisplay(week.week_start, week.week_end)} · {items.length} stories
          {questions.length > 0 && ` · ${questions.length}-question quiz`}
        </p>

        {questions.length > 0 && (
          <Button onClick={scrollToQuiz} size="sm" variant="outline" className="mb-8">
            Jump to quiz <ArrowDown className="w-3.5 h-3.5 ml-1" />
          </Button>
        )}

        <DigestView items={items} />

        {questions.length > 0 && (
          <section id="week-quiz" className="mt-12 pt-8 border-t border-border">
            <h2 className="text-lg font-semibold text-foreground mb-2">
              Quiz: {questions.length} questions
            </h2>
            {!quizStarted ? (
              <div className="border border-border rounded-xl p-6 bg-card text-center">
                <p className="text-sm text-muted-foreground mb-5 max-w-md mx-auto">
                  Test yourself on this week's stories. Untimed — answer at your own pace.
                  Submit when you're done to see your score and explanations.
                </p>
                <Button onClick={() => setQuizStarted(true)} size="sm">
                  <Play className="w-3.5 h-3.5 mr-1" /> Start quiz
                </Button>
              </div>
            ) : (
              <InlineQuiz questions={questions} />
            )}
          </section>
        )}
      </div>
    </div>
  );
}
