import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Chat } from '../pages/chat/Chat';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { apiClient } from '../api/client';

const convId = '55555555-5555-5555-5555-555555555555';
const myUserId = '66666666-6666-6666-6666-666666666666';
const otherUserId = '77777777-7777-7777-7777-777777777777';

const mockConversation = {
  id: convId,
  match_id: '88888888-8888-8888-8888-888888888888',
  match_status: 'confirmed',
  is_closed: false,
  lost_report_id: 'aaaa-1111',
  lost_report_name: 'Lost iPhone 13',
  found_report_id: 'bbbb-2222',
  found_report_name: 'Found Black Smartphone',
  other_user: {
    id: otherUserId,
    full_name: 'John Doe',
    avatar_url: null,
    phone: '+250 788 999 888',
  },
  last_message: {
    id: 'msg-1',
    conversation_id: convId,
    sender_id: otherUserId,
    body: 'Hello! I found your phone.',
    created_at: new Date().toISOString(),
    read_at: null,
    is_mine: false,
  },
  unread_count: 0,
  created_at: new Date().toISOString(),
};

const renderChat = () => {
  localStorage.setItem('ifind_token', 'test-jwt-token');
  localStorage.setItem(
    'ifind_user',
    JSON.stringify({
      id: myUserId,
      email: 'me@ur.ac.rw',
      full_name: 'Me Myself',
      role: 'user',
      is_active: true,
      share_phone_with_matches: true,
    })
  );

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[`/chat/${convId}`]}>
            <Routes>
              <Route path="/chat" element={<Chat />} />
              <Route path="/chat/:conversationId" element={<Chat />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
};

describe('Chat Component - Rendering, Character Limit & States', () => {
  let wsUrls: string[] = [];
  let wsSentMessages: string[] = [];

  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    wsUrls = [];
    wsSentMessages = [];

    // Mock window.WebSocket
    class MockWebSocket {
      readyState = 1; // OPEN
      onopen: (() => void) | null = null;
      onmessage: ((e: { data: string }) => void) | null = null;
      onclose: (() => void) | null = null;
      onerror: (() => void) | null = null;
      send = vi.fn((payload: string) => {
        wsSentMessages.push(payload);
        try {
          const parsed = JSON.parse(payload);
          if (parsed.type === 'auth') {
            setTimeout(() => {
              this.onmessage?.({ data: JSON.stringify({ type: 'auth_ok' }) });
            }, 5);
          }
        } catch {
          // ignore
        }
      });
      close = vi.fn();
      constructor(url: string) {
        wsUrls.push(url);
        setTimeout(() => this.onopen?.(), 10);
      }
    }
    vi.stubGlobal('WebSocket', MockWebSocket);
  });

  it('sends JWT in the first WebSocket message instead of URL query string', async () => {
    vi.spyOn(apiClient, 'GET').mockImplementation((path: string) => {
      if (path === '/api/conversations') {
        return Promise.resolve({
          data: { items: [mockConversation], total: 1, page: 1, limit: 50, total_pages: 1 },
          error: undefined,
          response: new Response(),
        } as any);
      }
      return Promise.resolve({
        data: { items: [], total: 0, page: 1, limit: 50, total_pages: 1 },
        error: undefined,
        response: new Response(),
      } as any);
    });

    vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: { marked_read: 0 },
      error: undefined,
      response: new Response(),
    } as any);

    renderChat();

    await waitFor(() => {
      expect(wsUrls.length).toBeGreaterThan(0);
      expect(wsSentMessages.length).toBeGreaterThan(0);
    });

    expect(wsUrls[0]).not.toContain('token=');
    expect(wsUrls[0]).not.toContain('test-jwt-token');
    expect(JSON.parse(wsSentMessages[0])).toEqual({
      type: 'auth',
      token: 'test-jwt-token',
    });
  });

  it('renders messages as plain text without executing or parsing HTML markup', async () => {
    const maliciousHtml = '<span id="malicious-payload">XSS Test String</span>';

    vi.spyOn(apiClient, 'GET').mockImplementation((path: string) => {
      if (path === '/api/conversations') {
        return Promise.resolve({
          data: { items: [mockConversation], total: 1, page: 1, limit: 50, total_pages: 1 },
          error: undefined,
          response: new Response(),
        } as any);
      }
      if (path.includes('/messages')) {
        return Promise.resolve({
          data: {
            items: [
              {
                id: 'msg-1',
                conversation_id: convId,
                sender_id: otherUserId,
                body: maliciousHtml,
                created_at: new Date().toISOString(),
                read_at: null,
                is_mine: false,
              },
            ],
            total: 1,
            page: 1,
            limit: 50,
            total_pages: 1,
          },
          error: undefined,
          response: new Response(),
        } as any);
      }
      return Promise.resolve({
        data: mockConversation,
        error: undefined,
        response: new Response(),
      } as any);
    });

    vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: { marked_read: 1 },
      error: undefined,
      response: new Response(),
    } as any);

    renderChat();

    // Verify plain text rendering
    await waitFor(
      () => {
        expect(screen.getByText(maliciousHtml)).toBeInTheDocument();
      },
      { timeout: 10000 }
    );

    // The span element with id "malicious-payload" must NOT exist in the DOM
    expect(document.getElementById('malicious-payload')).toBeNull();
  }, 15000);

  it('enforces 1000-character limit with active counter', async () => {
    vi.spyOn(apiClient, 'GET').mockImplementation((path: string) => {
      if (path === '/api/conversations') {
        return Promise.resolve({
          data: { items: [mockConversation], total: 1, page: 1, limit: 50, total_pages: 1 },
          error: undefined,
          response: new Response(),
        } as any);
      }
      return Promise.resolve({
        data: { items: [], total: 0, page: 1, limit: 50, total_pages: 1 },
        error: undefined,
        response: new Response(),
      } as any);
    });

    vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: { marked_read: 0 },
      error: undefined,
      response: new Response(),
    } as any);

    renderChat();

    await waitFor(() => {
      expect(screen.getByTestId('chat-input')).toBeInTheDocument();
    });

    const input = screen.getByTestId('chat-input');
    expect(screen.getByText('0/1000')).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'Hello world' } });
    expect(screen.getByText('11/1000')).toBeInTheDocument();
  });

  it('displays closed banner when conversation is closed', async () => {
    const closedConv = { ...mockConversation, is_closed: true };

    vi.spyOn(apiClient, 'GET').mockImplementation((path: string) => {
      if (path === '/api/conversations') {
        return Promise.resolve({
          data: { items: [closedConv], total: 1, page: 1, limit: 50, total_pages: 1 },
          error: undefined,
          response: new Response(),
        } as any);
      }
      if (path.includes('/messages')) {
        return Promise.resolve({
          data: { items: [], total: 0, page: 1, limit: 50, total_pages: 1 },
          error: undefined,
          response: new Response(),
        } as any);
      }
      return Promise.resolve({
        data: closedConv,
        error: undefined,
        response: new Response(),
      } as any);
    });

    vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: { marked_read: 0 },
      error: undefined,
      response: new Response(),
    } as any);

    renderChat();

    await waitFor(() => {
      expect(
        screen.getByText(/this conversation is closed because the match or reports have been resolved or declined/i)
      ).toBeInTheDocument();
    });

    // Input should be disabled
    const input = screen.getByTestId('chat-input');
    expect(input).toBeDisabled();
  });
});
