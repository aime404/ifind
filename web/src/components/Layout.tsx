import React from 'react';
import { Outlet } from 'react-router-dom';
import { Navbar } from './Navbar';
import { ToastContainer } from './Toast';

export const Layout: React.FC = () => {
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
      <main
        style={{
          flex: 1,
          padding: '2rem 0 4rem',
        }}
      >
        <div className="container">
          <Outlet />
        </div>
      </main>
      <footer
        style={{
          borderTop: '1px solid var(--border-color)',
          backgroundColor: 'var(--bg-card)',
          padding: '1.75rem 0',
          color: 'var(--text-muted)',
          fontSize: '0.85rem',
          textAlign: 'center',
        }}
      >
        <div className="container">
          <p>© {new Date().getFullYear()} iFind - Campus Lost & Found System. All rights reserved.</p>
        </div>
      </footer>
      <ToastContainer />
    </div>
  );
};
