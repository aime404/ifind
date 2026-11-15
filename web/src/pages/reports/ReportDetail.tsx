import React, { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Badge } from '../../components/Badge';
import { Modal } from '../../components/Modal';
import { EmptyState } from '../../components/EmptyState';
import {
  ArrowLeft,
  MapPin,
  Calendar,
  Clock,
  Edit,
  Trash2,
  CheckCircle2,
  Image as ImageIcon,
} from 'lucide-react';

export const ReportDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isResolveModalOpen, setIsResolveModalOpen] = useState(false);

  const { data: report, isLoading, isError } = useQuery({
    queryKey: ['report', id],
    queryFn: async () => {
      if (!id) throw new Error('Report ID required');
      const res = await apiClient.GET('/api/reports/{id}', {
        params: { path: { id } },
      });
      if (res.error) throw res.error;
      return res.data;
    },
    enabled: !!id,
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!id) return;
      const res = await apiClient.DELETE('/api/reports/{id}', {
        params: { path: { id } },
      });
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: () => {
      showToast(t('reports.deletedSuccess'), 'success');
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      queryClient.invalidateQueries({ queryKey: ['my-reports'] });
      navigate('/reports', { replace: true });
    },
    onError: (err) => {
      const msg = extractErrorMessage(err, 'errors.generic');
      showToast(msg, 'error');
    },
  });

  const resolveMutation = useMutation({
    mutationFn: async () => {
      if (!id) return;
      const res = await apiClient.PATCH('/api/reports/{id}', {
        params: { path: { id } },
        body: {
          status: 'resolved',
          remove_image: false,
        },
      });
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: () => {
      showToast(t('reports.resolvedSuccess'), 'success');
      queryClient.invalidateQueries({ queryKey: ['report', id] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      queryClient.invalidateQueries({ queryKey: ['my-reports'] });
      setIsResolveModalOpen(false);
    },
    onError: (err) => {
      const msg = extractErrorMessage(err, 'errors.REPORT_CANNOT_BE_RESOLVED');
      showToast(msg, 'error');
    },
  });

  if (isLoading) {
    return (
      <div style={{ maxWidth: '800px', margin: '0 auto' }}>
        <div className="card animate-pulse" style={{ height: '400px' }} />
      </div>
    );
  }

  if (isError || !report) {
    return (
      <EmptyState
        title={t('errors.notFound')}
        description={t('errors.REPORT_NOT_FOUND')}
        action={
          <Link to="/reports" className="btn btn-primary">
            {t('common.goHome')}
          </Link>
        }
      />
    );
  }

  const isOwner = user && user.id === report.user_id;
  const isResolved = report.status === 'resolved';

  const getInitials = (name: string) => {
    if (!name) return 'U';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  return (
    <div className="fade-in" style={{ maxWidth: '860px', margin: '0 auto' }}>
      {/* Back button */}
      <div style={{ marginBottom: '1.25rem' }}>
        <button
          onClick={() => navigate(-1)}
          className="btn btn-secondary"
          style={{ fontSize: '0.85rem' }}
        >
          <ArrowLeft size={16} />
          {t('common.back')}
        </button>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {/* Photo Container */}
        <div
          style={{
            position: 'relative',
            maxHeight: '440px',
            backgroundColor: 'var(--bg-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          {report.image_url ? (
            <img
              src={report.image_url}
              alt={report.name}
              style={{
                width: '100%',
                maxHeight: '440px',
                objectFit: 'contain',
                backgroundColor: 'rgba(0,0,0,0.03)',
              }}
            />
          ) : (
            <div
              style={{
                padding: '4rem 1rem',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.5rem',
                color: 'var(--text-subtle)',
              }}
            >
              <ImageIcon size={54} />
              <span style={{ fontSize: '0.875rem' }}>No photo provided</span>
            </div>
          )}

          {/* Type Badge */}
          <div style={{ position: 'absolute', top: '1rem', left: '1rem' }}>
            <Badge type={report.type as 'lost' | 'found'} />
          </div>

          {/* Status Badge */}
          <div style={{ position: 'absolute', top: '1rem', right: '1rem' }}>
            <Badge status={report.status} />
          </div>
        </div>

        {/* Content Details */}
        <div style={{ padding: '2rem 1.75rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <Badge category={report.category} />
            </div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
              {report.name}
            </h1>
          </div>

          {/* Meta Info Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '1rem',
              padding: '1.25rem',
              backgroundColor: 'var(--bg-subtle)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border-color)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <MapPin size={18} style={{ color: 'var(--primary)', flexShrink: 0 }} />
              <div>
                <span className="form-hint" style={{ fontWeight: 600, display: 'block' }}>
                  {t('reports.location')}
                </span>
                <span style={{ fontSize: '0.9rem', color: 'var(--text-main)', fontWeight: 500 }}>
                  {report.location}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <Calendar size={18} style={{ color: 'var(--text-subtle)', flexShrink: 0 }} />
              <div>
                <span className="form-hint" style={{ fontWeight: 600, display: 'block' }}>
                  {t('reports.dateOccurred')}
                </span>
                <span style={{ fontSize: '0.9rem', color: 'var(--text-main)', fontWeight: 500 }}>
                  {new Date(report.event_date).toLocaleDateString()}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <Clock size={18} style={{ color: 'var(--text-subtle)', flexShrink: 0 }} />
              <div>
                <span className="form-hint" style={{ fontWeight: 600, display: 'block' }}>
                  {t('reports.dateReported')}
                </span>
                <span style={{ fontSize: '0.9rem', color: 'var(--text-main)', fontWeight: 500 }}>
                  {new Date(report.created_at).toLocaleDateString()}
                </span>
              </div>
            </div>
          </div>

          {/* Description */}
          <div>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '0.5rem', color: 'var(--text-main)' }}>
              {t('reports.description')}
            </h2>
            <p style={{ color: 'var(--text-muted)', lineHeight: 1.7, fontSize: '0.95rem', whiteSpace: 'pre-wrap' }}>
              {report.description}
            </p>
          </div>

          {/* Author info (Author Name & Avatar only as per specification) */}
          <div
            style={{
              paddingTop: '1.25rem',
              borderTop: '1px solid var(--border-color)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '1rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              {report.user?.avatar_url ? (
                <img
                  src={report.user.avatar_url}
                  alt={report.user.full_name}
                  style={{ width: '42px', height: '42px', borderRadius: '50%', objectFit: 'cover' }}
                />
              ) : (
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '50%',
                    backgroundColor: 'var(--primary-light)',
                    color: 'var(--primary-text)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    fontSize: '0.95rem',
                  }}
                >
                  {getInitials(report.user?.full_name || 'Campus Student')}
                </div>
              )}
              <div>
                <span className="form-hint" style={{ fontWeight: 600, display: 'block' }}>
                  {t('reports.reportedBy')}
                </span>
                <span style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-main)' }}>
                  {report.user?.full_name || 'Campus Student'}
                </span>
              </div>
            </div>

            {/* Owner Actions */}
            {isOwner && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                {!isResolved && (
                  <button
                    className="btn btn-outline"
                    style={{ fontSize: '0.85rem' }}
                    onClick={() => setIsResolveModalOpen(true)}
                  >
                    <CheckCircle2 size={16} />
                    {t('reports.markResolved')}
                  </button>
                )}

                <Link
                  to={`/reports/${report.id}/edit`}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.85rem' }}
                >
                  <Edit size={16} />
                  {t('reports.edit')}
                </Link>

                <button
                  className="btn btn-danger"
                  style={{ fontSize: '0.85rem' }}
                  onClick={() => setIsDeleteModalOpen(true)}
                >
                  <Trash2 size={16} />
                  {t('reports.delete')}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        title={t('reports.confirmDeleteTitle')}
        footer={
          <>
            <button
              className="btn btn-secondary"
              onClick={() => setIsDeleteModalOpen(false)}
              disabled={deleteMutation.isPending}
            >
              {t('common.cancel')}
            </button>
            <button
              className="btn btn-danger"
              onClick={() => deleteMutation.mutate()}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? t('reports.deleting') : t('reports.delete')}
            </button>
          </>
        }
      >
        <p>{t('reports.confirmDeleteDesc')}</p>
      </Modal>

      {/* Mark Resolved Modal */}
      <Modal
        isOpen={isResolveModalOpen}
        onClose={() => setIsResolveModalOpen(false)}
        title={t('reports.confirmResolveTitle')}
        footer={
          <>
            <button
              className="btn btn-secondary"
              onClick={() => setIsResolveModalOpen(false)}
              disabled={resolveMutation.isPending}
            >
              {t('common.cancel')}
            </button>
            <button
              className="btn btn-primary"
              onClick={() => resolveMutation.mutate()}
              disabled={resolveMutation.isPending}
            >
              {resolveMutation.isPending ? t('reports.resolving') : t('reports.confirm')}
            </button>
          </>
        }
      >
        <p>{t('reports.confirmResolveDesc')}</p>
        <p style={{ marginTop: '0.5rem', fontSize: '0.8rem', color: 'var(--text-subtle)' }}>
          {t('reports.cannotResolveNotice')}
        </p>
      </Modal>
    </div>
  );
};
