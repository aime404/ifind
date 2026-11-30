import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Compass, FileText, GitCompare, MessageSquare, User, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const BottomTabBar: React.FC = () => {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) return null;

  const hideFloatingAdd =
    location.pathname.startsWith('/reports/create') || location.pathname.startsWith('/chat/');

  const tabs = [
    { to: '/reports', icon: Compass, label: t('nav.browseShort', 'Browse') },
    { to: '/my-reports', icon: FileText, label: t('nav.myShort', 'My Items') },
    { to: '/matches', icon: GitCompare, label: t('nav.matches', 'Matches') },
    { to: '/chat', icon: MessageSquare, label: t('nav.chat', 'Chat') },
    { to: '/profile', icon: User, label: t('nav.profileShort', 'Profile') },
  ];

  return (
    <>
      {/* Floating '+' Create Report Button */}
      {!hideFloatingAdd && (
        <Link
          to="/reports/create"
          className="mobile-bottom-bar"
          aria-label={t('nav.createReport', 'Report an Item')}
          style={{
            position: 'fixed',
            bottom: '4.45rem',
            right: '0.9rem',
            width: '48px',
            height: '48px',
            borderRadius: '50%',
            background: 'var(--primary-gradient)',
            color: '#ffffff',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: 'var(--shadow-lg)',
            zIndex: 130,
            textDecoration: 'none',
          }}
        >
          <Plus size={22} strokeWidth={2.5} />
        </Link>
      )}

      {/* Bottom Tab Bar (< 768px) */}
      <nav
        className="mobile-bottom-bar glass-surface"
        aria-label={t('nav.mobileNav', 'Mobile navigation')}
        style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          height: '4rem',
          zIndex: 120,
          borderTop: '1px solid var(--border-color)',
          borderBottom: 'none',
          borderLeft: 'none',
          borderRight: 'none',
          justifyContent: 'space-around',
          alignItems: 'center',
          padding: '0 0.25rem',
        }}
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = location.pathname.startsWith(tab.to);
          return (
            <Link
              key={tab.to}
              to={tab.to}
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.2rem',
                color: active ? 'var(--primary)' : 'var(--text-muted)',
                fontWeight: active ? 700 : 500,
                fontSize: '0.675rem',
                textDecoration: 'none',
                padding: '0.35rem 0.15rem',
                whiteSpace: 'nowrap',
              }}
            >
              <Icon size={19} strokeWidth={active ? 2.4 : 2} />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
};
