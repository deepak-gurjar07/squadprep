import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Bell, CheckCheck, Download, Loader2 } from 'lucide-react';
import type { AppNotification } from '@/hooks/useNotifications';
import { useNotifications } from '@/context/useNotifications';
import NotificationIcon from '@/components/notifications/NotificationIcon';
import NotificationDetails from '@/components/notifications/NotificationDetails';
import LatexRenderer from '@/components/LatexRenderer';
import { relativeNotificationTime } from '@/lib/notification-display';
import { downloadLocalDatabaseBackup } from '@/lib/offline/backup';
import { toast } from 'sonner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export default function NotificationBell() {
  const { notifications, unreadCount, markRead, markAllRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const [pulse, setPulse] = useState(false);
  const [savingBackup, setSavingBackup] = useState(false);
  const prevUnread = useRef(unreadCount);
  const navigate = useNavigate();

  useEffect(() => {
    if (unreadCount > 0 && prevUnread.current === 0) {
      setPulse(true);
      const timeout = setTimeout(() => setPulse(false), 1200);
      prevUnread.current = unreadCount;
      return () => clearTimeout(timeout);
    }
    prevUnread.current = unreadCount;
  }, [unreadCount]);

  const handleNotificationClick = (notification: AppNotification) => {
    markRead(notification.id);
    setOpen(false);
    navigate(notification.href);
  };

  const handleQuickBackup = async (e: React.MouseEvent, notification: AppNotification) => {
    e.stopPropagation();
    setSavingBackup(true);
    try {
      const { filename, bytes } = await downloadLocalDatabaseBackup();
      markRead(notification.id);
      const kb = Math.max(1, Math.round(bytes / 1024));
      toast.success(`Backup saved (${filename}, ${kb} KB). Your progress is safe!`);
      setOpen(false);
    } catch (err) {
      console.error('Bell quick backup failed:', err);
      toast.error('Could not save backup file. Try again from Profile.');
    } finally {
      setSavingBackup(false);
    }
  };

  const handleViewAll = () => {
    setOpen(false);
    navigate('/notifications');
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          id="notification-bell"
          aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
          className="relative rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span
              className={`absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white shadow-sm transition-transform ${
                pulse ? 'scale-125' : 'scale-100'
              }`}
            >
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-80 overflow-hidden p-0 sm:w-96" sideOffset={8}>
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">Notifications</h3>
          {unreadCount > 0 && (
            <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
              {unreadCount} new
            </span>
          )}
        </div>

        <div className="max-h-[360px] overflow-y-auto">
          {notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-10">
              <CheckCheck className="h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">You&apos;re all caught up.</p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {notifications.map((notification) => (
                <li key={notification.id}>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => handleNotificationClick(notification)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleNotificationClick(notification);
                      }
                    }}
                    className={`flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 ${
                      !notification.isRead ? 'bg-blue-50/50 dark:bg-blue-950/20' : ''
                    }`}
                  >
                    <NotificationIcon type={notification.type} />
                    <div className="min-w-0 flex-1">
                      <p className={`break-words text-sm leading-snug ${
                        !notification.isRead
                          ? 'font-semibold text-foreground'
                          : 'font-medium text-muted-foreground'
                      }`}>
                        <LatexRenderer content={notification.title} as="span" />
                      </p>
                      <NotificationDetails
                        notification={notification}
                        compact
                        className="mt-1"
                      />
                      {notification.type === 'backup_reminder' && (
                        <div className="mt-2">
                          <button
                            type="button"
                            disabled={savingBackup}
                            onClick={(e) => void handleQuickBackup(e, notification)}
                            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
                          >
                            {savingBackup ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Download className="h-3 w-3" />
                            )}
                            Save Backup (.json)
                          </button>
                        </div>
                      )}
                      {notification.type === 'goal_reminder' && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              markRead(notification.id);
                              setOpen(false);
                              navigate('/exams');
                            }}
                            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                          >
                            Start Practice
                            <ArrowRight className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              markRead(notification.id);
                              setOpen(false);
                              navigate('/goals');
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                          >
                            View Goals
                          </button>
                        </div>
                      )}
                      <div className="mt-1.5 flex items-center gap-2">
                        <p className="text-xs text-muted-foreground/60">
                          {relativeNotificationTime(notification.createdAt)}
                        </p>
                        <span className={`rounded-full px-1.5 py-0.5 font-mono text-[8px] font-semibold uppercase tracking-[0.06em] ${
                          notification.isRead
                            ? 'bg-muted text-muted-foreground'
                            : 'bg-primary text-primary-foreground'
                        }`}>
                          {notification.isRead ? 'Opened' : 'New'}
                        </span>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5">
          {notifications.length > 0 ? (
            <button
              type="button"
              onClick={markAllRead}
              disabled={unreadCount === 0}
              className="text-xs text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
            >
              Mark all as read
            </button>
          ) : <span />}
          <button
            type="button"
            onClick={handleViewAll}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary transition-colors hover:text-primary/80"
          >
            View all
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
