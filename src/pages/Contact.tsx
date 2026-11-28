import { useState } from 'react';
import { Send, MessageCircle, Instagram, CheckCircle2, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import SEO from '@/components/SEO';

const WhatsAppIcon = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347zM12.05 21.785h-.004A9.87 9.87 0 0 1 7.1 20.45l-.355-.211-3.682.966.984-3.591-.232-.368a9.86 9.86 0 0 1-1.51-5.26c.002-5.45 4.436-9.884 9.889-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z" />
  </svg>
);

interface Channel {
  label: string;
  icon: React.ReactNode;
  href: string;
  handle: string;
  note: string;
}

const SQUADPREP_CHANNELS: Channel[] = [
  {
    label: 'Telegram channel',
    icon: <Send className="w-7 h-7 mb-3 text-[#0088cc]" />,
    href: 'https://t.me/squadprep',
    handle: '@squadprep',
    note: 'Daily updates, new questions, and announcements.',
  },
  {
    label: 'WhatsApp channel',
    icon: <WhatsAppIcon className="w-7 h-7 mb-3 text-[#25D366]" />,
    href: 'https://whatsapp.com/channel/0029VbCXduW2phHNcgiGQC2r',
    handle: 'Join on WhatsApp',
    note: 'Same updates as Telegram, in your WhatsApp.',
  },
  {
    label: 'Instagram',
    icon: <Instagram className="w-7 h-7 mb-3 text-[#E4405F]" />,
    href: 'https://instagram.com/squadprep.in',
    handle: '@squadprep.in',
    note: 'Bite-sized prep tips and visual content.',
  },
];

const PERSONAL_CHANNELS: Channel[] = [
  {
    label: 'Telegram (me)',
    icon: <Send className="w-7 h-7 mb-3 text-[#0088cc]" />,
    href: 'https://t.me/i_deepakgurjar',
    handle: '@i_deepakgurjar',
    note: 'For a quick chat, not channel updates.',
  },
  {
    label: 'Reddit',
    icon: <MessageCircle className="w-7 h-7 mb-3 text-[#ff4500]" />,
    href: 'https://www.reddit.com/user/deepak-gurjar/',
    handle: 'u/deepak-gurjar',
    note: 'Open discussion in defence-prep subreddits.',
  },
];

interface ChannelGridProps {
  channels: Channel[];
}

function ChannelGrid({ channels }: ChannelGridProps) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {channels.map((c) => (
        <a
          key={c.label}
          href={c.href}
          target="_blank"
          rel="noopener noreferrer"
          className="block bg-card border rounded-xl p-6 shadow-sm hover:shadow-md hover:border-primary/50 transition-all"
        >
          {c.icon}
          <h3 className="text-base font-semibold mb-1 text-foreground">{c.label}</h3>
          <span className="text-primary text-sm font-medium break-all">{c.handle}</span>
          <p className="text-xs text-muted-foreground mt-3">{c.note}</p>
        </a>
      ))}
    </div>
  );
}

const Contact = () => {
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const formData = new FormData(form);
    const message = (formData.get('message') as string)?.trim();
    if (!message) {
      toast.error('Please write a message before sending.');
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
          kind: 'contact',
          name: formData.get('name'),
          email: formData.get('email'),
          subject: formData.get('subject'),
          message,
          website: formData.get('website'),
        }),
      });
      if (res.ok) {
        setSubmitted(true);
        toast.success('Message sent! I will get back to you soon.');
        form.reset();
      } else {
        toast.error('Could not send your message. Please try again shortly.');
      }
    } catch {
      toast.error('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container mx-auto px-4 py-12 max-w-4xl">
      <SEO
        title="Contact"
        description="Send a message straight to SquadPrep or reach us on Telegram, WhatsApp, Instagram, or Reddit."
      />
      <h1 className="text-3xl font-bold mb-4 text-foreground">Contact</h1>
      <p className="text-base text-muted-foreground mb-10 max-w-2xl">
        Send a message directly below — no email app needed. For bug reports or feature ideas, you can also use the{' '}
        <Link to="/feedback" className="text-primary hover:underline">feedback form</Link>.
      </p>

      {/* Direct Contact Form (POST /api/contact) */}
      <section className="mb-14">
        <div className="bg-card border border-border rounded-2xl shadow-sm p-6 md:p-8">
          <div className="flex items-center gap-2 mb-1 text-sm font-medium text-primary">
            <Mail className="w-4 h-4" />
            <span>Direct Message</span>
          </div>
          <h2 className="text-xl font-semibold text-foreground mb-1">Write to us</h2>
          <p className="text-xs text-muted-foreground mb-6">
            Your message lands straight in our inbox — no sign-in or external email app required.
          </p>

          {submitted ? (
            <div className="flex items-start gap-3 p-4 rounded-lg bg-success/10 border border-success/30">
              <CheckCircle2 className="w-5 h-5 text-success shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-foreground">Message received!</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Thanks for reaching out. If you left an email address, I&rsquo;ll reply as soon as I can.
                </p>
                <button
                  type="button"
                  onClick={() => setSubmitted(false)}
                  className="text-xs text-primary hover:underline mt-2"
                >
                  Send another message
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="absolute -left-[10000px] h-px w-px overflow-hidden" aria-hidden="true">
                <label htmlFor="contact-website">Website</label>
                <input
                  id="contact-website"
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="contact-name" className="block text-xs font-medium text-muted-foreground mb-1">
                    Your Name (optional)
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    name="name"
                    placeholder="Your name"
                    maxLength={80}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-all"
                  />
                </div>
                <div>
                  <label htmlFor="contact-email" className="block text-xs font-medium text-muted-foreground mb-1">
                    Your Email (optional — if you&rsquo;d like a reply)
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    name="email"
                    placeholder="you@example.com"
                    maxLength={254}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-all"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="contact-subject" className="block text-xs font-medium text-muted-foreground mb-1">
                  Subject (optional)
                </label>
                <input
                  id="contact-subject"
                  type="text"
                  name="subject"
                  placeholder="What is this about?"
                  maxLength={120}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-all"
                />
              </div>

              <div>
                <label htmlFor="contact-message" className="block text-xs font-medium text-muted-foreground mb-1">
                  Message *
                </label>
                <textarea
                  id="contact-message"
                  name="message"
                  required
                  rows={4}
                  minLength={3}
                  maxLength={2500}
                  placeholder="Write your message here..."
                  className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-all resize-y"
                />
              </div>

              <Button type="submit" disabled={submitting} className="gap-2">
                {submitting ? (
                  <>
                    <span className="w-4 h-4 border-2 border-current/30 border-t-current rounded-full animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    Send Message
                  </>
                )}
              </Button>
            </form>
          )}
        </div>
      </section>

      <section className="mb-14">
        <div className="mb-5">
          <h2 className="text-xl font-semibold text-foreground">SquadPrep channels</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Official SquadPrep accounts — follow these for updates, daily questions, and announcements.
          </p>
        </div>
        <ChannelGrid channels={SQUADPREP_CHANNELS} />
      </section>

      <section>
        <div className="mb-5">
          <h2 className="text-xl font-semibold text-foreground">Reach me directly</h2>
          <p className="text-sm text-muted-foreground mt-1">
            My personal handles, if you&rsquo;d rather talk to me directly than the channel.
          </p>
        </div>
        <ChannelGrid channels={PERSONAL_CHANNELS} />
      </section>

      <p className="text-xs text-muted-foreground mt-12">
        I read everything but can&rsquo;t always reply immediately — give it a couple of days before nudging again.
      </p>
    </div>
  );
};

export default Contact;
