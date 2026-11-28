import SEO from '@/components/SEO';

const LAST_UPDATED = 'August 2026';

const PrivacyPolicy = () => {
  return (
    <div className="container mx-auto px-4 py-12 max-w-3xl">
      <SEO
        title="Privacy Policy"
        description="How SquadPrep handles your data: what's collected, who can see it, third-party services, and how to request deletion."
      />
      <h1 className="text-3xl font-bold mb-2 text-foreground">Privacy Policy</h1>
      <p className="text-sm text-muted-foreground mb-8">Last updated: {LAST_UPDATED}</p>

      <div className="space-y-8 text-muted-foreground leading-relaxed">
        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">1. What I collect</h2>
          <p className="mb-3">When you use SquadPrep, I collect:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li><strong className="text-foreground">Account details</strong> — name and email address you provide at signup, plus an authentication token managed by my auth provider.</li>
            <li><strong className="text-foreground">Practice activity</strong> — the quizzes you attempt, your answers, scores, time taken, and any questions you bookmark. This is what powers your dashboard and progress tracking.</li>
            <li><strong className="text-foreground">Feedback you send</strong> — anything you submit through the feedback form, plus an email address if you choose to provide one.</li>
            <li><strong className="text-foreground">Basic usage analytics</strong> — Vercel Analytics records page views and traffic sources to help me understand what's used. It does <em>not</em> use cookies or build a personal profile.</li>
          </ul>
          <p className="mt-3">I don't ask for, store, or process your phone number, address, payment details, or any government ID.</p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">2. How your data is stored</h2>
          <ul className="list-disc pl-6 space-y-2">
            <li>All quiz attempts, scores, bookmarks, folders, FSRS Recall decks, streaks, and draft questions are stored strictly on your own device using IndexedDB and browser local storage.</li>
            <li>No login, email address, or cloud account is required to use any feature.</li>
            <li>You can export your complete local database as a JSON file at any time and import or smart-merge it on another device.</li>
          </ul>
          <p className="mt-3">There are no ads, no trackers, no analytics beacons, and no personal data sent to external servers.</p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">3. External requests</h2>
          <p className="mb-3">SquadPrep runs entirely in your browser. The only optional network requests are:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li><strong className="text-foreground">GitHub / jsDelivr (Read-Only)</strong> — when you manually sync updated question packs from a configured GitHub repository.</li>
          </ul>
          <p className="mt-3">Once question packs are synced, SquadPrep works 100% offline as an installable PWA.</p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">4. Local storage &amp; backups</h2>
          <p>
            The site uses IndexedDB (Dexie.js) and browser local storage to persist your local profile, exam history, bookmarks, Recall schedule, and cached question packs. There are no advertising cookies or third-party tracking pixels.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">5. Your rights</h2>
          <p className="mb-3">You can:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li>See and edit your account details from the <a href="/profile" className="text-primary hover:underline">Profile</a> page.</li>
            <li>See your full attempt history on your <a href="/dashboard" className="text-primary hover:underline">Dashboard</a>.</li>
            <li>Request a copy of all data I hold about you.</li>
            <li>Request deletion of your account and associated data.</li>
          </ul>
          <p className="mt-3">
            A self-service delete button isn't built yet. Until it is, email me at{' '}
            <a href="mailto:squadprep.in@gmail.com" className="text-primary hover:underline">squadprep.in@gmail.com</a>{' '}
            and I'll process the request manually within a reasonable time.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">6. Data retention</h2>
          <p>
            Account and practice data is kept for as long as your account exists. If you ask for deletion, your data is removed from the database. Backups may take a short additional time to expire.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">7. Children</h2>
          <p>
            The site is meant for defence exam aspirants, who are typically 17 and older. If you're under 18, please use the site with a parent or guardian's awareness.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">8. Changes to this policy</h2>
          <p>
            If I change how data is handled, I'll update this page and the "Last updated" date above. Significant changes will also be mentioned in-app or via email if I have your address.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">9. Contact</h2>
          <p>
            Privacy questions, data access requests, or deletion requests:{' '}
            <a href="mailto:squadprep.in@gmail.com" className="text-primary hover:underline">squadprep.in@gmail.com</a>.
          </p>
        </section>
      </div>
    </div>
  );
};

export default PrivacyPolicy;
