type TopicFilterProps = {
  availableTopics: string[];
  selectedTopics: string[];
  topicSearch: string;
  setTopicSearch: (next: string) => void;
  isMultiSelect: boolean;
  setIsMultiSelect: (next: boolean) => void;
  topicsLoading: boolean;
  onToggleTopic: (value: string) => void;
  onClearAll: () => void;
};

export default function TopicFilter({
  availableTopics,
  selectedTopics,
  topicSearch,
  setTopicSearch,
  isMultiSelect,
  setIsMultiSelect,
  topicsLoading,
  onToggleTopic,
  onClearAll,
}: TopicFilterProps) {
  const filteredTopics = availableTopics.filter(t =>
    t.toLowerCase().includes(topicSearch.toLowerCase()),
  );

  return (
    <div className="mb-6">
      <div className="flex items-center justify-between mb-3">
        <label className="block text-sm font-medium text-foreground">Select Topic(s) (Optional)</label>
        <button
          type="button"
          onClick={() => setIsMultiSelect(!isMultiSelect)}
          aria-pressed={isMultiSelect}
          className={`text-xs px-2 py-1 rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${isMultiSelect ? 'bg-primary text-primary-foreground border-primary' : 'bg-muted text-foreground/75 border-border hover:bg-muted/80 hover:text-foreground'}`}
        >
          {isMultiSelect ? 'Multi-Select: ON' : 'Multi-Select: OFF'}
        </button>
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        <div className="relative w-full sm:w-auto">
          <input
            type="text"
            aria-label="Search topics"
            placeholder="Search..."
            value={topicSearch}
            onChange={e => setTopicSearch(e.target.value)}
            className="w-full sm:w-auto sm:min-w-[140px] px-3 py-1.5 rounded-md border border-border bg-background text-foreground shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          />
        </div>
        <button
          type="button"
          onClick={onClearAll}
          aria-pressed={selectedTopics.length === 0}
          className={`px-3 py-1.5 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
            selectedTopics.length === 0 ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border text-foreground/80 hover:text-foreground hover:border-primary/50'
          }`}
        >
          All Topics
        </button>
        {filteredTopics.map(t => (
          <button
            type="button"
            key={t}
            onClick={() => onToggleTopic(t)}
            aria-pressed={selectedTopics.includes(t)}
            className={`px-3 py-1.5 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
              selectedTopics.includes(t) ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border text-foreground/80 hover:text-foreground hover:border-primary/50'
            }`}
          >
            {t}
          </button>
        ))}
        {topicsLoading && availableTopics.length === 0 && (
          <div className="flex items-center gap-2 px-3 py-1.5 text-xs text-muted-foreground animate-pulse">
            <div className="w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            Loading topics...
          </div>
        )}
      </div>
    </div>
  );
}
