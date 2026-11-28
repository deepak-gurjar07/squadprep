import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ChevronRight, Target } from 'lucide-react';
import SEO from '@/components/SEO';

const SITE_ORIGIN = 'https://squadprep.vercel.app';

function buildOgImageUrl(params: URLSearchParams): string {
  const qs = new URLSearchParams();
  ['exam', 'subject', 'score', 'total', 'accuracy', 'mode'].forEach((k) => {
    const v = params.get(k);
    if (v) qs.set(k, v);
  });
  return `${SITE_ORIGIN}/api/og/result?${qs.toString()}`;
}

export default function ShareResultPage() {
  const [params] = useSearchParams();
  const exam = (params.get('exam') || 'CDS').toUpperCase();
  const subject = params.get('subject') || '';
  const score = params.get('score') || '0';
  const total = params.get('total') || '0';
  const accuracy = params.get('accuracy');
  const mode = params.get('mode') === 'pyq' ? 'pyq' : 'mock';
  const modeLabel = mode === 'pyq' ? 'PYQ' : 'Mock';

  const subjectLabel = subject || 'Mixed';
  const ogImage = buildOgImageUrl(params);
  const description =
    `Scored ${score}/${total}` +
    (accuracy ? ` with ${accuracy}% accuracy` : '') +
    ` on a ${exam} ${subjectLabel} ${modeLabel.toLowerCase()} on SquadPrep — free CDS, NDA & AFCAT practice with topic-wise PYQs and a performance dashboard.`;

  // Set OG image dynamically — SEO component handles canonical/title/description.
  useEffect(() => {
    const head = document.head;
    const previous: Record<string, string | null> = {
      og: head.querySelector('meta[property="og:image"]')?.getAttribute('content') ?? null,
      tw: head.querySelector('meta[name="twitter:image"]')?.getAttribute('content') ?? null,
      twCard: head.querySelector('meta[name="twitter:card"]')?.getAttribute('content') ?? null,
    };

    const setMeta = (selector: string, attr: 'name' | 'property', key: string, content: string) => {
      let el = head.querySelector(selector);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    setMeta('meta[property="og:image"]', 'property', 'og:image', ogImage);
    setMeta('meta[name="twitter:image"]', 'name', 'twitter:image', ogImage);
    setMeta('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image');

    return () => {
      if (previous.og !== null) head.querySelector('meta[property="og:image"]')?.setAttribute('content', previous.og);
      if (previous.tw !== null) head.querySelector('meta[name="twitter:image"]')?.setAttribute('content', previous.tw);
      if (previous.twCard !== null) head.querySelector('meta[name="twitter:card"]')?.setAttribute('content', previous.twCard);
    };
  }, [ogImage]);

  const accTier =
    accuracy === null
      ? 'text-foreground'
      : Number(accuracy) < 50
      ? 'text-destructive'
      : Number(accuracy) < 70
      ? 'text-amber-600'
      : Number(accuracy) < 80
      ? 'text-blue-500'
      : 'text-emerald-600';

  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-12 px-4">
      <SEO
        title={`Scored ${score}/${total} on ${exam} ${subjectLabel}`}
        description={description}
      />
      <div className="container mx-auto max-w-2xl">
        <p className="text-xs uppercase tracking-wide text-muted-foreground mb-2 text-center">
          Shared result
        </p>
        <h1 className="text-2xl font-bold text-center text-foreground mb-1">
          Score on {exam} {subjectLabel} {modeLabel}
        </h1>
        <p className="text-center text-sm text-muted-foreground mb-8">
          From a SquadPrep practice session
        </p>

        <div className="border border-border rounded-2xl bg-card p-8 mb-8 shadow-sm">
          <div className="flex items-center justify-center gap-2 mb-2 text-sm text-muted-foreground">
            <Target className="w-4 h-4" />
            <span>Net score</span>
          </div>
          <div className="flex items-baseline justify-center gap-3 mb-6">
            <span className="text-6xl md:text-7xl font-extrabold text-foreground leading-none">{score}</span>
            <span className="text-2xl md:text-3xl font-semibold text-muted-foreground">/ {total}</span>
          </div>
          {accuracy && (
            <div className="text-center">
              <span className={`text-xl font-semibold ${accTier}`}>{accuracy}% accuracy</span>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Button asChild size="lg" className="w-full sm:w-auto bg-cta hover:bg-cta/90 text-cta-foreground">
            <Link to={`/exams/${exam.toLowerCase()}`}>
              Take {exam} practice <ChevronRight className="ml-1 w-4 h-4" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
            <Link to="/exams">All exams</Link>
          </Button>
        </div>

        <p className="text-center text-xs text-muted-foreground mt-10">
          SquadPrep is a free practice site for Indian defence exams — CDS, NDA, AFCAT.
          Topic-wise PYQs, full-length mocks, and a performance dashboard.
        </p>
      </div>
    </div>
  );
}
