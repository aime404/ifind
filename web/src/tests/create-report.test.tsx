import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CreateReport } from '../pages/reports/CreateReport';
import { ToastProvider } from '../context/ToastContext';
import { AuthProvider } from '../context/AuthContext';

const renderCreateReport = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <CreateReport />
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
};

describe('CreateReport Component & Validation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders all required form fields', () => {
    renderCreateReport();

    expect(screen.getByText(/report type/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/item name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/category/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/description/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/location on campus/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/date lost \/ found/i)).toBeInTheDocument();
  });

  it('rejects photo files that are not JPEG, PNG, or WebP', async () => {
    renderCreateReport();

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeInTheDocument();

    const invalidFile = new File(['dummy content'], 'document.pdf', {
      type: 'application/pdf',
    });

    fireEvent.change(fileInput, { target: { files: [invalidFile] } });

    await waitFor(() => {
      expect(screen.getByText(/unsupported photo format/i)).toBeInTheDocument();
    });
  });

  it('rejects photo files larger than 5 MB', async () => {
    renderCreateReport();

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    // 6 MB file
    const largeFile = new File([new Uint8Array(6 * 1024 * 1024)], 'large.jpg', {
      type: 'image/jpeg',
    });

    fireEvent.change(fileInput, { target: { files: [largeFile] } });

    await waitFor(() => {
      expect(screen.getByText(/photo exceeds maximum allowed size of 5 mb/i)).toBeInTheDocument();
    });
  });

  it('accepts valid JPEG photo and displays preview', async () => {
    renderCreateReport();

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const validFile = new File(['valid image content'], 'photo.jpg', {
      type: 'image/jpeg',
    });

    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(screen.getByAltText(/preview/i)).toBeInTheDocument();
      expect(screen.getByText(/remove photo/i)).toBeInTheDocument();
    });
  });
});
