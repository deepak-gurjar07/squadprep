import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import SEO from '@/components/SEO';
import JsonLd, { buildBreadcrumbJsonLd } from '@/components/JsonLd';
import { useState, useEffect } from 'react';
import { X, PartyPopper } from 'lucide-react';

const EXAMS = [
  {
    slug: 'cds',
    title: 'CDS',
    subtitle: 'Combined Defence Services',
    comingSoon: false,
  },
  {
    slug: 'nda',
    title: 'NDA',
    subtitle: 'National Defence Academy',
    comingSoon: false,
  },
  {
    slug: 'afcat',
    title: 'AFCAT',
    subtitle: 'Air Force Common Admission Test',
    comingSoon: false,
  },
  {
    slug: 'capf',
    title: 'CAPF (AC)',
    subtitle: 'Central Armed Police Forces',
    comingSoon: true,
  },
];

export default function ExamsHomePage() {
  const visibleExams = EXAMS;
  const [searchParams, setSearchParams] = useSearchParams();
  const [showWelcome, setShowWelcome] = useState(false);

  useEffect(() => {
    if (searchParams.get('welcome') === '1') {
      setShowWelcome(true);
      // Clean the flag from the URL without adding a history entry
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete('welcome');
        return next;
      }, { replace: true });
    }
  }, []);

  const dismissWelcome = () => setShowWelcome(false);

  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-8">
      <SEO
        title="Defence Exam Practice — CDS, NDA, AFCAT, CAPF"
        description="Free practice hub for Indian defence exams. Pick CDS, NDA or AFCAT to access full-length mock tests, topic-wise practice and previous year questions."
        keywords="defence exam preparation, CDS NDA AFCAT CAPF, defence mock tests, defence PYQ, defence exam practice"
      />
      <JsonLd
        id="breadcrumb-exams"
        data={buildBreadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Exams', path: '/exams' },
        ])}
      />
      <div className="container mx-auto px-4 max-w-4xl">
        {/* Welcome banner */}
        {showWelcome && (
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-primary/30 bg-primary/5 px-5 py-4 relative">
            <PartyPopper className="w-5 h-5 text-primary shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="text-sm font-semibold text-foreground">Welcome to SquadPrep! 🎯</p>
              <p className="text-xs text-muted-foreground mt-1">
                You&apos;re all set — no signup needed! Pick your target exam below to take your first mock test or practice quiz.
              </p>
            </div>
            <button
              onClick={dismissWelcome}
              className="absolute right-3 top-3 p-1 text-muted-foreground hover:text-foreground transition-colors"
              aria-label="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">Exam Practice Hub</h1>
          <p className="text-muted-foreground text-sm">
            Pick your target exam to open a dedicated preparation dashboard with full mocks, topic-wise practice, and PYQ sections.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {visibleExams.map((exam) => (
            <div key={exam.slug} className="border border-border rounded-lg p-5 bg-card flex flex-col justify-between">
              <div>
                <div className="flex items-baseline justify-between gap-2 mb-1">
                  <h2 className="text-xl font-semibold text-foreground">{exam.title}</h2>
                  {exam.comingSoon && (
                    <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">
                      Practice coming soon
                    </span>
                  )}
                </div>
                <p className="text-sm text-muted-foreground mb-4">
                  {exam.comingSoon
                    ? `${exam.subtitle} · Exam guide & historical cutoffs live now.`
                    : exam.subtitle}
                </p>
              </div>
              <Button asChild variant={exam.comingSoon ? 'outline' : 'default'} className="w-full">
                <Link to={`/exams/${exam.slug}`}>
                  {exam.comingSoon ? 'View CAPF Guide & Cutoffs' : `Open ${exam.title} Hub`}
                </Link>
              </Button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

