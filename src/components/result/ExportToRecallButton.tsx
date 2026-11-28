import { useState } from 'react';
import { Brain, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import type { QuizResult } from '@/types/exam';
import { buildRecallExport, type BuildRecallOptions } from '@/lib/recall-export';

interface ExportToRecallButtonProps {
  result: QuizResult;
  options?: BuildRecallOptions;
}

export default function ExportToRecallButton({ result, options }: ExportToRecallButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleExport = async () => {
    const { json, count } = buildRecallExport(result, options);

    if (!count) {
      toast.info('No mistakes to copy — clean attempt.');
      return;
    }

    // Prefer clipboard — straight JSON of the missed questions.
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      toast.success(`${count} question${count === 1 ? '' : 's'} copied as JSON`);
      setTimeout(() => setCopied(false), 2000);
      return;
    } catch {
      // Clipboard blocked — fall back to a downloadable .json.
    }

    try {
      const blob = new Blob([json], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'mistakes.json';
      a.click();
      URL.revokeObjectURL(a.href);
      toast.success(`${count} questions saved to mistakes.json`);
    } catch {
      toast.error('Could not export the questions. Try again.');
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={handleExport}
      className="gap-2"
      aria-label="Copy wrong and unattempted questions as JSON"
    >
      {copied ? <Check className="w-4 h-4" /> : <Brain className="w-4 h-4" />}
      {copied ? 'Copied' : 'Copy mistakes'}
    </Button>
  );
}
