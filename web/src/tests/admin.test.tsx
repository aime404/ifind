import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { ThemeProvider } from '../context/ThemeContext';
import { AdminRoute } from '../components/AdminRoute';
import { Navbar } from '../components/Navbar';
import { AdminReports } from '../pages/admin/AdminReports';
import { AdminUsers } from '../pages/admin/AdminUsers';
import { apiClient } from '../api/client';
import '../i18n';

const renderWithProviders = (ui: React.ReactElement, initialEntries: string[] = ['/admin']) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
};

describe('Admin Route Guard, Navbar Link, Reason Modals & Guard Errors', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('renders 403 Forbidden page and hides Admin nav link for normal users', async () => {
    localStorage.setItem('ifind_token', 'user-jwt');
    localStorage.setItem(
      'ifind_user',
      JSON.stringify({
        id: '11111111-1111-1111-1111-111111111111',
        email: 'student@ur.ac.rw',
        full_name: 'Regular Student',
        role: 'user',
        is_active: true,
      })
    );

    vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: { items: [], total: 0, page: 1, limit: 20, total_pages: 0, unread_count: 0 },
      error: undefined,
      response: new Response(),
    } as any);

    renderWithProviders(
      <>
        <Navbar />
        <Routes>
          <Route
            path="/admin/*"
            element={
              <AdminRoute>
                <div>Admin Secret Area</div>
              </AdminRoute>
            }
          />
        </Routes>
      </>,
      ['/admin']
    );

    expect(await screen.findByTestId('forbidden-page')).toBeInTheDocument();
    expect(screen.getByText(/403 - Access Denied/i)).toBeInTheDocument();
    expect(screen.queryByText('Admin Secret Area')).not.toBeInTheDocument();
    expect(document.querySelector('a[href="/admin"]')).toBeNull();
  });

  it('allows admin users to access AdminRoute and shows Admin nav link', async () => {
    localStorage.setItem('ifind_token', 'admin-jwt');
    localStorage.setItem(
      'ifind_user',
      JSON.stringify({
        id: '22222222-2222-2222-2222-222222222222',
        email: 'admin@ifind.rw',
        full_name: 'Admin User',
        role: 'admin',
        is_active: true,
      })
    );

    vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: { items: [], total: 0, page: 1, limit: 20, total_pages: 0, unread_count: 0 },
      error: undefined,
      response: new Response(),
    } as any);

    renderWithProviders(
      <>
        <Navbar />
        <Routes>
          <Route
            path="/admin"
            element={
              <AdminRoute>
                <div>Admin Secret Area</div>
              </AdminRoute>
            }
          />
        </Routes>
      </>,
      ['/admin']
    );

    expect(await screen.findByText('Admin Secret Area')).toBeInTheDocument();
    expect(screen.queryByTestId('forbidden-page')).not.toBeInTheDocument();

    // Admin link lives inside the avatar dropdown — open it first, then verify the link is present
    const userMenuBtn = screen.getByTestId('user-menu-btn');
    fireEvent.click(userMenuBtn);
    expect(await screen.findByRole('link', { name: /^Admin$/i })).toBeInTheDocument();
  });

  it('requires a reason before submitting report status change or moderation hide modal', async () => {
    // Note: 15 000 ms timeout — drawer detail query adds an extra async round-trip in JSDOM
    localStorage.setItem('ifind_token', 'admin-jwt');
    localStorage.setItem(
      'ifind_user',
      JSON.stringify({
        id: '22222222-2222-2222-2222-222222222222',
        email: 'admin@ifind.rw',
        full_name: 'Admin User',
        role: 'admin',
        is_active: true,
      })
    );

    const mockReport = {
      id: '33333333-3333-3333-3333-333333333333',
      type: 'lost',
      name: 'Lost Backpack',
      description: 'Black backpack',
      category: 'bag',
      location: 'Main Hall',
      event_date: '2026-11-20',
      image_url: null,
      status: 'submitted',
      moderation_state: 'visible',
      user_id: '44444444-4444-4444-4444-444444444444',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      user: {
        id: '44444444-4444-4444-4444-444444444444',
        email: 'owner@ur.ac.rw',
        full_name: 'Owner User',
        role: 'user',
        is_active: true,
        created_at: new Date().toISOString(),
      },
    };

    vi.spyOn(apiClient, 'GET').mockImplementation((path: string) => {
      if (path === '/api/admin/reports') {
        return Promise.resolve({
          data: { items: [mockReport], total: 1, page: 1, limit: 15, total_pages: 1 },
          error: undefined,
          response: new Response(),
        } as any);
      }
      return Promise.resolve({
        data: mockReport,
        error: undefined,
        response: new Response(),
      } as any);
    });

    const patchSpy = vi.spyOn(apiClient, 'PATCH').mockResolvedValue({
      data: { ...mockReport, status: 'resolved' },
      error: undefined,
      response: new Response(),
    } as any);

    renderWithProviders(<AdminReports />);

    const inspectBtn = await screen.findByRole('button', { name: /Inspect/i });
    fireEvent.click(inspectBtn);

    const changeStatusBtn = await screen.findByRole('button', { name: /Change Status/i });
    fireEvent.click(changeStatusBtn);

    // Submitting with empty reason must trigger client validation error and NOT call PATCH
    const confirmBtn = await screen.findByRole('button', { name: /^Confirm$/i });
    fireEvent.click(confirmBtn);

    expect(await screen.findByText(/A reason is required for this action/i)).toBeInTheDocument();
    expect(patchSpy).not.toHaveBeenCalled();

    // Entering a valid reason submits cleanly
    const textarea = screen.getByPlaceholderText(/Explain why this administrative action/i);
    fireEvent.change(textarea, { target: { value: 'Verified handover at security desk' } });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledTimes(1);
    });
  }, 15000);

  it('displays translated guard error messages when backend blocks self-deactivation or last-admin demotion', async () => {
    const adminId = '22222222-2222-2222-2222-222222222222';
    localStorage.setItem('ifind_token', 'admin-jwt');
    localStorage.setItem(
      'ifind_user',
      JSON.stringify({
        id: adminId,
        email: 'admin@ifind.rw',
        full_name: 'Admin User',
        role: 'admin',
        is_active: true,
      })
    );

    const mockAdminUser = {
      id: adminId,
      email: 'admin@ifind.rw',
      full_name: 'Admin User',
      phone: null,
      bio: null,
      avatar_url: null,
      role: 'admin',
      preferred_language: 'en',
      is_active: true,
      email_verified: true,
      email_notifications_enabled: true,
      created_at: new Date().toISOString(),
      recent_reports: [],
      recent_notifications: [],
      recent_audit_actions: [],
    };

    vi.spyOn(apiClient, 'GET').mockImplementation((path: string) => {
      if (path === '/api/admin/users') {
        return Promise.resolve({
          data: { items: [mockAdminUser], total: 1, page: 1, limit: 15, total_pages: 1 },
          error: undefined,
          response: new Response(),
        } as any);
      }
      return Promise.resolve({
        data: mockAdminUser,
        error: undefined,
        response: new Response(),
      } as any);
    });

    vi.spyOn(apiClient, 'PATCH').mockResolvedValue({
      data: undefined,
      error: { detail: 'CANNOT_DEACTIVATE_SELF' },
      response: new Response(null, { status: 400 }),
    } as any);

    renderWithProviders(<AdminUsers />);

    const inspectBtn = await screen.findByRole('button', { name: /Inspect/i });
    fireEvent.click(inspectBtn);

    const deactivateBtn = await screen.findByRole('button', { name: /Deactivate/i });
    fireEvent.click(deactivateBtn);

    const confirmBtn = await screen.findByRole('button', { name: /^Confirm$/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.getAllByText(/You cannot deactivate your own admin account/i).length).toBeGreaterThan(0);
    });
  });
});
