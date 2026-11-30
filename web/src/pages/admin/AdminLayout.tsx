import React from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard,
  FileText,
  GitCompare,
  Users,
  ScrollText,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { PageTransition } from '../../components/Motion';

export const AdminLayout: React.FC = () => {
  const { t } = useTranslation();

  const navItems = [
    { to: '/admin', end: true, icon: LayoutDashboard, label: t('admin.navOverview', 'Overview') },
    { to: '/admin/reports', end: false, icon: FileText, label: t('admin.navReports', 'Reports') },
    { to: '/admin/matches', end: false, icon: GitCompare, label: t('admin.navMatches', 'Matches') },
    { to: '/admin/users', end: false, icon: Users, label: t('admin.navUsers', 'Users') },
    { to: '/admin/audit-logs', end: false, icon: ScrollText, label: t('admin.navAuditLog', 'Audit Log') },
    { to: '/admin/system', end: false, icon: Settings, label: t('admin.navSystem', 'System') },
  ];

  return (
    <PageTransition>
      <div className="container" style={{ paddingTop: '2rem' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.65rem',
          marginBottom: '1.5rem',
        }}
      >
        <div
          style={{
            width: '36px',
            height: '36px',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--primary-light)',
            color: 'var(--primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ShieldCheck size={20} />
        </div>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.2 }}>
            {t('admin.dashboardTitle', 'Admin Dashboard')}
          </h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            {t('admin.dashboardSubtitle', 'Moderation, matching oversight, users, and audit trail')}
          </p>
        </div>
      </div>

      <div className="admin-shell">
        <aside className="admin-sidebar" aria-label={t('admin.sidebarLabel', 'Admin navigation')}>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `admin-nav-link${isActive ? ' active' : ''}`}
              >
                <Icon size={17} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </aside>

        <section className="admin-content">
          <Outlet />
        </section>
      </div>
      </div>
    </PageTransition>
  );
};
