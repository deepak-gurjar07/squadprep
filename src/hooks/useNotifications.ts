import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { compareNotificationsByStatusAndTime } from '@/lib/notification-display';

export type NotificationType = 'ca_digest' | 'pyq' | 'mock' | 'streak' | 'report_resolved';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  subtitle: string;
  href: string;
  createdAt: string;
  isRead: boolean;
}

function readIdsKey(userId: string) {
  return `sp_notif_read_ids_${userId}`;
}

function getReadIds(userId: string): Set<string> {
  try {
    const raw = localStorage.getItem(readIdsKey(userId));
    if (raw) return new Set(JSON.parse(raw) as string[]);
  } catch {
    // ignore
  }
  return new Set();
}

function saveReadIds(userId: string, ids: Set<string>) {
  try {
    localStorage.setItem(readIdsKey(userId), JSON.stringify([...ids]));
  } catch {
    // ignore
  }
}

export function useNotificationStore() {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const rebuildLocalNotifications = useCallback(() => {
    if (!user) {
      setNotifications([]);
      return;
    }

    const readIds = getReadIds(user.id);
    const localNotifs: AppNotification[] = [];

    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    try {
      const raw = localStorage.getItem(`sp_streak_${user.id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if ((parsed.currentStreak || 0) > 0 && parsed.lastActiveDate !== todayStr && today.getHours() >= 14) {
          localNotifs.push({
            id: `streak_reminder_${todayStr}`,
            type: 'streak',
            title: 'Keep your streak alive!',
            subtitle: `Complete a practice set today to maintain your ${parsed.currentStreak}-day streak.`,
            href: '/exams',
            createdAt: new Date().toISOString(),
            isRead: readIds.has(`streak_reminder_${todayStr}`),
          });
        }
      }
    } catch {
      // ignore
    }

    localNotifs.push({
      id: 'offline_ready_info',
      type: 'pyq',
      title: 'Offline Question Library Ready',
      subtitle: 'Sync GitHub JSON packs or export a backup from Offline Library & Profile.',
      href: '/offline-exams',
      createdAt: '2026-08-17T00:00:00.000Z',
      isRead: readIds.has('offline_ready_info'),
    });

    setNotifications(localNotifs);
  }, [user]);

  useEffect(() => {
    rebuildLocalNotifications();
  }, [rebuildLocalNotifications]);

  const markRead = useCallback(
    (id: string) => {
      if (!user) return;
      const readIds = getReadIds(user.id);
      readIds.add(id);
      saveReadIds(user.id, readIds);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    },
    [user],
  );

  const markAllRead = useCallback(() => {
    if (!user) return;
    const readIds = getReadIds(user.id);
    setNotifications((prev) => {
      prev.forEach((n) => readIds.add(n.id));
      saveReadIds(user.id, readIds);
      return prev.map((n) => ({ ...n, isRead: true }));
    });
  }, [user]);

  const sortedNotifications = useMemo(
    () => [...notifications].sort(compareNotificationsByStatusAndTime),
    [notifications],
  );
  const unreadCount = sortedNotifications.filter((n) => !n.isRead).length;

  return { notifications: sortedNotifications, unreadCount, markRead, markAllRead, loading: false };
}
