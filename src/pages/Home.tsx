import { Link } from 'react-router-dom';
import { Target, BarChart3, ChevronRight, ShieldCheck, Compass } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import SEO from '@/components/SEO';
import { openQuickTour } from '@/components/QuickTourDialog';

const EXAMS = [
  { slug: 'cds', title: 'CDS', subtitle: 'Combined Defence Services' },
  { slug: 'nda', title: 'NDA', subtitle: 'National Defence Academy' },
  { slug: 'afcat', title: 'AFCAT', subtitle: 'Air Force Common Admission Test' },
];

export default function HomePage() {
  const { user, loading: authLoading } = useAuth();

  return (
    <div className="relative min-h-[calc(100vh-3.5rem)] overflow-hidden">
      <SEO
        title="Free CDS, NDA & AFCAT Practice"
        description="Free mock tests, previous-year papers and topic-wise practice for CDS, NDA and AFCAT. Track your scores, spot weak topics, and prepare without paying."
        keywords="SquadPrep, Squad Prep, Defence Mock, CDS mock test, CDS preparation, CDS PYQ, NDA mock test, NDA preparation, NDA PYQ, AFCAT mock test, AFCAT preparation, AFCAT PYQ, defence exam preparation, free CDS practice, free NDA mocks, free AFCAT papers, topic-wise PYQ, defence aspirants, Indian defence exams"
      />


      {/* 🏆 Hero Section */}
      <section className="py-16 md:py-24">
        <div className="container mx-auto px-4 text-center max-w-2xl">

          <h1 className="text-3xl md:text-4xl font-extrabold mb-4 leading-tight">
            <span className="italic">
              <span className="text-brand-mark">Squad</span><span className="text-cta">Prep</span>
            </span>
            <span className="text-foreground font-bold"> — CDS, NDA &amp; AFCAT Practice</span>
          </h1>

          <p className="text-foreground/90 text-base md:text-lg mb-3 leading-relaxed max-w-xl mx-auto">
            <span className="font-semibold text-foreground">Topic-wise PYQs</span>,{' '}
            <span className="font-semibold text-foreground">full-length mocks</span>, and a{' '}
            <span className="font-semibold text-foreground">performance dashboard</span> that breaks down your accuracy by topic, subject and timing.
          </p>

          <p className="text-muted-foreground text-sm mb-10 max-w-lg mx-auto">
            100% free, no ads, no login needed. Your scores, bookmarks, and analytics stay saved privately on your device — even offline.
          </p>

          <div className="flex flex-col sm:flex-row gap-3 justify-center items-center">
            <Button asChild size="xl" className="w-full sm:w-auto bg-cta hover:bg-cta/90 text-cta-foreground">
              <Link to="/exams">
                Start practicing <ChevronRight className="ml-2 w-4 h-4" />
              </Link>
            </Button>
            {!authLoading && (
              user ? (
                <Button asChild variant="outline" size="xl" className="w-full sm:w-auto">
                  <Link to="/dashboard">View dashboard</Link>
                </Button>
              ) : (
                <Button asChild variant="outline" size="xl" className="w-full sm:w-auto">
                  <Link to="/offline-exams">Offline library</Link>
                </Button>
              )
            )}
          </div>

          <div className="mt-5">
            <button
              type="button"
              onClick={openQuickTour}
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-muted-foreground hover:text-primary transition-colors"
            >
              <Compass className="w-4 h-4 text-primary/80" />
              New here? Take a 30-sec Quick Tour
            </button>
          </div>
        </div>
      </section>

      {/* ⚡ Features Section */}
      <section className="py-16">
        <div className="container mx-auto px-4">
          <div className="grid md:grid-cols-3 gap-8 max-w-4xl mx-auto">
            {/* Card 1 */}
            <div className="bg-card/60 backdrop-blur-md border border-border p-6 rounded-xl shadow-sm text-center">
              <div className="w-12 h-12 rounded-lg bg-secondary/10 flex items-center justify-center mx-auto mb-4">
                <Target className="w-6 h-6 text-secondary" />
              </div>
              <h3 className="font-semibold text-foreground mb-2">Exam-Style Mock Tests</h3>
              <p className="text-sm text-muted-foreground">
                Timer, panel, mark for review — like the real exam.
              </p>
            </div>

            {/* Card 2 */}
            <div className="bg-card/60 backdrop-blur-md border border-border p-6 rounded-xl shadow-sm text-center">
              <div className="w-12 h-12 rounded-lg bg-secondary/10 flex items-center justify-center mx-auto mb-4">
                <ShieldCheck className="w-6 h-6 text-secondary" />
              </div>
              <h3 className="font-semibold text-foreground mb-2">Topic-wise Analysis</h3>
              <p className="text-sm text-muted-foreground">
                Spot weak topics. Drill where it counts.
              </p>
            </div>

            {/* Card 3 */}
            <div className="bg-card/60 backdrop-blur-md border border-border p-6 rounded-xl shadow-sm text-center">
              <div className="w-12 h-12 rounded-lg bg-secondary/10 flex items-center justify-center mx-auto mb-4">
                <BarChart3 className="w-6 h-6 text-secondary" />
              </div>
              <h3 className="font-semibold text-foreground mb-2">Performance Tracking</h3>
              <p className="text-sm text-muted-foreground">
                Accuracy, trends, and subject-level signal.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 🧭 Exams Section */}
      <section className="py-16 border-t border-border/50">
        <div className="container mx-auto px-4 max-w-4xl">
          <h2 className="text-xl font-semibold text-center text-foreground mb-8">
            Available Exams
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            {EXAMS.map((exam) => (
              <div key={exam.slug} className="border border-border rounded-lg p-5 bg-card">
                <h3 className="text-xl font-semibold text-foreground mb-1">{exam.title}</h3>
                <p className="text-sm text-muted-foreground mb-4">{exam.subtitle}</p>
                <Button asChild className="w-full">
                  <Link to={`/exams/${exam.slug}`}>Open {exam.title} Hub</Link>
                </Button>
              </div>
            ))}
          </div>
        </div>
      </section>

    </div>
  );
}
