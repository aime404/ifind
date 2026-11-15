import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { AuthProvider } from '../context/AuthContext';
import { ThemeProvider } from '../context/ThemeContext';
import i18n from '../i18n';

const renderNavbar = () => {
  return render(
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Navbar />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
};

describe('Language Switcher Component', () => {
  beforeEach(async () => {
    localStorage.clear();
    await i18n.changeLanguage('en');
  });

  it('renders default language as English', () => {
    renderNavbar();
    expect(screen.getByText(/browse reports/i)).toBeInTheDocument();
  });

  it('switches to French and updates UI strings', async () => {
    renderNavbar();

    const langBtn = screen.getByTitle(/change language/i);
    fireEvent.click(langBtn);

    const frOption = screen.getByText('Français');
    fireEvent.click(frOption);

    await waitFor(() => {
      expect(screen.getByText(/parcourir les annonces/i)).toBeInTheDocument();
      expect(localStorage.getItem('ifind_language')).toBe('fr');
    });
  });

  it('switches to Kinyarwanda and updates UI strings', async () => {
    renderNavbar();

    const langBtn = screen.getByTitle(/change language/i);
    fireEvent.click(langBtn);

    const rwOption = screen.getByText('Kinyarwanda');
    fireEvent.click(rwOption);

    await waitFor(() => {
      expect(screen.getByText(/shakisha ibyabonetse/i)).toBeInTheDocument();
      expect(localStorage.getItem('ifind_language')).toBe('rw');
    });
  });
});
