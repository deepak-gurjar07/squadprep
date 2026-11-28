import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AppNotification } from '@/hooks/useNotifications';
import { formatReportNotificationDetails } from '@/lib/notification-display';
import NotificationDetails from './NotificationDetails';

function notification(overrides: Partial<AppNotification> = {}): AppNotification {
  return {
    id: 'notification-1',
    type: 'ca_digest',
    title: 'New formulas',
    subtitle: String.raw`Review $x^2 + y^2$.`,
    href: '/current-affairs/formulas',
    createdAt: '2026-09-02T00:00:00.000Z',
    isRead: false,
    ...overrides,
  };
}

describe('NotificationDetails', () => {
  it('renders LaTeX in an ordinary notification subtitle', () => {
    const { container } = render(<NotificationDetails notification={notification()} />);

    expect(container.querySelector('.katex')).toBeInTheDocument();
    expect(container.querySelector('annotation')?.textContent).toBe('x^2 + y^2');
  });

  it('renders LaTeX in a report admin note', () => {
    const subtitle = formatReportNotificationDetails({
      status: 'resolved',
      reportType: 'Incorrect explanation',
      adminNote: String.raw`Corrected to $\frac{1}{2}$.`,
      questionId: 'question-1',
    });
    const { container } = render(
      <NotificationDetails
        notification={notification({ type: 'report_resolved', subtitle })}
      />,
    );

    expect(container.querySelector('.katex')).toBeInTheDocument();
    expect(container.querySelector('annotation')?.textContent).toBe(String.raw`\frac{1}{2}`);
  });
});
