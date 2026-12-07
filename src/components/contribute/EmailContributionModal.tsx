import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  GitPullRequest,
  Loader2,
  Mail,
  Send,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from 'sonner';

const MAX_EMAIL_PACK_BYTES = Math.floor(3.5 * 1024 * 1024); // 3.5 MB safe limit for /api/contact

export interface EmailContributionPayload {
  submissionType: 'Single Question / Fix' | 'Full Paper Pack';
  title: string;
  exam: string;
  questionCount: number;
  embeddedImageCount: number;
  filename: string;
  packJson: string;
  defaultNote?: string;
}

interface EmailContributionModalProps {
  payload: EmailContributionPayload | null;
  onClose: () => void;
  onDownloadFallback?: () => void;
  onSwitchToPr?: () => void;
}

export default function EmailContributionModal({
  payload,
  onClose,
  onDownloadFallback,
  onSwitchToPr,
}: EmailContributionModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [website, setWebsite] = useState(''); // Honeypot
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (payload) {
      setNote(payload.defaultNote?.trim() || '');
      setSent(false);
      setErrorMsg(null);
    }
  }, [payload]);

  const byteSize = payload ? new TextEncoder().encode(payload.packJson).length : 0;
  const sizeKb = Math.max(1, Math.round(byteSize / 1024));
  const isTooLarge = byteSize > MAX_EMAIL_PACK_BYTES;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payload || isTooLarge || submitting) return;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'question-contribution',
          submissionType: payload.submissionType,
          title: payload.title,
          filename: payload.filename,
          packJson: payload.packJson,
          name: name.trim(),
          email: email.trim(),
          note: note.trim(),
          website,
        }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) {
        throw new Error(
          data?.error || 'Could not send right now. You can download the .json file instead.',
        );
      }
      setSent(true);
      toast.success('Contribution emailed to the SquadPrep team for review!');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not send right now. You can download the .json file instead.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={Boolean(payload)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {sent ? (
              <CheckCircle2 className="w-5 h-5 text-success shrink-0" />
            ) : (
              <Mail className="w-5 h-5 text-primary shrink-0" />
            )}
            {sent ? 'Sent for Review!' : 'Send Directly by Email (No GitHub Needed)'}
          </DialogTitle>
          <DialogDescription>
            {sent
              ? 'Your proposed questions and attached diagrams have been delivered to the maintainer.'
              : 'No GitHub account required — we email your verified .json file straight to the SquadPrep maintainer to review and publish.'}
          </DialogDescription>
        </DialogHeader>

        {payload && (
          <>
            {/* Submission Summary */}
            <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground truncate">{payload.title}</span>
                <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                  {sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(2)} MB` : `${sizeKb} KB`}
                </span>
              </div>
              <p className="text-muted-foreground">
                {payload.exam} · {payload.questionCount} question
                {payload.questionCount === 1 ? '' : 's'}
                {payload.embeddedImageCount > 0
                  ? ` · ${payload.embeddedImageCount} attached diagram${payload.embeddedImageCount === 1 ? '' : 's'}`
                  : ''}
              </p>
              <p className="font-mono text-[11px] text-muted-foreground truncate">
                Attachment: {payload.filename}
              </p>
            </div>

            {sent ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-success/30 bg-success/5 p-4 text-xs text-foreground space-y-1.5 leading-relaxed">
                  <p className="font-semibold">Thank you for helping fellow aspirants!</p>
                  <p className="text-muted-foreground">
                    The maintainer received <span className="font-mono text-foreground">{payload.filename}</span> as an email attachment and will verify and add it to SquadPrep shortly.
                    {email.trim()
                      ? ` If there are any questions, they can reply directly to ${email.trim()}.`
                      : ''}
                  </p>
                </div>

                <DialogFooter className="gap-2 sm:gap-2">
                  {onDownloadFallback && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={onDownloadFallback}
                      className="gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Save Backup Copy (.json)
                    </Button>
                  )}
                  <Button type="button" size="sm" onClick={onClose}>
                    Done
                  </Button>
                </DialogFooter>
              </div>
            ) : isTooLarge ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3.5 text-xs space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-semibold text-foreground">
                        Pack is over the 3.5 MB direct-email limit ({(sizeKb / 1024).toFixed(2)} MB)
                      </p>
                      <p className="text-muted-foreground leading-relaxed">
                        Packs with many diagrams are too large to send through the web form. You can upload it directly via GitHub PR, or download the <span className="font-mono">.json</span> file and email it from your mail app to{' '}
                        <a
                          href="mailto:squadprep.in@gmail.com"
                          className="font-medium text-primary hover:underline"
                        >
                          squadprep.in@gmail.com
                        </a>
                        .
                      </p>
                    </div>
                  </div>
                </div>

                <DialogFooter className="gap-2 sm:gap-2">
                  {onDownloadFallback && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        onDownloadFallback();
                        onClose();
                      }}
                      className="gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Pack (.json)
                    </Button>
                  )}
                  {onSwitchToPr && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        onClose();
                        onSwitchToPr();
                      }}
                      className="gap-1.5 bg-cta text-cta-foreground hover:bg-cta/90"
                    >
                      <GitPullRequest className="w-3.5 h-3.5" />
                      Upload as GitHub PR
                    </Button>
                  )}
                </DialogFooter>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3.5">
                {/* Honeypot anti-spam field */}
                <div className="hidden" aria-hidden="true">
                  <label htmlFor="contrib-website">Website</label>
                  <input
                    id="contrib-website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="contrib-name"
                      className="block text-xs font-medium text-muted-foreground mb-1"
                    >
                      Your Name (Optional)
                    </label>
                    <input
                      id="contrib-name"
                      type="text"
                      maxLength={100}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Aarav / Aspirant"
                      className="w-full px-3 py-1.5 text-sm border border-border rounded-md bg-background"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="contrib-email"
                      className="block text-xs font-medium text-muted-foreground mb-1"
                    >
                      Your Email (Optional — for updates)
                    </label>
                    <input
                      id="contrib-email"
                      type="email"
                      maxLength={254}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3 py-1.5 text-sm border border-border rounded-md bg-background"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="contrib-note"
                    className="block text-xs font-medium text-muted-foreground mb-1"
                  >
                    Note for Maintainer (Optional)
                  </label>
                  <textarea
                    id="contrib-note"
                    rows={3}
                    maxLength={2000}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Paper source, official answer key reference, or what mistake you fixed..."
                    className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background resize-y"
                  />
                </div>

                {errorMsg && (
                  <div className="rounded-lg border border-destructive/35 bg-destructive/5 p-3 text-xs text-destructive space-y-2">
                    <p>{errorMsg}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {onDownloadFallback && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={onDownloadFallback}
                          className="h-7 text-xs gap-1"
                        >
                          <Download className="w-3 h-3" />
                          Download .json Instead
                        </Button>
                      )}
                      <a
                        href="mailto:squadprep.in@gmail.com?subject=SquadPrep%20Question%20Contribution"
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Email squadprep.in@gmail.com directly
                      </a>
                    </div>
                  </div>
                )}

                <DialogFooter className="gap-2 sm:gap-2 pt-1">
                  <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={submitting}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={submitting}
                    className="gap-1.5 bg-cta text-cta-foreground hover:bg-cta/90"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Sending...
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        Send Proposal to Maintainer
                      </>
                    )}
                  </Button>
                </DialogFooter>
              </form>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
