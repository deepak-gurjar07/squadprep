import { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, Send, Heart, Smartphone, Copy, Check, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import SupportProgress from '@/components/SupportProgress';
import SEO from '@/components/SEO';
import { COMMUNITY_SUPPORT_GOAL_INR } from '@/config/availability';

const UPI_ID = 'gurjardeepak602-1@oksbi';
const PAYEE_NAME = 'SquadPrep';
const UPI_NOTE = 'Support for SquadPrep';
const PRESETS = [49, 99, 199, 499];

// Builds a standard NPCI UPI deep-link. Amount is omitted when 0/empty so the
// donor chooses the amount in their own UPI app. `tn` is the transaction note
// that pre-fills as the payment remark in the donor's app. URLSearchParams
// encodes the payee name/VPA/note safely.
function buildUpiUri(amount?: number): string {
  const params = new URLSearchParams({ pa: UPI_ID, pn: PAYEE_NAME, tn: UPI_NOTE, cu: 'INR' });
  if (amount && amount > 0) params.set('am', String(amount));
  return `upi://pay?${params.toString()}`;
}

export default function SupportPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [amount, setAmount] = useState<number | ''>('');
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const numericAmount = typeof amount === 'number' ? amount : 0;

  // Re-render the QR whenever the amount changes.
  useEffect(() => {
    if (!canvasRef.current) return;
    QRCode.toCanvas(canvasRef.current, buildUpiUri(numericAmount), {
      width: 180,
      margin: 1,
      color: { dark: '#0B3D91', light: '#ffffff' }, // brand navy on white
    }).catch(() => {
      /* ignore render errors */
    });
  }, [numericAmount]);

  const handleAmountChange = (raw: string) => {
    if (raw === '') {
      setAmount('');
      return;
    }
    // Keep only digits, cap to a sane positive integer.
    const digits = raw.replace(/\D/g, '');
    if (digits === '') {
      setAmount('');
      return;
    }
    const parsed = Math.min(parseInt(digits, 10), 100000);
    setAmount(parsed > 0 ? parsed : '');
  };

  const copyUpiId = async () => {
    try {
      await navigator.clipboard.writeText(UPI_ID);
      setCopied(true);
      toast.success('UPI ID copied');
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Could not copy. Long-press the ID to copy it manually.');
    }
  };

  const handleThankYouSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const formData = new FormData(form);
    const message = (formData.get('message') as string)?.trim();
    if (!message) {
      toast.error('Please enter a message before sending.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          kind: 'support',
          name: formData.get('name'),
          contact: formData.get('contact'),
          message: formData.get('message'),
          website: formData.get('website'),
        }),
      });
      if (res.ok) {
        setSubmitted(true);
        toast.success('Thank you — I got your details.');
        form.reset();
      } else {
        toast.error('Could not send. Please try again later.');
      }
    } catch {
      toast.error('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container mx-auto px-4 py-12 max-w-5xl">
      <SEO
        title="Support SquadPrep"
        description="SquadPrep is free and stays free. If it has helped your prep, you can chip in toward server costs via UPI, or just say hi."
      />

      <h1 className="text-3xl font-bold mb-10 text-foreground">Support SquadPrep</h1>

      <section className="mb-10 border-l-4 border-cta bg-card px-5 py-5 sm:px-7" aria-labelledby="server-goal-title">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 id="server-goal-title" className="font-heading text-xl font-semibold text-foreground">
              Community maintenance goal: ₹{new Intl.NumberFormat('en-IN').format(COMMUNITY_SUPPORT_GOAL_INR)} per month
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
              SquadPrep is completely free, open source, and offline-first. Optional community contributions help cover domain renewal, question bank curation, and ongoing maintenance.
            </p>
          </div>
          <Heart className="hidden h-8 w-8 shrink-0 text-cta sm:block" aria-hidden="true" />
        </div>
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          This is a funding target, not an amount expected from one person. Contributions are completely optional—every exam mode works offline for free.
        </p>
        <SupportProgress showContributions />
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 lg:items-start">
        {/* ── Left (on wide screens): the what & why ────────────── */}
        {/* order-2 keeps this BELOW the QR on mobile, and on the left on desktop */}
        <div className="order-2 lg:order-1">
          <div className="flex items-center gap-2 mb-3 text-sm font-medium text-primary">
            <Heart className="w-4 h-4" />
            <span>Why support</span>
          </div>
          <h2 className="text-2xl font-semibold text-foreground mb-4 font-heading">
            Free, with no ads and no paywall — and it stays that way.
          </h2>
          {/* foreground/90 rather than muted-foreground: the muted token is 42%
              lightness in light mode (~4.7:1 on the card) which is fine for a
              label but washes out over three paragraphs of prose. */}
          <div className="space-y-4 text-[15px] text-foreground/90 leading-relaxed">
            <p>
              I didn't build SquadPrep expecting to ask for anything, and putting up a payment button still feels awkward. I made it to fill a gap in my own preparation: real previous-year questions, honest explanations, topic-wise analytics, nothing locked behind a paywall.
            </p>
            <p>
              What changed is that the traffic outgrew the free tier. The database started buckling under the load, and I spent a day fixing that instead of adding questions. Hosting and current-affairs updates cost me a little each month, and that grows quietly as more of you use it.
            </p>
            <p>
              So if SquadPrep has helped your prep, you can chip in over UPI — any amount, genuinely. And if you'd rather not, nothing changes: practising here is free whether you contribute or not. If you'd just like to say hi or tell me something's broken, the <a href="/feedback" className="text-primary hover:underline">feedback form</a> reaches me directly.
            </p>
          </div>
        </div>

        {/* ── Right (on wide screens): the QR box ───────────────── */}
        <div className="order-1 lg:order-2">
          <div className="border border-border rounded-xl bg-card p-6 sm:p-8">
            <div className="flex items-center gap-2 mb-1 text-sm font-medium text-primary">
              <Smartphone className="w-4 h-4" />
              <span>Pay via UPI</span>
            </div>
            <h2 className="text-xl font-semibold text-foreground mb-1">Chip in any amount</h2>
            <p className="text-sm text-muted-foreground mb-6">
              Pick an amount (or leave it blank to choose in your app), then scan the QR with any UPI app or copy the ID.
            </p>

            {/* Amount picker */}
            <div className="mb-6">
              <p className="text-xs uppercase tracking-wider text-muted-foreground mb-2">Amount</p>
              <div className="flex flex-wrap items-center gap-2">
                {PRESETS.map((preset) => {
                  const active = amount === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmount(active ? '' : preset)}
                      aria-pressed={active}
                      className={`px-4 py-2 rounded-md border text-sm font-semibold transition-colors ${
                        active
                          ? 'bg-cta text-cta-foreground border-cta'
                          : 'border-border text-foreground hover:bg-muted'
                      }`}
                    >
                      ₹{preset}
                    </button>
                  );
                })}
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                    ₹
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={amount === '' ? '' : String(amount)}
                    onChange={(e) => handleAmountChange(e.target.value)}
                    placeholder="Custom"
                    aria-label="Custom amount in rupees"
                    className="w-28 h-10 rounded-md border border-input bg-background pl-7 pr-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-all"
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                Leave blank to choose the amount in your UPI app.
              </p>
            </div>

            {/* QR + ID + pay */}
            <div className="flex flex-col items-center gap-5">
              <div className="p-3 bg-white rounded-lg border border-border">
                <canvas ref={canvasRef} aria-label="UPI QR code" />
              </div>

              <div className="w-full space-y-4">
                {/* The ID is the fallback for when neither primary path works:
                    deep links do not fire in some in-app webviews, and desktop
                    users without a second device cannot scan. Collapsed to keep
                    it out of the main flow, but kept ABOVE the pay button —
                    below it, a closed disclosure reads as page furniture and is
                    missed by the people who need it. */}
                <details className="group">
                  <summary className="cursor-pointer list-none inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
                    <ChevronRight className="w-3.5 h-3.5 transition-transform group-open:rotate-90" />
                    Can&rsquo;t scan? Use the UPI ID instead
                  </summary>
                  <div className="mt-3 flex items-center gap-2">
                    <code className="flex-1 min-w-0 px-3 py-2 bg-muted rounded-md text-sm text-foreground font-mono truncate">
                      {UPI_ID}
                    </code>
                    <button
                      type="button"
                      onClick={copyUpiId}
                      className="shrink-0 inline-flex items-center justify-center w-9 h-9 rounded-md border border-border hover:bg-muted transition-colors"
                      aria-label="Copy UPI ID"
                    >
                      {copied ? (
                        <Check className="w-4 h-4 text-success" />
                      ) : (
                        <Copy className="w-4 h-4 text-muted-foreground" />
                      )}
                    </button>
                  </div>
                </details>

                <a
                  href={buildUpiUri(numericAmount)}
                  className="inline-flex items-center justify-center gap-2 w-full px-5 py-2.5 rounded-md bg-cta text-cta-foreground hover:bg-cta/90 transition-colors text-sm font-semibold"
                >
                  <Smartphone className="w-4 h-4" />
                  {numericAmount > 0 ? `Pay ₹${numericAmount} via UPI app` : 'Pay via UPI app'}
                </a>
                <p className="text-xs text-muted-foreground">
                  The UPI button works on phones with a UPI app installed. On desktop, scan the QR with your phone.
                </p>
              </div>
            </div>

            {/* ── Opt-in: let me thank you ─────────────────────────
                Entirely optional and self-reported. */}
            <div className="mt-6 pt-5 border-t border-border">
              {submitted ? (
                <div className="flex items-start gap-3 p-4 rounded-md bg-success/10 border border-success/30">
                  <CheckCircle2 className="w-5 h-5 text-success shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-foreground">Thank you, truly.</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      I got your details and I'll send a proper thank-you soon.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSubmitted(false)}
                      className="text-xs text-primary hover:underline mt-2"
                    >
                      Send again
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleThankYouSubmit} className="space-y-3">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                      <Heart className="w-4 h-4 text-cta" />
                      <span>Chipped in? Let me thank you</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      If you&rsquo;ve contributed and would like a personal thank-you, leave a message and a way to reach you.
                    </p>
                  </div>

                  <div className="absolute -left-[10000px] h-px w-px overflow-hidden" aria-hidden="true">
                    <label htmlFor="support-website">Website</label>
                    <input
                      id="support-website"
                      type="text"
                      name="website"
                      tabIndex={-1}
                      autoComplete="off"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      name="name"
                      placeholder="Your name (optional)"
                      maxLength={80}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-all"
                    />
                    <input
                      type="text"
                      name="contact"
                      placeholder="Email / phone / @handle (optional)"
                      maxLength={120}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-all"
                    />
                  </div>

                  <textarea
                    name="message"
                    required
                    rows={2}
                    maxLength={500}
                    placeholder="Write a message..."
                    className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-all resize-y"
                  />

                  <Button type="submit" disabled={submitting} variant="outline" className="w-full sm:w-auto">
                    {submitting ? (
                      <span className="flex items-center gap-2">
                        <span className="w-4 h-4 border-2 border-current/30 border-t-current rounded-full animate-spin" />
                        Sending...
                      </span>
                    ) : (
                      <span className="flex items-center gap-2">
                        <Send className="w-4 h-4" />
                        Let me thank you
                      </span>
                    )}
                  </Button>
                </form>
              )}
            </div>

            <p className="text-xs text-muted-foreground/80 mt-6 pt-4 border-t border-border">
              100% goes to keeping the site running. This is a personal UPI transfer — there are no receipts or refunds.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
