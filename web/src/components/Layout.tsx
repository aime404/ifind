import React from 'react';
import { Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Navbar } from './Navbar';
import { BottomTabBar } from './BottomTabBar';
import { ToastContainer } from './Toast';

export const Layout: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100vh',
        backgroundColor: 'var(--bg-page)',
      }}
    >
      <Navbar />
      <main className="main-content-pad" style={{ flex: 1 }}>
        <Outlet />
      </main>
      <footer
        style={{
          borderTop: '1px solid var(--border-color)',
          backgroundColor: 'var(--bg-card)',
          padding: '1.75rem 0',
          color: 'var(--text-muted)',
          fontSize: '0.84rem',
          textAlign: 'center',
        }}
      >
        <div className="container">
          <p>
            © {new Date().getFullYear()} iFind — {t('common.footerTagline', 'Campus Lost & Found System')}.
          </p>
        </div>
      </footer>
      <BottomTabBar />
      <ToastContainer />
    </div>
  );
};
