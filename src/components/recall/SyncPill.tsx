import type { SyncStatus } from '@/lib/recall/sync';

/**
 * Cloud-sync status pill. Hidden entirely when sync is off (signed out /
 * unavailable) — recall is local-first and works identically without it.
 */
export default function SyncPill({ status }: { status: SyncStatus }) {
  if (status === 'off') return null;
  const view = {
    synced: { label: 'Saved locally', cls: 'border-success/30 bg-success/10 text-success' },
    syncing: { label: 'Saving…', cls: 'border-border bg-muted/60 text-muted-foreground' },
    offline: { label: 'Offline — saved', cls: 'border-warning/30 bg-warning/10 text-warning' },
  }[status];
  return (
    <span
      title="Stored locally on this device"
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold ${view.cls}`}
    >
      {view.label}
    </span>
  );
}
