import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  MessageSquare,
  Send,
  Phone,
  ArrowLeft,
  Check,
  CheckCheck,
  AlertTriangle,
  Lock,
  RefreshCw,
  Search,
  ChevronDown,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { PageTransition } from '../../components/Motion';

interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  read_at?: string | null;
  created_at: string;
  is_mine?: boolean;
}

export const Chat: React.FC = () => {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, token } = useAuth();
  const queryClient = useQueryClient();

  const [messageText, setMessageText] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesPage, setMessagesPage] = useState(1);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [wsStatus, setWsStatus] = useState<'connecting' | 'connected' | 'disconnected'>('disconnected');
  const [rateLimitError, setRateLimitError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [hasNewUnreadBelow, setHasNewUnreadBelow] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatScrollContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // 1. Fetch conversations list
  const { data: convData, isLoading: isLoadingConvs } = useQuery({
    queryKey: ['conversations'],
    queryFn: async () => {
      const res = await apiClient.GET('/api/conversations', {
        params: { query: { page: 1, limit: 50 } },
      });
      return res.data;
    },
    refetchInterval: 30000,
  });

  const conversations = convData?.items ?? [];

  // Filter conversations by search term
  const filteredConversations = conversations.filter((c) => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      c.other_user.full_name.toLowerCase().includes(term) ||
      c.lost_report_name.toLowerCase().includes(term) ||
      c.found_report_name.toLowerCase().includes(term) ||
      (c.last_message?.body && c.last_message.body.toLowerCase().includes(term))
    );
  });

  // Current active conversation
  const currentConversation = conversations.find((c) => c.id === conversationId);

  // 2. Fetch conversation details if not in list
  const { data: singleConvData } = useQuery({
    queryKey: ['conversation', conversationId],
    queryFn: async () => {
      if (!conversationId) return null;
      const res = await apiClient.GET('/api/conversations/{conversation_id}', {
        params: { path: { conversation_id: conversationId } },
      });
      return res.data;
    },
    enabled: !!conversationId && !currentConversation,
  });

  const activeConv = currentConversation || singleConvData;

  // 3. Fetch message history
  const loadMessages = useCallback(
    async (pageToLoad: number, appendOlder = false) => {
      if (!conversationId) return;
      try {
        if (appendOlder) setIsLoadingOlder(true);
        const res = await apiClient.GET('/api/conversations/{conversation_id}/messages', {
          params: { path: { conversation_id: conversationId }, query: { page: pageToLoad, limit: 50 } },
        });

        if (res.data) {
          const fetched = res.data.items.map((m) => ({
            ...m,
            is_mine: m.sender_id === user?.id,
          }));

          setHasMoreMessages(pageToLoad < res.data.total_pages);
          setMessagesPage(pageToLoad);

          if (appendOlder) {
            setMessages((prev) => [...fetched, ...prev]);
          } else {
            setMessages(fetched);
            // Scroll to bottom on initial load
            setTimeout(() => {
              messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
            }, 100);
          }
        }
      } catch (err) {
        console.error('Failed to load chat messages:', err);
      } finally {
        setIsLoadingOlder(false);
      }
    },
    [conversationId, user?.id]
  );

  useEffect(() => {
    if (conversationId) {
      setMessages([]);
      setRateLimitError(null);
      loadMessages(1, false);

      // Mark messages read on open
      apiClient
        .POST('/api/conversations/{conversation_id}/read', {
          params: { path: { conversation_id: conversationId } },
        })
        .then(() => {
          queryClient.invalidateQueries({ queryKey: ['conversations'] });
          queryClient.invalidateQueries({ queryKey: ['notifications'] });
        })
        .catch(() => {});
    }
  }, [conversationId, loadMessages, queryClient]);

  // 4. WebSocket connection with exponential backoff
  useEffect(() => {
    if (!conversationId || !token) {
      setWsStatus('disconnected');
      return;
    }

    let isSubscribed = true;

    const connectWebSocket = () => {
      if (!isSubscribed) return;

      const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:8000';
      const wsProtocol = apiBase.startsWith('https') ? 'wss:' : 'ws:';
      const hostPart = apiBase.replace(/^https?:\/\//, '');
      const wsUrl = `${wsProtocol}//${hostPart}/api/ws/chat/${conversationId}`;

      setWsStatus('connecting');

      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!isSubscribed) {
            ws.close();
            return;
          }
          // Authenticate as the very first message (never pass JWT in URL query string)
          ws.send(JSON.stringify({ type: 'auth', token }));
        };

        ws.onmessage = (event) => {
          if (!isSubscribed) return;
          try {
            const data = JSON.parse(event.data);

            if (data.type === 'auth_ok') {
              setWsStatus('connected');
              reconnectAttemptsRef.current = 0;
              setRateLimitError(null);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'read' }));
              }
              return;
            }

            if (data.type === 'new_message' && data.message) {
              const msg: ChatMessage = {
                id: data.message.id,
                conversation_id: data.message.conversation_id,
                sender_id: data.message.sender_id,
                body: data.message.body,
                read_at: data.message.read_at,
                created_at: data.message.created_at,
                is_mine: data.message.sender_id === user?.id,
              };

              setMessages((prev) => {
                if (prev.some((m) => m.id === msg.id)) return prev;
                return [...prev, msg];
              });

              // Check if user is scrolled near bottom before auto-scrolling
              const scroller = chatScrollContainerRef.current;
              const isNearBottom = scroller
                ? scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120
                : true;

              if (isNearBottom || msg.is_mine) {
                setHasNewUnreadBelow(false);
                setTimeout(() => {
                  messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
                }, 50);
              } else {
                setHasNewUnreadBelow(true);
              }

              // If message is incoming, send read receipt
              if (data.message.sender_id !== user?.id && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'read' }));
                queryClient.invalidateQueries({ queryKey: ['conversations'] });
                queryClient.invalidateQueries({ queryKey: ['notifications'] });
              }
            } else if (data.type === 'read_receipt') {
              // Update all my unread messages to read
              setMessages((prev) =>
                prev.map((m) =>
                  m.is_mine && !m.read_at ? { ...m, read_at: data.read_at || new Date().toISOString() } : m
                )
              );
            } else if (data.type === 'error') {
              if (data.code === 'RATE_LIMITED') {
                setRateLimitError(t('chat.rateLimited', 'Rate limit exceeded. Please wait a moment before sending more messages.'));
              }
            }
          } catch (err) {
            console.error('Error parsing WebSocket message:', err);
          }
        };

        ws.onclose = () => {
          if (!isSubscribed) return;
          setWsStatus('disconnected');

          // Exponential backoff reconnect: 1s, 2s, 4s, 8s, max 15s
          const attempts = reconnectAttemptsRef.current;
          const delay = Math.min(1000 * Math.pow(2, attempts), 15000);
          reconnectAttemptsRef.current += 1;

          reconnectTimeoutRef.current = window.setTimeout(() => {
            connectWebSocket();
          }, delay);
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch (err) {
        setWsStatus('disconnected');
      }
    };

    connectWebSocket();

    return () => {
      isSubscribed = false;
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [conversationId, token, user?.id, queryClient, t]);

  // Send message handler
  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = messageText.trim();
    if (!trimmed || trimmed.length > 1000 || activeConv?.is_closed) return;

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'message',
          content: trimmed,
          body: trimmed,
        })
      );
      setMessageText('');
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
      setRateLimitError(null);
    } else {
      // WS not ready
      setRateLimitError(t('chat.connectingNotice', 'Connecting to chat service... Please try again.'));
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const formatMessageTime = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const getDayKey = (isoString: string) => {
    const d = new Date(isoString);
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  };

  const formatDayLabel = (isoString: string) => {
    const d = new Date(isoString);
    const today = new Date();
    const yesterday = new Date(Date.now() - 86400000);
    if (d.toDateString() === today.toDateString()) return t('common.today', 'Today');
    if (d.toDateString() === yesterday.toDateString()) return t('common.yesterday', 'Yesterday');
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  };

  return (
    <PageTransition>
      <div
        className="container chat-shell-height"
        style={{
          padding: '1.25rem 1.25rem',
          maxWidth: '1200px',
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
      <div
        className="card"
        style={{
          flex: 1,
          display: 'flex',
          overflow: 'hidden',
          padding: 0,
          border: '1px solid var(--border-color)',
          boxShadow: 'var(--shadow-md)',
        }}
      >
        {/* Left Pane: Conversation List */}
        <div
          style={{
            width: conversationId ? '340px' : '100%',
            maxWidth: '380px',
            borderRight: '1px solid var(--border-color)',
            display: conversationId ? 'none' : 'flex',
            flexDirection: 'column',
            backgroundColor: 'var(--bg-main)',
          }}
          className={conversationId ? 'desktop-conv-list' : ''}
        >
          {/* Header */}
          <div
            style={{
              padding: '1rem',
              borderBottom: '1px solid var(--border-color)',
              backgroundColor: 'var(--bg-card)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <MessageSquare size={20} style={{ color: 'var(--primary)' }} />
              <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                {t('chat.title', 'Messages')}
              </h2>
            </div>

            {/* Search filter */}
            <div style={{ position: 'relative' }}>
              <Search
                size={16}
                style={{
                  position: 'absolute',
                  left: '0.75rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                }}
              />
              <input
                type="text"
                className="input"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t('chat.searchConversations', 'Search chats...')}
                style={{ paddingLeft: '2.25rem', fontSize: '0.85rem' }}
              />
            </div>
          </div>

          {/* Conversation items list */}
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {isLoadingConvs ? (
              <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {[1, 2, 3].map((i) => (
                  <LoadingSkeleton key={i} height="65px" />
                ))}
              </div>
            ) : filteredConversations.length === 0 ? (
              <div
                style={{
                  padding: '3rem 1.5rem',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                  fontSize: '0.875rem',
                }}
              >
                {searchTerm
                  ? t('chat.noMatchingConversations', 'No conversations match your search.')
                  : t('chat.noConversations', 'No active chats yet. Once a match is confirmed, you can chat here.')}
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const isSelected = conv.id === conversationId;
                return (
                  <div
                    key={conv.id}
                    onClick={() => navigate(`/chat/${conv.id}`)}
                    style={{
                      padding: '0.85rem 1rem',
                      borderBottom: '1px solid var(--border-color)',
                      backgroundColor: isSelected ? 'var(--primary-light)' : 'transparent',
                      cursor: 'pointer',
                      transition: 'background-color var(--transition-fast)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                    }}
                    onMouseEnter={(e) => {
                      if (!isSelected) e.currentTarget.style.backgroundColor = 'var(--bg-card)';
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    {/* User Avatar */}
                    {conv.other_user.avatar_url ? (
                      <img
                        src={conv.other_user.avatar_url}
                        alt={conv.other_user.full_name}
                        style={{ width: '42px', height: '42px', borderRadius: '50%', objectFit: 'cover' }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '42px',
                          height: '42px',
                          borderRadius: '50%',
                          backgroundColor: 'var(--primary-light)',
                          color: 'var(--primary)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          fontSize: '0.9rem',
                          flexShrink: 0,
                        }}
                      >
                        {conv.other_user.full_name.charAt(0).toUpperCase()}
                      </div>
                    )}

                    {/* Info */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginBottom: '0.2rem',
                        }}
                      >
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize: '0.9rem',
                            color: 'var(--text-main)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {conv.other_user.full_name}
                        </span>

                        {conv.unread_count > 0 && (
                          <span
                            style={{
                              backgroundColor: 'var(--primary)',
                              color: '#ffffff',
                              borderRadius: '9999px',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              padding: '0.1rem 0.45rem',
                            }}
                          >
                            {conv.unread_count}
                          </span>
                        )}
                      </div>

                      {/* Item label */}
                      <div
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--text-muted)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          marginBottom: '0.2rem',
                        }}
                      >
                        {conv.lost_report_name} ↔ {conv.found_report_name}
                      </div>

                      {/* Last message preview */}
                      <div
                        style={{
                          fontSize: '0.775rem',
                          color: conv.unread_count > 0 ? 'var(--text-main)' : 'var(--text-muted)',
                          fontWeight: conv.unread_count > 0 ? 600 : 400,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {conv.last_message?.body || t('chat.noMessagesYet', 'No messages yet')}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Pane: Active Conversation */}
        {conversationId && activeConv ? (
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              backgroundColor: 'var(--bg-card)',
            }}
          >
            {/* Active Header */}
            <div
              style={{
                padding: '0.75rem 1.25rem',
                borderBottom: '1px solid var(--border-color)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: 'var(--bg-main)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <button
                  onClick={() => navigate('/chat')}
                  className="btn btn-secondary mobile-back-btn"
                  style={{ padding: '0.4rem', marginRight: '0.25rem' }}
                  title={t('common.back', 'Back to chats')}
                >
                  <ArrowLeft size={18} />
                </button>

                {activeConv.other_user.avatar_url ? (
                  <img
                    src={activeConv.other_user.avatar_url}
                    alt={activeConv.other_user.full_name}
                    style={{ width: '40px', height: '40px', borderRadius: '50%', objectFit: 'cover' }}
                  />
                ) : (
                  <div
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '50%',
                      backgroundColor: 'var(--primary-light)',
                      color: 'var(--primary)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: '0.9rem',
                    }}
                  >
                    {activeConv.other_user.full_name.charAt(0).toUpperCase()}
                  </div>
                )}

                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <h3 style={{ fontSize: '1rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                      {activeConv.other_user.full_name}
                    </h3>
                    {/* Phone displayed ONLY if backend returned it */}
                    {activeConv.other_user.phone && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.25rem',
                          fontSize: '0.75rem',
                          backgroundColor: 'var(--primary-light)',
                          color: 'var(--primary-text)',
                          padding: '0.15rem 0.45rem',
                          borderRadius: 'var(--radius-sm)',
                          fontWeight: 600,
                        }}
                      >
                        <Phone size={11} />
                        <span>{activeConv.other_user.phone}</span>
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {activeConv.lost_report_name} ↔ {activeConv.found_report_name}
                  </div>
                </div>
              </div>

              {/* Status indicator */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span
                  style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    backgroundColor:
                      wsStatus === 'connected'
                        ? 'var(--success)'
                        : wsStatus === 'connecting'
                        ? 'var(--warning)'
                        : 'var(--text-muted)',
                  }}
                  title={wsStatus}
                />
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'capitalize' }}>
                  {wsStatus === 'connected'
                    ? t('chat.connected', 'Connected')
                    : wsStatus === 'connecting'
                    ? t('chat.connecting', 'Connecting...')
                    : t('chat.offline', 'Offline')}
                </span>
              </div>
            </div>

            {/* Closed banner if conversation closed */}
            {activeConv.is_closed && (
              <div
                style={{
                  padding: '0.75rem 1.25rem',
                  backgroundColor: 'var(--status-lost-bg)',
                  borderBottom: '1px solid var(--status-lost-border)',
                  color: 'var(--status-lost-text)',
                  fontSize: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <Lock size={16} />
                <span>{t('chat.closedBanner', 'This conversation is closed because the match or reports have been resolved or declined.')}</span>
              </div>
            )}

            {/* Reconnecting indicator banner when offline while open */}
            {!activeConv.is_closed && wsStatus === 'disconnected' && token && (
              <div
                style={{
                  padding: '0.45rem 1.25rem',
                  backgroundColor: 'var(--bg-subtle)',
                  borderBottom: '1px solid var(--border-color)',
                  color: 'var(--text-muted)',
                  fontSize: '0.78rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                }}
              >
                <RefreshCw size={13} className="spin" />
                <span>{t('chat.reconnectingBanner', 'Connection paused — reconnecting automatically...')}</span>
              </div>
            )}

            {/* Rate limit warning banner */}
            {rateLimitError && (
              <div
                style={{
                  padding: '0.75rem 1.25rem',
                  backgroundColor: 'var(--amber-bg)',
                  borderBottom: '1px solid var(--amber-border)',
                  color: 'var(--amber-text)',
                  fontSize: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <AlertTriangle size={16} />
                <span>{rateLimitError}</span>
              </div>
            )}

            {/* Messages Scroll Area */}
            <div
              ref={chatScrollContainerRef}
              onScroll={() => {
                const scroller = chatScrollContainerRef.current;
                if (scroller && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 60) {
                  setHasNewUnreadBelow(false);
                }
              }}
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.65rem',
                position: 'relative',
              }}
            >
              {/* Load older messages button */}
              {hasMoreMessages && (
                <div style={{ textAlign: 'center', marginBottom: '0.5rem' }}>
                  <button
                    onClick={() => loadMessages(messagesPage + 1, true)}
                    disabled={isLoadingOlder}
                    className="btn btn-secondary"
                    style={{ fontSize: '0.75rem', padding: '0.35rem 0.75rem' }}
                  >
                    {isLoadingOlder ? (
                      <RefreshCw size={13} className="spin" />
                    ) : (
                      <span>{t('chat.loadOlder', 'Load older messages')}</span>
                    )}
                  </button>
                </div>
              )}

              {messages.length === 0 ? (
                <div
                  style={{
                    margin: 'auto',
                    textAlign: 'center',
                    color: 'var(--text-muted)',
                    fontSize: '0.875rem',
                  }}
                >
                  <MessageSquare size={36} style={{ margin: '0 auto 0.75rem', opacity: 0.4 }} />
                  <p style={{ margin: 0 }}>
                    {t('chat.startConversation', 'Send a message to coordinate pickup or verification!')}
                  </p>
                </div>
              ) : (
                messages.map((msg, idx) => {
                  const isMine = msg.is_mine;
                  const showDaySeparator =
                    idx === 0 || getDayKey(msg.created_at) !== getDayKey(messages[idx - 1].created_at);
                  return (
                    <React.Fragment key={msg.id}>
                      {showDaySeparator && (
                        <div style={{ display: 'flex', justifyContent: 'center', margin: '0.5rem 0' }}>
                          <span
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: 600,
                              color: 'var(--text-muted)',
                              backgroundColor: 'var(--bg-subtle)',
                              padding: '0.22rem 0.75rem',
                              borderRadius: 'var(--radius-full)',
                              border: '1px solid var(--border-subtle)',
                            }}
                          >
                            {formatDayLabel(msg.created_at)}
                          </span>
                        </div>
                      )}
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: isMine ? 'flex-end' : 'flex-start',
                        }}
                      >
                        <div
                          style={{
                            maxWidth: '75%',
                            padding: '0.7rem 1rem',
                            borderRadius: '18px',
                            borderBottomRightRadius: isMine ? 4 : '18px',
                            borderBottomLeftRadius: isMine ? '18px' : 4,
                            background: isMine ? 'var(--primary-gradient)' : 'var(--bg-subtle)',
                            color: isMine ? '#ffffff' : 'var(--text-main)',
                            fontSize: '0.885rem',
                            lineHeight: 1.48,
                            whiteSpace: 'pre-wrap',
                            wordBreak: 'break-word',
                            border: isMine ? 'none' : '1px solid var(--border-color)',
                            boxShadow: 'var(--shadow-sm)',
                          }}
                        >
                          {/* Render strictly as plain text (no dangerouslySetInnerHTML) */}
                          {msg.body}
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                            fontSize: '0.7rem',
                            color: 'var(--text-muted)',
                            marginTop: '0.22rem',
                            padding: '0 0.25rem',
                          }}
                        >
                          <span>{formatMessageTime(msg.created_at)}</span>
                          {isMine && (
                            <span>
                              {msg.read_at ? (
                                <span title="Read"><CheckCheck size={14} style={{ color: 'var(--primary)' }} /></span>
                              ) : (
                                <span title="Sent"><Check size={14} /></span>
                              )}
                            </span>
                          )}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })
              )}
              <div ref={messagesEndRef} />

              {hasNewUnreadBelow && (
                <button
                  type="button"
                  onClick={() => {
                    setHasNewUnreadBelow(false);
                    messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
                  }}
                  className="btn btn-primary btn-pill"
                  style={{
                    position: 'sticky',
                    bottom: '0.5rem',
                    alignSelf: 'center',
                    fontSize: '0.78rem',
                    padding: '0.4rem 0.85rem',
                    boxShadow: 'var(--shadow-lg)',
                  }}
                >
                  <ChevronDown size={15} />
                  <span>{t('chat.newMessagesPill', 'New messages')}</span>
                </button>
              )}
            </div>

            {/* Input Form */}
            <form
              onSubmit={handleSendMessage}
              style={{
                padding: '0.75rem 1.25rem',
                borderTop: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-main)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem',
              }}
            >
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end' }}>
                <textarea
                  ref={textareaRef}
                  className="input"
                  rows={1}
                  disabled={activeConv.is_closed}
                  value={messageText}
                  onChange={(e) => {
                    if (e.target.value.length <= 1000) {
                      setMessageText(e.target.value);
                    }
                    const el = textareaRef.current;
                    if (el) {
                      el.style.height = 'auto';
                      el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
                    }
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    activeConv.is_closed
                      ? t('chat.closedPlaceholder', 'Conversation closed')
                      : t('chat.typeMessagePlaceholder', 'Type a message... (Press Enter to send)')
                  }
                  style={{
                    resize: 'none',
                    fontSize: '0.885rem',
                    padding: '0.65rem 0.9rem',
                    minHeight: '42px',
                    maxHeight: '120px',
                    borderRadius: '18px',
                  }}
                  data-testid="chat-input"
                />

                <button
                  type="submit"
                  disabled={!messageText.trim() || activeConv.is_closed}
                  className="btn btn-primary"
                  style={{
                    padding: '0.75rem 1rem',
                    height: '42px',
                    flexShrink: 0,
                  }}
                  title={t('chat.send', 'Send')}
                  data-testid="send-message-btn"
                >
                  <Send size={18} />
                </button>
              </div>

              {/* Character counter & hint */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '0.7rem',
                  color: 'var(--text-muted)',
                  padding: '0 0.25rem',
                }}
              >
                <span>{t('chat.pressEnterToSend', 'Press Enter to send, Shift+Enter for new line')}</span>
                <span
                  style={{
                    fontWeight: messageText.length > 900 ? 700 : 400,
                    color: messageText.length >= 1000 ? 'var(--danger)' : 'var(--text-muted)',
                  }}
                >
                  {messageText.length}/1000
                </span>
              </div>
            </form>
          </div>
        ) : (
          /* Empty right pane on desktop when no conversation selected */
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'var(--bg-main)',
            }}
            className="desktop-conv-placeholder"
          >
            <div style={{ textAlign: 'center', padding: '2rem', maxWidth: '360px', color: 'var(--text-muted)' }}>
              <MessageSquare size={48} style={{ margin: '0 auto 1rem', opacity: 0.3 }} />
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: 'var(--text-main)' }}>
                {t('chat.selectConversationTitle', 'Your Messages')}
              </h3>
              <p style={{ fontSize: '0.85rem', margin: 0 }}>
                {t('chat.selectConversationDesc', 'Select a conversation from the left to view messages and coordinate item recovery.')}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Responsive layout styling */}
      <style>{`
        @media (min-width: 768px) {
          .desktop-conv-list {
            display: flex !important;
          }
          .mobile-back-btn {
            display: none !important;
          }
          .desktop-conv-placeholder {
            display: flex !important;
          }
        }
        @media (max-width: 767px) {
          .desktop-conv-placeholder {
            display: none !important;
          }
        }
      `}</style>
      </div>
    </PageTransition>
  );
};
