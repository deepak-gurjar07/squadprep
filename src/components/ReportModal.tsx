import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from './ui/button';
import { X, Send, CheckCircle2, Pencil } from 'lucide-react';
import { Question } from '@/types/exam';
import { toast } from 'sonner';

const REASONS = [
  'Wrong Answer',
  'Typo / Spelling Error',
  'Missing or Broken Image',
  'Unclear or Wrong Explanation',
  'Math Formatting Issue',
  'Missing Options',
  'Duplicate Question',
  'Other',
];

interface ReportModalProps {
  question: Question;
  onClose: () => void;
}

export default function ReportModal({ question, onClose }: ReportModalProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [reason, setReason] = useState(REASONS[0]);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const identifier = question.questionCode || question.id;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, submitting]);

  const handleSubmitReport = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);

    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          kind: 'question-report',
          questionCode: question.questionCode || '',
          questionId: question.id,
          exam: question.exam,
          subject: question.subject,
          topic: question.topic,
          subtopic: question.subtopic || '',
          reason,
          details: description.trim(),
          currentAnswer: `Option ${String.fromCharCode(65 + question.correctAnswer)}`,
          questionText: question.question,
          website: formData.get('website'),
        }),
      });

      if (res.ok) {
        setSubmitted(true);
        toast.success('Report sent! Thank you for helping improve SquadPrep.');
      } else {
        toast.error('Could not send report. Please try again in a moment.');
      }
    } catch {
      toast.error('Network error. Make sure you are connected to the internet and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFixInEditor = () => {
    const cleanParams = new URLSearchParams(location.search);
    cleanParams.delete('fresh');
    const cleanSearch = cleanParams.toString();
    const returnTo = `${location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}`;
    onClose();
    navigate(`/contribute?edit=${encodeURIComponent(question.id)}`, {
      state: {
        returnTo,
        returnState: location.state,
        editQuestion: question,
      },
    });
  };

  return (
    <div
      className="fixed inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-[100] px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
    >
      <div className="bg-card border border-border rounded-lg p-6 max-w-md w-full shadow-lg">
        <div className="flex items-center justify-between mb-4">
          <h3 id="report-modal-title" className="font-semibold text-foreground flex items-center gap-2">
            Report Question{' '}
            <span className="text-muted-foreground font-mono text-xs">{identifier}</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submitted ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 p-4 rounded-lg bg-success/10 border border-success/30">
              <CheckCircle2 className="w-5 h-5 text-success shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-foreground">Report sent — thank you!</p>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  We received the full question details for <span className="font-mono text-foreground">{identifier}</span> and will review and fix it soon.
                </p>
              </div>
            </div>
            <Button type="button" onClick={onClose} className="w-full">
              Back to Question
            </Button>
          </div>
        ) : (
          <>
            <p className="text-xs text-muted-foreground mb-4">
              {question.exam} · {question.subject} · {question.topic}
            </p>

            <form onSubmit={handleSubmitReport} className="space-y-4">
              <div className="absolute -left-[10000px] h-px w-px overflow-hidden" aria-hidden="true">
                <label htmlFor="report-website">Website</label>
                <input
                  id="report-website"
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                />
              </div>

              <div>
                <label htmlFor="report-reason" className="block text-xs font-medium text-muted-foreground mb-1.5">
                  What&rsquo;s wrong with this question?
                </label>
                <select
                  id="report-reason"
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
                <label htmlFor="report-details" className="block text-xs font-medium text-muted-foreground mb-1.5">
                  Details (optional)
                </label>
                <textarea
                  id="report-details"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={1500}
                  placeholder="Tell us the correct answer, typo, or what looks wrong..."
                  className="w-full h-24 bg-background border border-border rounded-md px-3 py-2 text-sm focus:ring-1 focus:ring-primary outline-none resize-none"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <Button type="button" variant="outline" onClick={onClose} disabled={submitting} className="flex-1">
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting} className="flex-1 gap-1.5">
                  {submitting ? (
                    <>
                      <span className="w-4 h-4 border-2 border-current/30 border-t-current rounded-full animate-spin" />
                      Sending...
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      Send Report
                    </>
                  )}
                </Button>
              </div>
            </form>

            <div className="mt-4 pt-3 border-t border-border/70 flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>Want to suggest the full corrected version?</span>
              <button
                type="button"
                onClick={handleFixInEditor}
                className="inline-flex items-center gap-1 font-medium text-primary hover:underline shrink-0"
              >
                <Pencil className="w-3 h-3" />
                Edit Question
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
