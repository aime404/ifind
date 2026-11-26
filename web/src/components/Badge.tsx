import React from 'react';
import { useTranslation } from 'react-i18next';

interface BadgeProps {
  type?: 'lost' | 'found';
  status?: string;
  category?: string;
  variant?: 'success' | 'error' | 'warning' | 'info' | string;
  children?: React.ReactNode;
}

export const Badge: React.FC<BadgeProps> = ({ type, status, category, variant, children }) => {
  const { t } = useTranslation();

  if (variant || children) {
    const varClass =
      variant === 'success' ? 'badge-found' : variant === 'error' ? 'badge-lost' : 'badge-status-searching';
    return <span className={`badge ${varClass}`}>{children}</span>;
  }

  if (type) {
    const isLost = type === 'lost';
    return (
      <span className={`badge ${isLost ? 'badge-lost' : 'badge-found'}`}>
        {isLost ? t('reports.lost') : t('reports.found')}
      </span>
    );
  }

  if (status) {
    const statusKey = status.toLowerCase();
    return (
      <span className={`badge badge-status-${statusKey}`}>
        {t(`statuses.${statusKey}`, { defaultValue: status })}
      </span>
    );
  }

  if (category) {
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          fontSize: '0.75rem',
          padding: '0.2rem 0.5rem',
          backgroundColor: 'var(--bg-subtle)',
          color: 'var(--text-muted)',
          borderRadius: 'var(--radius-sm)',
          border: '1px solid var(--border-color)',
        }}
      >
        {t(`categories.${category}`, { defaultValue: category })}
      </span>
    );
  }

  return null;
};
