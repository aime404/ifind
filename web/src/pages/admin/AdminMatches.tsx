import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Eye, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { apiClient, extractErrorMessage } from '../../api/client';
import { Badge } from '../../components/Badge';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { EmptyState } from '../../components/EmptyState';

export const AdminMatches: React.FC = () => {
  const { t } = useTranslation();

  const [statusFilter, setStatusFilter] = useState('');
  const [minScorePct, setMinScorePct] = useState('');
  const [maxScorePct, setMaxScorePct] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin', 'matches', statusFilter, minScorePct, maxScorePct, page],
    queryFn: async () => {
      const query: Record<string, any> = { page, limit: 15 };
      if (statusFilter) query.status = statusFilter;
      if (minScorePct !== '' && !Number.isNaN(Number(minScorePct))) {
        query.min_score = Math.max(0, Math.min(1, Number(minScorePct) / 100));
      }
      if (maxScorePct !== '' && !Number.isNaN(Number(maxScorePct))) {
        query.max_score = Math.max(0, Math.min(1, Number(maxScorePct) / 100));
      }
      const res = await apiClient.GET('/api/admin/matches', { params: { query } });
      if (res.error) throw res.error;
      return res.data;
    },
  });

  const resetFilters = () => {
    setStatusFilter('');
    setMinScorePct('');
    setMaxScorePct('');
    setPage(1);
  };

  const statusVariant = (st: string) => {
    if (st === 'confirmed') return 'success';
    if (st === 'rejected') return 'error';
    return 'warning';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="card">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: '0.75rem',
            alignItems: 'end',
          }}
        >
          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('reports.status', 'Status')}
            </label>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{t('matches.filterAll', 'All Matches')}</option>
              <option value="pending">{t('matches.statusPending', 'Pending')}</option>
              <option value="confirmed">{t('matches.statusConfirmed', 'Confirmed')}</option>
              <option value="rejected">{t('matches.statusRejected', 'Rejected')}</option>
            </select>
          </div>

          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('admin.minScore', 'Min Score (%)')}
            </label>
            <input
              type="number"
              min={0}
              max={100}
              placeholder="0"
              value={minScorePct}
              onChange={(e) => {
                setMinScorePct(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('admin.maxScore', 'Max Score (%)')}
            </label>
            <input
              type="number"
              min={0}
              max={100}
              placeholder="100"
              value={maxScorePct}
              onChange={(e) => {
                setMaxScorePct(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div>
            <button type="button" className="btn btn-secondary" onClick={resetFilters} style={{ width: '100%' }}>
              <RotateCcw size={15} />
              {t('reports.clearFilters', 'Reset Filters')}
            </button>
          </div>
        </div>
      </div>

      {isLoading ? (
        <LoadingSkeleton height="300px" borderRadius="var(--radius-lg)" />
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
          title={t('matches.emptyTitle', 'No matches found')}
          description={t('admin.adjustFiltersDesc', 'Try adjusting your filters.')}
        />
      ) : (
        <>
          <div className="table-container">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t('admin.matchId', 'Match ID')}</th>
                  <th>{t('matches.overallScore', 'Score')}</th>
                  <th>{t('matches.textScore', 'Text Score')}</th>
                  <th>{t('reports.status', 'Status')}</th>
                  <th>{t('reports.dateReported', 'Created')}</th>
                  <th>{t('admin.actions', 'Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((m) => (
                  <tr key={m.id}>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      {m.id.slice(0, 8)}...
                    </td>
                    <td style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                      {Math.round(m.score * 100)}%
                    </td>
                    <td style={{ color: 'var(--text-muted)' }}>{Math.round(m.text_score * 100)}%</td>
                    <td>
                      <Badge variant={statusVariant(m.status)}>
                        {t(`matches.status_${m.status}`, { defaultValue: m.status })}
                      </Badge>
                    </td>
                    <td style={{ color: 'var(--text-muted)' }}>
                      {new Date(m.created_at).toLocaleDateString()}
                    </td>
                    <td>
                      <Link
                        to={`/admin/matches/${m.id}`}
                        className="btn btn-secondary"
                        style={{ padding: '0.35rem 0.65rem', fontSize: '0.775rem' }}
                      >
                        <Eye size={14} />
                        {t('matches.viewDetails', 'View Comparison')}
                      </Link>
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
    </div>
  );
};
