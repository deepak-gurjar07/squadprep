import { useState } from 'react';
import { Send, MessageSquare, AlertCircle, Lightbulb, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import SEO from '@/components/SEO';
import { useAuth } from '@/context/AuthContext';

const Feedback = () => {
  const { user } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsSubmitting(true);

    const form = e.currentTarget;
    const formData = new FormData(form);

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          kind: 'feedback',
          name: formData.get('name'),
          email: formData.get('email'),
          feedbackType: formData.get('type'),
          message: formData.get('message'),
          website: formData.get('website'),
        }),
      });

      if (response.ok) {
        setSubmitted(true);
        toast.success("Feedback sent successfully! Thank you.");
        form.reset();
      } else {
        toast.error("Failed to send feedback. Please try again later.");
      }
    } catch {
      toast.error("An error occurred. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="container mx-auto px-4 py-16 max-w-2xl text-center min-h-[60vh] flex flex-col items-center justify-center">
        <div className="w-20 h-20 bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400 rounded-full flex items-center justify-center mb-6">
          <CheckCircle2 className="w-10 h-10" />
        </div>
        <h1 className="text-3xl font-bold mb-4 text-foreground">Thanks!</h1>
        <p className="text-lg text-muted-foreground mb-8">
          Your feedback reached me. I read every message and act on what I can.
        </p>
        <Button onClick={() => setSubmitted(false)} variant="outline" className="min-w-[150px]">
          Send Another
        </Button>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-12 max-w-3xl">
      <SEO 
        title="Feedback" 
        description="Share your feedback to help us improve the CDS, NDA, and AFCAT practice experience on SquadPrep."
      />
      <div className="text-center mb-10">
        <h1 className="text-4xl font-extrabold tracking-tight mb-4 text-foreground">
          Send <span className="text-primary">Feedback</span>
        </h1>
        <p className="text-lg text-muted-foreground max-w-xl mx-auto">
          Found a bug, a wrong answer, or have a suggestion? Tell me — it goes straight to my inbox.
        </p>
      </div>

      <div className="bg-card border rounded-2xl shadow-sm p-6 md:p-8">
        {/* key: prefill lands even when the session resolves after mount */}
        <form key={user?.id ?? 'anon'} onSubmit={handleSubmit} className="space-y-6">
          <div className="absolute -left-[10000px] h-px w-px overflow-hidden" aria-hidden="true">
            <label htmlFor="feedback-website">Website</label>
            <input
              id="feedback-website"
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="name" className="text-sm font-medium text-foreground">
                  Your Name
                </label>
                <span className="text-xs text-muted-foreground">Optional</span>
              </div>
              <input
                type="text"
                id="name"
                name="name"
                defaultValue={user?.user_metadata?.full_name || ''}
                placeholder="John Doe"
                maxLength={80}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 transition-all"
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="email" className="text-sm font-medium text-foreground">
                  Email Address
                </label>
                <span className="text-xs text-muted-foreground">Optional</span>
              </div>
              <input
                type="email"
                id="email"
                name="email"
                defaultValue={user?.email || ''}
                placeholder="john@example.com"
                maxLength={254}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 transition-all"
              />
            </div>
          </div>

          <p className="text-xs text-muted-foreground -mt-4 mb-2">
            * You can leave these fields blank to send your feedback anonymously.
          </p>

          <div className="space-y-3">
            <label className="text-sm font-medium text-foreground">
              Feedback Type
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="cursor-pointer">
                <input type="radio" name="type" value="Suggestion" className="peer sr-only" defaultChecked />
                <div className="rounded-xl border-2 border-muted bg-transparent p-4 hover:bg-accent hover:text-accent-foreground peer-checked:border-primary peer-checked:bg-primary/5 transition-all text-center">
                  <Lightbulb className="w-6 h-6 mx-auto mb-2 text-yellow-500" />
                  <span className="font-medium text-sm">Suggestion</span>
                </div>
              </label>
              <label className="cursor-pointer">
                <input type="radio" name="type" value="Bug Report" className="peer sr-only" />
                <div className="rounded-xl border-2 border-muted bg-transparent p-4 hover:bg-accent hover:text-accent-foreground peer-checked:border-destructive peer-checked:bg-destructive/10 transition-all text-center">
                  <AlertCircle className="w-6 h-6 mx-auto mb-2 text-destructive" />
                  <span className="font-medium text-sm">Bug Report</span>
                </div>
              </label>
              <label className="cursor-pointer">
                <input type="radio" name="type" value="General" className="peer sr-only" />
                <div className="rounded-xl border-2 border-muted bg-transparent p-4 hover:bg-accent hover:text-accent-foreground peer-checked:border-blue-500 peer-checked:bg-blue-500/10 transition-all text-center">
                  <MessageSquare className="w-6 h-6 mx-auto mb-2 text-blue-500" />
                  <span className="font-medium text-sm">General</span>
                </div>
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="message" className="text-sm font-medium text-foreground">
              Your Message
            </label>
            <textarea
              id="message"
              name="message"
              required
              rows={5}
              minLength={3}
              maxLength={2000}
              placeholder="Tell us what's on your mind..."
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 transition-all resize-y"
            ></textarea>
          </div>

          <Button type="submit" disabled={isSubmitting} className="w-full h-12 text-base font-medium">
            {isSubmitting ? (
              <span className="flex items-center gap-2">
                <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                Sending...
              </span>
            ) : (
              <span className="flex items-center gap-2">
                <Send className="w-5 h-5" />
                Send Feedback
              </span>
            )}
          </Button>

          <p className="text-xs text-center text-muted-foreground mt-4">
            Your feedback will be sent directly to the site administrator.
          </p>
        </form>
      </div>
    </div>
  );
};

export default Feedback;
