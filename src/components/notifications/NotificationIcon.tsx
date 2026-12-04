import { BadgeCheck, CalendarClock, Dumbbell, Flame, HardDriveDownload, Newspaper, Target } from 'lucide-react';
import type { NotificationType } from '@/hooks/useNotifications';

const iconStyles: Record<NotificationType, string> = {
  ca_digest: 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
  pyq: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  mock: 'bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300',
  streak: 'bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300',
  report_resolved: 'bg-teal-100 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300',
  backup_reminder: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  goal_reminder: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
};

interface NotificationIconProps {
  type: NotificationType;
  size?: 'sm' | 'md';
}

export default function NotificationIcon({ type, size = 'sm' }: NotificationIconProps) {
  const iconClass = size === 'md' ? 'h-5 w-5' : 'h-4 w-4';
  const wrapperClass = size === 'md' ? 'h-10 w-10' : 'h-8 w-8';
  const Icon = type === 'ca_digest'
    ? Newspaper
    : type === 'mock'
      ? Dumbbell
      : type === 'streak'
        ? Flame
        : type === 'report_resolved'
          ? BadgeCheck
          : type === 'backup_reminder'
            ? HardDriveDownload
            : type === 'goal_reminder'
              ? CalendarClock
              : Target;

  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full ${wrapperClass} ${iconStyles[type]}`}
    >
      <Icon className={`${iconClass} ${type === 'streak' ? 'fill-current' : ''}`} />
    </span>
  );
}
