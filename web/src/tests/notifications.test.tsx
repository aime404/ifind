import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NotificationBell } from '../components/NotificationBell';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { apiClient } from '../api/client';

const mockNotifications = {
  items: [
    {
      id: 'notif-1',
      user_id: 'user-1',
      type: 'match_found',
      title_key: 'NOTIF_MATCH_FOUND',
      payload: { match_id: 'match-1', score: 0.95 },
      is_read: false,
      email_sent: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: 'notif-2',
      user_id: 'user-1',
      type: 'new_message',
      title_key: 'NOTIF_NEW_MESSAGE',
      payload: { conversation_id: 'conv-1', sender_name: 'Alice' },
      is_read: true,
      email_sent: true,
      created_at: new Date(Date.now() - 3600000).toISOString(),
      updated_at: new Date().toISOString(),
    },
  ],
  total: 2,
  unread_count: 1,
  page: 1,
  limit: 5,
  total_pages: 1,
};

const renderNotificationBell = () => {
  localStorage.setItem('ifind_token', 'test-token');
  localStorage.setItem(
    'ifind_user',
    JSON.stringify({
      id: 'user-1',
      email: 'user@ur.ac.rw',
      full_name: 'Test User',
      role: 'user',
      is_active: true,
    })
  );

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <NotificationBell />
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
};

describe('NotificationBell Component', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('renders unread badge when unread notifications exist', async () => {
    vi.spyOn(apiClient, 'GET').mockResolvedValueOnce({
      data: mockNotifications,
      error: undefined,
      response: new Response(),
    } as any);

    renderNotificationBell();

    await waitFor(() => {
      const badge = screen.getByTestId('notification-badge');
      expect(badge).toBeInTheDocument();
      expect(badge).toHaveTextContent('1');
    });
  });

  it('opens dropdown on click and displays notification items with "Mark all read" button', async () => {
    vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: mockNotifications,
      error: undefined,
      response: new Response(),
    } as any);

    const postSpy = vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: { updated: 1 },
      error: undefined,
      response: new Response(),
    } as any);

    renderNotificationBell();

    const bellBtn = await screen.findByTestId('notification-bell');
    fireEvent.click(bellBtn);

    // Dropdown should be open
    await waitFor(() => {
      expect(screen.getByTestId('notification-dropdown')).toBeInTheDocument();
      expect(screen.getByText('Potential Match Found')).toBeInTheDocument();
      expect(screen.getByText('New Chat Message')).toBeInTheDocument();
    });

    // Mark all read
    const markAllBtn = screen.getByTestId('mark-all-read-btn');
    fireEvent.click(markAllBtn);

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/api/notifications/read-all');
    });
  });
});
