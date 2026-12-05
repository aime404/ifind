import React, { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Badge } from '../../components/Badge';
import { Modal } from '../../components/Modal';
import { EmptyState } from '../../components/EmptyState';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { PageTransition, SuccessAnimation } from '../../components/Motion';
import {
  ArrowLeft,
  MapPin,
  Calendar,
  Clock,
  Edit,
  Trash2,
  CheckCircle2,
  Image as ImageIcon,
  Maximize2,
  X,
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
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [justResolved, setJustResolved] = useState(false);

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
      setJustResolved(true);
      showToast(t('reports.resolvedSuccess'), 'success');
      queryClient.invalidateQueries({ queryKey: ['report', id] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      queryClient.invalidateQueries({ queryKey: ['my-reports'] });
      queryClient.invalidateQueries({ queryKey: ['public-stats'] });
      setIsResolveModalOpen(false);
    },
    onError: (err) => {
      const msg = extractErrorMessage(err, 'errors.REPORT_CANNOT_BE_RESOLVED');
      showToast(msg, 'error');
    },
  });

  if (isLoading) {
    return (
      <div className="container" style={{ paddingTop: '2rem', maxWidth: '1080px' }}>
        <LoadingSkeleton height="420px" borderRadius="var(--radius-xl)" />
      </div>
    );
  }

  if (isError || !report) {
    return (
      <div className="container" style={{ paddingTop: '2rem' }}>
        <EmptyState
          title={t('errors.notFound')}
          description={t('errors.REPORT_NOT_FOUND')}
          action={
            <Link to="/reports" className="btn btn-primary btn-pill">
              {t('common.goHome')}
            </Link>
          }
        />
      </div>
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
    <PageTransition>
      <div className="container" style={{ paddingTop: '2rem', maxWidth: '1080px' }}>
        <div style={{ marginBottom: '1.25rem' }}>
          <button
            onClick={() => navigate(-1)}
            className="btn btn-secondary btn-pill"
            style={{ fontSize: '0.85rem' }}
          >
            <ArrowLeft size={16} />
            {t('common.back')}
          </button>
        </div>

        {isResolved && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="card"
            style={{
              marginBottom: '1.25rem',
              padding: '1rem 1.4rem',
              backgroundColor: 'var(--status-resolved-bg)',
              borderColor: 'var(--status-found-border)',
              display: 'flex',
              alignItems: 'center',
              gap: '1rem',
            }}
          >
            <SuccessAnimation show={true} animate={justResolved} size={48} />
            <div>
              <div style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--status-resolved-text)' }}>
                {t('reports.resolvedSuccess')}
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-main)' }}>
                {t('reports.resolvedBannerDesc', 'This case is closed and both matched reports are marked resolved.')}
              </div>
            </div>
          </motion.div>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
            gap: '1.75rem',
            alignItems: 'start',
          }}
        >
          {/* Main Column: Photo + Details */}
          <div className="card" style={{ padding: 0, overflow: 'hidden', gridColumn: 'span 1' }}>
            <div
              style={{
                position: 'relative',
                aspectRatio: '4 / 3',
                maxHeight: '460px',
                width: '100%',
                backgroundColor: 'var(--bg-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                cursor: report.image_url ? 'zoom-in' : 'default',
              }}
              onClick={() => report.image_url && setIsLightboxOpen(true)}
            >
              {report.image_url ? (
                <>
                  <img
                    src={report.image_url}
                    alt={report.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsLightboxOpen(true);
                    }}
                    className="glass-surface"
                    aria-label={t('reports.zoomPhoto', 'Enlarge photo')}
                    style={{
                      position: 'absolute',
                      bottom: '1rem',
                      right: '1rem',
                      padding: '0.45rem 0.7rem',
                      borderRadius: 'var(--radius-full)',
                      color: 'var(--text-main)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                    }}
                  >
                    <Maximize2 size={14} />
                    <span>{t('reports.zoomPhoto', 'View')}</span>
                  </button>
                </>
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
                  <span style={{ fontSize: '0.875rem' }}>{t('reports.noPhoto', 'No photo provided')}</span>
                </div>
              )}

              <div style={{ position: 'absolute', top: '1rem', left: '1rem' }}>
                <Badge type={report.type as 'lost' | 'found'} frosted />
              </div>
              <div style={{ position: 'absolute', top: '1rem', right: '1rem' }}>
                <Badge status={report.status} frosted />
              </div>
            </div>

            <div style={{ padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div>
                <Badge category={report.category} />
                <h1
                  style={{
                    fontSize: '1.7rem',
                    fontWeight: 800,
                    color: 'var(--text-main)',
                    letterSpacing: '-0.025em',
                    marginTop: '0.35rem',
                  }}
                >
                  {report.name}
                </h1>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                  gap: '1rem',
                  padding: '1.1rem',
                  backgroundColor: 'var(--bg-subtle)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <MapPin size={17} style={{ color: 'var(--primary)', flexShrink: 0 }} />
                  <div>
                    <span className="form-hint" style={{ fontWeight: 600, display: 'block' }}>
                      {t('reports.location')}
                    </span>
                    <span style={{ fontSize: '0.9rem', color: 'var(--text-main)', fontWeight: 500 }}>
                      {report.location}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <Calendar size={17} style={{ color: 'var(--text-subtle)', flexShrink: 0 }} />
                  <div>
                    <span className="form-hint" style={{ fontWeight: 600, display: 'block' }}>
                      {t('reports.dateOccurred')}
                    </span>
                    <span style={{ fontSize: '0.9rem', color: 'var(--text-main)', fontWeight: 500 }}>
                      {new Date(report.event_date).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <Clock size={17} style={{ color: 'var(--text-subtle)', flexShrink: 0 }} />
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

              <div>
                <h2 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: '0.45rem', color: 'var(--text-main)' }}>
                  {t('reports.description')}
                </h2>
                <p style={{ color: 'var(--text-muted)', lineHeight: 1.7, fontSize: '0.95rem', whiteSpace: 'pre-wrap' }}>
                  {report.description}
                </p>
              </div>
            </div>
          </div>

          {/* Sticky Sidebar: Author & Owner Actions */}
          <aside
            className="card"
            style={{
              position: 'sticky',
              top: '5.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
              {report.user?.avatar_url ? (
                <img
                  src={report.user.avatar_url}
                  alt={report.user.full_name}
                  style={{ width: '48px', height: '48px', borderRadius: '50%', objectFit: 'cover' }}
                />
              ) : (
                <div
                  style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: '50%',
                    backgroundColor: 'var(--primary-light)',
                    color: 'var(--primary-text)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: '1rem',
                    flexShrink: 0,
                  }}
                >
                  {getInitials(report.user?.full_name || 'Campus Student')}
                </div>
              )}
              <div>
                <span className="form-hint" style={{ fontWeight: 600, display: 'block' }}>
                  {t('reports.reportedBy')}
                </span>
                <span style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--text-main)' }}>
                  {report.user?.full_name || 'Campus Student'}
                </span>
              </div>
            </div>

            {isOwner ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                {!isResolved && (
                  <button
                    className="btn btn-primary btn-pill"
                    style={{ width: '100%' }}
                    onClick={() => setIsResolveModalOpen(true)}
                  >
                    <CheckCircle2 size={16} />
                    {t('reports.markResolved')}
                  </button>
                )}

                <Link
                  to={`/reports/${report.id}/edit`}
                  className="btn btn-secondary btn-pill"
                  style={{ width: '100%' }}
                >
                  <Edit size={16} />
                  {t('reports.edit')}
                </Link>

                <button
                  className="btn btn-danger btn-pill"
                  style={{ width: '100%' }}
                  onClick={() => setIsDeleteModalOpen(true)}
                >
                  <Trash2 size={16} />
                  {t('reports.delete')}
                </button>
              </div>
            ) : (
              <div
                style={{
                  padding: '0.85rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: 'var(--bg-subtle)',
                  fontSize: '0.84rem',
                  color: 'var(--text-muted)',
                  lineHeight: 1.5,
                }}
              >
                {t(
                  'reports.privacySafeNote',
                  'Contact details stay private. If your report matches this item, iFind automatically opens a match in Matches.'
                )}
              </div>
            )}
          </aside>
        </div>

        {/* Lightbox */}
        <AnimatePresence>
          {isLightboxOpen && report.image_url && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              style={{
                position: 'fixed',
                inset: 0,
                backgroundColor: 'rgba(11, 16, 32, 0.86)',
                backdropFilter: 'blur(6px)',
                zIndex: 1100,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '1.5rem',
              }}
              onClick={() => setIsLightboxOpen(false)}
            >
              <button
                type="button"
                onClick={() => setIsLightboxOpen(false)}
                aria-label="Close lightbox"
                style={{
                  position: 'absolute',
                  top: '1.25rem',
                  right: '1.25rem',
                  width: '40px',
                  height: '40px',
                  borderRadius: '50%',
                  backgroundColor: 'rgba(255,255,255,0.16)',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={20} />
              </button>
              <motion.img
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.94, opacity: 0 }}
                src={report.image_url}
                alt={report.name}
                style={{
                  maxWidth: '92vw',
                  maxHeight: '88vh',
                  borderRadius: 'var(--radius-lg)',
                  boxShadow: 'var(--shadow-xl)',
                  objectFit: 'contain',
                }}
                onClick={(e) => e.stopPropagation()}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Delete Modal */}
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

        {/* Resolve Modal */}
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
    </PageTransition>
  );
};
