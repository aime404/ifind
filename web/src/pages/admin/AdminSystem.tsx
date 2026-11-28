import React from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Sliders, Mail, Bell, Globe } from 'lucide-react';
import { apiClient, extractErrorMessage } from '../../api/client';
import { Badge } from '../../components/Badge';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { EmptyState } from '../../components/EmptyState';

export const AdminSystem: React.FC = () => {
  const { t } = useTranslation();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin', 'system'],
    queryFn: async () => {
      const res = await apiClient.GET('/api/admin/system');
      if (!res.data) {
        throw (res as { error?: unknown }).error ?? new Error('Failed to load system info');
      }
      return res.data;
    },
  });

  if (isLoading) {
    return <LoadingSkeleton height="240px" borderRadius="var(--radius-lg)" />;
  }

  if (isError || !data) {
    return (
      <EmptyState
        title={t('common.errorOccurred', 'Error')}
        description={extractErrorMessage(error)}
        action={
          <button className="btn btn-secondary" onClick={() => refetch()}>
            {t('common.refresh', 'Retry')}
          </button>
        }
      />
    );
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.25rem' }}>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-muted)', fontSize: '0.85rem', fontWeight: 600 }}>
          <Sliders size={18} style={{ color: 'var(--primary)' }} />
          <span>{t('admin.matchThreshold', 'Match Threshold')}</span>
        </div>
        <div style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text-main)' }}>
          {Math.round(data.match_threshold * 100)}%
        </div>
        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          ({data.match_threshold.toFixed(2)})
        </div>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-muted)', fontSize: '0.85rem', fontWeight: 600 }}>
          <Mail size={18} style={{ color: 'var(--primary)' }} />
          <span>{t('admin.smtpConfigured', 'SMTP Email Delivery')}</span>
        </div>
        <div>
          <Badge variant={data.smtp_configured ? 'success' : 'warning'}>
            {data.smtp_configured ? t('admin.yes', 'Yes') : t('admin.no', 'No')}
          </Badge>
        </div>
        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          {data.smtp_configured
            ? t('admin.smtpActiveDesc', 'Outbound email notifications are active.')
            : t('admin.smtpInactiveDesc', 'SMTP password is not configured; emails are skipped.')}
        </div>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-muted)', fontSize: '0.85rem', fontWeight: 600 }}>
          <Bell size={18} style={{ color: 'var(--primary)' }} />
          <span>{t('admin.notificationCounts', 'Notification Counts')}</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.9rem' }}>
          <div>
            {t('admin.notifTotal', 'Total')}: <strong>{data.notification_counts?.total ?? 0}</strong>
          </div>
          <div>
            {t('admin.notifUnread', 'Unread')}: <strong>{data.notification_counts?.unread ?? 0}</strong>
          </div>
          <div>
            {t('admin.notifEmailSent', 'Emails Sent')}: <strong>{data.notification_counts?.email_sent ?? 0}</strong>
          </div>
        </div>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-muted)', fontSize: '0.85rem', fontWeight: 600 }}>
          <Globe size={18} style={{ color: 'var(--primary)' }} />
          <span>{t('admin.corsOrigins', 'Allowed CORS Origins')}</span>
        </div>
        <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.825rem', color: 'var(--text-main)' }}>
          {(data.cors_origins || []).map((origin) => (
            <li key={origin}>
              <code>{origin}</code>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
