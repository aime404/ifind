import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShieldAlert } from 'lucide-react';

export const Forbidden: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div
      className="fade-in"
      style={{
        minHeight: '60vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem',
      }}
      data-testid="forbidden-page"
    >
      <div
        className="card"
        style={{
          maxWidth: '480px',
          textAlign: 'center',
          padding: '3rem 2rem',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '1rem',
        }}
      >
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            backgroundColor: 'var(--status-lost-bg)',
            color: 'var(--status-lost-text)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ShieldAlert size={32} />
        </div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text-main)' }}>
          {t('admin.forbiddenTitle', '403 - Access Denied')}
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>
          {t('admin.forbiddenDesc', 'You do not have administrator permissions to access this area.')}
        </p>
        <Link to="/reports" className="btn btn-primary" style={{ marginTop: '0.5rem' }}>
          {t('common.goHome', 'Back to Home')}
        </Link>
      </div>
    </div>
  );
};
