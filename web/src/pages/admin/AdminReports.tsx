import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  Eye,
  EyeOff,
  Flag,
  Copy,
  RotateCcw,
  Trash2,
  X,
  Image as ImageIcon,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-react';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Badge } from '../../components/Badge';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { EmptyState } from '../../components/EmptyState';
import { ReasonModal } from '../../components/admin/ReasonModal';

const CATEGORIES = [
  'phone',
  'electronics',
  'bag',
  'documents_id',
  'keys',
  'clothing',
  'books',
  'wallet',
  'other',
] as const;

const REPORT_STATUSES = ['submitted', 'under_review', 'matched', 'resolved'] as const;
const MODERATION_STATES = ['visible', 'hidden', 'flagged', 'duplicate'] as const;

type ReportAction =
  | { type: 'moderation'; state: 'hidden' | 'flagged' | 'duplicate' | 'visible'; reportId: string; name: string }
  | { type: 'status'; reportId: string; name: string; currentStatus: string }
  | { type: 'delete'; reportId: string; name: string };

export const AdminReports: React.FC = () => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [q, setQ] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [moderationFilter, setModerationFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<ReportAction | null>(null);
  const [newStatusValue, setNewStatusValue] = useState<string>('submitted');
  const [modalError, setModalError] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin', 'reports', q, typeFilter, statusFilter, categoryFilter, moderationFilter, dateFrom, dateTo, page],
    queryFn: async () => {
      const query: Record<string, any> = { page, limit: 15 };
      if (q.trim()) query.q = q.trim();
      if (typeFilter) query.type = typeFilter;
      if (statusFilter) query.status = statusFilter;
      if (categoryFilter) query.category = categoryFilter;
      if (moderationFilter) query.moderation_state = moderationFilter;
      if (dateFrom) query.date_from = `${dateFrom}T00:00:00Z`;
      if (dateTo) query.date_to = `${dateTo}T23:59:59Z`;

      const res = await apiClient.GET('/api/admin/reports', { params: { query } });
      if (res.error) throw res.error;
      return res.data;
    },
  });

  const { data: detailData, isLoading: isLoadingDetail } = useQuery({
    queryKey: ['admin', 'report', selectedReportId],
    queryFn: async () => {
      if (!selectedReportId) return null;
      const res = await apiClient.GET('/api/admin/reports/{report_id}', {
        params: { path: { report_id: selectedReportId } },
      });
      if (res.error) throw res.error;
      return res.data;
    },
    enabled: !!selectedReportId,
  });

  const moderationMutation = useMutation({
    mutationFn: async ({ reportId, state, reason }: { reportId: string; state: string; reason?: string }) => {
      const res = await apiClient.PATCH('/api/admin/reports/{report_id}/moderation', {
        params: { path: { report_id: reportId } },
        body: { state, reason: reason || null },
      });
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: () => {
      toast.show(t('admin.moderationUpdated', 'Moderation state updated.'), 'success');
      queryClient.invalidateQueries({ queryKey: ['admin', 'reports'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'report', selectedReportId] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] });
      setPendingAction(null);
      setModalError(null);
    },
    onError: (err) => {
      const msg = extractErrorMessage(err);
      setModalError(msg);
      toast.show(msg, 'error');
    },
  });

  const statusMutation = useMutation({
    mutationFn: async ({ reportId, status, reason }: { reportId: string; status: string; reason: string }) => {
      const res = await apiClient.PATCH('/api/admin/reports/{report_id}/status', {
        params: { path: { report_id: reportId } },
        body: { status, reason },
      });
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: () => {
      toast.show(t('admin.statusUpdated', 'Report status updated.'), 'success');
      queryClient.invalidateQueries({ queryKey: ['admin', 'reports'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'report', selectedReportId] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] });
      setPendingAction(null);
      setModalError(null);
    },
    onError: (err) => {
      const msg = extractErrorMessage(err);
      setModalError(msg);
      toast.show(msg, 'error');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (reportId: string) => {
      const res = await apiClient.DELETE('/api/admin/reports/{report_id}', {
        params: { path: { report_id: reportId } },
      });
      if (res.error) throw res.error;
    },
    onSuccess: () => {
      toast.show(t('admin.reportDeleted', 'Report permanently deleted.'), 'success');
      queryClient.invalidateQueries({ queryKey: ['admin', 'reports'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] });
      setSelectedReportId(null);
      setPendingAction(null);
      setModalError(null);
    },
    onError: (err) => {
      const msg = extractErrorMessage(err);
      setModalError(msg);
      toast.show(msg, 'error');
    },
  });

  const resetFilters = () => {
    setQ('');
    setTypeFilter('');
    setStatusFilter('');
    setCategoryFilter('');
    setModerationFilter('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const openActionModal = (action: ReportAction) => {
    setModalError(null);
    if (action.type === 'status') {
      setNewStatusValue(action.currentStatus);
    }
    setPendingAction(action);
  };

  const handleConfirmAction = async (reason: string) => {
    if (!pendingAction) return;
    try {
      if (pendingAction.type === 'moderation') {
        await moderationMutation.mutateAsync({
          reportId: pendingAction.reportId,
          state: pendingAction.state,
          reason,
        });
      } else if (pendingAction.type === 'status') {
        await statusMutation.mutateAsync({
          reportId: pendingAction.reportId,
          status: newStatusValue,
          reason,
        });
      } else if (pendingAction.type === 'delete') {
        await deleteMutation.mutateAsync(pendingAction.reportId);
      }
    } catch {
      // Error state and toast handled by mutation onError
    }
  };

  const isMutating = moderationMutation.isPending || statusMutation.isPending || deleteMutation.isPending;

  const getModalTitle = () => {
    if (!pendingAction) return '';
    if (pendingAction.type === 'delete') return t('admin.deleteReportTitle', 'Delete Report Permanently?');
    if (pendingAction.type === 'status') return t('admin.changeStatusTitle', 'Change Report Status');
    switch (pendingAction.state) {
      case 'hidden':
        return t('admin.actionHide', 'Hide Report');
      case 'flagged':
        return t('admin.actionFlag', 'Flag Report');
      case 'duplicate':
        return t('admin.actionDuplicate', 'Mark as Duplicate');
      case 'visible':
        return t('admin.actionRestore', 'Restore Visibility');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Filter Card */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder={t('admin.searchReportsPlaceholder', 'Search by name, description, or location...')}
              style={{ paddingLeft: '2.4rem' }}
              aria-label={t('admin.searchReportsPlaceholder', 'Search reports')}
            />
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: '0.85rem',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-subtle)',
              }}
            />
          </div>
          <button type="button" className="btn btn-secondary" onClick={resetFilters} style={{ fontSize: '0.85rem' }}>
            <RotateCcw size={15} />
            {t('reports.clearFilters', 'Reset Filters')}
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem' }}>
          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('reports.filterType', 'Type')}
            </label>
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{t('reports.allTypes', 'All Types')}</option>
              <option value="lost">{t('reports.lost', 'Lost')}</option>
              <option value="found">{t('reports.found', 'Found')}</option>
            </select>
          </div>

          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('reports.filterStatus', 'Status')}
            </label>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{t('reports.allStatuses', 'All Statuses')}</option>
              {REPORT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {t(`statuses.${st}`, { defaultValue: st })}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('reports.filterCategory', 'Category')}
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{t('reports.allCategories', 'All Categories')}</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`categories.${c}`)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('admin.moderationState', 'Moderation')}
            </label>
            <select
              value={moderationFilter}
              onChange={(e) => {
                setModerationFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{t('admin.allModerationStates', 'All States')}</option>
              {MODERATION_STATES.map((m) => (
                <option key={m} value={m}>
                  {t(`admin.mod_${m}`, { defaultValue: m })}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('reports.filterDateFrom', 'From Date')}
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('reports.filterDateTo', 'To Date')}
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>
      </div>

      {/* Table */}
      {isLoading ? (
        <LoadingSkeleton height="320px" borderRadius="var(--radius-lg)" />
      ) : isError ? (
        <EmptyState
          title={t('common.errorOccurred', 'Error')}
          description={extractErrorMessage(error)}
          action={
            <button className="btn btn-secondary" onClick={() => refetch()}>
              {t('common.refresh', 'Retry')}
            </button>
          }
        />
      ) : !data?.items || data.items.length === 0 ? (
        <EmptyState
          title={t('admin.noReportsFound', 'No matching reports')}
          description={t('admin.adjustFiltersDesc', 'Try adjusting your filters or search query.')}
        />
      ) : (
        <>
          <div className="table-container">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t('reports.itemName', 'Item Name')}</th>
                  <th>{t('reports.filterType', 'Type')}</th>
                  <th>{t('reports.filterCategory', 'Category')}</th>
                  <th>{t('reports.status', 'Status')}</th>
                  <th>{t('admin.moderationState', 'Moderation')}</th>
                  <th>{t('reports.dateReported', 'Created')}</th>
                  <th>{t('admin.actions', 'Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((rep) => (
                  <tr key={rep.id}>
                    <td style={{ fontWeight: 600, color: 'var(--text-main)' }}>{rep.name}</td>
                    <td>
                      <Badge type={rep.type as 'lost' | 'found'} />
                    </td>
                    <td>
                      <Badge category={rep.category} />
                    </td>
                    <td>
                      <Badge status={rep.status} />
                    </td>
                    <td>
                      <span className={`badge badge-mod-${rep.moderation_state}`}>
                        {t(`admin.mod_${rep.moderation_state}`, { defaultValue: rep.moderation_state })}
                      </span>
                    </td>
                    <td style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                      {new Date(rep.created_at).toLocaleDateString()}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '0.35rem 0.6rem', fontSize: '0.775rem' }}
                          onClick={() => setSelectedReportId(rep.id)}
                          title={t('admin.inspectReport', 'Inspect')}
                        >
                          <Eye size={14} />
                          {t('admin.inspect', 'Inspect')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.total_pages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '1rem' }}>
              <button
                className="btn btn-secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={16} />
                {t('pagination.prev')}
              </button>
              <span style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                {t('pagination.page', { current: data.page, total: data.total_pages })}
              </span>
              <button
                className="btn btn-secondary"
                disabled={page >= data.total_pages}
                onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
              >
                {t('pagination.next')}
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </>
      )}

      {/* Detail Drawer */}
      {selectedReportId && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.5)',
            zIndex: 900,
            display: 'flex',
            justifyContent: 'flex-end',
          }}
          onClick={() => setSelectedReportId(null)}
        >
          <div
            className="fade-in"
            style={{
              width: '100%',
              maxWidth: '500px',
              height: '100%',
              backgroundColor: 'var(--bg-card)',
              borderLeft: '1px solid var(--border-color)',
              padding: '1.5rem',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
            }}
            onClick={(e) => e.stopPropagation()}
            data-testid="admin-report-drawer"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-main)' }}>
                {t('admin.reportDetailTitle', 'Report Inspection')}
              </h2>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '0.4rem' }}
                onClick={() => setSelectedReportId(null)}
                aria-label="Close drawer"
              >
                <X size={18} />
              </button>
            </div>

            {isLoadingDetail || !detailData ? (
              <LoadingSkeleton height="260px" />
            ) : (
              <>
                <div
                  style={{
                    height: '220px',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'var(--bg-subtle)',
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {detailData.image_url ? (
                    <img
                      src={detailData.image_url}
                      alt={detailData.name}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <ImageIcon size={40} style={{ color: 'var(--text-subtle)' }} />
                  )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <Badge type={detailData.type as 'lost' | 'found'} />
                  <Badge category={detailData.category} />
                  <Badge status={detailData.status} />
                  <span className={`badge badge-mod-${detailData.moderation_state}`}>
                    {t(`admin.mod_${detailData.moderation_state}`, { defaultValue: detailData.moderation_state })}
                  </span>
                </div>

                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-main)' }}>
                    {detailData.name}
                  </h3>
                  <p style={{ marginTop: '0.5rem', color: 'var(--text-muted)', fontSize: '0.9rem', whiteSpace: 'pre-wrap' }}>
                    {detailData.description}
                  </p>
                </div>

                <div
                  style={{
                    padding: '1rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'var(--bg-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                    fontSize: '0.85rem',
                  }}
                >
                  <div>
                    <strong>{t('reports.location', 'Location')}:</strong> {detailData.location}
                  </div>
                  <div>
                    <strong>{t('reports.dateOccurred', 'Event Date')}:</strong>{' '}
                    {detailData.event_date ? new Date(detailData.event_date).toLocaleDateString() : '-'}
                  </div>
                  <div>
                    <strong>{t('reports.reportedBy', 'Reported By')}:</strong>{' '}
                    {detailData.user ? `${detailData.user.full_name} (${detailData.user.email})` : detailData.user_id}
                  </div>
                </div>

                {/* Admin Actions */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    {t('admin.moderationActions', 'Moderation & Status Actions')}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: '0.825rem' }}
                      onClick={() =>
                        openActionModal({
                          type: 'moderation',
                          state: 'hidden',
                          reportId: detailData.id,
                          name: detailData.name,
                        })
                      }
                    >
                      <EyeOff size={15} />
                      {t('admin.actionHide', 'Hide')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: '0.825rem' }}
                      onClick={() =>
                        openActionModal({
                          type: 'moderation',
                          state: 'flagged',
                          reportId: detailData.id,
                          name: detailData.name,
                        })
                      }
                    >
                      <Flag size={15} />
                      {t('admin.actionFlag', 'Flag')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: '0.825rem' }}
                      onClick={() =>
                        openActionModal({
                          type: 'moderation',
                          state: 'duplicate',
                          reportId: detailData.id,
                          name: detailData.name,
                        })
                      }
                    >
                      <Copy size={15} />
                      {t('admin.actionDuplicate', 'Mark Duplicate')}
                    </button>
                    {detailData.moderation_state !== 'visible' && (
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ fontSize: '0.825rem' }}
                        onClick={() =>
                          openActionModal({
                            type: 'moderation',
                            state: 'visible',
                            reportId: detailData.id,
                            name: detailData.name,
                          })
                        }
                      >
                        <RotateCcw size={15} />
                        {t('admin.actionRestore', 'Restore')}
                      </button>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.25rem' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ fontSize: '0.825rem' }}
                      onClick={() =>
                        openActionModal({
                          type: 'status',
                          reportId: detailData.id,
                          name: detailData.name,
                          currentStatus: detailData.status,
                        })
                      }
                    >
                      <SlidersHorizontal size={15} />
                      {t('admin.actionChangeStatus', 'Change Status')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ fontSize: '0.825rem' }}
                      onClick={() =>
                        openActionModal({
                          type: 'delete',
                          reportId: detailData.id,
                          name: detailData.name,
                        })
                      }
                    >
                      <Trash2 size={15} />
                      {t('reports.delete', 'Delete')}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Action Modal */}
      <ReasonModal
        isOpen={!!pendingAction}
        onClose={() => {
          setPendingAction(null);
          setModalError(null);
        }}
        onConfirm={handleConfirmAction}
        title={getModalTitle()}
        description={
          pendingAction?.type === 'delete'
            ? t('admin.deleteReportConfirmDesc', 'This will permanently delete "{{name}}" and remove its Cloudinary photo and related records.', {
                name: pendingAction.name,
              })
            : pendingAction
            ? `${pendingAction.name}`
            : undefined
        }
        confirmLabel={
          pendingAction?.type === 'delete' ? t('reports.delete', 'Delete') : t('common.confirm', 'Confirm')
        }
        confirmVariant={pendingAction?.type === 'delete' ? 'danger' : 'primary'}
        showReasonField={pendingAction?.type !== 'delete'}
        reasonRequired={
          pendingAction?.type === 'status' ||
          (pendingAction?.type === 'moderation' && pendingAction.state !== 'visible')
        }
        isSubmitting={isMutating}
        errorMessage={modalError}
      >
        {pendingAction?.type === 'status' && (
          <div className="form-group">
            <label htmlFor="admin-status-select" className="form-label">
              {t('admin.newStatusLabel', 'New Status')}
            </label>
            <select
              id="admin-status-select"
              value={newStatusValue}
              onChange={(e) => setNewStatusValue(e.target.value)}
            >
              {REPORT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {t(`statuses.${st}`, { defaultValue: st })}
                </option>
              ))}
            </select>
          </div>
        )}
      </ReasonModal>
    </div>
  );
};
