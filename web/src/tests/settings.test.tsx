import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Profile } from '../pages/profile/Profile';
import { AuthProvider } from '../context/AuthContext';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider } from '../context/ToastContext';
import { apiClient } from '../api/client';

const mockProfile = {
  id: 'user-12345',
  email: 'student@ur.ac.rw',
  full_name: 'Eric Manzi',
  phone: '+250 788 111 222',
  bio: 'Computer Science Department',
  avatar_url: null,
  role: 'user',
  preferred_language: 'en',
  theme_preference: 'system',
  email_notifications_enabled: true,
  share_phone_with_matches: false,
  email_verified: true,
  is_active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const renderProfile = () => {
  localStorage.setItem('ifind_token', 'test-token');
  localStorage.setItem('ifind_user', JSON.stringify(mockProfile));

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <BrowserRouter>
              <Profile />
            </BrowserRouter>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
};

describe('Profile and Settings Component', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('renders profile fields and updates profile information', async () => {
    vi.spyOn(apiClient, 'GET').mockResolvedValueOnce({
      data: mockProfile,
      error: undefined,
      response: new Response(),
    } as any);

    const patchSpy = vi.spyOn(apiClient, 'PATCH').mockResolvedValueOnce({
      data: { ...mockProfile, full_name: 'Eric Manzi Updated', bio: 'Updated Bio' },
      error: undefined,
      response: new Response(),
    } as any);

    renderProfile();

    await waitFor(() => {
      expect(screen.getByTestId('profile-fullname-input')).toBeInTheDocument();
    });

    const nameInput = screen.getByTestId('profile-fullname-input');
    const bioInput = screen.getByTestId('profile-bio-input');
    const saveBtn = screen.getByTestId('save-profile-btn');

    fireEvent.change(nameInput, { target: { value: 'Eric Manzi Updated' } });
    fireEvent.change(bioInput, { target: { value: 'Updated Bio' } });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith('/api/account/profile', {
        body: {
          full_name: 'Eric Manzi Updated',
          phone: '+250 788 111 222',
          bio: 'Updated Bio',
        },
      });
    });
  });

  it('navigates to settings tab and saves language, theme, and phone sharing preferences', async () => {
    vi.spyOn(apiClient, 'GET').mockResolvedValueOnce({
      data: mockProfile,
      error: undefined,
      response: new Response(),
    } as any);

    const patchSpy = vi.spyOn(apiClient, 'PATCH').mockResolvedValueOnce({
      data: {
        ...mockProfile,
        preferred_language: 'fr',
        theme_preference: 'dark',
        share_phone_with_matches: true,
      },
      error: undefined,
      response: new Response(),
    } as any);

    renderProfile();

    // Switch to settings/preferences tab
    await waitFor(() => {
      expect(screen.getByTestId('tab-settings')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId('tab-settings'));

    // Change language and phone sharing toggle
    const langSelect = screen.getByTestId('language-select');
    const themeSelect = screen.getByTestId('theme-select');
    const sharePhoneCheckbox = screen.getByTestId('share-phone-checkbox');
    const saveSettingsBtn = screen.getByTestId('save-settings-btn');

    fireEvent.change(langSelect, { target: { value: 'fr' } });
    fireEvent.change(themeSelect, { target: { value: 'dark' } });
    fireEvent.click(sharePhoneCheckbox);
    fireEvent.click(saveSettingsBtn);

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith('/api/account/settings', {
        body: {
          preferred_language: 'fr',
          theme_preference: 'dark',
          email_notifications_enabled: true,
          share_phone_with_matches: true,
        },
      });
      expect(localStorage.getItem('ifind_language')).toBe('fr');
      expect(localStorage.getItem('ifind_theme')).toBe('dark');
    });
  });
});
