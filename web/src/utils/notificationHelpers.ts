import { TFunction } from 'i18next';

export interface NotificationItem {
  id: string;
  type: string;
  title_key: string;
  body_key?: string | null;
  payload?: Record<string, any> | null;
  is_read: boolean;
  created_at: string;
}

export function getNotificationDetails(notif: NotificationItem, t: TFunction) {
  const type = notif.type;
  const payload = notif.payload || {};

  let title = t(`notifications.types.${type}.title`, {
    defaultValue: t(`notifications.keys.${notif.title_key}`, {
      defaultValue: type.replace(/_/g, ' ').toUpperCase(),
    }),
  });

  let message = '';
  if (notif.body_key) {
    message = t(`notifications.keys.${notif.body_key}`, {
      defaultValue: '',
      ...payload,
    });
  }

  if (!message) {
    if (type === 'match_found') {
      const scorePercent = payload.score ? Math.round(Number(payload.score) * 100) : null;
      message = scorePercent
        ? t('notifications.matchFoundWithScore', { score: scorePercent, defaultValue: `Match score: ${scorePercent}%` })
        : t('notifications.matchFoundDesc', { defaultValue: 'A potential match was found for your report.' });
    } else if (type === 'match_confirmed') {
      message = t('notifications.matchConfirmedDesc', {
        defaultValue: 'The finder confirmed the match. You can now chat to coordinate recovery!',
      });
    } else if (type === 'match_interest') {
      message = t('notifications.matchInterestDesc', {
        defaultValue: 'The owner of the lost item expressed interest in this match.',
      });
    } else if (type === 'match_rejected') {
      message = t('notifications.matchRejectedDesc', {
        defaultValue: 'A match was declined and the item report status has been updated.',
      });
    } else if (type === 'match_cancelled') {
      message = t('notifications.matchCancelledDesc', {
        defaultValue: 'A related report was deleted and the match has been cancelled.',
      });
    } else if (type === 'report_resolved') {
      message = t('notifications.reportResolvedDesc', {
        defaultValue: 'Your matched report was marked resolved and the item is reunited!',
      });
    } else if (type === 'new_message') {
      message = payload.sender_name
        ? t('notifications.newMessageFrom', { sender: payload.sender_name, defaultValue: `New message from ${payload.sender_name}` })
        : t('notifications.newMessageDesc', { defaultValue: 'You received a new message in chat.' });
    } else {
      message = t('notifications.genericDesc', { defaultValue: 'You have a new campus notification.' });
    }
  }

  // Determine navigation target
  let targetUrl = '/notifications';
  if (payload.conversation_id) {
    targetUrl = `/chat/${payload.conversation_id}`;
  } else if (payload.match_id) {
    targetUrl = `/matches/${payload.match_id}`;
  } else if (type === 'match_found' || type === 'match_confirmed' || type === 'match_rejected') {
    targetUrl = '/matches';
  } else if (type === 'new_message') {
    targetUrl = '/chat';
  }

  return { title, message, targetUrl };
}
