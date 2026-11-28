import type { AppNotification } from '@/hooks/useNotifications';
import { parseReportNotificationDetails } from '@/lib/notification-display';
import LatexRenderer from '@/components/LatexRenderer';

interface NotificationDetailsProps {
  notification: AppNotification;
  compact?: boolean;
  className?: string;
}

const labelBase = 'mr-1 inline-flex rounded px-1.5 py-0.5 font-semibold';

export default function NotificationDetails({
  notification,
  compact = false,
  className = '',
}: NotificationDetailsProps) {
  const reportDetails = notification.type === 'report_resolved'
    ? parseReportNotificationDetails(notification.subtitle)
    : null;
  const textSize = compact ? 'text-xs' : 'text-[13px] sm:text-sm';

  if (!reportDetails) {
    return (
      <LatexRenderer
        content={notification.subtitle}
        className={`${className} break-words ${textSize} leading-relaxed text-muted-foreground`}
      />
    );
  }

  return (
    <div className={`${className} break-words ${textSize} leading-relaxed text-muted-foreground`}>
      <p className="flex flex-wrap items-center gap-y-1">
        <span className={`${labelBase} bg-teal-500/10 text-teal-700 dark:text-teal-300`}>
          Status
        </span>
        <LatexRenderer content={reportDetails.status} as="span" className="mr-2" />
        <span className={`${labelBase} bg-blue-500/10 text-blue-700 dark:text-blue-300`}>
          Report type
        </span>
        <LatexRenderer content={reportDetails.reportType} as="span" />
      </p>
      {reportDetails.adminNote && (
        <div className="mt-1">
          <span className={`${labelBase} bg-amber-500/10 text-amber-700 dark:text-amber-300`}>
            Admin note
          </span>
          <LatexRenderer
            content={reportDetails.adminNote}
            className="inline text-foreground/85"
          />
        </div>
      )}
      <p className="mt-1">
        <span className="font-semibold text-muted-foreground">Question:</span>{' '}
        <LatexRenderer content={reportDetails.questionId} as="span" className="inline" />
      </p>
    </div>
  );
}
