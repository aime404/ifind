import { TFunction } from 'i18next';

/**
 * Formats a date/timestamp string into a clean relative label (e.g. "2h ago", "Yesterday", "just now").
 */
export function formatRelativeTime(isoOrDate: string | null | undefined, t: TFunction): string {
  if (!isoOrDate) return '';
  const date = new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return '';

  const diffSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 60) {
    return t('common.justNow', 'just now');
  }
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return t('common.minutesAgo', { count: diffMinutes, defaultValue: `${diffMinutes}m ago` });
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return t('common.hoursAgo', { count: diffHours, defaultValue: `${diffHours}h ago` });
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) {
    return t('common.yesterday', 'Yesterday');
  }
  if (diffDays < 30) {
    return t('common.daysAgo', { count: diffDays, defaultValue: `${diffDays}d ago` });
  }
  return date.toLocaleDateString();
}
