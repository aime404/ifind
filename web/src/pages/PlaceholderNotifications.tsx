import React from 'react';
import { useTranslation } from 'react-i18next';
import { Bell } from 'lucide-react';

export const PlaceholderNotifications: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div className="fade-in" style={{ maxWidth: '580px', margin: '0 auto' }}>
      <div style={{ marginBottom: '1.75rem' }}>
        <h1 style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--text-main)', letterSpacing: '-0.02em', marginBottom: '0.35rem' }}>
          {t('common.notificationsPlaceholderTitle')}
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>
          {t('common.notificationsPlaceholderDesc')}
        </p>
      </div>

      <div
        className="card"
        style={{
          textAlign: 'center',
          padding: '3rem 1.5rem',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '1rem',
        }}
      >
        <div
          style={{
            width: '56px',
            height: '56px',
            borderRadius: '50%',
            backgroundColor: 'var(--primary-light)',
            color: 'var(--primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Bell size={28} />
        </div>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', maxWidth: '400px' }}>
          {t('common.notificationsPlaceholderDesc')}
        </p>
      </div>
    </div>
  );
};
