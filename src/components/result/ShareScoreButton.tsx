import { useState } from 'react';
import { Share2, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

const SITE_ORIGIN =
  typeof window !== 'undefined' && window.location.origin
    ? window.location.origin
    : 'https://squadprep.vercel.app';

interface ShareScoreButtonProps {
  exam: string;
  subject: string;
  score: number | string;
  total: number | string;
  accuracy: number | string;
  mode?: 'mock' | 'pyq';
}

function buildShareUrl({ exam, subject, score, total, accuracy, mode }: ShareScoreButtonProps): string {
  const params = new URLSearchParams();
  params.set('exam', String(exam).toUpperCase());
  if (subject) params.set('subject', String(subject));
  params.set('score', String(score));
  params.set('total', String(total));
  params.set('accuracy', String(accuracy));
  if (mode) params.set('mode', mode);
  return `${SITE_ORIGIN}/share/result?${params.toString()}`;
}

export default function ShareScoreButton(props: ShareScoreButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    const url = buildShareUrl(props);
    const shareText =
      `I scored ${props.score}/${props.total}` +
      (props.accuracy !== undefined ? ` (${props.accuracy}% accuracy)` : '') +
      ` on ${props.exam} ${props.subject || ''} on SquadPrep.`;

    // Prefer the native share sheet on mobile — gives users WhatsApp / Telegram / etc. directly.
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: 'My SquadPrep score', text: shareText, url });
        return;
      } catch {
        // User cancelled or share failed — fall through to copy-link.
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success('Share link copied to clipboard');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy link. Long-press the URL to copy manually.');
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={handleShare}
      className="gap-2"
      aria-label="Share my score"
    >
      {copied ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
      {copied ? 'Copied' : 'Share score'}
    </Button>
  );
}
