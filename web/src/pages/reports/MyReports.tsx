import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Badge } from '../../components/Badge';
import { Modal } from '../../components/Modal';
import { CardGridSkeleton } from '../../components/LoadingSkeleton';
import { EmptyState } from '../../components/EmptyState';
import { SuccessAnimation } from '../../components/Motion';
import {
  PlusCircle,
  Edit,
  Trash2,
  CheckCircle2,
  MapPin,
  Calendar,
  Eye,
  Image as ImageIcon,
} from 'lucide-react';

type TabType = 'all' | 'lost' | 'found' | 'active' | 'resolved';

export const MyReports: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<TabType>('all');
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isResolveModalOpen, setIsResolveModalOpen] = useState(false);
  const [resolveSuccess, setResolveSuccess] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['my-reports'],
    queryFn: async () => {
      const res = await apiClient.GET('/api/reports/my', {
        params: { query: { limit: 50 } },
      });
      if (res.error) throw res.error;
      return res.data;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiClient.DELETE('/api/reports/{id}', {
        params: { path: { id } },
      });
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: () => {
      showToast(t('reports.deletedSuccess'), 'success');
      queryClient.invalidateQueries({ queryKey: ['my-reports'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      setIsDeleteModalOpen(false);
      setSelectedReportId(null);
    },
    onError: (err) => {
      const msg = extractErrorMessage(err, 'errors.generic');
      showToast(msg, 'error');
    },
  });

  const resolveMutation = useMutation({
    mutationFn: async (id: string) => {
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
      setResolveSuccess(true);
      showToast(t('reports.resolvedSuccess'), 'success');
      queryClient.invalidateQueries({ queryKey: ['my-reports'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      queryClient.invalidateQueries({ queryKey: ['public-stats'] });
    },
    onError: (err) => {
      const msg = extractErrorMessage(err, 'errors.REPORT_CANNOT_BE_RESOLVED');
      showToast(msg, 'error');
    },
  });

  const allItems = data?.items || [];

  // Filter items by tab
  const filteredItems = allItems.filter((item) => {
    if (activeTab === 'all') return true;
    if (activeTab === 'lost') return item.type === 'lost';
    if (activeTab === 'found') return item.type === 'found';
    if (activeTab === 'active') return item.status !== 'resolved';
    if (activeTab === 'resolved') return item.status === 'resolved';
    return true;
  });

  const lostCount = allItems.filter((i) => i.type === 'lost').length;
  const foundCount = allItems.filter((i) => i.type === 'found').length;
  const activeCount = allItems.filter((i) => i.status !== 'resolved').length;
  const resolvedCount = allItems.filter((i) => i.status === 'resolved').length;

  return (
    <div className="container fade-in" style={{ paddingTop: '2rem' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '2rem',
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
            {t('reports.myReportsTitle')}
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>
            {t('reports.myReportsSubtitle')}
          </p>
        </div>
        <Link to="/reports/create" className="btn btn-primary">
          <PlusCircle size={18} />
          {t('nav.createReport')}
        </Link>
      </div>

      {/* Tabs */}
      <div
        style={{
          display: 'flex',
          gap: '0.5rem',
          borderBottom: '1px solid var(--border-color)',
          paddingBottom: '0.5rem',
          marginBottom: '1.75rem',
          overflowX: 'auto',
        }}
      >
        {[
          { key: 'all', label: t('tabs.all', { count: allItems.length }) },
          { key: 'lost', label: t('tabs.lost', { count: lostCount }) },
          { key: 'found', label: t('tabs.found', { count: foundCount }) },
          { key: 'active', label: `${t('tabs.active')} (${activeCount})` },
          { key: 'resolved', label: `${t('tabs.resolved')} (${resolvedCount})` },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key as TabType)}
            className="btn btn-secondary"
            style={{
              padding: '0.5rem 1rem',
              fontSize: '0.875rem',
              borderRadius: 'var(--radius-full)',
              backgroundColor: activeTab === tab.key ? 'var(--primary-light)' : 'transparent',
              borderColor: activeTab === tab.key ? 'var(--primary)' : 'transparent',
              color: activeTab === tab.key ? 'var(--primary-text)' : 'var(--text-muted)',
              fontWeight: activeTab === tab.key ? 700 : 500,
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      {isLoading ? (
        <CardGridSkeleton count={4} />
      ) : isError ? (
        <EmptyState
          title={t('errors.generic')}
          description={t('errors.network')}
          action={
            <button className="btn btn-secondary" onClick={() => refetch()}>
              {t('common.refresh')}
            </button>
          }
        />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          title={t('reports.emptyMyTitle')}
          description={t('reports.emptyMyDesc')}
          action={
            <Link to="/reports/create" className="btn btn-primary">
              <PlusCircle size={18} />
              {t('nav.createReport')}
            </Link>
          }
        />
      ) : (
        <div className="browse-grid">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              className={`report-card${item.status === 'resolved' ? ' is-resolved' : ''}`}
            >
              {/* Photo */}
              <div className="report-card-media">
                {item.image_url ? (
                  <img
                    src={item.image_url}
                    alt={item.name}
                    loading="lazy"
                  />
                ) : (
                  <ImageIcon size={36} style={{ color: 'var(--text-subtle)' }} />
                )}

                <div style={{ position: 'absolute', top: '0.75rem', left: '0.75rem' }}>
                  <Badge type={item.type as 'lost' | 'found'} frosted />
                </div>
                <div style={{ position: 'absolute', top: '0.75rem', right: '0.75rem' }}>
                  <Badge status={item.status} frosted />
                </div>
              </div>

              {/* Body */}
              <div
                style={{
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.65rem',
                  flex: 1,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Badge category={item.category} />
                </div>

                <h3
                  style={{
                    fontSize: '1.05rem',
                    fontWeight: 700,
                    color: 'var(--text-main)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.name}
                </h3>

                <p
                  style={{
                    fontSize: '0.85rem',
                    color: 'var(--text-muted)',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {item.description}
                </p>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.35rem',
                    fontSize: '0.775rem',
                    color: 'var(--text-muted)',
                    marginTop: 'auto',
                    paddingTop: '0.75rem',
                    borderTop: '1px solid var(--border-color)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <MapPin size={14} style={{ color: 'var(--primary)' }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.location}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Calendar size={14} style={{ color: 'var(--text-subtle)' }} />
                    <span>{new Date(item.event_date).toLocaleDateString()}</span>
                  </div>
                </div>

                {/* Actions row */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    paddingTop: '0.75rem',
                    marginTop: '0.5rem',
                    borderTop: '1px solid var(--border-color)',
                  }}
                >
                  <Link
                    to={`/reports/${item.id}`}
                    className="btn btn-secondary"
                    style={{ fontSize: '0.8rem', padding: '0.4rem 0.65rem' }}
                    title="View details"
                  >
                    <Eye size={15} />
                  </Link>

                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    {item.status !== 'resolved' && (
                      <button
                        className="btn btn-outline"
                        style={{ fontSize: '0.8rem', padding: '0.4rem 0.65rem' }}
                        title={t('reports.markResolved')}
                        data-testid="my-reports-resolve-btn"
                        onClick={() => {
                          setSelectedReportId(item.id);
                          setResolveSuccess(false);
                          setIsResolveModalOpen(true);
                        }}
                      >
                        <CheckCircle2 size={15} />
                      </button>
                    )}

                    <Link
                      to={`/reports/${item.id}/edit`}
                      className="btn btn-secondary"
                      style={{ fontSize: '0.8rem', padding: '0.4rem 0.65rem' }}
                      title={t('reports.edit')}
                    >
                      <Edit size={15} />
                    </Link>

                    <button
                      className="btn btn-danger"
                      style={{ fontSize: '0.8rem', padding: '0.4rem 0.65rem' }}
                      title={t('reports.delete')}
                      onClick={() => {
                        setSelectedReportId(item.id);
                        setIsDeleteModalOpen(true);
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Delete Modal */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false);
          setSelectedReportId(null);
        }}
        title={t('reports.confirmDeleteTitle')}
        footer={
          <>
            <button
              className="btn btn-secondary"
              onClick={() => {
                setIsDeleteModalOpen(false);
                setSelectedReportId(null);
              }}
              disabled={deleteMutation.isPending}
            >
              {t('common.cancel')}
            </button>
            <button
              className="btn btn-danger"
              onClick={() => selectedReportId && deleteMutation.mutate(selectedReportId)}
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
        onClose={() => {
          setIsResolveModalOpen(false);
          setSelectedReportId(null);
          setResolveSuccess(false);
        }}
        title={t('reports.confirmResolveTitle')}
        footer={
          resolveSuccess ? (
            <button
              className="btn btn-primary"
              onClick={() => {
                setIsResolveModalOpen(false);
                setSelectedReportId(null);
                setResolveSuccess(false);
              }}
            >
              {t('common.close', 'Close')}
            </button>
          ) : (
            <>
              <button
                className="btn btn-secondary"
                onClick={() => {
                  setIsResolveModalOpen(false);
                  setSelectedReportId(null);
                  setResolveSuccess(false);
                }}
                disabled={resolveMutation.isPending}
              >
                {t('common.cancel')}
              </button>
              <button
                className="btn btn-primary"
                data-testid="confirm-resolve-btn"
                onClick={() => selectedReportId && resolveMutation.mutate(selectedReportId)}
                disabled={resolveMutation.isPending}
              >
                {resolveMutation.isPending ? t('reports.resolving') : t('reports.confirm')}
              </button>
            </>
          )
        }
      >
        {resolveSuccess ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: '1rem',
              padding: '1.25rem 0.5rem',
            }}
          >
            <SuccessAnimation
              show={true}
              animate={true}
              size={72}
              onDone={() => {
                setIsResolveModalOpen(false);
                setSelectedReportId(null);
                setResolveSuccess(false);
              }}
            />
            <p style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--status-resolved-text)' }}>
              {t('reports.resolvedSuccess')}
            </p>
          </div>
        ) : (
          <>
            <p>{t('reports.confirmResolveDesc')}</p>
            <p style={{ marginTop: '0.5rem', fontSize: '0.8rem', color: 'var(--text-subtle)' }}>
              {t('reports.cannotResolveNotice')}
            </p>
          </>
        )}
      </Modal>
    </div>
  );
};
