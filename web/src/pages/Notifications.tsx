import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, CheckCheck, ChevronLeft, ChevronRight, Inbox } from 'lucide-react';
import { apiClient } from '../api/client';
import { LoadingSkeleton } from '../components/LoadingSkeleton';
import { EmptyState } from '../components/EmptyState';
import { getNotificationDetails } from '../utils/notificationHelpers';

export const Notifications: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const limit = 20;

  const { data, isLoading } = useQuery({
    queryKey: ['notifications', 'page', page],
    queryFn: async () => {
      const res = await apiClient.GET('/api/notifications', {
        params: { query: { page, limit } },
      });
      return res.data;
    },
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });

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

  const notifications = data?.items ?? [];
  const totalPages = data?.total_pages ?? 1;
  const unreadCount = data?.unread_count ?? 0;

  const handleNotificationClick = (notif: (typeof notifications)[0]) => {
    if (!notif.is_read) {
      markReadMutation.mutate(notif.id);
    }
    const details = getNotificationDetails(notif, t);
    navigate(details.targetUrl);
  };

  const formatDate = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoString;
    }
  };

  return (
    <div className="container" style={{ padding: '2rem 1rem', maxWidth: '800px', margin: '0 auto' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--primary-light)',
              color: 'var(--primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Bell size={22} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              {t('notifications.title', 'Notifications')}
            </h1>
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              {unreadCount > 0
                ? t('notifications.unreadSubtitle', { count: unreadCount, defaultValue: `You have ${unreadCount} unread notification(s)` })
                : t('notifications.allCaughtUp', 'You are all caught up!')}
            </p>
          </div>
        </div>

        {unreadCount > 0 && (
          <button
            onClick={() => markAllReadMutation.mutate()}
            disabled={markAllReadMutation.isPending}
            className="btn btn-secondary"
            style={{ fontSize: '0.85rem' }}
          >
            <CheckCheck size={16} />
            <span>{t('notifications.markAllAsRead', 'Mark all as read')}</span>
          </button>
        )}
      </div>

      {/* Main Content */}
      {isLoading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="card" style={{ padding: '1.25rem' }}>
              <LoadingSkeleton width="40%" height="20px" style={{ marginBottom: '0.5rem' }} />
              <LoadingSkeleton width="90%" height="16px" style={{ marginBottom: '0.5rem' }} />
              <LoadingSkeleton width="20%" height="14px" />
            </div>
          ))}
        </div>
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={<Inbox size={28} />}
          title={t('notifications.emptyTitle', 'No notifications')}
          description={t('notifications.emptyDescription', 'You do not have any notifications yet. Updates on report matches and messages will appear here.')}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {notifications.map((notif) => {
            const details = getNotificationDetails(notif, t);
            return (
              <div
                key={notif.id}
                className="card"
                onClick={() => handleNotificationClick(notif)}
                style={{
                  padding: '1.25rem',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '1rem',
                  cursor: 'pointer',
                  borderColor: notif.is_read ? 'var(--border-color)' : 'var(--primary-border)',
                  backgroundColor: notif.is_read ? 'var(--bg-card)' : 'var(--primary-light)',
                  transition: 'transform var(--transition-fast), box-shadow var(--transition-fast)',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = 'translateY(-1px)';
                  e.currentTarget.style.boxShadow = 'var(--shadow-md)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'none';
                  e.currentTarget.style.boxShadow = 'none';
                }}
              >
                {!notif.is_read ? (
                  <span
                    style={{
                      width: '10px',
                      height: '10px',
                      borderRadius: '50%',
                      backgroundColor: 'var(--primary)',
                      marginTop: '0.4rem',
                      flexShrink: 0,
                    }}
                  />
                ) : (
                  <span
                    style={{
                      width: '10px',
                      height: '10px',
                      borderRadius: '50%',
                      backgroundColor: 'transparent',
                      marginTop: '0.4rem',
                      flexShrink: 0,
                    }}
                  />
                )}

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      marginBottom: '0.25rem',
                    }}
                  >
                    <h3
                      style={{
                        margin: 0,
                        fontSize: '0.95rem',
                        fontWeight: notif.is_read ? 600 : 700,
                        color: 'var(--text-main)',
                      }}
                    >
                      {details.title}
                    </h3>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', flexShrink: 0 }}>
                      {formatDate(notif.created_at)}
                    </span>
                  </div>

                  <p
                    style={{
                      margin: '0 0 0.5rem 0',
                      fontSize: '0.875rem',
                      color: 'var(--text-muted)',
                      lineHeight: 1.45,
                    }}
                  >
                    {details.message}
                  </p>
                </div>

                {!notif.is_read && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      markReadMutation.mutate(notif.id);
                    }}
                    className="btn btn-secondary"
                    style={{
                      padding: '0.4rem 0.6rem',
                      fontSize: '0.75rem',
                      flexShrink: 0,
                    }}
                    title={t('notifications.markRead', 'Mark as read')}
                  >
                    <Check size={14} />
                    <span>{t('notifications.markRead', 'Mark read')}</span>
                  </button>
                )}
              </div>
            );
          })}

          {/* Pagination */}
          {totalPages > 1 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                marginTop: '1.5rem',
              }}
            >
              <button
                className="btn btn-secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                style={{ padding: '0.5rem 0.75rem' }}
              >
                <ChevronLeft size={16} />
                <span>{t('common.prev', 'Previous')}</span>
              </button>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                {page} / {totalPages}
              </span>
              <button
                className="btn btn-secondary"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                style={{ padding: '0.5rem 0.75rem' }}
              >
                <span>{t('common.next', 'Next')}</span>
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
