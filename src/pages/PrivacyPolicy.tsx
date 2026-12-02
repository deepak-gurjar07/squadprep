import { Link } from 'react-router-dom';
import SEO from '@/components/SEO';

const LAST_UPDATED = 'November 2026';

const PrivacyPolicy = () => {
  return (
    <div className="container mx-auto px-4 py-12 max-w-3xl">
      <SEO
        title="Privacy Policy"
        description="How SquadPrep protects your privacy: 100% offline device storage, zero required accounts, no ads, and full control over your local backups."
      />
      <h1 className="text-3xl font-bold mb-2 text-foreground">Privacy Policy</h1>
      <p className="text-sm text-muted-foreground mb-8">Last updated: {LAST_UPDATED}</p>

      <div className="space-y-8 text-muted-foreground leading-relaxed">
        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">1. Stored privately on your device</h2>
          <p className="mb-3">
            SquadPrep is built as an offline-first app. No login, email address, password, or cloud account is required to use any feature.
          </p>
          <ul className="list-disc pl-6 space-y-2">
            <li>
              <strong className="text-foreground">Your study data stays local</strong> — all quiz attempts, scores, timing stats, bookmarks, folders, Recall review schedules, streaks, and draft questions are stored strictly inside your own browser using IndexedDB and local storage.
            </li>
            <li>
              <strong className="text-foreground">No sensitive personal details</strong> — we never ask for, collect, or store your phone number, home address, payment card details, or government ID.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">2. When information is sent to us</h2>
          <p className="mb-3">
            Nothing leaves your device automatically. Information is only sent when you explicitly choose to reach out:
          </p>
          <ul className="list-disc pl-6 space-y-2">
            <li>
              <strong className="text-foreground">Contact, Feedback, Support &amp; Question Reports</strong> — when you submit a message or report an error on a question, the details you type (and any optional name or email you provide) are emailed directly to the SquadPrep maintainer so we can reply or fix the question.
            </li>
            <li>
              <strong className="text-foreground">Community question contributions</strong> — if you choose to submit a new question or paper pack via GitHub, that submission is hosted publicly under GitHub&apos;s privacy policy.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">3. External requests &amp; offline mode</h2>
          <p className="mb-3">The only other optional network requests the app makes are:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li>
              <strong className="text-foreground">GitHub / jsDelivr (Read-Only)</strong> — when you download or update question packs in the Offline Library.
            </li>
            <li>
              <strong className="text-foreground">Basic aggregate traffic metrics</strong> — if enabled, privacy-friendly page view counts help understand which exam sections are most useful without advertising cookies or personal tracking profiles.
            </li>
          </ul>
          <p className="mt-3">
            Once question packs are saved on your device, SquadPrep works 100% offline as an installable app with zero ads and zero ad trackers.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">4. Backups &amp; full control over your data</h2>
          <p className="mb-3">Because your progress lives on your device, you have complete control over it at all times:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li>
              Edit your local display name or target exam anytime on the{' '}
              <Link to="/profile" className="text-primary hover:underline">Profile</Link> page.
            </li>
            <li>
              Review your full attempt history and analytics on your{' '}
              <Link to="/dashboard" className="text-primary hover:underline">Dashboard</Link>.
            </li>
            <li>
              Export a complete backup file (`.json`) from{' '}
              <Link to="/profile" className="text-primary hover:underline">Profile</Link> to save or transfer your progress to another phone or laptop using Smart Merge.
            </li>
            <li>
              Delete all local data instantly at any time by clearing site storage in your browser settings.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">5. Aspirants under 18</h2>
          <p>
            SquadPrep is designed for defence exam aspirants (such as NDA, CDS, AFCAT, and CAPF candidates). If you&apos;re under 18, please use the site with a parent or guardian&apos;s awareness.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">6. Changes to this policy</h2>
          <p>
            If how SquadPrep handles data ever changes, we&apos;ll update this page and the &ldquo;Last updated&rdquo; date above.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold mb-3 text-foreground">7. Contact</h2>
          <p>
            Privacy questions or requests to delete a previous email/feedback message:{' '}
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

export default PrivacyPolicy;
