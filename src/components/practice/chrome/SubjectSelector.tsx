import type { Subject } from '@/types/exam';
import { GAT_SUBJECT_LABEL } from '@/lib/nda-utils';

type SubjectSelectorProps = {
  availableSubjects: string[];
  subject: Subject | '';
  onChange: (next: Subject) => void;
  loading: boolean;
  // Optional per-subject paper counts. Only year-wise PYQs pass this — other
  // sections render plain chips because "papers per subject" doesn't apply.
  subjectCounts?: Record<string, number>;
};

export default function SubjectSelector({
  availableSubjects,
  subject,
  onChange,
  loading,
  subjectCounts,
}: SubjectSelectorProps) {
  return (
    <>
      <div className="flex flex-wrap gap-2.5">
        {availableSubjects.map(s => {
          const isActive = subject === s;
          const count = subjectCounts?.[s];
          return (
            <button
              type="button"
              key={s}
              onClick={() => onChange(s as Subject)}
              aria-pressed={isActive}
              className={`group inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                isActive
                  ? 'border-primary bg-primary text-primary-foreground shadow-sm ring-2 ring-primary/25'
                  : 'border-border bg-muted/40 text-foreground hover:bg-muted hover:border-primary/40'
              }`}
            >
              <span>{s === 'GAT' ? GAT_SUBJECT_LABEL : s}</span>
              {typeof count === 'number' && (
                <span
                  className={`text-xs font-semibold tabular-nums rounded-full px-2 py-0.5 leading-none ${
                    isActive ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-background text-muted-foreground group-hover:text-foreground'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {loading && <p className="text-xs text-muted-foreground mt-2 animate-pulse">Loading subjects...</p>}
    </>
  );
}
