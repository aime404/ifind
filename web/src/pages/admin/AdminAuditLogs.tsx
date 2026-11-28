import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Download, ChevronDown, ChevronRight, ChevronLeft, RotateCcw } from 'lucide-react';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { EmptyState } from '../../components/EmptyState';

export const AdminAuditLogs: React.FC = () => {
  const { t } = useTranslation();
  const toast = useToast();

  const [actorId, setActorId] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [entityType, setEntityType] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [isExporting, setIsExporting] = useState(false);

  const buildQueryParams = () => {
    const query: Record<string, any> = {};
    if (actorId.trim()) query.actor_id = actorId.trim();
    if (actionFilter.trim()) query.action = actionFilter.trim();
    if (entityType) query.entity_type = entityType;
    if (dateFrom) query.date_from = `${dateFrom}T00:00:00Z`;
    if (dateTo) query.date_to = `${dateTo}T23:59:59Z`;
    return query;
  };

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin', 'audit-logs', actorId, actionFilter, entityType, dateFrom, dateTo, page],
    queryFn: async () => {
      const query = { ...buildQueryParams(), page, limit: 25 };
      const res = await apiClient.GET('/api/admin/audit-logs', { params: { query } });
      if (res.error) throw res.error;
      return res.data;
    },
  });

  const toggleExpand = (id: string) => {
    setExpandedRows((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const baseUrl = import.meta.env.VITE_API_URL || 'http://localhost:8000';
      const token = localStorage.getItem('ifind_token');
      const params = new URLSearchParams();
      const q = buildQueryParams();
      Object.entries(q).forEach(([k, v]) => {
        if (v !== undefined && v !== '') params.set(k, String(v));
      });
      const qs = params.toString();
      const url = `${baseUrl}/api/admin/audit-logs/export${qs ? `?${qs}` : ''}`;

      const response = await fetch(url, {
        method: 'GET',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!response.ok) {
        throw new Error(`Export failed with status ${response.status}`);
      }

      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = 'audit_logs.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(downloadUrl);
      toast.show(t('admin.csvExportSuccess', 'Audit logs exported as CSV.'), 'success');
    } catch (err) {
      toast.show(extractErrorMessage(err), 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const resetFilters = () => {
    setActorId('');
    setActionFilter('');
    setEntityType('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <h2 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-main)' }}>
            {t('admin.navAuditLog', 'Audit Log')}
          </h2>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary" onClick={resetFilters} style={{ fontSize: '0.85rem' }}>
              <RotateCcw size={15} />
              {t('reports.clearFilters', 'Reset Filters')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleExportCsv}
              disabled={isExporting}
              style={{ fontSize: '0.85rem' }}
            >
              <Download size={15} />
              {isExporting ? t('admin.exporting', 'Exporting...') : t('admin.exportCsv', 'Export CSV')}
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem' }}>
          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('admin.actorId', 'Actor ID (UUID)')}
            </label>
            <input
              type="text"
              value={actorId}
              onChange={(e) => {
                setActorId(e.target.value);
                setPage(1);
              }}
              placeholder="UUID..."
            />
          </div>

          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('admin.actionFilter', 'Action')}
            </label>
            <input
              type="text"
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              placeholder="e.g. report.deleted"
            />
          </div>

          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('admin.entityType', 'Entity Type')}
            </label>
            <select
              value={entityType}
              onChange={(e) => {
                setEntityType(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{t('admin.allEntityTypes', 'All Entities')}</option>
              <option value="report">report</option>
              <option value="match">match</option>
              <option value="user">user</option>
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
          title={t('admin.noAuditLogs', 'No audit entries found')}
          description={t('admin.adjustFiltersDesc', 'Try adjusting your filters.')}
        />
      ) : (
        <>
          <div className="table-container">
            <table className="admin-table">
              <thead>
                <tr>
                  <th style={{ width: '40px' }} />
                  <th>{t('admin.timestamp', 'Timestamp')}</th>
                  <th>{t('admin.actionFilter', 'Action')}</th>
                  <th>{t('admin.entityType', 'Entity')}</th>
                  <th>{t('admin.actorId', 'Actor')}</th>
                  <th>{t('admin.reason', 'Reason')}</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((log) => {
                  const isExpanded = !!expandedRows[log.id];
                  const hasDiff = !!(log.before || log.after);
                  return (
                    <React.Fragment key={log.id}>
                      <tr>
                        <td>
                          {hasDiff && (
                            <button
                              type="button"
                              onClick={() => toggleExpand(log.id)}
                              aria-label={t('admin.togglePayload', 'Toggle before/after JSON')}
                              style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center' }}
                            >
                              {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                            </button>
                          )}
                        </td>
                        <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                          {new Date(log.created_at).toLocaleString()}
                        </td>
                        <td>
                          <code style={{ fontSize: '0.8rem', fontWeight: 600 }}>{log.action}</code>
                        </td>
                        <td style={{ fontSize: '0.825rem' }}>
                          <span>{log.entity_type}</span>{' '}
                          <span style={{ fontFamily: 'monospace', color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                            ({log.entity_id.slice(0, 8)})
                          </span>
                        </td>
                        <td style={{ fontFamily: 'monospace', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {log.actor_id ? log.actor_id.slice(0, 8) : 'system'}
                        </td>
                        <td style={{ maxWidth: '240px', color: 'var(--text-main)' }}>
                          {log.reason || '—'}
                        </td>
                      </tr>
                      {isExpanded && hasDiff && (
                        <tr>
                          <td colSpan={6} style={{ backgroundColor: 'var(--bg-subtle)', padding: '1rem' }}>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                              <div>
                                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.35rem' }}>
                                  {t('admin.beforeJson', 'Before')}
                                </div>
                                <pre
                                  style={{
                                    margin: 0,
                                    padding: '0.75rem',
                                    borderRadius: 'var(--radius-sm)',
                                    backgroundColor: 'var(--bg-card)',
                                    border: '1px solid var(--border-color)',
                                    fontSize: '0.75rem',
                                    overflowX: 'auto',
                                    whiteSpace: 'pre-wrap',
                                    wordBreak: 'break-word',
                                  }}
                                >
                                  {log.before ? JSON.stringify(log.before, null, 2) : 'null'}
                                </pre>
                              </div>
                              <div>
                                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.35rem' }}>
                                  {t('admin.afterJson', 'After')}
                                </div>
                                <pre
                                  style={{
                                    margin: 0,
                                    padding: '0.75rem',
                                    borderRadius: 'var(--radius-sm)',
                                    backgroundColor: 'var(--bg-card)',
                                    border: '1px solid var(--border-color)',
                                    fontSize: '0.75rem',
                                    overflowX: 'auto',
                                    whiteSpace: 'pre-wrap',
                                    wordBreak: 'break-word',
                                  }}
                                >
                                  {log.after ? JSON.stringify(log.after, null, 2) : 'null'}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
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
    </div>
  );
};
