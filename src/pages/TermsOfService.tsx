import SEO from '@/components/SEO';

const LAST_UPDATED = 'May 2026';

const TermsOfService = () => {
  return (
    <div className="container mx-auto px-4 py-12 max-w-3xl">
      <SEO
        title="Terms of Service"
        description="Terms of use for SquadPrep — a free practice site for CDS, NDA and AFCAT aspirants. Educational use only, no guarantees, fair-use rules."
      />
      <h1 className="text-3xl font-bold mb-2 text-foreground">Terms of Service</h1>
      <p className="text-sm text-muted-foreground mb-8">Last updated: {LAST_UPDATED}</p>

      <div className="space-y-8 text-muted-foreground leading-relaxed">
        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">1. Acceptance</h2>
          <p>
            By using SquadPrep, you agree to these terms. If you don't agree, please don't use the site. These terms apply to everyone — signed-in users and anonymous visitors.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">2. What SquadPrep is</h2>
          <p>
            SquadPrep is a free practice site for Indian defence exams — currently CDS, NDA and AFCAT, with CAPF and CGCAT planned. It provides mock tests, previous-year questions, and personal performance analytics. It is <strong className="text-foreground">not</strong> a coaching service, not affiliated with UPSC, IAF, MoD, or any examination body, and does not sell courses or study material.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">3. Educational use only — no guarantees</h2>
          <p>
            The questions and analytics on this site are practice aids. The actual exams are set by official bodies (UPSC, IAF, etc.) and their question pattern, difficulty, and selection criteria can change at any time. Doing well on SquadPrep does not guarantee passing any real exam, and I make no claim of selection rates or score improvements.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">4. Question sources</h2>
          <p>
            Previous-year questions are reproduced from publicly released official papers for educational reference and remain the property of the respective examination authorities. Mock-test questions are written or curated specifically for SquadPrep. Please don't copy or republish content from this site without permission.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">5. Your account</h2>
          <ul className="list-disc pl-6 space-y-2">
            <li>You're responsible for keeping your password secure. Don't share your account.</li>
            <li>One person, one account. Sharing accounts undermines the analytics that the site is built around.</li>
            <li>Provide accurate signup details. Don't impersonate someone else.</li>
          </ul>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">6. Fair use</h2>
          <p className="mb-3">Don't:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li>Scrape questions, answers or any content programmatically.</li>
            <li>Try to bypass rate limits, security checks, or access controls.</li>
            <li>Probe the site for vulnerabilities without prior written permission.</li>
            <li>Submit abusive, spammy, or off-topic feedback.</li>
            <li>Use the site in any way that disrupts service for others.</li>
          </ul>
          <p className="mt-3">
            I reserve the right to suspend or terminate accounts that break these rules.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">7. Availability</h2>
          <p>
            The site is provided "as is". I try to keep it running smoothly but I can't promise uninterrupted, error-free service. Features may be added, changed, or removed without notice. I'm a solo developer running this for free, so please be reasonable.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">8. Liability</h2>
          <p>
            To the maximum extent allowed by law, I'm not liable for any indirect or consequential loss arising out of using SquadPrep — including, for example, missed exam preparation, incorrect answers, or downtime. Use the site as one of many practice resources, not as your only source of truth.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">9. Changes to these terms</h2>
          <p>
            I may update these terms over time. The "Last updated" date above shows when they last changed. Continuing to use the site after a change means you accept the updated terms.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">10. Governing law</h2>
          <p>
            These terms are governed by the laws of India. Any disputes are subject to the exclusive jurisdiction of courts in India.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">11. Contact</h2>
          <p>
            Questions about these terms:{' '}
            <a href="mailto:squadprep.in@gmail.com" className="text-primary hover:underline">squadprep.in@gmail.com</a>.
          </p>
        </section>
      </div>
    </div>
  );
};

export default TermsOfService;
