import {
  COMMUNITY_SUPPORT_CONTRIBUTIONS,
  COMMUNITY_SUPPORT_GOAL_INR,
  COMMUNITY_SUPPORT_RECEIVED_INR,
} from '@/config/availability';

interface SupportProgressProps {
  showContributions?: boolean;
}

function formatRupees(value: number): string {
  return new Intl.NumberFormat('en-IN').format(value);
}

export default function SupportProgress({ showContributions = false }: SupportProgressProps) {
  const progressPercent = Math.min(
    100,
    Math.round((COMMUNITY_SUPPORT_RECEIVED_INR / COMMUNITY_SUPPORT_GOAL_INR) * 100),
  );

  return (
    <div className="mt-5 border-t border-border pt-5">
      <div className="flex items-baseline justify-between gap-4 text-sm">
        <span className="font-semibold text-foreground">
          ₹{formatRupees(COMMUNITY_SUPPORT_RECEIVED_INR)} raised
        </span>
        <span className="text-muted-foreground">
          ₹{formatRupees(COMMUNITY_SUPPORT_GOAL_INR)} goal
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Community support progress"
        aria-valuemin={0}
        aria-valuemax={COMMUNITY_SUPPORT_GOAL_INR}
        aria-valuenow={COMMUNITY_SUPPORT_RECEIVED_INR}
        aria-valuetext={`₹${formatRupees(COMMUNITY_SUPPORT_RECEIVED_INR)} raised of ₹${formatRupees(COMMUNITY_SUPPORT_GOAL_INR)}`}
        className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-cta"
          style={{ width: `${progressPercent}%` }}
        />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{progressPercent}% funded by the community so far.</p>

      {showContributions && (
        <section className="mt-6" aria-labelledby="contributions-title">
          <div className="flex items-baseline justify-between gap-4">
            <h3 id="contributions-title" className="font-heading text-base font-semibold text-foreground">
              Contributions so far
            </h3>
            <span className="text-xs text-muted-foreground">Thank you ❤️</span>
          </div>
          <ul className="mt-3 grid gap-x-8 gap-y-2 sm:grid-cols-2">
            {COMMUNITY_SUPPORT_CONTRIBUTIONS.map((contribution) => (
              <li
                key={contribution.id}
                className="flex items-center justify-between gap-4 border-b border-border/70 pb-2 text-sm"
              >
                <span className="font-medium text-foreground">{contribution.displayName}</span>
                <span className="tabular-nums text-muted-foreground">₹{formatRupees(contribution.amountInr)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
