import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Sparkles,
  CheckCircle2,
  Heart,
  XCircle,
  MessageSquare,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { LoadingSkeleton } from '../components/LoadingSkeleton';
import { EmptyState } from '../components/EmptyState';
import { PageTransition, StaggerGrid, StaggerItem } from '../components/Motion';
import { getNotificationDetails } from '../utils/notificationHelpers';
import { formatRelativeTime } from '../utils/time';

const getTypeIcon = (type: string) => {
  switch (type) {
    case 'match_found':
      return { Icon: Sparkles, bg: 'var(--amber-bg)', color: 'var(--amber-text)' };
    case 'match_confirmed':
    case 'report_resolved':
      return { Icon: CheckCircle2, bg: 'var(--status-resolved-bg)', color: 'var(--status-resolved-text)' };
    case 'match_interest':
      return { Icon: Heart, bg: 'var(--primary-light)', color: 'var(--primary)' };
    case 'match_rejected':
    case 'match_cancelled':
      return { Icon: XCircle, bg: 'var(--status-lost-bg)', color: 'var(--status-lost-text)' };
    case 'new_message':
    case 'chat_message':
      return { Icon: MessageSquare, bg: 'var(--status-submitted-bg)', color: 'var(--status-submitted-text)' };
    default:
      return { Icon: Bell, bg: 'var(--primary-light)', color: 'var(--primary)' };
  }
};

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

  return (
    <PageTransition>
      <div className="container" style={{ padding: '2rem 1.25rem', maxWidth: '820px', margin: '0 auto' }}>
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div
              style={{
                width: '44px',
                height: '44px',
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
              <h1 style={{ fontSize: '1.6rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                {t('notifications.title', 'Notifications')}
              </h1>
              <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                {unreadCount > 0
                  ? t('notifications.unreadSubtitle', {
                      count: unreadCount,
                      defaultValue: `You have ${unreadCount} unread notification(s)`,
                    })
                  : t('notifications.allCaughtUp', 'You are all caught up!')}
              </p>
            </div>
          </div>

          {unreadCount > 0 && (
            <button
              onClick={() => markAllReadMutation.mutate()}
              disabled={markAllReadMutation.isPending}
              className="btn btn-secondary btn-pill"
              style={{ fontSize: '0.85rem' }}
            >
              <CheckCheck size={16} />
              <span>{t('notifications.markAllAsRead', 'Mark all as read')}</span>
            </button>
          )}
        </div>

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
            description={t(
              'notifications.emptyDescription',
              'You do not have any notifications yet. Updates on report matches and messages will appear here.'
            )}
          />
        ) : (
          <StaggerGrid style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {notifications.map((notif) => {
              const details = getNotificationDetails(notif, t);
              const { Icon, bg, color } = getTypeIcon(notif.type);
              return (
                <StaggerItem key={notif.id}>
                  <div
                    className="card card-hover"
                    onClick={() => handleNotificationClick(notif)}
                    style={{
                      padding: '1.15rem 1.25rem',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '0.95rem',
                      cursor: 'pointer',
                      borderColor: notif.is_read ? 'var(--border-color)' : 'var(--primary-border)',
                      backgroundColor: notif.is_read ? 'var(--bg-card)' : 'var(--primary-light)',
                    }}
                  >
                    <div
                      style={{
                        width: '38px',
                        height: '38px',
                        borderRadius: 'var(--radius-full)',
                        backgroundColor: bg,
                        color,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        position: 'relative',
                      }}
                    >
                      <Icon size={18} />
                      {!notif.is_read && (
                        <span
                          style={{
                            position: 'absolute',
                            top: '-1px',
                            right: '-1px',
                            width: '10px',
                            height: '10px',
                            borderRadius: '50%',
                            backgroundColor: 'var(--primary)',
                            boxShadow: '0 0 0 2px var(--bg-card)',
                          }}
                        />
                      )}
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.5rem',
                          marginBottom: '0.2rem',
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
                          {formatRelativeTime(notif.created_at, t)}
                        </span>
                      </div>

                      <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                        {details.message}
                      </p>
                    </div>

                    {!notif.is_read && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          markReadMutation.mutate(notif.id);
                        }}
                        className="btn btn-secondary btn-pill"
                        style={{ padding: '0.4rem 0.65rem', fontSize: '0.75rem', flexShrink: 0 }}
                        title={t('notifications.markRead', 'Mark as read')}
                      >
                        <Check size={14} />
                      </button>
                    )}
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerGrid>
        )}

        {totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '1rem', marginTop: '2rem' }}>
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="btn btn-secondary btn-pill"
            >
              <ChevronLeft size={16} />
              <span>{t('common.prev', 'Previous')}</span>
            </button>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              {t('pagination.page', { current: page, total: totalPages, defaultValue: `Page ${page} of ${totalPages}` })}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="btn btn-secondary btn-pill"
            >
              <span>{t('common.next', 'Next')}</span>
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
    </PageTransition>
  );
};
