import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { Login } from '../pages/auth/Login';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { apiClient } from '../api/client';

const renderLogin = () => {
  return render(
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Login />
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
};

describe('Login Component', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('renders login form elements properly', () => {
    renderLogin();

    expect(screen.getByLabelText(/campus email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
  });

  it('allows typing email and password and submits to API', async () => {
    const postSpy = vi.spyOn(apiClient, 'POST').mockResolvedValueOnce({
      data: {
        access_token: 'fake-jwt-token-12345',
        token_type: 'bearer',
        user: {
          id: '123e4567-e89b-12d3-a456-426614174000',
          email: 'test@ur.ac.rw',
          full_name: 'Test Student',
          share_phone_with_matches: false,
          role: 'user',
          is_active: true,
        },
      },
      error: undefined,
      response: new Response(),
    } as any);

    renderLogin();

    const emailInput = screen.getByLabelText(/campus email/i);
    const passwordInput = screen.getByLabelText(/^password$/i);
    const submitBtn = screen.getByRole('button', { name: /sign in/i });

    fireEvent.change(emailInput, { target: { value: 'test@ur.ac.rw' } });
    fireEvent.change(passwordInput, { target: { value: 'password123' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/api/auth/login', {
        body: {
          email: 'test@ur.ac.rw',
          password: 'password123',
        },
      });
      expect(localStorage.getItem('ifind_token')).toBe('fake-jwt-token-12345');
    });
  });
});
