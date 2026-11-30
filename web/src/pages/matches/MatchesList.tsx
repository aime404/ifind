import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { GitCompare, Filter, ChevronRight, ChevronLeft, MapPin, Tag, Sparkles } from 'lucide-react';
import { apiClient } from '../../api/client';
import { Badge } from '../../components/Badge';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { EmptyState } from '../../components/EmptyState';
import { PageTransition, StaggerGrid, StaggerItem } from '../../components/Motion';

const MiniScoreRing: React.FC<{ score: number }> = ({ score }) => {
  const pct = Math.round(score * 100);
  const isHigh = score >= 0.75;
  const radius = 16;
  const circ = 2 * Math.PI * radius;
  const offset = circ - (pct / 100) * circ;

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
      <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r={radius} fill="none" stroke="var(--border-color)" strokeWidth="4" />
        <circle
          cx="20"
          cy="20"
          r={radius}
          fill="none"
          stroke={isHigh ? 'var(--amber)' : 'var(--primary)'}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          transform="rotate(-90 20 20)"
        />
        <text
          x="20"
          y="24"
          textAnchor="middle"
          fontSize="10"
          fontWeight="800"
          fill={isHigh ? 'var(--amber-text)' : 'var(--primary-text)'}
        >
          {pct}%
        </text>
      </svg>
    </div>
  );
};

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

  return (
    <PageTransition>
      <div className="container" style={{ padding: '2rem 1.25rem', maxWidth: '1040px', margin: '0 auto' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
            marginBottom: '1.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--amber-bg)',
                color: 'var(--amber-text)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <GitCompare size={22} />
            </div>
            <div>
              <h1 style={{ fontSize: '1.65rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                {t('matches.title', 'Potential Matches')}
              </h1>
              <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                {t('matches.subtitle', 'Items automatically matched based on description, category, and date.')}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Filter size={16} style={{ color: 'var(--text-muted)' }} />
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="input"
              style={{ padding: '0.5rem 0.85rem', fontSize: '0.85rem', width: 'auto' }}
              aria-label="Filter matches by status"
            >
              <option value="all">{t('matches.filterAll', 'All Matches')}</option>
              <option value="pending">{t('matches.statusPending', 'Pending')}</option>
              <option value="confirmed">{t('matches.statusConfirmed', 'Confirmed')}</option>
              <option value="rejected">{t('matches.statusRejected', 'Rejected')}</option>
            </select>
          </div>
        </div>

        {isLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {[1, 2, 3].map((i) => (
              <div key={i} className="card" style={{ padding: '1.5rem' }}>
                <LoadingSkeleton width="30%" height="24px" style={{ marginBottom: '1rem' }} />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <LoadingSkeleton height="84px" />
                  <LoadingSkeleton height="84px" />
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
          <StaggerGrid style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            {matches.map((match) => {
              const isReunited =
                match.lost_report?.status === 'resolved' && match.found_report?.status === 'resolved';
              return (
                <StaggerItem key={match.id}>
                  <Link
                    to={`/matches/${match.id}`}
                    className="card card-hover"
                    style={{
                      padding: '1.25rem 1.4rem',
                      textDecoration: 'none',
                      color: 'inherit',
                      display: 'block',
                      borderRadius: 'var(--radius-lg)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: '1rem',
                        paddingBottom: '0.75rem',
                        borderBottom: '1px solid var(--border-subtle)',
                        flexWrap: 'wrap',
                        gap: '0.6rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                        <MiniScoreRing score={match.score} />
                        <Badge variant={getStatusVariant(match.status)}>
                          {t(`matches.status_${match.status}`, match.status.toUpperCase())}
                        </Badge>
                        {isReunited && (
                          <span
                            className="badge"
                            style={{
                              backgroundColor: 'var(--amber-bg)',
                              color: 'var(--amber-text)',
                              border: '1px solid var(--amber-border)',
                            }}
                          >
                            <Sparkles size={12} />
                            {t('matches.reunitedBadge', 'Reunited!')}
                          </span>
                        )}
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

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                        gap: '1rem',
                        alignItems: 'stretch',
                      }}
                    >
                      <div
                        style={{
                          padding: '0.85rem 1rem',
                          backgroundColor: 'var(--bg-subtle)',
                          borderRadius: 'var(--radius-md)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <div style={{ marginBottom: '0.35rem' }}>
                          <Badge type="lost" />
                        </div>
                        <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-main)', marginBottom: '0.3rem' }}>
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

                      <div
                        style={{
                          padding: '0.85rem 1rem',
                          backgroundColor: 'var(--bg-subtle)',
                          borderRadius: 'var(--radius-md)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <div style={{ marginBottom: '0.35rem' }}>
                          <Badge type="found" />
                        </div>
                        <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-main)', marginBottom: '0.3rem' }}>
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
                </StaggerItem>
              );
            })}
          </StaggerGrid>
        )}

        {totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '1rem', marginTop: '2rem' }}>
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="btn btn-secondary btn-pill"
            >
              <ChevronLeft size={16} />
              <span>{t('common.prev', 'Previous')}</span>
            </button>

            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              {t('pagination.page', { current: page, total: totalPages, defaultValue: `Page ${page} of ${totalPages}` })}
            </span>

            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="btn btn-secondary btn-pill"
            >
              <span>{t('common.next', 'Next')}</span>
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
    </PageTransition>
  );
};
