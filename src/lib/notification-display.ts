import type { AppNotification, NotificationType } from '@/hooks/useNotifications';

export interface NotificationCategoryMeta {
  label: string;
  description: string;
  railClass: string;
  pillClass: string;
}

export const NOTIFICATION_CATEGORIES: Record<NotificationType, NotificationCategoryMeta> = {
  ca_digest: {
    label: 'Current affairs',
    description: 'New weekly briefings and digests',
    railClass: 'border-l-blue-500',
    pillClass: 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
  },
  pyq: {
    label: 'Previous papers',
    description: 'New PYQ sets ready to practise',
    railClass: 'border-l-emerald-500',
    pillClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  },
  mock: {
    label: 'Mock tests',
    description: 'New full-length test releases',
    railClass: 'border-l-purple-500',
    pillClass: 'bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300',
  },
  streak: {
    label: 'Study streak',
    description: 'Reminders that keep momentum going',
    railClass: 'border-l-orange-500',
    pillClass: 'bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300',
  },
  report_resolved: {
    label: 'Report updates',
    description: 'Updates on questions you flagged',
    railClass: 'border-l-teal-500',
    pillClass: 'bg-teal-100 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300',
  },
  backup_reminder: {
    label: 'Backup reminder',
    description: 'Reminders to save a copy of your local progress',
    railClass: 'border-l-amber-500',
    pillClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  },
  goal_reminder: {
    label: 'Daily goal',
    description: 'Daily study target and exam countdown nudges',
    railClass: 'border-l-indigo-500',
    pillClass: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
  },
};

export const NOTIFICATION_TYPE_ORDER = Object.keys(
  NOTIFICATION_CATEGORIES
) as NotificationType[];

/**
 * Keep unopened notifications ahead of opened ones, then show the newest
 * notification first inside each status group.
 */
export function compareNotificationsByStatusAndTime(
  a: AppNotification,
  b: AppNotification
): number {
  if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;

  return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
}

export interface ReportNotificationDetails {
  status: 'resolved' | 'ignored';
  reportType: string | null | undefined;
  adminNote: string | null | undefined;
  questionId: string;
}

export interface ParsedReportNotificationDetails {
  status: 'Resolved' | 'Ignored';
  reportType: string;
  adminNote?: string;
  questionId: string;
}

export function formatReportNotificationDetails({
  status,
  reportType,
  adminNote,
  questionId,
}: ReportNotificationDetails): string {
  const statusLabel = status === 'resolved' ? 'Resolved' : 'Ignored';
  const reportTypeLabel = reportType?.trim() || 'Not specified';
  const note = adminNote?.trim();

  return [
    `Status: ${statusLabel} · Report type: ${reportTypeLabel}`,
    ...(note ? [`Admin note: ${note}`] : []),
    `Question: ${questionId}`,
  ].join('\n');
}

export function parseReportNotificationDetails(
  subtitle: string
): ParsedReportNotificationDetails | null {
  const firstNewline = subtitle.indexOf('\n');
  if (firstNewline === -1) return null;

  const summary = subtitle.slice(0, firstNewline);
  const summaryMatch = /^Status: (Resolved|Ignored) · Report type: (.+)$/.exec(summary);
  if (!summaryMatch) return null;

  const remainder = subtitle.slice(firstNewline + 1);
  const questionPrefix = 'Question: ';
  const questionMarker = `\n${questionPrefix}`;
  let adminNote: string | undefined;
  let questionId: string;

  if (remainder.startsWith('Admin note: ')) {
    const questionIndex = remainder.lastIndexOf(questionMarker);
    if (questionIndex === -1) return null;
    adminNote = remainder.slice('Admin note: '.length, questionIndex).trim();
    questionId = remainder.slice(questionIndex + questionMarker.length).trim();
  } else if (remainder.startsWith(questionPrefix)) {
    questionId = remainder.slice(questionPrefix.length).trim();
  } else {
    return null;
  }

  if (!questionId) return null;

  return {
    status: summaryMatch[1] as ParsedReportNotificationDetails['status'],
    reportType: summaryMatch[2],
    ...(adminNote ? { adminNote } : {}),
    questionId,
  };
}

export function relativeNotificationTime(iso: string): string {
  const timestamp = new Date(iso).getTime();
  if (!Number.isFinite(timestamp)) return '';

  const diff = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return minutes <= 1 ? 'Just now' : `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;

  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  }).format(new Date(iso));
}
