import SEO from '@/components/SEO';
import JsonLd from '@/components/JsonLd';

interface Faq {
  q: string;
  a: string;
}

const FAQS: Faq[] = [
  {
    q: "Is SquadPrep really free? What's the catch?",
    a: "Yes, it's 100% free and open source. There are no ads, no paywalled questions, no premium tier, and no cloud backend required. Question banks sync as static JSON from GitHub directly into your browser's local database (IndexedDB), so you can practice completely offline.",
  },
  {
    q: 'Do I need to create an account to take a quiz or use the dashboard?',
    a: 'No. Everything works immediately with zero signup — full-paper PYQs, topic-wise drills, Dashboard Analytics, History, Bookmarks, Streaks, and Recall all save locally on your device.',
  },
  {
    q: 'How do I move my progress to another device without an account?',
    a: 'Open Profile or Offline Library and click Export Local Database to download a checksummed JSON backup. Import that file on your other device using Smart Merge to combine attempts, bookmarks, Recall cards, streaks, and drafts without duplicates.',
  },
  {
    q: 'Are these real previous-year questions?',
    a: 'Yes. PYQs are sourced from publicly available official papers released by UPSC, the Indian Air Force, and other examination authorities. They are reproduced here for educational practice. Mock-test items are written or curated separately to match the exam pattern.',
  },
  {
    q: 'Will you add CAPF and CGCAT?',
    a: "That's the plan. CDS, NDA and AFCAT are live now. CAPF and CGCAT will follow once I have enough question coverage to make them genuinely useful — half-built sections are worse than no section.",
  },
  {
    q: 'Can I use SquadPrep on my phone?',
    a: 'Yes. The site is mobile-friendly, and you can install it as an app from the "Install app" button in the footer. On Android Chrome / desktop Chrome, this gives you a one-tap install. On iOS Safari, it opens instructions to add to your home screen.',
  },
  {
    q: 'I found a wrong question or explanation. What do I do?',
    a: 'Use the report button on the question itself, or send a note via the feedback form. Both reach me directly. I read every report and fix what I can — usually within a few days.',
  },
  {
    q: 'The site was called Defence Mock before. Why the rebrand?',
    a: 'Same site, same database, same accounts — just a clearer name. "SquadPrep" reads more naturally for the audience and scales to other defence exams I plan to add (CAPF, CGCAT) without sounding mock-test-only. Existing accounts and bookmarks carry over without any action from you.',
  },
];

const faqJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQS.map((f) => ({
    '@type': 'Question',
    name: f.q,
    acceptedAnswer: { '@type': 'Answer', text: f.a },
  })),
};

export default function FAQPage() {
  return (
    <div className="container mx-auto px-4 py-12 max-w-3xl">
      <SEO
        title="FAQ"
        description="Frequently asked questions about SquadPrep — what's free, how the dashboard works, where the questions come from, and more."
      />
      <JsonLd id="faq-page" data={faqJsonLd} />

      <h1 className="text-3xl font-bold mb-3 text-foreground">Frequently Asked Questions (FAQ)</h1>
      <p className="text-base text-muted-foreground leading-relaxed mb-12 max-w-2xl">
        If your question isn't here, the <a href="/feedback" className="text-primary hover:underline">feedback form</a> is the fastest way to reach me.
      </p>

      <section>
        <div className="space-y-7">
          {FAQS.map((f) => (
            <div key={f.q}>
              <h2 className="text-base font-semibold text-foreground mb-1.5">{f.q}</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">{f.a}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
