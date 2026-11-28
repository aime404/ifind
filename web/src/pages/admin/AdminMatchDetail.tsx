import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle, XCircle, Image as ImageIcon, MapPin, Calendar } from 'lucide-react';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Badge } from '../../components/Badge';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { EmptyState } from '../../components/EmptyState';
import { ReasonModal } from '../../components/admin/ReasonModal';

export const AdminMatchDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [actionType, setActionType] = useState<'confirm' | 'reject' | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const { data: match, isLoading, isError, error } = useQuery({
    queryKey: ['admin', 'match', id],
    queryFn: async () => {
      if (!id) throw new Error('Missing match id');
      const res = await apiClient.GET('/api/admin/matches/{match_id}', {
        params: { path: { match_id: id } },
      });
      if (res.error) throw res.error;
      return res.data;
    },
    enabled: !!id,
  });

  const confirmMutation = useMutation({
    mutationFn: async (reason: string) => {
      if (!id) return;
      const res = await apiClient.POST('/api/admin/matches/{match_id}/confirm', {
        params: { path: { match_id: id } },
        body: { reason },
      });
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: () => {
      toast.show(t('admin.matchConfirmedSuccess', 'Match confirmed by admin.'), 'success');
      queryClient.invalidateQueries({ queryKey: ['admin', 'match', id] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'matches'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] });
      setActionType(null);
      setModalError(null);
    },
    onError: (err) => {
      const msg = extractErrorMessage(err);
      setModalError(msg);
      toast.show(msg, 'error');
    },
  });

  const rejectMutation = useMutation({
    mutationFn: async (reason: string) => {
      if (!id) return;
      const res = await apiClient.POST('/api/admin/matches/{match_id}/reject', {
        params: { path: { match_id: id } },
        body: { reason },
      });
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: () => {
      toast.show(t('admin.matchRejectedSuccess', 'Match rejected by admin.'), 'success');
      queryClient.invalidateQueries({ queryKey: ['admin', 'match', id] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'matches'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] });
      setActionType(null);
      setModalError(null);
    },
    onError: (err) => {
      const msg = extractErrorMessage(err);
      setModalError(msg);
      toast.show(msg, 'error');
    },
  });

  if (isLoading) {
    return <LoadingSkeleton height="360px" borderRadius="var(--radius-lg)" />;
  }

  if (isError || !match) {
    return (
      <EmptyState
        title={t('matches.notFoundTitle', 'Match Not Found')}
        description={extractErrorMessage(error)}
        action={
          <button className="btn btn-secondary" onClick={() => navigate('/admin/matches')}>
            {t('matches.backToMatches', 'Back to Matches')}
          </button>
        }
      />
    );
  }

  const renderReportCard = (report: typeof match.lost_report, fallbackLabel: string) => {
    if (!report) {
      return (
        <div className="card">
          <p style={{ color: 'var(--text-muted)' }}>{fallbackLabel}</p>
        </div>
      );
    }
    return (
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <Badge type={report.type as 'lost' | 'found'} />
          <Badge status={report.status} />
        </div>
        <div
          style={{
            height: '200px',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--bg-subtle)',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {report.image_url ? (
            <img src={report.image_url} alt={report.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <ImageIcon size={36} style={{ color: 'var(--text-subtle)' }} />
          )}
        </div>
        <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-main)' }}>{report.name}</h3>
        <Badge category={report.category} />
        <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', whiteSpace: 'pre-wrap' }}>{report.description}</p>
        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '0.35rem', borderTop: '1px solid var(--border-color)', paddingTop: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <MapPin size={14} /> {report.location}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Calendar size={14} /> {report.event_date ? new Date(report.event_date).toLocaleDateString() : '-'}
          </div>
          {report.user && (
            <div>
              <strong>{t('common.author', 'Author')}:</strong> {report.user.full_name} ({report.user.email})
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <button className="btn btn-secondary" onClick={() => navigate('/admin/matches')}>
          <ArrowLeft size={16} />
          {t('matches.backToMatches', 'Back to Matches')}
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <span className="badge badge-status-searching">
            {t('matches.overallScore', 'Score')}: {Math.round(match.score * 100)}%
          </span>
          <span className="badge badge-status-submitted">
            {t('matches.textScore', 'Text')}: {Math.round(match.text_score * 100)}%
          </span>
          <Badge variant={match.status === 'confirmed' ? 'success' : match.status === 'rejected' ? 'error' : 'warning'}>
            {t(`matches.status_${match.status}`, { defaultValue: match.status })}
          </Badge>
        </div>
      </div>

      {/* Side-by-side reports */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '1.25rem' }}>
        {renderReportCard(match.lost_report, t('matches.reportUnavailable', 'Report unavailable'))}
        {renderReportCard(match.found_report, t('matches.reportUnavailable', 'Report unavailable'))}
      </div>

      {/* Admin Action Bar */}
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-main)' }}>
            {t('admin.matchAdminActions', 'Administrative Decision')}
          </h3>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            {t('admin.matchAdminActionsDesc', 'A written reason is required and recorded in the audit log.')}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          {match.status === 'pending' && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setModalError(null);
                setActionType('confirm');
              }}
            >
              <CheckCircle size={16} />
              {t('matches.confirmMatch', 'Confirm Match')}
            </button>
          )}
          {match.status !== 'rejected' && (
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                setModalError(null);
                setActionType('reject');
              }}
            >
              <XCircle size={16} />
              {t('matches.rejectMatch', 'Reject Match')}
            </button>
          )}
        </div>
      </div>

      <ReasonModal
        isOpen={!!actionType}
        onClose={() => {
          setActionType(null);
          setModalError(null);
        }}
        onConfirm={async (reason) => {
          try {
            if (actionType === 'confirm') await confirmMutation.mutateAsync(reason);
            else if (actionType === 'reject') await rejectMutation.mutateAsync(reason);
          } catch {
            // Error state and toast handled by mutation onError
          }
        }}
        title={
          actionType === 'confirm'
            ? t('admin.confirmMatchModalTitle', 'Confirm Match (Admin)')
            : t('admin.rejectMatchModalTitle', 'Reject Match (Admin)')
        }
        confirmVariant={actionType === 'reject' ? 'danger' : 'primary'}
        reasonRequired={true}
        isSubmitting={confirmMutation.isPending || rejectMutation.isPending}
        errorMessage={modalError}
      />
    </div>
  );
};
