import { Link } from 'react-router-dom';
import SEO from '@/components/SEO';

const About = () => {
  return (
    <div className="container mx-auto px-4 py-12 max-w-3xl">
      <SEO
        title="About SquadPrep"
        description="SquadPrep is a free practice site for CDS, NDA and AFCAT aspirants — built and maintained by one developer. Mock tests, PYQs and performance analytics, no paywall."
      />

      <h1 className="text-3xl font-bold mb-6 text-foreground">About SquadPrep</h1>
      <div className="space-y-5 text-base leading-relaxed text-muted-foreground">
        <p className="text-lg text-foreground">
          SquadPrep is a free practice platform for Indian defence exam aspirants. I built it because I wanted a focused, ad-free place to attempt mock tests and previous-year papers without signing up for a coaching package.
        </p>
        <p>
          Right now the site covers <strong className="text-foreground">CDS, NDA and AFCAT</strong> — full-length mocks, topic-wise practice, and previous-year papers organised by year and by topic. CAPF and CGCAT are planned next.
        </p>
        <p>
          Previous-year questions are sourced from publicly available official papers released by the respective examination authorities (UPSC, IAF, etc.). Mock-test items are written or curated to match the exam pattern and difficulty.
        </p>
        <p>
          I don't sell courses, books, or coaching. The site is free to use. If something is broken or a question looks wrong, the <a href="/feedback" className="text-primary hover:underline">feedback form</a> reaches me directly.
        </p>
        <p>
          Common questions are answered on the{' '}
          <Link to="/faq" className="text-primary hover:underline">FAQ page</Link>.
        </p>
      </div>

      <p className="text-sm text-muted-foreground/80 pt-8 mt-12 border-t border-border">
        Built and maintained by Deepak.
      </p>
    </div>
  );
};

export default About;
