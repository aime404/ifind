import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth, User } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiClient, extractErrorMessage } from '../../api/client';
import { UserPlus, Mail, Lock, User as UserIcon, Phone, AlertCircle } from 'lucide-react';

export const Register: React.FC = () => {
  const { t } = useTranslation();
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [sharePhone, setSharePhone] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (password.length < 8) {
      setErrorMessage(t('auth.passwordPlaceholder'));
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match');
      return;
    }

    setIsLoading(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const { data, error } = await apiClient.POST('/api/auth/register', {
        body: {
          full_name: fullName.trim(),
          email: normalizedEmail,
          password,
          phone_number: phone.trim() ? phone.trim() : null,
          share_phone_with_matches: sharePhone,
        },
      });

      if (error) {
        const msg = extractErrorMessage(error, 'errors.EMAIL_ALREADY_EXISTS');
        setErrorMessage(msg);
        showToast(msg, 'error');
        return;
      }

      if (data?.access_token) {
        localStorage.setItem('ifind_token', data.access_token);

        try {
          const meRes = await apiClient.GET('/api/auth/me');
          const userData: User = meRes.data
            ? (meRes.data as User)
            : {
                id: '',
                email: normalizedEmail,
                full_name: fullName.trim(),
                phone_number: phone.trim() || null,
                share_phone_with_matches: sharePhone,
                role: 'user',
                is_active: true,
              };

          login(data.access_token, userData);
        } catch {
          login(data.access_token, {
            id: '',
            email: normalizedEmail,
            full_name: fullName.trim(),
            phone_number: phone.trim() || null,
            share_phone_with_matches: sharePhone,
            role: 'user',
            is_active: true,
          });
        }

        showToast(t('auth.registerSuccess'), 'success');
        navigate('/reports', { replace: true });
      }
    } catch (err) {
      const msg = extractErrorMessage(err, 'errors.network');
      setErrorMessage(msg);
      showToast(msg, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="container"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2.5rem 1.25rem 3.5rem',
      }}
    >
      <div
        className="card fade-in"
        style={{
          width: '100%',
          maxWidth: '480px',
          boxShadow: 'var(--shadow-md)',
          padding: '2.25rem 2rem',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '1.75rem' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '50%',
              backgroundColor: 'var(--primary-light)',
              color: 'var(--primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1rem',
            }}
          >
            <UserPlus size={24} />
          </div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.35rem' }}>
            {t('auth.registerTitle')}
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
            {t('auth.registerSubtitle')}
          </p>
        </div>

        {errorMessage && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.65rem',
              padding: '0.75rem 1rem',
              backgroundColor: 'var(--status-lost-bg)',
              color: 'var(--status-lost-text)',
              border: '1px solid var(--status-lost-border)',
              borderRadius: 'var(--radius-md)',
              fontSize: '0.85rem',
              marginBottom: '1.25rem',
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="fullName">
              {t('auth.fullName')}
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="fullName"
                type="text"
                required
                placeholder={t('auth.fullNamePlaceholder')}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                style={{ paddingLeft: '2.5rem' }}
                disabled={isLoading}
              />
              <UserIcon
                size={18}
                style={{
                  position: 'absolute',
                  left: '0.85rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-subtle)',
                }}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="email">
              {t('auth.email')}
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="email"
                type="email"
                required
                placeholder={t('auth.emailPlaceholder')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{ paddingLeft: '2.5rem' }}
                disabled={isLoading}
              />
              <Mail
                size={18}
                style={{
                  position: 'absolute',
                  left: '0.85rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-subtle)',
                }}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="phone">
              {t('auth.phone')}
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="phone"
                type="tel"
                placeholder={t('auth.phonePlaceholder')}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                style={{ paddingLeft: '2.5rem' }}
                disabled={isLoading}
              />
              <Phone
                size={18}
                style={{
                  position: 'absolute',
                  left: '0.85rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-subtle)',
                }}
              />
            </div>
            <span className="form-hint">{t('auth.phoneHint')}</span>
          </div>

          {phone.trim() && (
            <div style={{ marginBottom: '1.15rem' }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.65rem',
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                  color: 'var(--text-main)',
                }}
              >
                <input
                  type="checkbox"
                  checked={sharePhone}
                  onChange={(e) => setSharePhone(e.target.checked)}
                  style={{ width: 'auto' }}
                  disabled={isLoading}
                />
                <span>{t('auth.sharePhone')}</span>
              </label>
            </div>
          )}

          <div className="form-group">
            <label className="form-label" htmlFor="password">
              {t('auth.password')}
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="password"
                type="password"
                required
                placeholder={t('auth.passwordPlaceholder')}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{ paddingLeft: '2.5rem' }}
                disabled={isLoading}
              />
              <Lock
                size={18}
                style={{
                  position: 'absolute',
                  left: '0.85rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-subtle)',
                }}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="confirmPassword">
              {t('auth.confirmPassword')}
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="confirmPassword"
                type="password"
                required
                placeholder={t('auth.confirmPasswordPlaceholder')}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                style={{ paddingLeft: '2.5rem' }}
                disabled={isLoading}
              />
              <Lock
                size={18}
                style={{
                  position: 'absolute',
                  left: '0.85rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-subtle)',
                }}
              />
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', marginTop: '0.75rem', padding: '0.75rem' }}
            disabled={isLoading}
          >
            {isLoading ? t('common.loading') : t('auth.registerBtn')}
          </button>
        </form>

        <div
          style={{
            marginTop: '1.75rem',
            textAlign: 'center',
            fontSize: '0.875rem',
            color: 'var(--text-muted)',
          }}
        >
          {t('auth.haveAccount')}{' '}
          <Link to="/login" style={{ fontWeight: 600, color: 'var(--primary)' }}>
            {t('nav.login')}
          </Link>
        </div>
      </div>
    </div>
  );
};
