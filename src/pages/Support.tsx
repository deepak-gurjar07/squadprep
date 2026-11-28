import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Send,
  Heart,
  Smartphone,
  Copy,
  Check,
  ChevronRight,
  WifiOff,
  ShieldCheck,
  BookOpen,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import SEO from '@/components/SEO';
import { COMMUNITY_SUPPORT_CONTRIBUTIONS } from '@/config/availability';

const UPI_ID = 'gurjardeepak602-1@oksbi';
const PAYEE_NAME = 'SquadPrep';
const UPI_NOTE = 'Support for SquadPrep';
const PRESETS = [49, 99, 199, 499];

function formatRupees(value: number): string {
  return new Intl.NumberFormat('en-IN').format(value);
}

// Builds a standard NPCI UPI deep-link. Amount is omitted when 0/empty so the
// supporter can enter any amount directly in their UPI app.
function buildUpiUri(amount?: number): string {
  const params = new URLSearchParams({
    pa: UPI_ID,
    pn: PAYEE_NAME,
    tn: UPI_NOTE,
    cu: 'INR',
  });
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

  // Re-render the QR whenever the selected amount changes.
  useEffect(() => {
    if (!canvasRef.current) return;
    QRCode.toCanvas(canvasRef.current, buildUpiUri(numericAmount), {
      width: 180,
      margin: 1,
      color: { dark: '#0B3D91', light: '#ffffff' },
    }).catch(() => {
      /* ignore render errors */
    });
  }, [numericAmount]);

  const handleAmountChange = (raw: string) => {
    if (raw === '') {
      setAmount('');
      return;
    }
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
          message,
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
    <div className="container mx-auto px-4 py-10 sm:py-12 max-w-5xl">
      <SEO
        title="Support SquadPrep"
        description="SquadPrep is 100% free with zero ads, zero paywalls, and full offline practice. If it has helped your defence exam prep, you can voluntarily chip in via UPI."
      />

      {/* Hero header */}
      <div className="mb-10">
        <div className="inline-flex items-center gap-1.5 text-sm font-medium text-cta mb-2">
          <Heart className="w-4 h-4" fill="currentColor" />
          <span>100% Free &amp; Open for Every Aspirant</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold text-foreground font-heading">
          Support SquadPrep
        </h1>
        <p className="mt-3 max-w-2xl text-base text-muted-foreground leading-relaxed">
          No ads, no paywalls, no subscriptions, and full offline practice on your phone or laptop. Voluntary tips help keep the domain renewed, add new CDS, NDA, AFCAT &amp; CAPF PYQ packs, and keep the project maintained.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 lg:items-start">
        {/* ── Left (desktop) / Below QR (mobile): Why Support + Supporters Wall ── */}
        <div className="order-2 lg:order-1 space-y-8">
          <section>
            <div className="flex items-center gap-2 mb-3 text-sm font-medium text-primary">
              <Heart className="w-4 h-4" />
              <span>Why support</span>
            </div>
            <h2 className="text-2xl font-semibold text-foreground mb-4 font-heading">
              Free, with no ads and no paywall — and it stays that way.
            </h2>
            <div className="space-y-4 text-[15px] text-foreground/90 leading-relaxed">
              <p>
                I built SquadPrep to fill a gap in my own defence exam preparation: real previous-year questions, clear explanations, honest analytics, and nothing locked behind a paywall.
              </p>
              <p>
                Today SquadPrep runs 100% offline right in your browser, so you never hit server timeouts or need to pay for a subscription. Voluntary contributions go directly toward annual domain renewal, adding &amp; verifying fresh CDS, NDA, AFCAT, and CAPF PYQ packs, and keeping the app maintained for fellow aspirants.
              </p>
              <p>
                If SquadPrep has helped your preparation, you can chip in any amount over UPI. And if you&rsquo;d rather not, nothing changes — every test, PYQ paper, and feature stays completely free. If you&rsquo;d just like to say hi or report an issue, the{' '}
                <Link to="/feedback" className="text-primary hover:underline">
                  feedback form
                </Link>{' '}
                or{' '}
                <Link to="/contribute" className="text-primary hover:underline">
                  question contribution page
                </Link>{' '}
                is always open.
              </p>
            </div>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-lg border border-border bg-card p-3.5">
                <ShieldCheck className="w-4 h-4 text-primary mb-1.5" />
                <p className="text-xs font-semibold text-foreground">Zero Ads or Paywalls</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Every exam and feature stays free for all aspirants.
                </p>
              </div>
              <div className="rounded-lg border border-border bg-card p-3.5">
                <WifiOff className="w-4 h-4 text-primary mb-1.5" />
                <p className="text-xs font-semibold text-foreground">Works Offline</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Saved on your device — practice anywhere without lag.
                </p>
              </div>
              <div className="rounded-lg border border-border bg-card p-3.5">
                <BookOpen className="w-4 h-4 text-primary mb-1.5" />
                <p className="text-xs font-semibold text-foreground">Fresh PYQ Packs</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Helps fund domain renewal and new exam papers.
                </p>
              </div>
            </div>
          </section>

          {/* ── Community Supporters Wall ── */}
          <section
            className="rounded-xl border border-border bg-card p-5 sm:p-6 shadow-sm"
            aria-labelledby="contributions-title"
          >
            <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-border">
              <h2
                id="contributions-title"
                className="font-heading text-lg font-semibold text-foreground"
              >
                Contributions so far
              </h2>
              <span className="text-xs font-medium text-muted-foreground">Thank you ❤️</span>
            </div>
            <p className="text-xs text-muted-foreground mt-3 leading-relaxed">
              Grateful to these early supporters who helped keep SquadPrep running for fellow defence aspirants:
            </p>
            <ul className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {COMMUNITY_SUPPORT_CONTRIBUTIONS.map((contribution) => (
                <li
                  key={contribution.id}
                  className="flex items-center justify-between gap-4 border-b border-border/60 pb-2 text-sm"
                >
                  <span className="font-medium text-foreground">{contribution.displayName}</span>
                  <span className="tabular-nums text-muted-foreground">
                    ₹{formatRupees(contribution.amountInr)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* ── Right (desktop) / Top (mobile): Pay via UPI Card ── */}
        <div className="order-1 lg:order-2">
          <div className="border border-border rounded-xl bg-card p-6 sm:p-8 shadow-sm">
            <div className="flex items-center gap-2 mb-1 text-sm font-medium text-primary">
              <Smartphone className="w-4 h-4" />
              <span>Pay via UPI</span>
            </div>
            <h2 className="text-xl font-semibold text-foreground mb-1">Chip in any amount</h2>
            <p className="text-sm text-muted-foreground mb-6">
              Pick an amount (or leave it blank to choose in your app), then scan the QR with any UPI app or copy the UPI ID.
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
                      ₹ {preset}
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
                Leave blank to choose the amount inside your UPI app.
              </p>
            </div>

            {/* QR + Copyable UPI ID + Pay Button */}
            <div className="flex flex-col items-center gap-5">
              <div className="p-3 bg-white rounded-lg border border-border">
                <canvas ref={canvasRef} aria-label="UPI QR code" />
              </div>

              <div className="w-full space-y-4">
                <details className="group" open>
                  <summary className="cursor-pointer list-none inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
                    <ChevronRight className="w-3.5 h-3.5 transition-transform group-open:rotate-90" />
                    UPI ID (tap to copy)
                  </summary>
                  <div className="mt-2.5 flex items-center gap-2">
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
                  The UPI button opens GPay, PhonePe, Paytm, or BHIM on your phone. On a laptop, scan the QR code above.
                </p>
              </div>
            </div>

            {/* ── Opt-in: let me thank you (POST /api/contact) ── */}
            <div className="mt-6 pt-5 border-t border-border">
              {submitted ? (
                <div className="flex items-start gap-3 p-4 rounded-md bg-success/10 border border-success/30">
                  <CheckCircle2 className="w-5 h-5 text-success shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-foreground">Thank you, truly.</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      I got your details and I&rsquo;ll send a proper thank-you soon.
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
              100% goes toward domain renewal and keeping SquadPrep maintained. This is a voluntary personal UPI transfer — there are no receipts or refunds.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
