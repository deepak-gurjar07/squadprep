import type { GatPart } from '@/types/exam';
import { GAT_PARTS } from '@/lib/nda-utils';

type GatPartSelectorProps = {
  part: GatPart | '';
  onChange: (next: GatPart | '') => void;
};

export default function GatPartSelector({ part, onChange }: GatPartSelectorProps) {
  return (
    <div className="mb-8">
      <label className="block text-sm font-medium text-foreground mb-3">Select Part</label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onChange('')}
          aria-pressed={!part}
          className={`px-4 py-2 text-sm font-medium rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
            !part ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border text-muted-foreground hover:text-foreground hover:border-muted-foreground'
          }`}
        >
          Both Parts
        </button>
        {GAT_PARTS.map(p => (
          <button
            type="button"
            key={p.value}
            onClick={() => onChange(p.value)}
            aria-pressed={part === p.value}
            className={`px-4 py-2 text-sm font-medium rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
              part === p.value ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border text-muted-foreground hover:text-foreground hover:border-muted-foreground'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}
