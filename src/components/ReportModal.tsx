import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from './ui/button';
import { X, Copy, Check, Pencil } from 'lucide-react';
import { Question } from '@/types/exam';
import { toast } from 'sonner';

const REASONS = [
  'Wrong Answer',
  'Typo / Spelling Error',
  'Incorrect Explanation',
  'Formatting Issue (Maths/LaTeX)',
  'Missing Options',
  'Duplicate Question',
  'Other',
];

interface ReportModalProps {
  question: Question;
  onClose: () => void;
}

export default function ReportModal({ question, onClose }: ReportModalProps) {
  const navigate = useNavigate();
  const [reason, setReason] = useState(REASONS[0]);
  const [description, setDescription] = useState('');
  const [copied, setCopied] = useState(false);

  const identifier = question.questionCode || question.id;

  const buildMarkdownReport = () => {
    return [
      `### Question Issue Report`,
      `- **Question ID / Code:** \`${identifier}\``,
      `- **Exam / Subject:** ${question.exam} · ${question.subject}`,
      `- **Topic:** ${question.topic}${question.subtopic ? ` / ${question.subtopic}` : ''}`,
      `- **Reason:** ${reason}`,
      `- **Current Answer:** Option ${String.fromCharCode(65 + question.correctAnswer)}`,
      ``,
      `#### Details`,
      description.trim() || '_No additional notes provided._',
      ``,
      `#### Question Stem`,
      `> ${question.question.replace(/\n/g, '\n> ')}`,
    ].join('\n');
  };

  const handleCopyReport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await navigator.clipboard.writeText(buildMarkdownReport());
      setCopied(true);
      toast.success('Markdown issue report copied! Paste it into a GitHub Issue.');
      setTimeout(() => {
        setCopied(false);
        onClose();
      }, 1500);
    } catch {
      toast.error('Could not access clipboard.');
    }
  };

  const handleFixInEditor = () => {
    onClose();
    navigate(`/contribute?edit=${encodeURIComponent(question.id)}`);
  };

  return (
    <div className="fixed inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-[100] px-4">
      <div className="bg-card border border-border rounded-lg p-6 max-w-md w-full shadow-lg">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-foreground flex items-center gap-2">
            Fix or Report:{' '}
            <span className="text-muted-foreground font-mono text-xs">{identifier}</span>
          </h3>
          <button onClick={onClose} className="p-1 text-muted-foreground hover:text-foreground">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-lg border border-primary/25 bg-primary/5 p-3.5 mb-4">
          <p className="text-xs font-semibold text-foreground mb-1">
            Fastest way: Fix it directly in the Question Editor
          </p>
          <p className="text-xs text-muted-foreground mb-3">
            Fork this question locally in Dexie, correct the answer or explanation, and export a PR-ready JSON patch for GitHub.
          </p>
          <Button type="button" size="sm" onClick={handleFixInEditor} className="w-full gap-1.5">
            <Pencil className="w-3.5 h-3.5" />
            Edit &amp; Export PR Fix
          </Button>
        </div>

        <form onSubmit={handleCopyReport} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-muted-foreground mb-1.5">
              Or copy a GitHub Issue report
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm focus:ring-1 focus:ring-primary outline-none"
              required
            >
              {REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain what needs fixing..."
              className="w-full h-24 bg-background border border-border rounded-md px-3 py-2 text-sm focus:ring-1 focus:ring-primary outline-none resize-none"
            />
          </div>

          <div className="flex gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose} className="flex-1">
              Cancel
            </Button>
            <Button type="submit" variant="secondary" className="flex-1 gap-1.5">
              {copied ? <Check className="w-4 h-4 text-success" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copied!' : 'Copy Issue Report'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
