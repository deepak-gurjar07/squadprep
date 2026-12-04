import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/offline/db';
import { getBackupHealth } from '@/lib/offline/storageHealth';
import { getGoalBellReminder, GOALS_UPDATED_EVENT } from '@/lib/goals/studyGoals';
import { compareNotificationsByStatusAndTime } from '@/lib/notification-display';

export type NotificationType =
  | 'ca_digest'
  | 'pyq'
  | 'mock'
  | 'streak'
  | 'report_resolved'
  | 'backup_reminder'
  | 'goal_reminder';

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

  const rebuildLocalNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      return;
    }

    const readIds = getReadIds(user.id);
    const localNotifs: AppNotification[] = [];

    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    // 1. Smart Backup Reminder (triggers when user has unsaved tests or overdue backup)
    try {
      const totalAttempts = await db.attempts.count();
      const backupHealth = getBackupHealth(totalAttempts);
      if (backupHealth.shouldNudge && backupHealth.nudgeReason) {
        const lastKey = backupHealth.lastBackupAt ? backupHealth.lastBackupAt.slice(0, 10) : 'never';
        const bucket = Math.floor(totalAttempts / 5);
        const notifId = `backup_reminder_${lastKey}_${bucket}`;
        localNotifs.push({
          id: notifId,
          type: 'backup_reminder',
          title: 'Time to back up your progress',
          subtitle: `${backupHealth.nudgeReason} Save a quick backup file so you never lose your scores.`,
          href: '/profile',
          createdAt: new Date().toISOString(),
          isRead: readIds.has(notifId),
        });
      }
    } catch {
      // ignore IndexedDB errors
    }

    // 2. Daily Study Goal Reminder (clears automatically once today's target is met)
    try {
      const goalReminder = await getGoalBellReminder(today);
      if (goalReminder) {
        localNotifs.push({
          id: goalReminder.id,
          type: 'goal_reminder',
          title: goalReminder.title,
          subtitle: goalReminder.subtitle,
          href: goalReminder.href,
          createdAt: new Date().toISOString(),
          isRead: readIds.has(goalReminder.id),
        });
      }
    } catch {
      // ignore
    }

    // 3. Daily Study Streak Reminder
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

    // 3. Offline Library Welcome Info
    localNotifs.push({
      id: 'offline_ready_info',
      type: 'pyq',
      title: 'Offline Question Library Ready',
      subtitle: 'Download question packs for offline practice or save a backup anytime from Profile.',
      href: '/offline-exams',
      createdAt: '2026-08-17T00:00:00.000Z',
      isRead: readIds.has('offline_ready_info'),
    });

    setNotifications(localNotifs);
  }, [user]);

  useEffect(() => {
    void rebuildLocalNotifications();
    const onRefresh = () => void rebuildLocalNotifications();
    window.addEventListener('squadprep:backup-updated', onRefresh);
    window.addEventListener('squadprep:data-restored', onRefresh);
    window.addEventListener('squadprep:streak-updated', onRefresh);
    window.addEventListener('squadprep:attempt-saved', onRefresh);
    window.addEventListener(GOALS_UPDATED_EVENT, onRefresh);
    window.addEventListener('recall:changed', onRefresh);
    window.addEventListener('focus', onRefresh);
    return () => {
      window.removeEventListener('squadprep:backup-updated', onRefresh);
      window.removeEventListener('squadprep:data-restored', onRefresh);
      window.removeEventListener('squadprep:streak-updated', onRefresh);
      window.removeEventListener('squadprep:attempt-saved', onRefresh);
      window.removeEventListener(GOALS_UPDATED_EVENT, onRefresh);
      window.removeEventListener('recall:changed', onRefresh);
      window.removeEventListener('focus', onRefresh);
    };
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
