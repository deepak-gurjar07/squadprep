import { useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import type { QuizResult } from '@/types/exam';
import { buildRecallExport, type BuildRecallOptions } from '@/lib/recall-export';
import MistakesToRecallDialog from '@/components/recall/MistakesToRecallDialog';

interface ExportToRecallButtonProps {
  result: QuizResult;
  options?: BuildRecallOptions;
}

export default function ExportToRecallButton({ result, options }: ExportToRecallButtonProps) {
  const [open, setOpen] = useState(false);

  const summary = useMemo(() => buildRecallExport(result, options), [result, options]);

  const handleClick = () => {
    if (summary.wrongCount + summary.skippedCount === 0) {
      toast.info('No wrong or skipped questions — clean attempt!');
      return;
    }
    setOpen(true);
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleClick}
        className="gap-1.5"
        aria-label="Turn wrong and skipped questions into Recall flashcards"
      >
        <Sparkles className="w-4 h-4 text-primary" />
        <span>
          Turn into Recall Cards
          {summary.count > 0 ? ` (${summary.count})` : ''}
        </span>
      </Button>

      <MistakesToRecallDialog open={open} onOpenChange={setOpen} result={result} />
    </>
  );
}
