import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { CreateReport } from '../pages/reports/CreateReport';
import { ReportDetail } from '../pages/reports/ReportDetail';
import { MyReports } from '../pages/reports/MyReports';
import { MatchDetail } from '../pages/matches/MatchDetail';
import { apiClient } from '../api/client';
import '../i18n';

const ownerId = '11111111-1111-1111-1111-111111111111';
const finderId = '22222222-2222-2222-2222-222222222222';
const reportId = 'aaaa1111-1111-1111-1111-111111111111';
const matchId = 'bbbb2222-2222-2222-2222-222222222222';

const baseUser = {
  id: ownerId,
  email: 'student@ur.ac.rw',
  full_name: 'Student User',
  role: 'user',
  is_active: true,
  share_phone_with_matches: false,
};

const renderWithProviders = (ui: React.ReactElement, initialEntries: string[] = ['/']) => {
  localStorage.setItem('ifind_token', 'test-token');
  localStorage.setItem('ifind_user', JSON.stringify(baseUser));

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
};

describe('SuccessAnimation once-only behavior across actions', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('plays drawing check and confetti on report submit', async () => {
    vi.spyOn(apiClient, 'POST').mockResolvedValueOnce({
      data: { id: reportId, name: 'Blue Wallet' },
      error: undefined,
      response: new Response(null, { status: 201 }),
    } as any);

    renderWithProviders(
      <Routes>
        <Route path="/reports/create" element={<CreateReport />} />
        <Route path="/reports/:id" element={<div>Report Page</div>} />
      </Routes>,
      ['/reports/create']
    );

    fireEvent.change(screen.getByLabelText(/item name/i), { target: { value: 'Blue Wallet' } });
    fireEvent.change(screen.getByLabelText(/description/i), {
      target: { value: 'Lost leather wallet near library' },
    });
    fireEvent.change(screen.getByLabelText(/location on campus/i), {
      target: { value: 'Main Library' },
    });

    const submitBtn = screen.getByRole('button', { name: /submit report/i });
    fireEvent.click(submitBtn);

    const check = await screen.findByTestId('success-check');
    expect(check).toHaveAttribute('data-animated', 'true');
    expect(screen.getByTestId('success-confetti')).toBeInTheDocument();
  });

  it('plays confetti once when confirming a pending match, and static check when opening already-confirmed match', async () => {
    // 1) Opening already-confirmed match -> static check, NO confetti
    const confirmedMatch = {
      id: matchId,
      lost_report_id: 'r1',
      found_report_id: 'r2',
      score: 0.9,
      text_score: 0.9,
      status: 'confirmed',
      conversation_id: 'c1',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      lost_report: {
        id: 'r1',
        user_id: ownerId,
        type: 'lost',
        name: 'Lost Watch',
        description: 'Silver watch',
        category: 'other',
        location: 'Hall A',
        event_date: '2026-11-20',
        image_url: null,
        status: 'matched',
        user: { id: ownerId, full_name: 'Owner' },
      },
      found_report: {
        id: 'r2',
        user_id: finderId,
        type: 'found',
        name: 'Found Watch',
        description: 'Silver watch',
        category: 'other',
        location: 'Hall A',
        event_date: '2026-11-20',
        image_url: null,
        status: 'matched',
        user: { id: finderId, full_name: 'Finder' },
      },
    };

    vi.spyOn(apiClient, 'GET').mockResolvedValueOnce({
      data: confirmedMatch,
      error: undefined,
      response: new Response(),
    } as any);

    const view1 = renderWithProviders(
      <Routes>
        <Route path="/matches/:id" element={<MatchDetail />} />
      </Routes>,
      [`/matches/${matchId}`]
    );

    const staticCheck = await screen.findByTestId('success-check');
    expect(staticCheck).toHaveAttribute('data-animated', 'false');
    expect(screen.queryByTestId('success-confetti')).not.toBeInTheDocument();
    view1.unmount();

    // 2) Confirming a pending match as finder -> animated check + confetti plays once
    vi.restoreAllMocks();
    localStorage.setItem('ifind_token', 'test-token');
    localStorage.setItem('ifind_user', JSON.stringify({ ...baseUser, id: finderId }));

    let statusNow = 'pending';
    vi.spyOn(apiClient, 'GET').mockImplementation(() =>
      Promise.resolve({
        data: { ...confirmedMatch, status: statusNow },
        error: undefined,
        response: new Response(),
      } as any)
    );
    vi.spyOn(apiClient, 'POST').mockImplementation(() => {
      statusNow = 'confirmed';
      return Promise.resolve({
        data: { ...confirmedMatch, status: 'confirmed' },
        error: undefined,
        response: new Response(),
      } as any);
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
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

    const confirmBtn = await screen.findByTestId('confirm-match-btn');
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      const animCheck = screen.getByTestId('success-check');
      expect(animCheck).toHaveAttribute('data-animated', 'true');
      expect(screen.getByTestId('success-confetti')).toBeInTheDocument();
    });
  });

  it('shows static green check for already-resolved ReportDetail, and plays confetti after resolving via modal', async () => {
    const baseReport = {
      id: reportId,
      user_id: ownerId,
      type: 'lost',
      name: 'Lost Keys',
      description: 'Car keys',
      category: 'keys',
      location: 'Gate 1',
      event_date: '2026-11-20',
      image_url: null,
      status: 'resolved',
      moderation_state: 'visible',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      user: { id: ownerId, full_name: 'Student User' },
    };

    // Already resolved -> static green check, no confetti
    vi.spyOn(apiClient, 'GET').mockResolvedValueOnce({
      data: baseReport,
      error: undefined,
      response: new Response(),
    } as any);

    const view1 = renderWithProviders(
      <Routes>
        <Route path="/reports/:id" element={<ReportDetail />} />
      </Routes>,
      [`/reports/${reportId}`]
    );

    const staticCheck = await screen.findByTestId('success-check');
    expect(staticCheck).toHaveAttribute('data-animated', 'false');
    expect(screen.queryByTestId('success-confetti')).not.toBeInTheDocument();
    view1.unmount();

    // Resolving a matched report -> animated check + confetti
    vi.restoreAllMocks();
    let repStatus = 'matched';
    vi.spyOn(apiClient, 'GET').mockImplementation(() =>
      Promise.resolve({
        data: { ...baseReport, status: repStatus },
        error: undefined,
        response: new Response(),
      } as any)
    );
    vi.spyOn(apiClient, 'PATCH').mockImplementation(() => {
      repStatus = 'resolved';
      return Promise.resolve({
        data: { ...baseReport, status: 'resolved' },
        error: undefined,
        response: new Response(),
      } as any);
    });

    renderWithProviders(
      <Routes>
        <Route path="/reports/:id" element={<ReportDetail />} />
      </Routes>,
      [`/reports/${reportId}`]
    );

    const markResolvedBtn = await screen.findByRole('button', { name: /mark as resolved/i });
    fireEvent.click(markResolvedBtn);

    const confirmBtn = await screen.findByRole('button', { name: /^confirm$/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      const animCheck = screen.getByTestId('success-check');
      expect(animCheck).toHaveAttribute('data-animated', 'true');
      expect(screen.getByTestId('success-confetti')).toBeInTheDocument();
    });
  });

  it('plays success animation inside MyReports modal after resolving an item', async () => {
    const matchedReport = {
      id: reportId,
      user_id: ownerId,
      type: 'lost',
      name: 'Lost Backpack',
      description: 'Black backpack',
      category: 'bag',
      location: 'Library',
      event_date: '2026-11-20',
      image_url: null,
      status: 'matched',
      moderation_state: 'visible',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: { items: [matchedReport], total: 1, page: 1, limit: 50, total_pages: 1 },
      error: undefined,
      response: new Response(),
    } as any);

    const patchSpy = vi.spyOn(apiClient, 'PATCH').mockResolvedValue({
      data: { ...matchedReport, status: 'resolved' },
      error: undefined,
      response: new Response(),
    } as any);

    renderWithProviders(
      <Routes>
        <Route path="/my-reports" element={<MyReports />} />
      </Routes>,
      ['/my-reports']
    );

    const resolveBtn = await screen.findByTestId('my-reports-resolve-btn');
    fireEvent.click(resolveBtn);

    const confirmBtn = await screen.findByTestId('confirm-resolve-btn');
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledTimes(1);
      const animCheck = screen.getByTestId('success-check');
      expect(animCheck).toHaveAttribute('data-animated', 'true');
      expect(screen.getByTestId('success-confetti')).toBeInTheDocument();
    });
  });
});
