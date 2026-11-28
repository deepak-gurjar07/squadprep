type SubtopicFilterProps = {
  availableSubtopics: string[];
  selectedSubtopics: string[];
  isMultiSelect: boolean;
  setIsMultiSelect: (next: boolean) => void;
  onToggleSubtopic: (value: string) => void;
  onClearAll: () => void;
};

export default function SubtopicFilter({
  availableSubtopics,
  selectedSubtopics,
  isMultiSelect,
  setIsMultiSelect,
  onToggleSubtopic,
  onClearAll,
}: SubtopicFilterProps) {
  return (
    <div className="mb-6 pl-2 sm:pl-4 border-l-0 sm:border-l-2 sm:border-primary/30">
      <div className="flex items-center justify-between mb-3">
        <label className="block text-sm font-medium text-foreground">Select Subtopic(s) (Optional)</label>
        <button
          type="button"
          onClick={() => setIsMultiSelect(!isMultiSelect)}
          aria-pressed={isMultiSelect}
          className={`text-xs px-2 py-1 rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${isMultiSelect ? 'bg-primary text-primary-foreground border-primary' : 'bg-muted text-foreground/75 border-border hover:bg-muted/80 hover:text-foreground'}`}
        >
          {isMultiSelect ? 'Multi-Select: ON' : 'Multi-Select: OFF'}
        </button>
      </div>
      <div className="flex flex-wrap gap-2 text-sm mb-3">
        <button
          type="button"
          onClick={onClearAll}
          aria-pressed={selectedSubtopics.length === 0}
          className={`px-3 py-1.5 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
            selectedSubtopics.length === 0 ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border text-foreground/80 hover:text-foreground hover:border-primary/50'
          }`}
        >
          All Subtopics
        </button>
        {availableSubtopics.map(st => (
          <button
            type="button"
            key={st}
            onClick={() => onToggleSubtopic(st)}
            aria-pressed={selectedSubtopics.includes(st)}
            className={`px-3 py-1.5 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
              selectedSubtopics.includes(st) ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border text-foreground/80 hover:text-foreground hover:border-primary/50'
            }`}
          >
            {st}
          </button>
        ))}
      </div>
    </div>
  );
}
