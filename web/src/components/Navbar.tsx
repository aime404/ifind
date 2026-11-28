import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  Compass,
  FileText,
  PlusCircle,
  Sun,
  Moon,
  Laptop,
  LogOut,
  User as UserIcon,
  Globe,
  Menu,
  X,
  GitCompare,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react';
import { NotificationBell } from './NotificationBell';

export const Navbar: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { user, isAuthenticated, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isUserDropdownOpen, setIsUserDropdownOpen] = useState(false);
  const [isLangDropdownOpen, setIsLangDropdownOpen] = useState(false);

  const userDropdownRef = useRef<HTMLDivElement>(null);
  const langDropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (userDropdownRef.current && !userDropdownRef.current.contains(event.target as Node)) {
        setIsUserDropdownOpen(false);
      }
      if (langDropdownRef.current && !langDropdownRef.current.contains(event.target as Node)) {
        setIsLangDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Close mobile menu on route change
  useEffect(() => {
    setIsMenuOpen(false);
  }, [location.pathname]);

  const handleLanguageChange = (lang: string) => {
    i18n.changeLanguage(lang);
    localStorage.setItem('ifind_language', lang);
    setIsLangDropdownOpen(false);
  };

  const handleThemeCycle = () => {
    if (theme === 'light') setTheme('dark');
    else if (theme === 'dark') setTheme('system');
    else setTheme('light');
  };

  const getInitials = (name: string) => {
    if (!name) return 'U';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const isActive = (path: string) => {
    if (path === '/reports') {
      return location.pathname === '/reports' || location.pathname === '/';
    }
    return location.pathname.startsWith(path);
  };

  return (
    <header
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 100,
        backgroundColor: 'var(--bg-card)',
        borderBottom: '1px solid var(--border-color)',
        transition: 'background-color var(--transition-normal), border-color var(--transition-normal)',
      }}
    >
      <div
        className="container"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          height: '4.25rem',
          gap: '1rem',
        }}
      >
        {/* Brand Logo */}
        <Link
          to="/reports"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            textDecoration: 'none',
            color: 'var(--text-main)',
            fontWeight: 800,
            fontSize: '1.35rem',
            letterSpacing: '-0.02em',
          }}
        >
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <Compass size={22} />
          </div>
          <span>
            i<span style={{ color: 'var(--primary)' }}>Find</span>
          </span>
        </Link>

        {/* Desktop Nav Links */}
        <nav
          style={{
            display: 'none',
            alignItems: 'center',
            gap: '0.5rem',
          }}
          className="desktop-nav"
        >
          <Link
            to="/reports"
            className="btn btn-secondary"
            style={{
              backgroundColor: isActive('/reports') ? 'var(--primary-light)' : 'transparent',
              borderColor: isActive('/reports') ? 'var(--primary-border)' : 'transparent',
              color: isActive('/reports') ? 'var(--primary-text)' : 'var(--text-main)',
              fontSize: '0.875rem',
            }}
          >
            <Compass size={16} />
            {t('nav.browse', 'Browse')}
          </Link>

          {isAuthenticated && (
            <>
              <Link
                to="/my-reports"
                className="btn btn-secondary"
                style={{
                  backgroundColor: isActive('/my-reports') ? 'var(--primary-light)' : 'transparent',
                  borderColor: isActive('/my-reports') ? 'var(--primary-border)' : 'transparent',
                  color: isActive('/my-reports') ? 'var(--primary-text)' : 'var(--text-main)',
                  fontSize: '0.875rem',
                }}
              >
                <FileText size={16} />
                {t('nav.myReports', 'My Reports')}
              </Link>

              <Link
                to="/matches"
                className="btn btn-secondary"
                style={{
                  backgroundColor: isActive('/matches') ? 'var(--primary-light)' : 'transparent',
                  borderColor: isActive('/matches') ? 'var(--primary-border)' : 'transparent',
                  color: isActive('/matches') ? 'var(--primary-text)' : 'var(--text-main)',
                  fontSize: '0.875rem',
                }}
              >
                <GitCompare size={16} />
                {t('nav.matches', 'Matches')}
              </Link>

              <Link
                to="/chat"
                className="btn btn-secondary"
                style={{
                  backgroundColor: isActive('/chat') ? 'var(--primary-light)' : 'transparent',
                  borderColor: isActive('/chat') ? 'var(--primary-border)' : 'transparent',
                  color: isActive('/chat') ? 'var(--primary-text)' : 'var(--text-main)',
                  fontSize: '0.875rem',
                }}
              >
                <MessageSquare size={16} />
                {t('nav.chat', 'Chat')}
              </Link>

              {user?.role === 'admin' && (
                <Link
                  to="/admin"
                  className="btn btn-secondary"
                  style={{
                    backgroundColor: isActive('/admin') ? 'var(--primary-light)' : 'transparent',
                    borderColor: isActive('/admin') ? 'var(--primary-border)' : 'transparent',
                    color: isActive('/admin') ? 'var(--primary-text)' : 'var(--text-main)',
                    fontSize: '0.875rem',
                  }}
                >
                  <ShieldCheck size={16} />
                  {t('nav.admin', 'Admin')}
                </Link>
              )}
            </>
          )}
        </nav>

        {/* Actions / Right side */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          {/* Report an Item button */}
          <Link
            to="/reports/create"
            className="btn btn-primary"
            style={{
              display: 'none',
              padding: '0.55rem 1rem',
              fontSize: '0.85rem',
            }}
            id="desktop-create-btn"
          >
            <PlusCircle size={16} />
            {t('nav.createReport', 'Report Item')}
          </Link>

          {/* Language Switcher */}
          <div style={{ position: 'relative' }} ref={langDropdownRef}>
            <button
              onClick={() => setIsLangDropdownOpen(!isLangDropdownOpen)}
              className="btn btn-secondary"
              style={{
                padding: '0.5rem 0.65rem',
                fontSize: '0.825rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
              title="Change language"
              aria-label="Change language"
            >
              <Globe size={16} />
              <span style={{ fontWeight: 700, textTransform: 'uppercase' }}>
                {i18n.language.substring(0, 2)}
              </span>
            </button>

            {isLangDropdownOpen && (
              <div
                className="card fade-in"
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 0.5rem)',
                  right: 0,
                  padding: '0.35rem',
                  minWidth: '130px',
                  zIndex: 200,
                  boxShadow: 'var(--shadow-lg)',
                }}
              >
                {[
                  { code: 'en', label: 'English' },
                  { code: 'fr', label: 'Français' },
                  { code: 'rw', label: 'Kinyarwanda' },
                ].map((item) => (
                  <button
                    key={item.code}
                    onClick={() => handleLanguageChange(item.code)}
                    style={{
                      display: 'block',
                      width: '100%',
                      textAlign: 'left',
                      padding: '0.5rem 0.75rem',
                      borderRadius: 'var(--radius-sm)',
                      fontSize: '0.85rem',
                      fontWeight: i18n.language.startsWith(item.code) ? 700 : 500,
                      backgroundColor: i18n.language.startsWith(item.code)
                        ? 'var(--primary-light)'
                        : 'transparent',
                      color: i18n.language.startsWith(item.code)
                        ? 'var(--primary-text)'
                        : 'var(--text-main)',
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Theme Toggle */}
          <button
            onClick={handleThemeCycle}
            className="btn btn-secondary"
            style={{
              padding: '0.5rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            title={
              theme === 'light'
                ? t('nav.themeLight', 'Light mode')
                : theme === 'dark'
                ? t('nav.themeDark', 'Dark mode')
                : t('nav.themeSystem', 'System theme')
            }
            aria-label="Toggle theme"
          >
            {theme === 'light' && <Sun size={17} />}
            {theme === 'dark' && <Moon size={17} />}
            {theme === 'system' && <Laptop size={17} />}
          </button>

          {/* Authenticated user menu vs Login/Register */}
          {isAuthenticated && user ? (
            <>
              {/* Notification Bell */}
              <NotificationBell />

              {/* User Dropdown */}
              <div style={{ position: 'relative' }} ref={userDropdownRef}>
                <button
                  onClick={() => setIsUserDropdownOpen(!isUserDropdownOpen)}
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '50%',
                    backgroundColor: 'var(--primary-light)',
                    color: 'var(--primary-text)',
                    border: '2px solid var(--primary-border)',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    overflow: 'hidden',
                    padding: 0,
                  }}
                  aria-label="User menu"
                  data-testid="user-menu-btn"
                >
                  {user.avatar_url ? (
                    <img
                      src={user.avatar_url}
                      alt={user.full_name}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                      }}
                    />
                  ) : (
                    getInitials(user.full_name)
                  )}
                </button>

                {isUserDropdownOpen && (
                  <div
                    className="card fade-in"
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 0.5rem)',
                      right: 0,
                      padding: '0.75rem',
                      minWidth: '220px',
                      zIndex: 200,
                      boxShadow: 'var(--shadow-lg)',
                    }}
                  >
                    <div
                      style={{
                        paddingBottom: '0.75rem',
                        marginBottom: '0.5rem',
                        borderBottom: '1px solid var(--border-color)',
                      }}
                    >
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: '0.9rem',
                          color: 'var(--text-main)',
                        }}
                      >
                        {user.full_name}
                      </div>
                      <div
                        style={{
                          fontSize: '0.775rem',
                          color: 'var(--text-muted)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {user.email}
                      </div>
                    </div>

                    <Link
                      to="/profile"
                      onClick={() => setIsUserDropdownOpen(false)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        padding: '0.5rem',
                        borderRadius: 'var(--radius-sm)',
                        fontSize: '0.85rem',
                        color: 'var(--text-main)',
                        textDecoration: 'none',
                      }}
                    >
                      <UserIcon size={16} />
                      {t('nav.profile', 'Profile & Settings')}
                    </Link>

                    <button
                      onClick={() => {
                        setIsUserDropdownOpen(false);
                        logout();
                        navigate('/login');
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        width: '100%',
                        textAlign: 'left',
                        padding: '0.5rem',
                        borderRadius: 'var(--radius-sm)',
                        fontSize: '0.85rem',
                        color: 'var(--color-error, #dc2626)',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        marginTop: '0.25rem',
                      }}
                    >
                      <LogOut size={16} />
                      {t('nav.logout', 'Sign Out')}
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Link
                to="/login"
                className="btn btn-secondary"
                style={{ padding: '0.55rem 0.9rem', fontSize: '0.85rem' }}
              >
                {t('nav.login', 'Sign in')}
              </Link>
              <Link
                to="/register"
                className="btn btn-primary"
                style={{ padding: '0.55rem 0.9rem', fontSize: '0.85rem' }}
              >
                {t('nav.register', 'Register')}
              </Link>
            </div>
          )}

          {/* Mobile hamburger menu button */}
          <button
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            className="btn btn-secondary"
            style={{
              display: 'flex',
              padding: '0.5rem',
            }}
            id="mobile-menu-btn"
            aria-label="Toggle navigation menu"
          >
            {isMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {/* Mobile nav drawer */}
      {isMenuOpen && (
        <div
          className="fade-in"
          style={{
            padding: '1rem 1.25rem 1.5rem',
            backgroundColor: 'var(--bg-card)',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
          }}
        >
          <Link
            to="/reports"
            className="btn btn-secondary"
            style={{ justifyContent: 'flex-start', fontSize: '0.9rem' }}
          >
            <Compass size={17} />
            {t('nav.browse', 'Browse')}
          </Link>

          {isAuthenticated && (
            <>
              <Link
                to="/my-reports"
                className="btn btn-secondary"
                style={{ justifyContent: 'flex-start', fontSize: '0.9rem' }}
              >
                <FileText size={17} />
                {t('nav.myReports', 'My Reports')}
              </Link>

              <Link
                to="/matches"
                className="btn btn-secondary"
                style={{ justifyContent: 'flex-start', fontSize: '0.9rem' }}
              >
                <GitCompare size={17} />
                {t('nav.matches', 'Matches')}
              </Link>

              <Link
                to="/chat"
                className="btn btn-secondary"
                style={{ justifyContent: 'flex-start', fontSize: '0.9rem' }}
              >
                <MessageSquare size={17} />
                {t('nav.chat', 'Chat')}
              </Link>

              {user?.role === 'admin' && (
                <Link
                  to="/admin"
                  className="btn btn-secondary"
                  style={{ justifyContent: 'flex-start', fontSize: '0.9rem' }}
                >
                  <ShieldCheck size={17} />
                  {t('nav.admin', 'Admin')}
                </Link>
              )}
            </>
          )}

          <Link
            to="/reports/create"
            className="btn btn-primary"
            style={{ justifyContent: 'center', marginTop: '0.25rem' }}
          >
            <PlusCircle size={17} />
            {t('nav.createReport', 'Report Item')}
          </Link>
        </div>
      )}

      {/* Responsive media query styling */}
      <style>{`
        @media (min-width: 768px) {
          .desktop-nav {
            display: flex !important;
          }
          #desktop-create-btn {
            display: inline-flex !important;
          }
          #mobile-menu-btn {
            display: none !important;
          }
        }
      `}</style>
    </header>
  );
};
