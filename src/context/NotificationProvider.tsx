import type { ReactNode } from 'react';
import { useNotificationStore } from '@/hooks/useNotifications';
import { NotificationContext } from '@/context/notification-context';

export function NotificationProvider({ children }: { children: ReactNode }) {
  const notificationState = useNotificationStore();

  return (
    <NotificationContext.Provider value={notificationState}>
      {children}
    </NotificationContext.Provider>
  );
}
