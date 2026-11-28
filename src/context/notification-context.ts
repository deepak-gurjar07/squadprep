import { createContext } from 'react';
import type { useNotificationStore } from '@/hooks/useNotifications';

export type NotificationContextValue = ReturnType<typeof useNotificationStore>;

export const NotificationContext = createContext<NotificationContextValue | null>(null);
