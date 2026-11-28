import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';

/**
 * Shows a site-wide notice when I've flagged the site as degraded or down.
 *
 * Driven by /api/status, which reads an environment variable at request time —
 * so I can raise or clear this from the Vercel dashboard without a redeploy.
 * That matters during an incident, when waiting on a build is the last thing
 * you want to depend on.
 *
 * Fails silent: if the status check itself errors, no banner renders. A broken
 * status endpoint must not put a scary message in front of every visitor.
 */

type SiteStatus = 'ok' | 'degraded' | 'down';

interface StatusResponse {
  status: SiteStatus;
  message: string | null;
}

// Don't let a hanging request keep the fetch alive indefinitely.
const FETCH_TIMEOUT_MS = 5000;

const DEFAULT_MESSAGE =
  'The service is currently under heavy load, so some features may be temporarily unavailable. Please try again shortly. Thank you for your patience.';

async function fetchStatus(signal: AbortSignal): Promise<StatusResponse | null> {
  try {
    const res = await fetch('/api/status', { signal });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<StatusResponse>;
    if (data.status !== 'degraded' && data.status !== 'down') return null;
    return {
      status: data.status,
      message: typeof data.message === 'string' && data.message ? data.message : null,
    };
  } catch {
    return null; // offline, aborted, or malformed — show nothing
  }
}

export default function StatusBanner() {
  const [state, setState] = useState<StatusResponse | null>(null);

  useEffect(() => {
    // Tracked so an in-flight request from a previous tick can't resolve after
    // unmount (or after a newer tick) and set state on a dead component.
    let cancelled = false;
    let controller: AbortController | null = null;

    const check = async () => {
      controller?.abort();
      controller = new AbortController();
      const timer = setTimeout(() => controller?.abort(), FETCH_TIMEOUT_MS);
      const result = await fetchStatus(controller.signal);
      clearTimeout(timer);
      if (!cancelled) setState(result);
    };

    // One check per app mount is enough. Incident-wide maintenance is handled
    // by the separate zero-database build, so continuous polling only creates
    // avoidable Vercel traffic.
    check();

    return () => {
      cancelled = true;
      controller?.abort();
    };
  }, []);

  if (!state) return null;

  return (
    <div
      role="status"
      className="sticky top-14 z-40 bg-amber-500/15 border-b border-amber-500/30 backdrop-blur-md"
    >
      <div className="max-w-6xl mx-auto px-4 py-2 flex items-center justify-center gap-2 text-sm text-foreground">
        <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
        <span>{state.message ?? DEFAULT_MESSAGE}</span>
      </div>
    </div>
  );
}
