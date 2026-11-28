import { Send, Newspaper, ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function HomeCurrentAffairs() {
  return (
    <section className="py-12 border-t border-border/50 bg-muted/20">
      <div className="container mx-auto px-4 max-w-4xl">
        <div className="rounded-2xl border border-sky-500/30 bg-gradient-to-br from-sky-500/10 via-card to-card p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-sky-500/15 text-sky-600 flex items-center justify-center shrink-0">
              <Send className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-sky-600 px-2 py-0.5 rounded bg-sky-500/10">
                  <Newspaper className="w-3 h-3" /> Official Telegram
                </span>
              </div>
              <h2 className="text-xl font-bold text-foreground mb-1">
                Daily &amp; Monthly Current Affairs on Telegram
              </h2>
              <p className="text-sm text-muted-foreground leading-relaxed max-w-xl">
                Fresh daily current affairs capsules, monthly defence digests, and quiz discussions are published directly in our official Telegram community.
              </p>
            </div>
          </div>

          <Button
            asChild
            size="lg"
            className="bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm gap-2 shrink-0 shadow-sm"
          >
            <a href="https://t.me/squadprep" target="_blank" rel="noopener noreferrer">
              <Send className="w-4 h-4" />
              <span>Join @squadprep</span>
              <ArrowUpRight className="w-4 h-4" />
            </a>
          </Button>
        </div>
      </div>
    </section>
  );
}
