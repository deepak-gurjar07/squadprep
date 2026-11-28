import { Send, Newspaper, ArrowUpRight, CheckCircle2 } from 'lucide-react';
import SEO from '@/components/SEO';
import { Button } from '@/components/ui/button';

export default function CurrentAffairsPage() {
  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-12 flex items-center justify-center">
      <SEO
        title="Current Affairs PDFs — SquadPrep Telegram Channel"
        description="Daily Defence Current Affairs capsules, monthly digests, and quizzes are published directly in our official Telegram group @squadprep."
      />
      <div className="container mx-auto px-4 max-w-2xl">
        <div className="border border-sky-500/30 rounded-2xl p-8 sm:p-10 bg-gradient-to-br from-sky-500/10 via-card to-card shadow-md text-center">
          <div className="w-16 h-16 rounded-2xl bg-sky-500/15 text-sky-600 flex items-center justify-center mx-auto mb-6">
            <Send className="w-8 h-8" />
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/10 text-sky-600 text-xs font-bold uppercase tracking-wider mb-4">
            <Newspaper className="w-3.5 h-3.5" /> Published Exclusively on Telegram
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold text-foreground mb-3">
            Current Affairs PDFs are on Telegram
          </h1>

          <p className="text-muted-foreground text-sm sm:text-base leading-relaxed mb-6 max-w-lg mx-auto">
            All daily current affairs capsules, monthly defence digests, and interactive quizzes are now delivered directly through our official Telegram group.
          </p>

          <div className="bg-background/80 border border-border/60 rounded-xl p-4 mb-8 text-left max-w-md mx-auto space-y-2.5">
            <div className="flex items-center gap-2.5 text-xs text-foreground font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>Fresh daily defence &amp; national current affairs capsules</span>
            </div>
            <div className="flex items-center gap-2.5 text-xs text-foreground font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>Monthly high-yield PDF digests for CDS, NDA &amp; AFCAT</span>
            </div>
            <div className="flex items-center gap-2.5 text-xs text-foreground font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>Instant push notifications &amp; active student discussion</span>
            </div>
          </div>

          <Button
            asChild
            size="lg"
            className="bg-sky-600 hover:bg-sky-700 text-white font-semibold gap-2 text-base px-8 shadow-sm"
          >
            <a href="https://t.me/squadprep" target="_blank" rel="noopener noreferrer">
              <Send className="w-5 h-5" />
              <span>Join @squadprep on Telegram</span>
              <ArrowUpRight className="w-5 h-5" />
            </a>
          </Button>
        </div>
      </div>
    </div>
  );
}
