import { useEffect, useState } from 'react';

type CountSelectorProps = {
  count: number;
  setCount: (next: number) => void;
  useAll: boolean;
  setUseAll: (next: boolean) => void;
  poolCount: number | null;
};

const PRESETS = [10, 20, 50, 100];

// Custom-count input lives next to the presets so the user can type any
// number up to poolCount. The presets stay because they're faster for the
// common cases (10/20/50/100); custom is the escape hatch for "I want 35".
export default function CountSelector({
  count,
  setCount,
  useAll,
  setUseAll,
  poolCount,
}: CountSelectorProps) {
  const isCustom = !useAll && !PRESETS.includes(count);
  // Local draft so typing doesn't trigger a quiz-config recompute on every
  // keystroke; we only commit on blur / Enter / when leaving the field.
  const [draft, setDraft] = useState<string>(isCustom ? String(count) : '');

  // Keep the draft in sync if a preset is clicked (clears the field) or if
  // the persisted count changes from elsewhere (e.g. cross-tab).
  useEffect(() => {
    if (isCustom) setDraft(String(count));
    else setDraft('');
  }, [count, isCustom]);

  const max = poolCount ?? Number.POSITIVE_INFINITY;

  const commitDraft = () => {
    const parsed = Number.parseInt(draft, 10);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      // Empty / invalid: revert visually; keep prior count.
      setDraft(isCustom ? String(count) : '');
      return;
    }
    const clamped = Math.max(1, Math.min(parsed, max));
    setDraft(String(clamped));
    setCount(clamped);
    setUseAll(false);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {PRESETS.map(n => (
        <button
          type="button"
          key={n}
          onClick={() => { setCount(n); setUseAll(false); }}
          disabled={poolCount !== null && n > poolCount}
          aria-pressed={!useAll && count === n}
          className={`px-3 py-1.5 rounded-md border transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
            !useAll && count === n ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border text-foreground/80 hover:text-foreground hover:border-primary/50'
          }`}
        >
          {n} Qs
        </button>
      ))}

      <div
        className={`flex items-center gap-1.5 px-2 py-1 rounded-md border transition-colors ${
          isCustom ? 'bg-primary/5 border-primary text-foreground' : 'bg-background border-border text-muted-foreground hover:text-foreground hover:border-muted-foreground'
        }`}
      >
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={poolCount ?? undefined}
          value={draft}
          placeholder="Custom"
          onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ''))}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitDraft();
              (e.currentTarget as HTMLInputElement).blur();
            }
          }}
          className="w-16 rounded-sm bg-transparent text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          aria-label="Custom question count"
        />
        <span className="text-xs">Qs</span>
      </div>

      <button
        type="button"
        onClick={() => setUseAll(true)}
        disabled={poolCount === null || poolCount === 0}
        aria-pressed={useAll}
        className={`px-3 py-1.5 rounded-md border transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
          useAll ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border text-foreground/80 hover:text-foreground hover:border-primary/50'
        }`}
      >
        All{poolCount ? ` (${poolCount})` : ''}
      </button>
    </div>
  );
}
