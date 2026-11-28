import { useEffect, useState } from 'react';
import { Download, Share, Plus, CheckCircle2 } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia('(display-mode: standalone)').matches) return true;
  return Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
}

function isIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) && !(window as Window & { MSStream?: unknown }).MSStream;
}

export interface InstallPWAButtonProps {
  variant?: 'link' | 'button';
  showInstalledBadge?: boolean;
  className?: string;
}

export default function InstallPWAButton({
  variant = 'link',
  showInstalledBadge = false,
  className = '',
}: InstallPWAButtonProps) {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(() => isStandalone());
  const [showIosHelp, setShowIosHelp] = useState(false);
  const ios = isIOS();

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    const installedHandler = () => {
      setInstalled(true);
      setInstallEvent(null);
    };
    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', installedHandler);
    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      window.removeEventListener('appinstalled', installedHandler);
    };
  }, []);

  if (installed) {
    if (!showInstalledBadge) return null;
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-success">
        <CheckCircle2 className="w-4 h-4" />
        Installed on this device
      </span>
    );
  }

  if (!installEvent && !ios) return null;

  const onClick = async () => {
    if (ios) {
      setShowIosHelp(true);
      return;
    }
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === 'accepted') {
      setInstalled(true);
    }
    setInstallEvent(null);
  };

  return (
    <>
      {variant === 'button' ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onClick}
          className={`gap-1.5 ${className}`}
          aria-label="Install SquadPrep app"
        >
          <Download className="w-4 h-4" />
          Install App
        </Button>
      ) : (
        <button
          type="button"
          onClick={onClick}
          className={`inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary transition-colors ${className}`}
          aria-label="Install SquadPrep app"
        >
          <Download className="w-4 h-4" />
          Install app
        </button>
      )}

      <Dialog open={showIosHelp} onOpenChange={setShowIosHelp}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Install on iPhone / iPad</DialogTitle>
            <DialogDescription>
              iOS doesn&apos;t have a one-tap install. Add SquadPrep to your home screen in two steps:
            </DialogDescription>
          </DialogHeader>
          <ol className="space-y-3 text-sm text-foreground/90 mt-2">
            <li className="flex items-start gap-3">
              <span className="flex shrink-0 items-center justify-center w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-semibold">1</span>
              <span className="leading-relaxed">
                Tap the <Share className="inline w-4 h-4 align-text-bottom" /> Share icon at the bottom of Safari.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex shrink-0 items-center justify-center w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-semibold">2</span>
              <span className="leading-relaxed">
                Scroll down and tap <Plus className="inline w-4 h-4 align-text-bottom" /> <strong>Add to Home Screen</strong>.
              </span>
            </li>
          </ol>
          <p className="text-xs text-muted-foreground mt-4">
            Note: this only works in Safari, not Chrome on iOS.
          </p>
        </DialogContent>
      </Dialog>
    </>
  );
}
