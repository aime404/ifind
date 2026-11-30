import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  Compass,
  FileText,
  Sun,
  Moon,
  Laptop,
  LogOut,
  User as UserIcon,
  Globe,
  GitCompare,
  MessageSquare,
  PlusCircle,
  ShieldCheck,
  ChevronDown,
  Search,
} from 'lucide-react';
import { NotificationBell } from './NotificationBell';

export const Navbar: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { user, isAuthenticated, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [isUserDropdownOpen, setIsUserDropdownOpen] = useState(false);
  const [isLangDropdownOpen, setIsLangDropdownOpen] = useState(false);

  const userDropdownRef = useRef<HTMLDivElement>(null);
  const langDropdownRef = useRef<HTMLDivElement>(null);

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
      return location.pathname === '/reports' || (location.pathname === '/' && isAuthenticated);
    }
    return location.pathname.startsWith(path);
  };

  const navLinks = [
    { to: '/reports', icon: Compass, label: t('nav.browse', 'Browse Reports'), show: true },
    { to: '/my-reports', icon: FileText, label: t('nav.myReports', 'My Reports'), show: isAuthenticated },
    { to: '/matches', icon: GitCompare, label: t('nav.matches', 'Matches'), show: isAuthenticated },
    { to: '/chat', icon: MessageSquare, label: t('nav.chat', 'Chat'), show: isAuthenticated },
  ].filter((l) => l.show);

  return (
    <header
      className="glass-surface"
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 120,
        borderLeft: 'none',
        borderRight: 'none',
        borderTop: 'none',
        borderBottom: '1px solid var(--border-color)',
      }}
    >
      <div className="container navbar-inner">
        {/* Left: Brand + Desktop Navigation */}
        <div className="navbar-brand-row">
          <Link
            to={isAuthenticated ? '/reports' : '/'}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              textDecoration: 'none',
              color: 'var(--text-main)',
              fontWeight: 800,
              fontSize: '1.25rem',
              fontFamily: 'var(--font-heading)',
              letterSpacing: '-0.03em',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: 'var(--radius-full)',
                background: 'var(--primary-gradient)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffffff',
                boxShadow: '0 4px 10px rgba(37, 99, 235, 0.25)',
              }}
            >
              <Search size={16} strokeWidth={2.5} />
            </div>
            <span style={{ color: 'var(--primary)' }}>iFind</span>
          </Link>

          {/* Single-line Desktop Nav with animated active underline */}
          <LayoutGroup id="navbar-links">
            <nav
              className="desktop-nav"
              style={{
                alignItems: 'center',
                gap: '0.15rem',
                height: '4.25rem',
              }}
            >
              {navLinks.map((link) => {
                const Icon = link.icon;
                const active = isActive(link.to);
                return (
                  <Link
                    key={link.to}
                    to={link.to}
                    className="navbar-link"
                    style={{
                      fontWeight: active ? 700 : 500,
                      color: active ? 'var(--primary)' : 'var(--text-muted)',
                    }}
                  >
                    <Icon size={16} className="navbar-link-icon" />
                    <span>{link.label}</span>
                    {active && (
                      <motion.span
                        layoutId="navbar-active-underline"
                        transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                        style={{
                          position: 'absolute',
                          left: '0.45rem',
                          right: '0.45rem',
                          bottom: 0,
                          height: '2.5px',
                          borderRadius: '9999px',
                          backgroundColor: 'var(--primary)',
                        }}
                      />
                    )}
                  </Link>
                );
              })}
            </nav>
          </LayoutGroup>
        </div>

        {/* Right: Primary CTA, Language, Theme, Bell, Avatar */}
        <div className="navbar-right">
          {isAuthenticated && (
            <Link
              to="/reports/create"
              className="btn btn-primary btn-pill desktop-only-btn navbar-cta-btn"
              style={{ padding: '0.52rem 1.05rem', fontSize: '0.84rem' }}
              title={t('nav.createReport', 'Report an Item')}
              aria-label={t('nav.createReport', 'Report an Item')}
            >
              <PlusCircle size={16} />
              <span className="navbar-cta-label">{t('nav.createReport', 'Report an Item')}</span>
            </Link>
          )}

          {/* Language Switcher */}
          <div style={{ position: 'relative' }} ref={langDropdownRef}>
            <button
              onClick={() => setIsLangDropdownOpen(!isLangDropdownOpen)}
              className="btn btn-secondary btn-pill"
              style={{
                padding: '0.4rem 0.55rem',
                fontSize: '0.78rem',
                backgroundColor: 'transparent',
                borderColor: 'transparent',
              }}
              title="Change language"
              aria-label="Change language"
            >
              <Globe size={15} className="navbar-lang-globe" />
              <span style={{ fontWeight: 700, textTransform: 'uppercase' }}>
                {i18n.language.substring(0, 2)}
              </span>
            </button>

            <AnimatePresence>
              {isLangDropdownOpen && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: -6 }}
                  transition={{ duration: 0.15 }}
                  className="card"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 0.5rem)',
                    right: 0,
                    padding: '0.35rem',
                    minWidth: '140px',
                    zIndex: 250,
                    backgroundColor: 'var(--bg-elevated)',
                    boxShadow: 'var(--shadow-lg)',
                    borderRadius: 'var(--radius-md)',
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
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Theme Toggle */}
          <button
            onClick={handleThemeCycle}
            className="btn btn-secondary btn-pill"
            style={{
              padding: '0.45rem',
              width: '36px',
              height: '36px',
              backgroundColor: 'transparent',
              borderColor: 'transparent',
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

          {isAuthenticated && user ? (
            <>
              <NotificationBell />

              {/* Avatar / Initials Dropdown (includes Admin for admins, Profile, Logout) */}
              <div style={{ position: 'relative' }} ref={userDropdownRef}>
                <button
                  onClick={() => setIsUserDropdownOpen(!isUserDropdownOpen)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    padding: '0.15rem 0.45rem 0.15rem 0.15rem',
                    borderRadius: 'var(--radius-full)',
                    backgroundColor: 'var(--bg-subtle)',
                    border: '1px solid var(--border-color)',
                    cursor: 'pointer',
                  }}
                  aria-label="User menu"
                  data-testid="user-menu-btn"
                >
                  <div
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '50%',
                      backgroundColor: 'var(--primary-light)',
                      color: 'var(--primary-text)',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                    }}
                  >
                    {user.avatar_url ? (
                      <img
                        src={user.avatar_url}
                        alt={user.full_name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      getInitials(user.full_name)
                    )}
                  </div>
                  <ChevronDown size={14} style={{ color: 'var(--text-muted)' }} />
                </button>

                <AnimatePresence>
                  {isUserDropdownOpen && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95, y: -6 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, y: -6 }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className="card"
                      style={{
                        position: 'absolute',
                        top: 'calc(100% + 0.55rem)',
                        right: 0,
                        padding: '0.75rem',
                        minWidth: '230px',
                        zIndex: 250,
                        backgroundColor: 'var(--bg-elevated)',
                        boxShadow: 'var(--shadow-xl)',
                        borderRadius: 'var(--radius-lg)',
                      }}
                    >
                      <div
                        style={{
                          paddingBottom: '0.7rem',
                          marginBottom: '0.5rem',
                          borderBottom: '1px solid var(--border-color)',
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-main)' }}>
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

                      {user.role === 'admin' && (
                        <Link
                          to="/admin"
                          onClick={() => setIsUserDropdownOpen(false)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.55rem',
                            padding: '0.55rem 0.65rem',
                            borderRadius: 'var(--radius-sm)',
                            fontSize: '0.85rem',
                            fontWeight: 600,
                            color: 'var(--primary)',
                            textDecoration: 'none',
                            backgroundColor: isActive('/admin') ? 'var(--primary-light)' : 'transparent',
                            marginBottom: '0.2rem',
                          }}
                        >
                          <ShieldCheck size={16} />
                          <span>{t('nav.admin', 'Admin')}</span>
                        </Link>
                      )}

                      <Link
                        to="/profile"
                        onClick={() => setIsUserDropdownOpen(false)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.55rem',
                          padding: '0.55rem 0.65rem',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.85rem',
                          color: 'var(--text-main)',
                          textDecoration: 'none',
                        }}
                      >
                        <UserIcon size={16} />
                        <span>{t('nav.profile', 'Profile & Settings')}</span>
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
                          gap: '0.55rem',
                          width: '100%',
                          textAlign: 'left',
                          padding: '0.55rem 0.65rem',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.85rem',
                          color: 'var(--color-error)',
                          marginTop: '0.2rem',
                        }}
                      >
                        <LogOut size={16} />
                        <span>{t('nav.logout', 'Sign Out')}</span>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Link
                to="/login"
                className="btn btn-secondary btn-pill navbar-auth-btn"
              >
                {t('nav.login', 'Sign in')}
              </Link>
              <Link
                to="/register"
                className="btn btn-primary btn-pill navbar-auth-btn"
              >
                {t('nav.register', 'Register')}
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
