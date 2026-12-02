import SEO from '@/components/SEO';

const LAST_UPDATED = 'November 2026';

const TermsOfService = () => {
  return (
    <div className="container mx-auto px-4 py-12 max-w-3xl">
      <SEO
        title="Terms of Service"
        description="Terms of use for SquadPrep — a free, offline-first practice site for CDS, NDA, AFCAT, and CAPF aspirants. Educational use only, no guarantees, fair-use rules."
      />
      <h1 className="text-3xl font-bold mb-2 text-foreground">Terms of Service</h1>
      <p className="text-sm text-muted-foreground mb-8">Last updated: {LAST_UPDATED}</p>

      <div className="space-y-8 text-muted-foreground leading-relaxed">
        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">1. Acceptance</h2>
          <p>
            By using SquadPrep, you agree to these terms. If you don&apos;t agree, please don&apos;t use the site. These terms apply to everyone using SquadPrep online or offline.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">2. What SquadPrep is</h2>
          <p>
            SquadPrep is a free, open-source, offline-first practice site for Indian defence exams — CDS, NDA, AFCAT, and CAPF. It provides mock tests, previous-year questions, spaced-repetition review, and local performance analytics. It is <strong className="text-foreground">not</strong> a coaching service, not affiliated with UPSC, IAF, MoD, or any examination body, and does not sell courses or study material.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">3. Educational use only — no guarantees</h2>
          <p>
            The questions and analytics on this site are practice aids. The actual exams are set by official bodies (UPSC, IAF, etc.) and their question pattern, difficulty, and selection criteria can change at any time. Doing well on SquadPrep does not guarantee passing any real exam, and we make no claim of selection rates or score improvements.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">4. Question sources</h2>
          <p>
            Previous-year questions are reproduced from publicly released official papers for educational reference and remain the property of the respective examination authorities. Mock-test questions and explanations are written or community-contributed specifically for SquadPrep.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">5. Your local data &amp; backups</h2>
          <ul className="list-disc pl-6 space-y-2">
            <li>SquadPrep does not require a cloud account — all quiz history, bookmarks, streaks, and Recall decks are stored directly inside your browser.</li>
            <li>Clearing browser data, uninstalling your browser, or switching devices can erase local browser storage unless you export a backup file first.</li>
            <li>We recommend downloading a backup from your Profile page periodically to keep your study history safe.</li>
          </ul>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">6. Fair use</h2>
          <p className="mb-3">Please don&apos;t:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li>Abuse or spam the contact, feedback, or question-report forms.</li>
            <li>Attempt to disrupt the site, bypass rate limits, or probe for vulnerabilities without prior written permission.</li>
            <li>Submit knowingly false, abusive, or copyrighted paid coaching content through the question contribution tools.</li>
          </ul>
          <p className="mt-3">
            Please use the site respectfully so it can stay 100% free and reliable for every defence aspirant.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">7. Availability</h2>
          <p>
            The site is provided &ldquo;as is&rdquo;. We try to keep it running smoothly, but we can&apos;t promise uninterrupted, error-free service. Features and question packs may be added, updated, or changed over time.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">8. Liability</h2>
          <p>
            To the maximum extent allowed by law, we&apos;re not liable for any indirect or consequential loss arising out of using SquadPrep — including missed exam preparation, typos or answer-key errors, lost browser storage, or downtime. Always cross-check critical answers against official answer keys.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">9. Changes to these terms</h2>
          <p>
            We may update these terms over time. The &ldquo;Last updated&rdquo; date above shows when they last changed. Continuing to use the site after a change means you accept the updated terms.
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
            <a href="mailto:squadprep.in@gmail.com" className="text-primary hover:underline">
              squadprep.in@gmail.com
            </a>
            .
          </p>
        </section>
      </div>
    </div>
  );
};

export default TermsOfService;
