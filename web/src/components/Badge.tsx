import React from 'react';
import { useTranslation } from 'react-i18next';

interface BadgeProps {
  type?: 'lost' | 'found';
  status?: string;
  category?: string;
  variant?: 'success' | 'error' | 'warning' | 'info' | string;
  frosted?: boolean;
  children?: React.ReactNode;
}

export const Badge: React.FC<BadgeProps> = ({
  type,
  status,
  category,
  variant,
  frosted = false,
  children,
}) => {
  const { t } = useTranslation();
  const frostCls = frosted ? ' badge-frosted' : '';

  if (variant || children) {
    const varClass =
      variant === 'success'
        ? 'badge-found'
        : variant === 'error'
        ? 'badge-lost'
        : variant === 'warning'
        ? 'badge-status-matched'
        : 'badge-status-submitted';
    return <span className={`badge${frostCls} ${varClass}`}>{children}</span>;
  }

  if (type) {
    const isLost = type === 'lost';
    return (
      <span className={`badge${frostCls} ${isLost ? 'badge-lost' : 'badge-found'}`}>
        {isLost ? t('reports.lost') : t('reports.found')}
      </span>
    );
  }

  if (status) {
    const statusKey = status.toLowerCase();
    return (
      <span className={`badge${frostCls} badge-status-${statusKey}`}>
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
          fontSize: '0.72rem',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          color: 'var(--primary)',
        }}
      >
        {t(`categories.${category}`, { defaultValue: category })}
      </span>
    );
  }

  return null;
};
