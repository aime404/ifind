import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  User as UserIcon,
  Mail,
  Lock,
  Settings as SettingsIcon,
  Activity,
  Trash2,
  Upload,
  Check,
  Phone,
  Shield,
  AlertTriangle,
  Laptop,
  Globe,
  Bell,
  Eye,
  EyeOff,
  Clock,
  Camera,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { apiClient } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useTheme, Theme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { Modal } from '../../components/Modal';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { CountUp, PageTransition } from '../../components/Motion';

type Tab = 'profile' | 'security' | 'settings' | 'activity' | 'danger';

export const Profile: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, updateUser, setFreshToken, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<Tab>('profile');

  // 1. Fetch full profile
  const { data: profile, isLoading: isLoadingProfile } = useQuery({
    queryKey: ['profile'],
    queryFn: async () => {
      const res = await apiClient.GET('/api/account/profile');
      return res.data;
    },
    staleTime: 1000 * 30,
  });

  // Profile Edit State
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');

  // Avatar Upload State
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Security Tab State: Password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);

  // Security Tab State: Email Change
  const [newEmail, setNewEmail] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [emailStep, setEmailStep] = useState<'request' | 'confirm'>('request');

  // Settings Tab State
  const [prefLang, setPrefLang] = useState(user?.preferred_language || i18n.language || 'en');
  const [prefTheme, setPrefTheme] = useState<Theme>(theme);
  const [emailNotifs, setEmailNotifs] = useState(profile?.email_notifications_enabled ?? true);
  const [sharePhone, setSharePhone] = useState(profile?.share_phone_with_matches ?? false);

  // Danger Tab State: Delete Account
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  // Sync profile fields when data loads
  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || '');
      setPhone(profile.phone || '');
      setBio(profile.bio || '');
      setEmailNotifs(profile.email_notifications_enabled);
      setSharePhone(profile.share_phone_with_matches);
      if (profile.preferred_language) setPrefLang(profile.preferred_language);
      if (profile.theme_preference) setPrefTheme(profile.theme_preference as Theme);
    }
  }, [profile]);

  // 2. Fetch activity summary
  const { data: activity, isLoading: isLoadingActivity } = useQuery({
    queryKey: ['activity'],
    queryFn: async () => {
      const res = await apiClient.GET('/api/account/activity');
      return res.data;
    },
    enabled: activeTab === 'activity',
  });

  // Profile Update Mutation
  const updateProfileMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.PATCH('/api/account/profile', {
        body: {
          full_name: fullName.trim() || undefined,
          phone: phone.trim() || null,
          bio: bio.trim() || null,
        },
      });
      return res.data;
    },
    onSuccess: (data) => {
      if (data) {
        updateUser({
          full_name: data.full_name,
          phone: data.phone,
          phone_number: data.phone,
          bio: data.bio,
        });
      }
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      toast.show(t('profile.updateSuccess', 'Profile updated successfully!'), 'success');
    },
    onError: (err: any) => {
      toast.show(err.message || t('common.errorOccurred', 'An error occurred'), 'error');
    },
  });

  // Avatar Upload Mutation
  const uploadAvatarMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);

      // openapi-fetch support for multipart file upload
      const res = await apiClient.POST('/api/account/avatar', {
        body: formData as any,
      });
      return res.data;
    },
    onSuccess: (data) => {
      if (data) {
        updateUser({ avatar_url: data.avatar_url });
      }
      setAvatarPreview(null);
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      toast.show(t('profile.avatarUpdated', 'Avatar photo updated!'), 'success');
    },
    onError: (err: any) => {
      toast.show(err.message || t('profile.avatarError', 'Failed to upload avatar'), 'error');
    },
  });

  // Avatar Remove Mutation
  const deleteAvatarMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.DELETE('/api/account/avatar');
      return res.data;
    },
    onSuccess: () => {
      updateUser({ avatar_url: null });
      setAvatarPreview(null);
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      toast.show(t('profile.avatarRemoved', 'Avatar photo removed'), 'info');
    },
    onError: (err: any) => {
      toast.show(err.message || t('common.errorOccurred', 'An error occurred'), 'error');
    },
  });

  // Change Password Mutation
  const changePasswordMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.POST('/api/account/change-password', {
        body: { current_password: currentPassword, new_password: newPassword },
      });
      return res.data;
    },
    onSuccess: (data) => {
      if (data?.access_token) {
        setFreshToken(data.access_token);
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.show(t('profile.passwordChanged', 'Password successfully changed!'), 'success');
    },
    onError: (err: any) => {
      toast.show(err.message || t('profile.passwordError', 'Failed to change password. Check current password.'), 'error');
    },
  });

  // Request Email Change Mutation
  const requestEmailMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.POST('/api/account/change-email', {
        body: { new_email: newEmail.trim() },
      });
      return res.data;
    },
    onSuccess: () => {
      setEmailStep('confirm');
      toast.show(t('profile.emailCodeSent', 'Verification code sent to new email address.'), 'info');
    },
    onError: (err: any) => {
      toast.show(err.message || t('common.errorOccurred', 'An error occurred'), 'error');
    },
  });

  // Confirm Email Change Mutation
  const confirmEmailMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.POST('/api/account/confirm-email-change', {
        body: { code: emailCode.trim() },
      });
      return res.data;
    },
    onSuccess: (data) => {
      if (data?.access_token) {
        setFreshToken(data.access_token, data as any);
      }
      setEmailStep('request');
      setNewEmail('');
      setEmailCode('');
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      toast.show(t('profile.emailUpdated', 'Email address successfully verified and updated!'), 'success');
    },
    onError: (err: any) => {
      toast.show(err.message || t('profile.invalidCode', 'Invalid verification code'), 'error');
    },
  });

  // Settings Save Mutation
  const updateSettingsMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.PATCH('/api/account/settings', {
        body: {
          preferred_language: prefLang as any,
          theme_preference: prefTheme as any,
          email_notifications_enabled: emailNotifs,
          share_phone_with_matches: sharePhone,
        },
      });
      return res.data;
    },
    onSuccess: (data) => {
      if (data) {
        updateUser({
          preferred_language: data.preferred_language,
          theme_preference: data.theme_preference,
          email_notifications_enabled: data.email_notifications_enabled,
          share_phone_with_matches: data.share_phone_with_matches,
        });
      }
      // Apply theme & language locally
      i18n.changeLanguage(prefLang);
      localStorage.setItem('ifind_language', prefLang);
      setTheme(prefTheme);

      queryClient.invalidateQueries({ queryKey: ['profile'] });
      toast.show(t('profile.settingsSaved', 'Preferences saved!'), 'success');
    },
    onError: (err: any) => {
      toast.show(err.message || t('common.errorOccurred', 'An error occurred'), 'error');
    },
  });

  // Delete Account Mutation
  const deleteAccountMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.POST('/api/account/delete', {
        body: { reason: deleteReason.trim() || undefined },
      });
      return res.data;
    },
    onSuccess: () => {
      toast.show(t('profile.accountDeletedNotice', 'Your account has been deleted.'), 'info');
      logout();
      navigate('/login');
    },
    onError: (err: any) => {
      toast.show(err.message || t('common.errorOccurred', 'An error occurred'), 'error');
    },
  });

  // Avatar file change validation
  const handleAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      toast.show(t('reports.imageTypeInvalid', 'Allowed formats: JPG, PNG, WebP'), 'error');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.show(t('reports.imageSizeInvalid', 'Image must be smaller than 5 MB'), 'error');
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setAvatarPreview(reader.result as string);
    };
    reader.readAsDataURL(file);

    // Upload immediately
    uploadAvatarMutation.mutate(file);
  };

  const getInitials = (name: string) => {
    if (!name) return 'U';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  if (isLoadingProfile) {
    return (
      <div className="container" style={{ padding: '2rem 1rem', maxWidth: '850px', margin: '0 auto' }}>
        <LoadingSkeleton width="40%" height="32px" style={{ marginBottom: '1.5rem' }} />
        <LoadingSkeleton height="400px" />
      </div>
    );
  }

  return (
    <PageTransition>
      <div className="container" style={{ padding: '2rem 1.25rem', maxWidth: '880px', margin: '0 auto' }}>
      {/* Title */}
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 800, margin: '0 0 0.35rem 0', color: 'var(--text-main)' }}>
          {t('profile.title', 'Account & Settings')}
        </h1>
        <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>
          {t('profile.subtitle', 'Manage your personal details, preferences, security, and activity.')}
        </p>
      </div>

      {/* Tabs navigation */}
      <div className="profile-tabs-row">
        {[
          { key: 'profile', label: t('profile.tabProfile', 'Profile'), icon: UserIcon },
          { key: 'security', label: t('profile.tabSecurity', 'Security'), icon: Shield },
          { key: 'settings', label: t('profile.tabSettings', 'Preferences'), icon: SettingsIcon },
          { key: 'activity', label: t('profile.tabActivity', 'Activity'), icon: Activity },
          { key: 'danger', label: t('profile.tabDanger', 'Danger Zone'), icon: Trash2 },
        ].map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.key;
          return (
            <button
              key={item.key}
              onClick={() => setActiveTab(item.key as Tab)}
              className="btn btn-secondary btn-pill"
              style={{
                backgroundColor: isActive ? 'var(--primary-light)' : 'transparent',
                borderColor: isActive ? 'var(--primary-border)' : 'transparent',
                color: isActive ? 'var(--primary-text)' : 'var(--text-main)',
                fontWeight: isActive ? 700 : 500,
                fontSize: '0.82rem',
                padding: '0.45rem 0.8rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                whiteSpace: 'nowrap',
              }}
              data-testid={`tab-${item.key}`}
            >
              <Icon size={15} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Profile & Avatar */}
      {activeTab === 'profile' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Avatar Section */}
          <div className="card" style={{ padding: '1.5rem' }}>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 1rem 0', color: 'var(--text-main)' }}>
              {t('profile.avatarSection', 'Profile Photo')}
            </h3>

            <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', flexWrap: 'wrap' }}>
              <div
                style={{ position: 'relative', cursor: 'pointer' }}
                onClick={() => fileInputRef.current?.click()}
                title={t('profile.uploadPhoto', 'Upload New Photo')}
              >
                {avatarPreview || user?.avatar_url || profile?.avatar_url ? (
                  <img
                    src={avatarPreview || user?.avatar_url || profile?.avatar_url!}
                    alt={fullName}
                    style={{
                      width: '88px',
                      height: '88px',
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: '3px solid var(--primary-border)',
                      boxShadow: 'var(--shadow-md)',
                    }}
                    data-testid="profile-avatar-img"
                  />
                ) : (
                  <div
                    style={{
                      width: '88px',
                      height: '88px',
                      borderRadius: '50%',
                      backgroundColor: 'var(--primary-light)',
                      color: 'var(--primary)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 800,
                      fontSize: '1.75rem',
                      border: '3px solid var(--primary-border)',
                    }}
                    data-testid="profile-avatar-initials"
                  >
                    {getInitials(fullName || user?.full_name || 'U')}
                  </div>
                )}
                <div
                  style={{
                    position: 'absolute',
                    bottom: 0,
                    right: 0,
                    width: '28px',
                    height: '28px',
                    borderRadius: '50%',
                    backgroundColor: 'var(--primary)',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: '2px solid var(--bg-card)',
                    boxShadow: 'var(--shadow-sm)',
                  }}
                >
                  <Camera size={13} />
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/jpeg,image/png,image/webp"
                  style={{ display: 'none' }}
                  onChange={handleAvatarFileChange}
                />

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadAvatarMutation.isPending}
                    className="btn btn-primary"
                    style={{ fontSize: '0.825rem', padding: '0.45rem 0.8rem' }}
                    data-testid="upload-avatar-btn"
                  >
                    <Upload size={14} />
                    <span>{t('profile.uploadPhoto', 'Upload New Photo')}</span>
                  </button>

                  {(user?.avatar_url || profile?.avatar_url) && (
                    <button
                      type="button"
                      onClick={() => deleteAvatarMutation.mutate()}
                      disabled={deleteAvatarMutation.isPending}
                      className="btn btn-secondary"
                      style={{ fontSize: '0.825rem', padding: '0.45rem 0.8rem', color: 'var(--danger)' }}
                      data-testid="remove-avatar-btn"
                    >
                      <Trash2 size={14} />
                      <span>{t('profile.removePhoto', 'Remove Photo')}</span>
                    </button>
                  )}
                </div>

                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  {t('profile.avatarHint', 'JPEG, PNG or WebP. Max 5 MB.')}
                </span>
              </div>
            </div>
          </div>

          {/* Personal Info Form */}
          <div className="card" style={{ padding: '1.5rem' }}>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 1.25rem 0', color: 'var(--text-main)' }}>
              {t('profile.personalInfo', 'Personal Details')}
            </h3>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateProfileMutation.mutate();
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}
            >
              <div>
                <label className="label">{t('auth.fullName', 'Full Name')}</label>
                <input
                  type="text"
                  className="input"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Jean Dupont"
                  maxLength={150}
                  data-testid="profile-fullname-input"
                />
              </div>

              <div>
                <label className="label">
                  {t('profile.phone', 'Phone Number')}
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginLeft: '0.5rem' }}>
                    ({t('profile.phoneVisibilityHint', 'Only shared with matched users if you enable it in Preferences')})
                  </span>
                </label>
                <input
                  type="tel"
                  className="input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. +250 788 123 456"
                  maxLength={30}
                  data-testid="profile-phone-input"
                />
              </div>

              <div>
                <label className="label">{t('profile.bio', 'Bio / Department / Room')}</label>
                <textarea
                  className="input"
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder={t('profile.bioPlaceholder', 'e.g. Computer Science student, Block B Room 204')}
                  maxLength={200}
                  data-testid="profile-bio-input"
                />
                <div style={{ textAlign: 'right', fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                  {bio.length}/200
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                <button
                  type="submit"
                  disabled={updateProfileMutation.isPending || !fullName.trim()}
                  className="btn btn-primary"
                  data-testid="save-profile-btn"
                >
                  <Check size={16} />
                  <span>{t('common.saveChanges', 'Save Changes')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Tab 2: Security (Password & Email Change) */}
      {activeTab === 'security' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Change Password Card */}
          <div className="card" style={{ padding: '1.5rem' }}>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 1rem 0', color: 'var(--text-main)' }}>
              {t('profile.changePassword', 'Change Password')}
            </h3>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newPassword !== confirmPassword) {
                  toast.show(t('profile.passwordMismatch', 'New passwords do not match'), 'error');
                  return;
                }
                changePasswordMutation.mutate();
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
            >
              <div>
                <label className="label">{t('profile.currentPassword', 'Current Password')}</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showCurrentPw ? 'text' : 'password'}
                    className="input"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    data-testid="current-pw-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPw(!showCurrentPw)}
                    style={{
                      position: 'absolute',
                      right: '0.75rem',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                    }}
                  >
                    {showCurrentPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="label">{t('profile.newPassword', 'New Password (min 8 characters)')}</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showNewPw ? 'text' : 'password'}
                    className="input"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    data-testid="new-pw-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPw(!showNewPw)}
                    style={{
                      position: 'absolute',
                      right: '0.75rem',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                    }}
                  >
                    {showNewPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="label">{t('profile.confirmNewPassword', 'Confirm New Password')}</label>
                <input
                  type="password"
                  className="input"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  data-testid="confirm-pw-input"
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                <button
                  type="submit"
                  disabled={changePasswordMutation.isPending || !currentPassword || newPassword.length < 8}
                  className="btn btn-primary"
                  data-testid="save-password-btn"
                >
                  <Lock size={16} />
                  <span>{t('profile.updatePassword', 'Update Password')}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Change Email Card */}
          <div className="card" style={{ padding: '1.5rem' }}>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: 'var(--text-main)' }}>
              {t('profile.changeEmail', 'Change Email Address')}
            </h3>
            <p style={{ margin: '0 0 1rem 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              {t('profile.currentEmailIs', 'Current email')}: <strong>{profile?.email || user?.email}</strong>
            </p>

            {emailStep === 'request' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  requestEmailMutation.mutate();
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
              >
                <div>
                  <label className="label">{t('profile.newEmailAddress', 'New Email Address')}</label>
                  <input
                    type="email"
                    className="input"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="new.email@example.com"
                    data-testid="new-email-input"
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="submit"
                    disabled={requestEmailMutation.isPending || !newEmail.trim()}
                    className="btn btn-primary"
                    data-testid="send-email-code-btn"
                  >
                    <Mail size={16} />
                    <span>{t('profile.sendVerificationCode', 'Send Verification Code')}</span>
                  </button>
                </div>
              </form>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  confirmEmailMutation.mutate();
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
              >
                <div
                  style={{
                    padding: '0.75rem',
                    backgroundColor: 'var(--primary-light)',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '0.85rem',
                    color: 'var(--primary-text)',
                  }}
                >
                  {t('profile.codeSentNotice', 'Enter the 6-digit code sent to')}: <strong>{newEmail}</strong>
                </div>

                <div>
                  <label className="label">{t('profile.verificationCode', '6-Digit Code')}</label>
                  <input
                    type="text"
                    className="input"
                    required
                    maxLength={6}
                    value={emailCode}
                    onChange={(e) => setEmailCode(e.target.value)}
                    placeholder="123456"
                    style={{ letterSpacing: '0.2em', fontSize: '1.1rem', fontWeight: 700 }}
                    data-testid="email-code-input"
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={() => setEmailStep('request')}
                    className="btn btn-secondary"
                    style={{ fontSize: '0.825rem' }}
                  >
                    {t('common.back', 'Back')}
                  </button>

                  <button
                    type="submit"
                    disabled={confirmEmailMutation.isPending || emailCode.length !== 6}
                    className="btn btn-primary"
                    data-testid="confirm-email-btn"
                  >
                    <Check size={16} />
                    <span>{t('profile.confirmEmailChange', 'Confirm & Switch Email')}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Preferences & Settings */}
      {activeTab === 'settings' && (
        <div className="card" style={{ padding: '1.25rem' }}>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 1rem 0', color: 'var(--text-main)' }}>
            {t('profile.preferencesTitle', 'Application Preferences')}
          </h3>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateSettingsMutation.mutate();
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
          >
            {/* Preferred Language */}
            <div>
              <label className="label" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Globe size={16} />
                <span>{t('profile.preferredLanguage', 'Preferred Language')}</span>
              </label>
              <select
                className="input"
                value={prefLang}
                onChange={(e) => setPrefLang(e.target.value)}
                data-testid="language-select"
              >
                <option value="en">English (English)</option>
                <option value="fr">Français (French)</option>
                <option value="rw">Kinyarwanda</option>
              </select>
            </div>

            {/* Theme Preference */}
            <div>
              <label className="label" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Laptop size={16} />
                <span>{t('profile.themePreference', 'Theme Preference')}</span>
              </label>
              <select
                className="input"
                value={prefTheme}
                onChange={(e) => setPrefTheme(e.target.value as Theme)}
                data-testid="theme-select"
              >
                <option value="system">{t('nav.themeSystem', 'System default')}</option>
                <option value="light">{t('nav.themeLight', 'Light mode')}</option>
                <option value="dark">{t('nav.themeDark', 'Dark mode')}</option>
              </select>
            </div>

            <div style={{ height: '1px', backgroundColor: 'var(--border-color)', margin: '0.25rem 0' }} />

            {/* Email Notifications Toggle */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Bell size={16} />
                  <span>{t('profile.emailNotifications', 'Email Notifications')}</span>
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                  {t('profile.emailNotificationsDesc', 'Receive email alerts for potential matches and new chat messages.')}
                </div>
              </div>
              <label
                style={{
                  position: 'relative',
                  display: 'inline-flex',
                  alignItems: 'center',
                  width: '48px',
                  height: '26px',
                  borderRadius: '9999px',
                  backgroundColor: emailNotifs ? 'var(--primary)' : 'var(--bg-hover)',
                  padding: '3px',
                  cursor: 'pointer',
                  transition: 'background-color 180ms ease',
                  flexShrink: 0,
                }}
              >
                <input
                  type="checkbox"
                  role="switch"
                  aria-checked={emailNotifs}
                  checked={emailNotifs}
                  onChange={(e) => setEmailNotifs(e.target.checked)}
                  style={{ position: 'absolute', opacity: 0, inset: 0, margin: 0, cursor: 'pointer' }}
                  data-testid="email-notifs-checkbox"
                />
                <motion.span
                  layout
                  transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                  style={{
                    width: '20px',
                    height: '20px',
                    borderRadius: '50%',
                    backgroundColor: '#ffffff',
                    boxShadow: 'var(--shadow-sm)',
                    marginLeft: emailNotifs ? 'auto' : 0,
                  }}
                />
              </label>
            </div>

            {/* Share Phone Toggle */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Phone size={16} />
                  <span>{t('profile.sharePhone', 'Share Phone Number with Matches')}</span>
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                  {t('profile.sharePhoneDesc', 'Allow matched users to view your phone number in recovery chat to coordinate handoff directly.')}
                </div>
              </div>
              <label
                style={{
                  position: 'relative',
                  display: 'inline-flex',
                  alignItems: 'center',
                  width: '48px',
                  height: '26px',
                  borderRadius: '9999px',
                  backgroundColor: sharePhone ? 'var(--primary)' : 'var(--bg-hover)',
                  padding: '3px',
                  cursor: 'pointer',
                  transition: 'background-color 180ms ease',
                  flexShrink: 0,
                }}
              >
                <input
                  type="checkbox"
                  role="switch"
                  aria-checked={sharePhone}
                  checked={sharePhone}
                  onChange={(e) => setSharePhone(e.target.checked)}
                  style={{ position: 'absolute', opacity: 0, inset: 0, margin: 0, cursor: 'pointer' }}
                  data-testid="share-phone-checkbox"
                />
                <motion.span
                  layout
                  transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                  style={{
                    width: '20px',
                    height: '20px',
                    borderRadius: '50%',
                    backgroundColor: '#ffffff',
                    boxShadow: 'var(--shadow-sm)',
                    marginLeft: sharePhone ? 'auto' : 0,
                  }}
                />
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
              <button
                type="submit"
                disabled={updateSettingsMutation.isPending}
                className="btn btn-primary"
                data-testid="save-settings-btn"
              >
                <Check size={16} />
                <span>{t('common.saveChanges', 'Save Preferences')}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Tab 4: Activity Summary */}
      {activeTab === 'activity' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {isLoadingActivity ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
              {[1, 2, 3, 4].map((i) => (
                <LoadingSkeleton key={i} height="90px" />
              ))}
            </div>
          ) : (
            <>
              {/* Metrics Grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                  gap: '1rem',
                }}
              >
                {[
                  { label: t('profile.totalReports', 'Total Reports'), val: activity?.total_reports ?? 0, color: 'var(--primary)' },
                  { label: t('profile.lostReports', 'Lost Reports'), val: activity?.lost_reports ?? 0, color: 'var(--danger)' },
                  { label: t('profile.foundReports', 'Found Reports'), val: activity?.found_reports ?? 0, color: 'var(--success)' },
                  { label: t('profile.resolvedReports', 'Resolved'), val: activity?.resolved_reports ?? 0, color: '#16a34a' },
                  { label: t('profile.totalMatches', 'Smart Matches'), val: activity?.total_matches ?? 0, color: '#8b5cf6' },
                  { label: t('profile.unreadNotifications', 'Unread Alerts'), val: activity?.unread_notifications ?? 0, color: '#f59e0b' },
                ].map((item, idx) => (
                  <div
                    key={idx}
                    className="card"
                    style={{
                      padding: '1.25rem',
                      textAlign: 'center',
                      borderTop: `3px solid ${item.color}`,
                    }}
                  >
                    <div style={{ fontSize: '1.75rem', fontWeight: 800, color: item.color }}>
                      <CountUp value={item.val} />
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                      {item.label}
                    </div>
                  </div>
                ))}
              </div>

              {/* Recent Events */}
              <div className="card" style={{ padding: '1.5rem' }}>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 1rem 0', color: 'var(--text-main)' }}>
                  {t('profile.recentEvents', 'Recent Activity Log')}
                </h3>

                {activity?.recent_activity && activity.recent_activity.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {activity.recent_activity.map((event: any, i: number) => (
                      <div
                        key={i}
                        style={{
                          padding: '0.75rem',
                          borderRadius: 'var(--radius-sm)',
                          backgroundColor: 'var(--bg-main)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.75rem',
                          fontSize: '0.85rem',
                        }}
                      >
                        <Clock size={16} style={{ color: 'var(--text-muted)' }} />
                        <div style={{ flex: 1 }}>
                          <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                            {(() => {
                              const raw = event.event || event.action || 'activity';
                              const key = raw.replace(/\./g, '_');
                              const fallback = raw
                                .replace(/\./g, ' · ')
                                .replace(/_/g, ' ')
                                .replace(/\b\w/g, (c: string) => c.toUpperCase());
                              return t(`profile.activityEvents.${key}`, { defaultValue: fallback });
                            })()}
                          </span>
                          {event.detail && (
                            <span style={{ color: 'var(--text-muted)', marginLeft: '0.5rem' }}>
                              - {event.detail}
                            </span>
                          )}
                        </div>
                        {event.timestamp && (
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {new Date(event.timestamp).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                    {t('profile.noRecentActivity', 'No recent logged activity.')}
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Tab 5: Danger Zone (Account Deletion) */}
      {activeTab === 'danger' && (
        <div
          className="card"
          style={{
            padding: '1.5rem',
            border: '1px solid var(--status-lost-border)',
            backgroundColor: 'var(--status-lost-bg)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
            <AlertTriangle size={24} style={{ color: 'var(--status-lost-text)' }} />
            <h3 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, color: 'var(--status-lost-text)' }}>
              {t('profile.deleteAccountTitle', 'Delete Account')}
            </h3>
          </div>

          <p style={{ fontSize: '0.875rem', color: 'var(--status-lost-text)', lineHeight: 1.5, marginBottom: '1.5rem' }}>
            {t(
              'profile.deleteAccountWarning',
              'Deactivating your account will anonymize your personal information, close active chats, withdraw pending matches, and hide your item reports. This action is irreversible.'
            )}
          </p>

          <button
            type="button"
            onClick={() => setIsDeleteModalOpen(true)}
            className="btn btn-danger btn-pill"
            data-testid="open-delete-modal-btn"
          >
            <Trash2 size={16} />
            <span>{t('profile.deleteMyAccount', 'Delete My Account')}</span>
          </button>
        </div>
      )}

      {/* Delete Account Confirmation Modal */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        title={t('profile.confirmAccountDeletion', 'Confirm Account Deletion')}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--danger)', fontWeight: 600 }}>
            {t('profile.typedConfirmPrompt', 'To permanently delete your account, please type "DELETE" below.')}
          </p>

          <div>
            <label className="label">{t('profile.typedConfirmation', 'Type DELETE to confirm')}</label>
            <input
              type="text"
              className="input"
              value={deleteConfirmation}
              onChange={(e) => setDeleteConfirmation(e.target.value)}
              placeholder="DELETE"
              data-testid="delete-confirm-input"
            />
          </div>

          <div>
            <label className="label">{t('profile.deleteReason', 'Reason for leaving (optional)')}</label>
            <textarea
              className="input"
              rows={2}
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder={t('profile.deleteReasonPlaceholder', 'Help us improve our service...')}
              maxLength={500}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setIsDeleteModalOpen(false)}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="button"
              className="btn btn-danger btn-pill"
              disabled={deleteConfirmation !== 'DELETE' || deleteAccountMutation.isPending}
              onClick={() => deleteAccountMutation.mutate()}
              data-testid="confirm-account-delete-btn"
            >
              {t('profile.permanentlyDelete', 'Permanently Delete')}
            </button>
          </div>
        </div>
      </Modal>
      </div>
    </PageTransition>
  );
};
