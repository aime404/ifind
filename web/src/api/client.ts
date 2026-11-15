import createClient, { type Middleware } from 'openapi-fetch';
import type { paths } from './schema';
import i18n from '../i18n';

const baseUrl = import.meta.env.VITE_API_URL || 'http://localhost:8000';

export const apiClient = createClient<paths>({ baseUrl });

const authMiddleware: Middleware = {
  async onRequest({ request }) {
    const token = localStorage.getItem('ifind_token');
    if (token) {
      request.headers.set('Authorization', `Bearer ${token}`);
    }
    return request;
  },
  async onResponse({ response }) {
    if (response.status === 401) {
      localStorage.removeItem('ifind_token');
      localStorage.removeItem('ifind_user');
      const pathname = window.location.pathname;
      if (
        !pathname.startsWith('/login') &&
        !pathname.startsWith('/register') &&
        !pathname.startsWith('/forgot-password') &&
        !pathname.startsWith('/reset-password')
      ) {
        window.location.href = `/login?redirect=${encodeURIComponent(pathname)}`;
      }
    }
    return response;
  },
};

apiClient.use(authMiddleware);

/**
 * Extracts a localized error message from API responses or exceptions.
 */
export function extractErrorMessage(error: unknown, fallbackKey = 'errors.generic'): string {
  if (!error) return i18n.t(fallbackKey);

  // If error has a structured detail object from backend: { detail: { code: "...", message: "..." } }
  if (typeof error === 'object' && error !== null) {
    const errObj = error as Record<string, unknown>;

    if (errObj.detail && typeof errObj.detail === 'object') {
      const detail = errObj.detail as Record<string, unknown>;
      if (typeof detail.code === 'string') {
        const translated = i18n.t(`errors.${detail.code}`);
        if (translated && !translated.startsWith('errors.')) {
          return translated;
        }
      }
      if (typeof detail.message === 'string') {
        return detail.message;
      }
    }

    if (typeof errObj.detail === 'string') {
      const translated = i18n.t(`errors.${errObj.detail}`);
      if (translated && !translated.startsWith('errors.')) {
        return translated;
      }
      return errObj.detail;
    }

    if (typeof errObj.message === 'string') {
      return errObj.message;
    }
  }

  return i18n.t(fallbackKey);
}
