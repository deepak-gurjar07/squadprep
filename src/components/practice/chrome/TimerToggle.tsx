type TimerToggleProps = {
  value: boolean;
  onChange: (next: boolean) => void;
};

export default function TimerToggle({
  value,
  onChange,
}: TimerToggleProps) {
  return (
    <>
      <button
        type="button"
        onClick={() => onChange(true)}
        aria-pressed={value}
        className={`flex-1 px-4 py-3 rounded-md border transition-all text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
          value ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'bg-background border-border text-muted-foreground hover:text-foreground'
        }`}
      >
        <div className="flex items-center justify-between mb-1">
          <span className={`font-bold ${value ? 'text-primary' : 'text-foreground'}`}>Test</span>
          {value && <div className="w-2 h-2 rounded-full bg-primary animate-pulse motion-reduce:animate-none" aria-hidden="true" />}
        </div>
        <p className="text-xs leading-snug text-muted-foreground">Timed exam with final submission and results.</p>
      </button>
      <button
        type="button"
        onClick={() => onChange(false)}
        aria-pressed={!value}
        className={`flex-1 px-4 py-3 rounded-md border transition-all text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
          !value ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'bg-background border-border text-muted-foreground hover:text-foreground'
        }`}
      >
        <div className="flex items-center justify-between mb-1">
          <span className={`font-bold ${!value ? 'text-primary' : 'text-foreground'}`}>Learn</span>
        </div>
        <p className="text-xs leading-snug text-muted-foreground">Check each answer and study its explanation immediately.</p>
      </button>
    </>
  );
}
