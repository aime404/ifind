import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { GitCompare, Filter, ChevronRight, ChevronLeft, MapPin, Tag } from 'lucide-react';
import { apiClient } from '../../api/client';
import { Badge } from '../../components/Badge';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { EmptyState } from '../../components/EmptyState';

export const MatchesList: React.FC = () => {
  const { t } = useTranslation();
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const limit = 10;

  const { data, isLoading } = useQuery({
    queryKey: ['matches', { status: statusFilter, page }],
    queryFn: async () => {
      const res = await apiClient.GET('/api/matches', {
        params: {
          query: {
            page,
            limit,
            ...(statusFilter !== 'all' ? { status: statusFilter as any } : {}),
          },
        },
      });
      return res.data;
    },
    staleTime: 1000 * 15,
  });

  const matches = data?.items ?? [];
  const totalPages = data?.total_pages ?? 1;

  const getStatusVariant = (status: string) => {
    switch (status) {
      case 'confirmed':
        return 'success';
      case 'rejected':
        return 'error';
      case 'pending':
      default:
        return 'warning';
    }
  };

  const formatScore = (score: number) => {
    return `${Math.round(score * 100)}%`;
  };

  return (
    <div className="container" style={{ padding: '2rem 1rem', maxWidth: '1000px', margin: '0 auto' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--primary-light)',
              color: 'var(--primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <GitCompare size={24} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              {t('matches.title', 'Potential Matches')}
            </h1>
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              {t('matches.subtitle', 'Items automatically matched based on description, category, and date.')}
            </p>
          </div>
        </div>

        {/* Status Filter */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Filter size={16} style={{ color: 'var(--text-muted)' }} />
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="input"
            style={{ padding: '0.45rem 0.75rem', fontSize: '0.85rem', width: 'auto' }}
            aria-label="Filter matches by status"
          >
            <option value="all">{t('matches.filterAll', 'All Matches')}</option>
            <option value="pending">{t('matches.statusPending', 'Pending')}</option>
            <option value="confirmed">{t('matches.statusConfirmed', 'Confirmed')}</option>
            <option value="rejected">{t('matches.statusRejected', 'Rejected')}</option>
          </select>
        </div>
      </div>

      {/* Matches List */}
      {isLoading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {[1, 2, 3].map((i) => (
            <div key={i} className="card" style={{ padding: '1.5rem' }}>
              <LoadingSkeleton width="30%" height="24px" style={{ marginBottom: '1rem' }} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <LoadingSkeleton height="80px" />
                <LoadingSkeleton height="80px" />
              </div>
            </div>
          ))}
        </div>
      ) : matches.length === 0 ? (
        <EmptyState
          icon={<GitCompare size={28} />}
          title={t('matches.emptyTitle', 'No matches found')}
          description={t(
            'matches.emptyDescription',
            'When lost and found reports share matching details or descriptions, smart matches will appear here.'
          )}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {matches.map((match) => (
            <Link
              key={match.id}
              to={`/matches/${match.id}`}
              className="card"
              style={{
                padding: '1.25rem',
                textDecoration: 'none',
                color: 'inherit',
                display: 'block',
                transition: 'transform var(--transition-fast), box-shadow var(--transition-fast), border-color var(--transition-fast)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'translateY(-2px)';
                e.currentTarget.style.boxShadow = 'var(--shadow-md)';
                e.currentTarget.style.borderColor = 'var(--primary-border)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'none';
                e.currentTarget.style.boxShadow = 'none';
                e.currentTarget.style.borderColor = 'var(--border-color)';
              }}
            >
              {/* Card Header: Score & Status */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '1rem',
                  paddingBottom: '0.75rem',
                  borderBottom: '1px solid var(--border-color)',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div
                    style={{
                      padding: '0.25rem 0.65rem',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: 'var(--primary-light)',
                      color: 'var(--primary-text)',
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                    }}
                  >
                    <span>{t('matches.matchScore', 'Match')}:</span>
                    <span>{formatScore(match.score)}</span>
                  </div>
                  <Badge variant={getStatusVariant(match.status)}>
                    {t(`matches.status_${match.status}`, match.status.toUpperCase())}
                  </Badge>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    color: 'var(--primary)',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                  }}
                >
                  <span>{t('matches.viewDetails', 'View Comparison')}</span>
                  <ChevronRight size={16} />
                </div>
              </div>

              {/* Reports Comparison Preview */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                  gap: '1.25rem',
                  alignItems: 'center',
                }}
              >
                {/* Lost Report Card */}
                <div
                  style={{
                    padding: '0.75rem 1rem',
                    backgroundColor: 'var(--bg-main)',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-color)',
                  }}
                >
                  <div
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      color: 'var(--danger)',
                      textTransform: 'uppercase',
                      marginBottom: '0.35rem',
                    }}
                  >
                    {t('reports.typeLost', 'LOST ITEM')}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-main)', marginBottom: '0.35rem' }}>
                    {match.lost_report?.name || t('common.untitled', 'Untitled')}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {match.lost_report?.category && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <Tag size={13} />
                        {t(`categories.${match.lost_report.category}`, match.lost_report.category)}
                      </span>
                    )}
                    {match.lost_report?.location && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <MapPin size={13} />
                        {match.lost_report.location}
                      </span>
                    )}
                  </div>
                </div>

                {/* Found Report Card */}
                <div
                  style={{
                    padding: '0.75rem 1rem',
                    backgroundColor: 'var(--bg-main)',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-color)',
                  }}
                >
                  <div
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      color: 'var(--success)',
                      textTransform: 'uppercase',
                      marginBottom: '0.35rem',
                    }}
                  >
                    {t('reports.typeFound', 'FOUND ITEM')}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-main)', marginBottom: '0.35rem' }}>
                    {match.found_report?.name || t('common.untitled', 'Untitled')}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {match.found_report?.category && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <Tag size={13} />
                        {t(`categories.${match.found_report.category}`, match.found_report.category)}
                      </span>
                    )}
                    {match.found_report?.location && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <MapPin size={13} />
                        {match.found_report.location}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </Link>
          ))}

          {/* Pagination */}
          {totalPages > 1 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                marginTop: '1.5rem',
              }}
            >
              <button
                className="btn btn-secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                style={{ padding: '0.5rem 0.75rem' }}
              >
                <ChevronLeft size={16} />
                <span>{t('common.prev', 'Previous')}</span>
              </button>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                {page} / {totalPages}
              </span>
              <button
                className="btn btn-secondary"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                style={{ padding: '0.5rem 0.75rem' }}
              >
                <span>{t('common.next', 'Next')}</span>
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
