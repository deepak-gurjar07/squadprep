import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export default function OfflineBanner() {
  const [offline, setOffline] = useState(() =>
    typeof navigator !== 'undefined' && !navigator.onLine
  );

  useEffect(() => {
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div className="sticky top-14 z-40 bg-red-500/15 border-b border-red-500/30 backdrop-blur-md">
      <div className="max-w-6xl mx-auto px-4 py-2 flex items-center justify-center gap-2 text-sm text-foreground">
        <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
        <span>
          You&apos;re offline. Downloaded question packs and local progress saving continue to work; reconnect to download new packs or use Ask AI.
        </span>
      </div>
    </div>
  );
}
