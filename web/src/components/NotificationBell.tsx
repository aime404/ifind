import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, ExternalLink } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { apiClient } from '../api/client';
import { useToast } from '../context/ToastContext';
import { getNotificationDetails } from '../utils/notificationHelpers';
import { formatRelativeTime } from '../utils/time';

export const NotificationBell: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showNotificationToast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [wiggleKey, setWiggleKey] = useState(0);
  const prevUnreadRef = useRef<number | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Poll notifications every 30 seconds and on window focus
  const { data } = useQuery({
    queryKey: ['notifications', 'bell'],
    queryFn: async () => {
      const res = await apiClient.GET('/api/notifications', {
        params: { query: { page: 1, limit: 5 } },
      });
      return res.data;
    },
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });

  const unreadCount = data?.unread_count ?? 0;
  const notifications = data?.items ?? [];

  // Trigger bell wiggle & new-notification toast when unread count increases or new unread notification arrives
  useEffect(() => {
    if (prevUnreadRef.current === null) {
      // Initial load: populate seen IDs without triggering toasts
      notifications.forEach((n) => seenIdsRef.current.add(n.id));
      prevUnreadRef.current = unreadCount;
      return;
    }

    if (unreadCount > prevUnreadRef.current) {
      setWiggleKey((k) => k + 1);

      // Find the newest unread notification not yet seen
      const newUnread = notifications.find((n) => !n.is_read && !seenIdsRef.current.has(n.id));
      if (newUnread) {
        seenIdsRef.current.add(newUnread.id);
        const details = getNotificationDetails(newUnread, t);
        showNotificationToast({
          title: details.title,
          message: details.message,
          icon: <Bell size={18} color="var(--primary)" />,
          action: {
            label: t('common.view', 'View'),
            onClick: () => handleNotificationClick(newUnread),
          },
          durationMs: 6000,
        });
      }
    }

    // Keep seen IDs updated
    notifications.forEach((n) => seenIdsRef.current.add(n.id));
    prevUnreadRef.current = unreadCount;
  }, [unreadCount, notifications, showNotificationToast, t]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const markReadMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiClient.PATCH('/api/notifications/{notification_id}/read', {
        params: { path: { notification_id: id } },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      await apiClient.POST('/api/notifications/read-all');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const handleNotificationClick = (notif: (typeof notifications)[0]) => {
    if (!notif.is_read) {
      markReadMutation.mutate(notif.id);
    }
    const details = getNotificationDetails(notif, t);
    setIsOpen(false);
    navigate(details.targetUrl);
  };

  return (
    <div style={{ position: 'relative' }} ref={dropdownRef}>
      <button
        onClick={() => setIsOpen((prev) => !prev)}
        className="btn btn-secondary btn-pill"
        style={{
          padding: '0.48rem',
          width: '36px',
          height: '36px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          backgroundColor: 'transparent',
          borderColor: 'transparent',
        }}
        title={t('nav.notifications', 'Notifications')}
        aria-label={t('nav.notifications', 'Notifications')}
        data-testid="notification-bell"
      >
        <motion.div
          key={wiggleKey}
          animate={
            wiggleKey > 0
              ? { rotate: [0, -14, 14, -10, 10, -4, 0] }
              : undefined
          }
          transition={{ duration: 0.55 }}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <Bell size={18} />
        </motion.div>

        {unreadCount > 0 && (
          <span
            data-testid="notification-badge"
            style={{
              position: 'absolute',
              top: '1px',
              right: '1px',
              backgroundColor: 'var(--color-error)',
              color: '#ffffff',
              borderRadius: '9999px',
              fontSize: '0.65rem',
              fontWeight: 700,
              minWidth: '17px',
              height: '17px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 4px',
              lineHeight: 1,
              boxShadow: '0 0 0 2px var(--bg-card)',
            }}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -6 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="card"
            style={{
              position: 'absolute',
              top: 'calc(100% + 0.55rem)',
              right: 0,
              width: '340px',
              maxHeight: '420px',
              padding: 0,
              zIndex: 250,
              backgroundColor: 'var(--bg-elevated)',
              boxShadow: 'var(--shadow-xl)',
              borderRadius: 'var(--radius-lg)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
            data-testid="notification-dropdown"
          >
            <div
              style={{
                padding: '0.75rem 1rem',
                borderBottom: '1px solid var(--border-color)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: 'var(--bg-subtle)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-main)' }}>
                  {t('notifications.title', 'Notifications')}
                </span>
                {unreadCount > 0 && (
                  <span
                    style={{
                      fontSize: '0.72rem',
                      backgroundColor: 'var(--primary-light)',
                      color: 'var(--primary-text)',
                      padding: '0.1rem 0.45rem',
                      borderRadius: '9999px',
                      fontWeight: 700,
                    }}
                  >
                    {unreadCount}
                  </span>
                )}
              </div>

              {unreadCount > 0 && (
                <button
                  onClick={() => markAllReadMutation.mutate()}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'var(--primary)',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    padding: '0.2rem 0.4rem',
                    borderRadius: 'var(--radius-sm)',
                  }}
                  title={t('notifications.markAllAsRead', 'Mark all read')}
                  data-testid="mark-all-read-btn"
                >
                  <CheckCheck size={14} />
                  <span>{t('notifications.markAllAsRead', 'Mark all read')}</span>
                </button>
              )}
            </div>

            <div style={{ overflowY: 'auto', flex: 1 }}>
              {notifications.length === 0 ? (
                <div
                  style={{
                    padding: '2rem 1rem',
                    textAlign: 'center',
                    color: 'var(--text-muted)',
                    fontSize: '0.85rem',
                  }}
                >
                  {t('notifications.empty', 'No notifications yet')}
                </div>
              ) : (
                notifications.map((notif) => {
                  const details = getNotificationDetails(notif, t);
                  return (
                    <div
                      key={notif.id}
                      onClick={() => handleNotificationClick(notif)}
                      style={{
                        padding: '0.75rem 1rem',
                        borderBottom: '1px solid var(--border-subtle)',
                        backgroundColor: notif.is_read ? 'transparent' : 'var(--primary-light)',
                        cursor: 'pointer',
                        transition: 'background-color var(--transition-fast)',
                        display: 'flex',
                        gap: '0.75rem',
                        alignItems: 'flex-start',
                      }}
                    >
                      {!notif.is_read && (
                        <span
                          style={{
                            width: '8px',
                            height: '8px',
                            borderRadius: '50%',
                            backgroundColor: 'var(--primary)',
                            marginTop: '0.35rem',
                            flexShrink: 0,
                          }}
                        />
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: '0.825rem',
                            fontWeight: notif.is_read ? 600 : 700,
                            color: 'var(--text-main)',
                            marginBottom: '0.15rem',
                          }}
                        >
                          {details.title}
                        </div>
                        <div
                          style={{
                            fontSize: '0.75rem',
                            color: 'var(--text-muted)',
                            lineHeight: 1.35,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                          }}
                        >
                          {details.message}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-subtle)', marginTop: '0.3rem' }}>
                          {formatRelativeTime(notif.created_at, t)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div
              style={{
                padding: '0.6rem 1rem',
                borderTop: '1px solid var(--border-color)',
                textAlign: 'center',
                backgroundColor: 'var(--bg-subtle)',
              }}
            >
              <Link
                to="/notifications"
                onClick={() => setIsOpen(false)}
                style={{
                  fontSize: '0.8rem',
                  color: 'var(--primary)',
                  fontWeight: 600,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                }}
              >
                <span>{t('notifications.viewAll', 'View all notifications')}</span>
                <ExternalLink size={13} />
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
