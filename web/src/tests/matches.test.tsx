import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MatchDetail } from '../pages/matches/MatchDetail';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { apiClient } from '../api/client';

const lostUserId = '11111111-1111-1111-1111-111111111111';
const foundUserId = '22222222-2222-2222-2222-222222222222';
const matchId = '33333333-3333-3333-3333-333333333333';
const convId = '44444444-4444-4444-4444-444444444444';

const baseMatch = {
  id: matchId,
  lost_report_id: 'aaaa-1111',
  found_report_id: 'bbbb-2222',
  score: 0.88,
  text_score: 0.92,
  status: 'pending',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  conversation_id: null,
  lost_report: {
    id: 'aaaa-1111',
    user_id: lostUserId,
    type: 'lost',
    name: 'Lost Blue Backpack',
    description: 'Contains notebook and pens',
    category: 'bag',
    location: 'Main Library',
    event_date: '2026-03-01',
    image_url: null,
    status: 'matched',
    user: { id: lostUserId, full_name: 'Lost Owner' },
  },
  found_report: {
    id: 'bbbb-2222',
    user_id: foundUserId,
    type: 'found',
    name: 'Found Blue Bag',
    description: 'Found on table in library',
    category: 'bag',
    location: 'Main Library Table 4',
    event_date: '2026-03-01',
    image_url: null,
    status: 'matched',
    user: { id: foundUserId, full_name: 'Found Finder' },
  },
};

const renderMatchDetail = (currentUser: any) => {
  localStorage.setItem('ifind_token', 'test-token');
  localStorage.setItem('ifind_user', JSON.stringify(currentUser));

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[`/matches/${matchId}`]}>
            <Routes>
              <Route path="/matches/:id" element={<MatchDetail />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
};

describe('MatchDetail - Role-Based Actions Visibility', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('shows "Confirm Match" and "Decline Match" for the FOUND report owner, but NOT "Express Interest"', async () => {
    vi.spyOn(apiClient, 'GET').mockResolvedValueOnce({
      data: { ...baseMatch, status: 'pending' },
      error: undefined,
      response: new Response(),
    } as any);

    renderMatchDetail({
      id: foundUserId,
      email: 'finder@ur.ac.rw',
      full_name: 'Found Finder',
      role: 'user',
      is_active: true,
      share_phone_with_matches: false,
    });

    await waitFor(() => {
      expect(screen.getByText('Lost Blue Backpack')).toBeInTheDocument();
      expect(screen.getByText('Found Blue Bag')).toBeInTheDocument();
    });

    // Finder should see Confirm Match
    expect(screen.getByTestId('confirm-match-btn')).toBeInTheDocument();
    expect(screen.getByTestId('reject-match-btn')).toBeInTheDocument();

    // Finder should NOT see Express Interest
    expect(screen.queryByTestId('express-interest-btn')).not.toBeInTheDocument();
  });

  it('shows "Express Interest" and "Decline Match" for the LOST report owner, but NOT "Confirm Match"', async () => {
    vi.spyOn(apiClient, 'GET').mockResolvedValueOnce({
      data: { ...baseMatch, status: 'pending' },
      error: undefined,
      response: new Response(),
    } as any);

    renderMatchDetail({
      id: lostUserId,
      email: 'owner@ur.ac.rw',
      full_name: 'Lost Owner',
      role: 'user',
      is_active: true,
      share_phone_with_matches: false,
    });

    await waitFor(() => {
      expect(screen.getByText('Lost Blue Backpack')).toBeInTheDocument();
    });

    // Lost report owner sees Express Interest
    expect(screen.getByTestId('express-interest-btn')).toBeInTheDocument();
    expect(screen.getByTestId('reject-match-btn')).toBeInTheDocument();

    // Lost report owner does NOT see Confirm Match
    expect(screen.queryByTestId('confirm-match-btn')).not.toBeInTheDocument();
  });

  it('shows "Open Recovery Chat" when match is confirmed and conversation_id exists', async () => {
    vi.spyOn(apiClient, 'GET').mockResolvedValueOnce({
      data: {
        ...baseMatch,
        status: 'confirmed',
        conversation_id: convId,
      },
      error: undefined,
      response: new Response(),
    } as any);

    renderMatchDetail({
      id: lostUserId,
      email: 'owner@ur.ac.rw',
      full_name: 'Lost Owner',
      role: 'user',
      is_active: true,
      share_phone_with_matches: false,
    });

    await waitFor(() => {
      expect(screen.getByTestId('open-chat-btn')).toBeInTheDocument();
    });

    // Pending buttons must not be visible
    expect(screen.queryByTestId('confirm-match-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('express-interest-btn')).not.toBeInTheDocument();

    // Opening an already-confirmed match renders static check with NO confetti
    const check = screen.getByTestId('success-check');
    expect(check).toHaveAttribute('data-animated', 'false');
    expect(screen.queryByTestId('success-confetti')).not.toBeInTheDocument();
  });
});
