import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronDown,
  Clock,
  ExternalLink,
  RotateCcw,
  Settings2,
  ShieldAlert,
} from 'lucide-react';
import type { ByokErrorDetails } from '@/lib/ai/byokClient';

interface AiErrorBannerProps {
  error: ByokErrorDetails;
  /** Shows a Retry button when provided (e.g. inside the Ask AI chat box). */
  onRetry?: () => void;
  /** Shows a "Change AI Key" link to Profile → AI Key; optional callback runs on click (e.g. close sidebar). */
  showSettingsLink?: boolean;
  onOpenSettings?: () => void;
  /** Slightly tighter spacing when embedded inside Profile settings cards. */
  compact?: boolean;
}

export default function AiErrorBanner({
  error,
  onRetry,
  showSettingsLink = false,
  onOpenSettings,
  compact = false,
}: AiErrorBannerProps) {
  const [showTechDetails, setShowTechDetails] = useState(false);

  const isSoftWarning =
    error.code === 'rate_limit' || error.code === 'proxy_blocked' || error.code === 'region_blocked';

  const containerClasses = isSoftWarning
    ? 'border-amber-500/35 bg-amber-500/10 text-foreground'
    : 'border-destructive/35 bg-destructive/10 text-foreground';

  const accentClasses = isSoftWarning
    ? 'text-amber-700 dark:text-amber-400'
    : 'text-destructive';

  const Icon =
    error.code === 'rate_limit'
      ? Clock
      : error.code === 'proxy_blocked'
        ? ShieldAlert
        : AlertTriangle;

  return (
    <div
      role="alert"
      className={`rounded-xl border ${containerClasses} ${compact ? 'p-3 space-y-2.5' : 'p-3.5 space-y-3'} text-xs`}
    >
      {/* Heading & plain-language summary */}
      <div className="flex items-start gap-2.5">
        <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${accentClasses}`} />
        <div className="min-w-0 space-y-1">
          <p className={`font-semibold leading-snug ${accentClasses}`}>{error.title}</p>
          <p className="text-foreground/85 leading-relaxed">{error.summary}</p>
        </div>
      </div>

      {/* Step-by-step plain-English tips */}
      {error.tips.length > 0 && (
        <div className="rounded-lg bg-background/75 border border-border/60 px-2.5 py-2 space-y-1.5">
          <p className="text-[11px] font-semibold text-foreground">What you can do:</p>
          <ol className="space-y-1.5 text-[11px] text-muted-foreground">
            {error.tips.map((tip, idx) => (
              <li key={idx} className="flex items-start gap-2 leading-relaxed">
                <span className="w-4 h-4 rounded-full bg-muted text-foreground/80 text-[10px] font-semibold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  {idx + 1}
                </span>
                <span>{tip}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Helpful external links */}
      {error.links.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-0.5">
          {error.links.map((link) => (
            <a
              key={link.href + link.label}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
            >
              <span>{link.label}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          ))}
        </div>
      )}

      {/* Action buttons + optional technical details drawer */}
      {(onRetry || showSettingsLink || error.rawDetail) && (
        <div className="pt-1 border-t border-border/50 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 rounded-md bg-background border border-border px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-muted transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  Retry
                </button>
              )}
              {showSettingsLink && (
                <Link
                  to="/profile?tab=ai"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary/10 border border-primary/25 px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary/15 transition-colors"
                >
                  <Settings2 className="w-3 h-3" />
                  Open AI Key Settings
                </Link>
              )}
            </div>

            {error.rawDetail && (
              <button
                type="button"
                onClick={() => setShowTechDetails((v) => !v)}
                className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground hover:text-foreground transition-colors"
              >
                <span>Technical details</span>
                <ChevronDown
                  className={`w-3 h-3 transition-transform ${showTechDetails ? 'rotate-180' : ''}`}
                />
              </button>
            )}
          </div>

          {showTechDetails && error.rawDetail && (
            <p className="rounded-md bg-background/80 border border-border/60 px-2 py-1.5 font-mono text-[10px] text-muted-foreground break-words leading-relaxed">
              {error.rawDetail}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
