import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Calendar,
  MapPin,
  Tag,
  CheckCircle,
  XCircle,
  Heart,
  MessageSquare,
  AlertCircle,
  User as UserIcon,
  Sparkles,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { apiClient } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Badge } from '../../components/Badge';
import { Modal } from '../../components/Modal';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { PageTransition, SuccessAnimation } from '../../components/Motion';

const ScoreRing: React.FC<{ score: number; label: string }> = ({ score, label }) => {
  const pct = Math.round(score * 100);
  const isHigh = score >= 0.75;
  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (pct / 100) * circumference;
  const ringColor = isHigh ? 'var(--amber)' : 'var(--primary)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.35rem' }}>
      <div style={{ position: 'relative', width: '82px', height: '82px' }}>
        <svg width="82" height="82" viewBox="0 0 82 82" aria-label={`${label}: ${pct}%`}>
          <circle cx="41" cy="41" r={radius} fill="none" stroke="var(--border-color)" strokeWidth="6" />
          <motion.circle
            cx="41"
            cy="41"
            r={radius}
            fill="none"
            stroke={ringColor}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            transform="rotate(-90 41 41)"
          />
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <span
            style={{
              fontSize: '1.15rem',
              fontWeight: 800,
              color: isHigh ? 'var(--amber-text)' : 'var(--primary-text)',
            }}
          >
            {pct}%
          </span>
        </div>
      </div>
      <span style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
        {label}
      </span>
    </div>
  );
};

export const MatchDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [justConfirmed, setJustConfirmed] = useState(false);

  const { data: match, isLoading, error } = useQuery({
    queryKey: ['match', id],
    queryFn: async () => {
      if (!id) throw new Error('Match ID required');
      const res = await apiClient.GET('/api/matches/{id}', {
        params: { path: { id } },
      });
      return res.data;
    },
    enabled: !!id,
  });

  const confirmMutation = useMutation({
    mutationFn: async () => {
      if (!id) return;
      return await apiClient.POST('/api/matches/{id}/confirm', {
        params: { path: { id } },
      });
    },
    onSuccess: () => {
      setJustConfirmed(true);
      toast.show(t('matches.confirmSuccess', 'Match confirmed! You can now chat to coordinate recovery.'), 'success');
      queryClient.invalidateQueries({ queryKey: ['match', id] });
      queryClient.invalidateQueries({ queryKey: ['matches'] });
    },
    onError: (err: any) => {
      toast.show(err.message || t('common.errorOccurred', 'An error occurred'), 'error');
    },
  });

  const expressInterestMutation = useMutation({
    mutationFn: async () => {
      if (!id) return;
      return await apiClient.POST('/api/matches/{id}/interest', {
        params: { path: { id } },
      });
    },
    onSuccess: () => {
      toast.show(t('matches.interestSuccess', 'Interest expressed! The finder has been notified.'), 'success');
      queryClient.invalidateQueries({ queryKey: ['match', id] });
      queryClient.invalidateQueries({ queryKey: ['matches'] });
    },
    onError: (err: any) => {
      toast.show(err.message || t('common.errorOccurred', 'An error occurred'), 'error');
    },
  });

  const rejectMutation = useMutation({
    mutationFn: async (reason: string) => {
      if (!id) return;
      return await apiClient.POST('/api/matches/{id}/reject', {
        params: { path: { id } },
        body: { reason: reason.trim() || undefined },
      });
    },
    onSuccess: () => {
      toast.show(t('matches.rejectSuccess', 'Match declined.'), 'info');
      setIsRejectModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['match', id] });
      queryClient.invalidateQueries({ queryKey: ['matches'] });
    },
    onError: (err: any) => {
      toast.show(err.message || t('common.errorOccurred', 'An error occurred'), 'error');
    },
  });

  if (isLoading) {
    return (
      <div className="container" style={{ padding: '2rem 1rem', maxWidth: '1000px', margin: '0 auto' }}>
        <LoadingSkeleton width="30%" height="32px" style={{ marginBottom: '1.5rem' }} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem' }}>
          <LoadingSkeleton height="350px" />
          <LoadingSkeleton height="350px" />
        </div>
      </div>
    );
  }

  if (error || !match) {
    return (
      <div className="container" style={{ padding: '3rem 1rem', textAlign: 'center', maxWidth: '600px', margin: '0 auto' }}>
        <AlertCircle size={48} style={{ color: 'var(--danger)', marginBottom: '1rem' }} />
        <h2 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '0.5rem' }}>
          {t('matches.notFoundTitle', 'Match Not Found')}
        </h2>
        <p style={{ color: 'var(--text-muted)', marginBottom: '1.5rem' }}>
          {t('matches.notFoundDesc', 'This match does not exist or you do not have permission to view it.')}
        </p>
        <Link to="/matches" className="btn btn-primary">
          <ArrowLeft size={16} />
          {t('matches.backToMatches', 'Back to Matches')}
        </Link>
      </div>
    );
  }

  const lost = match.lost_report;
  const found = match.found_report;

  // Role checks
  const currentUserId = user?.id;
  const isLostOwner = currentUserId && lost?.user_id === currentUserId;
  const isFoundOwner = currentUserId && found?.user_id === currentUserId;
  const isPending = match.status === 'pending';
  const isConfirmed = match.status === 'confirmed';
  const isRejected = match.status === 'rejected';
  const isReunited = lost?.status === 'resolved' && found?.status === 'resolved';

  const formatScore = (val: number) => `${Math.round(val * 100)}%`;

  const renderReportPanel = (
    report: typeof lost,
    type: 'lost' | 'found',
    isUserOwner: boolean
  ) => {
    if (!report) {
      return (
        <div className="card" style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          {t('matches.reportUnavailable', 'Report data unavailable.')}
        </div>
      );
    }

    return (
      <div
        className="card"
        style={{
          padding: '1.5rem',
          display: 'flex',
          flexDirection: 'column',
          borderColor: isUserOwner ? 'var(--primary-border)' : 'var(--border-color)',
          backgroundColor: isUserOwner ? 'var(--primary-light)' : 'var(--bg-card)',
        }}
      >
        {/* Header tag */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '1rem',
          }}
        >
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 800,
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              color: type === 'lost' ? 'var(--status-lost-text)' : 'var(--status-found-text)',
              backgroundColor: type === 'lost' ? 'var(--status-lost-bg)' : 'var(--status-found-bg)',
              padding: '0.2rem 0.6rem',
              borderRadius: 'var(--radius-full)',
            }}
          >
            {type === 'lost' ? t('reports.typeLost', 'Lost Item') : t('reports.typeFound', 'Found Item')}
          </span>

          {isUserOwner && (
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                color: 'var(--primary)',
                backgroundColor: 'var(--bg-card)',
                padding: '0.2rem 0.5rem',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--primary-border)',
              }}
            >
              {t('matches.yourReport', 'Your Report')}
            </span>
          )}
        </div>

        {/* Photo */}
        <div
          style={{
            width: '100%',
            height: '200px',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--bg-main)',
            overflow: 'hidden',
            marginBottom: '1.25rem',
            border: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {report.image_url ? (
            <img
              src={report.image_url}
              alt={report.name}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            <div
              style={{
                color: 'var(--text-muted)',
                fontSize: '0.85rem',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <Tag size={28} />
              <span>{t('reports.noPhoto', 'No photo provided')}</span>
            </div>
          )}
        </div>

        {/* Name & Description */}
        <h3 style={{ fontSize: '1.2rem', fontWeight: 800, margin: '0 0 0.5rem 0', color: 'var(--text-main)' }}>
          {report.name}
        </h3>
        <p
          style={{
            fontSize: '0.875rem',
            color: 'var(--text-muted)',
            lineHeight: 1.5,
            marginBottom: '1.25rem',
            whiteSpace: 'pre-wrap',
            flex: 1,
          }}
        >
          {report.description}
        </p>

        {/* Meta details */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
            paddingTop: '1rem',
            borderTop: '1px solid var(--border-color)',
            marginBottom: '1.25rem',
            fontSize: '0.85rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-main)' }}>
            <Tag size={15} style={{ color: 'var(--text-muted)' }} />
            <span>
              <strong>{t('reports.category', 'Category')}:</strong>{' '}
              {t(`categories.${report.category}`, report.category)}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-main)' }}>
            <MapPin size={15} style={{ color: 'var(--text-muted)' }} />
            <span>
              <strong>{t('reports.location', 'Location')}:</strong> {report.location}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-main)' }}>
            <Calendar size={15} style={{ color: 'var(--text-muted)' }} />
            <span>
              <strong>{t('reports.date', 'Date')}:</strong> {report.event_date}
            </span>
          </div>
        </div>

        {/* Author info (Name + Avatar ONLY, no phone/email) */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            padding: '0.75rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--bg-main)',
            border: '1px solid var(--border-color)',
          }}
        >
          {report.user?.avatar_url ? (
            <img
              src={report.user.avatar_url}
              alt={report.user.full_name}
              style={{ width: '36px', height: '36px', borderRadius: '50%', objectFit: 'cover' }}
            />
          ) : (
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '50%',
                backgroundColor: 'var(--primary-light)',
                color: 'var(--primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: '0.85rem',
              }}
            >
              {report.user?.full_name ? report.user.full_name.charAt(0).toUpperCase() : <UserIcon size={16} />}
            </div>
          )}

          <div>
            <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-main)' }}>
              {report.user?.full_name || t('common.author', 'Author')}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              {type === 'lost' ? t('matches.lostOwner', 'Owner of lost item') : t('matches.finder', 'Finder')}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <PageTransition>
      <div className="container" style={{ padding: '2rem 1.25rem', maxWidth: '1080px', margin: '0 auto' }}>
        {/* Top back navigation */}
        <div style={{ marginBottom: '1.25rem' }}>
          <Link
            to="/matches"
            className="btn btn-secondary btn-pill"
            style={{ fontSize: '0.85rem' }}
          >
            <ArrowLeft size={16} />
            <span>{t('matches.backToMatches', 'Back to Matches')}</span>
          </Link>
        </div>

        {/* Reunited Celebration Banner */}
        {isReunited && (
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            className="card"
            style={{
              marginBottom: '1.25rem',
              padding: '1.15rem 1.4rem',
              backgroundColor: 'var(--amber-bg)',
              borderColor: 'var(--amber-border)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.85rem',
            }}
          >
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                backgroundColor: 'var(--bg-card)',
                color: 'var(--amber)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Sparkles size={20} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--amber-text)' }}>
                {t('matches.reunitedTitle', 'Reunited!')}
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-main)' }}>
                {t('matches.reunitedDesc', 'Both reports have been marked resolved and this item is back with its owner.')}
              </div>
            </div>
          </motion.div>
        )}

        {/* Match Header / Score Banner */}
        <div
          className="card"
          style={{
            padding: '1.5rem',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
            borderLeft: `4px solid ${match.score >= 0.75 ? 'var(--amber)' : 'var(--primary)'}`,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
              <h1 style={{ fontSize: '1.4rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                {t('matches.comparisonTitle', 'Item Comparison')}
              </h1>
              <Badge
                variant={
                  match.status === 'confirmed' ? 'success' : match.status === 'rejected' ? 'error' : 'warning'
                }
              >
                {t(`matches.status_${match.status}`, match.status.toUpperCase())}
              </Badge>
            </div>
            <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>
              {t('matches.comparisonSubtitle', 'Review both reports below to confirm if this found item matches the lost item.')}
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '1.1rem' }}>
            <ScoreRing score={match.score} label={t('matches.overallScore', 'Match Score')} />

            <div
              style={{
                textAlign: 'center',
                padding: '0.6rem 0.95rem',
                backgroundColor: 'var(--bg-subtle)',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border-color)',
              }}
            >
              <div style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                {t('matches.textScore', 'Text Match')}
              </div>
              <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-main)' }}>
                {formatScore(match.text_score)}
              </div>
            </div>
          </div>
        </div>

        {/* Side-by-side comparison joined by animated score ring */}
        <div className="match-comparison-grid" style={{ marginBottom: '2rem' }}>
          {renderReportPanel(lost, 'lost', !!isLostOwner)}

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0.75rem 0.5rem',
              gap: '0.35rem',
            }}
          >
            <div
              className="glass-surface"
              style={{
                padding: '0.85rem 1rem',
                borderRadius: 'var(--radius-xl)',
                boxShadow: 'var(--shadow-md)',
                borderColor: match.score >= 0.75 ? 'var(--amber-border)' : 'var(--border-color)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.25rem',
              }}
            >
              <ScoreRing score={match.score} label={t('matches.overallScore', 'Match Score')} />
            </div>
          </div>

          {renderReportPanel(found, 'found', !!isFoundOwner)}
        </div>

        {/* Actions Section based on Role & Status */}
        <div
          className="card"
          style={{
            padding: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
            backgroundColor: isConfirmed ? 'var(--status-resolved-bg)' : 'var(--bg-card)',
            borderColor: isConfirmed ? 'var(--status-found-border)' : 'var(--border-color)',
          }}
        >
          {isConfirmed ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
              <SuccessAnimation show={true} animate={justConfirmed} size={44} />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--status-resolved-text)' }}>
                  {t('matches.confirmedStatusTitle', 'Match Confirmed!')}
                </div>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-main)' }}>
                  {t('matches.confirmedStatusDesc', 'Both parties can now coordinate recovery through secure in-app chat.')}
                </div>
              </div>
            </div>
        ) : isRejected ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <XCircle size={24} style={{ color: 'var(--danger)' }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--danger)' }}>
                {t('matches.rejectedStatusTitle', 'Match Declined')}
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                {t('matches.rejectedStatusDesc', 'This match was declined and is no longer active.')}
              </div>
            </div>
          </div>
        ) : (
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-main)' }}>
              {t('matches.actionRequiredTitle', 'Match Actions')}
            </div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              {isFoundOwner
                ? t('matches.foundOwnerInstruction', 'As the finder, you can confirm this match if the item belongs to the claimant.')
                : isLostOwner
                ? t('matches.lostOwnerInstruction', 'As the item owner, you can express interest to let the finder know it is yours.')
                : t('matches.adminInstruction', 'Review or reject this match.')}
            </div>
          </div>
        )}

        {/* Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {/* Link to Chat if match is confirmed */}
          {isConfirmed && match.conversation_id && (
            <Link
              to={`/chat/${match.conversation_id}`}
              className="btn btn-primary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
              data-testid="open-chat-btn"
            >
              <MessageSquare size={17} />
              <span>{t('matches.openChat', 'Open Recovery Chat')}</span>
            </Link>
          )}

          {/* Pending Actions */}
          {isPending && (
            <>
              {/* Lost report owner: Express Interest */}
              {isLostOwner && (
                <button
                  onClick={() => expressInterestMutation.mutate()}
                  disabled={expressInterestMutation.isPending}
                  className="btn btn-primary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
                  data-testid="express-interest-btn"
                >
                  <Heart size={16} />
                  <span>{t('matches.expressInterest', 'Express Interest')}</span>
                </button>
              )}

              {/* Found report owner: Confirm Match */}
              {isFoundOwner && (
                <button
                  onClick={() => confirmMutation.mutate()}
                  disabled={confirmMutation.isPending}
                  className="btn btn-success btn-pill"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
                  data-testid="confirm-match-btn"
                >
                  <CheckCircle size={16} />
                  <span>{t('matches.confirmMatch', 'Confirm Match')}</span>
                </button>
              )}

              {/* Either side can Reject */}
              {(isLostOwner || isFoundOwner || user?.role === 'admin') && (
                <button
                  onClick={() => setIsRejectModalOpen(true)}
                  className="btn btn-secondary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', color: 'var(--danger)' }}
                  data-testid="reject-match-btn"
                >
                  <XCircle size={16} />
                  <span>{t('matches.rejectMatch', 'Decline Match')}</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Reject Modal */}
      <Modal
        isOpen={isRejectModalOpen}
        onClose={() => setIsRejectModalOpen(false)}
        title={t('matches.rejectModalTitle', 'Decline Potential Match')}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>
            {t(
              'matches.rejectModalDesc',
              'Are you sure you want to decline this match? You can optionally provide a reason.'
            )}
          </p>

          <div>
            <label className="label">{t('matches.rejectReasonLabel', 'Reason (optional)')}</label>
            <textarea
              className="input"
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder={t('matches.rejectReasonPlaceholder', 'e.g. Color does not match, different model...')}
              maxLength={300}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setIsRejectModalOpen(false)}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="button"
              className="btn btn-danger btn-pill"
              disabled={rejectMutation.isPending}
              onClick={() => rejectMutation.mutate(rejectReason)}
              data-testid="confirm-reject-btn"
            >
              {t('matches.confirmReject', 'Decline Match')}
            </button>
          </div>
        </div>
      </Modal>
      </div>
    </PageTransition>
  );
};
