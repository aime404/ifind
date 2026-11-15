import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { Badge } from '../../components/Badge';
import { CardGridSkeleton } from '../../components/LoadingSkeleton';
import { EmptyState } from '../../components/EmptyState';
import {
  Search,
  Calendar,
  MapPin,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  PlusCircle,
  Image as ImageIcon,
} from 'lucide-react';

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

export const BrowseReports: React.FC = () => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  // Search and filter state
  const [searchTerm, setSearchTerm] = useState(searchParams.get('q') || '');
  const [debouncedSearch, setDebouncedSearch] = useState(searchParams.get('q') || '');
  const [type, setType] = useState(searchParams.get('type') || '');
  const [category, setCategory] = useState(searchParams.get('category') || '');
  const [status, setStatus] = useState(searchParams.get('status') || '');
  const [dateFrom, setDateFrom] = useState(searchParams.get('date_from') || '');
  const [dateTo, setDateTo] = useState(searchParams.get('date_to') || '');
  const [page, setPage] = useState(parseInt(searchParams.get('page') || '1', 10));

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Sync to URL params
  useEffect(() => {
    const params: Record<string, string> = {};
    if (debouncedSearch) params.q = debouncedSearch;
    if (type) params.type = type;
    if (category) params.category = category;
    if (status) params.status = status;
    if (dateFrom) params.date_from = dateFrom;
    if (dateTo) params.date_to = dateTo;
    if (page > 1) params.page = page.toString();

    setSearchParams(params, { replace: true });
  }, [debouncedSearch, type, category, status, dateFrom, dateTo, page, setSearchParams]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['reports', debouncedSearch, type, category, status, dateFrom, dateTo, page],
    queryFn: async () => {
      const queryParams: Record<string, any> = {
        page,
        limit: 12,
      };
      if (debouncedSearch) queryParams.q = debouncedSearch;
      if (type) queryParams.type = type;
      if (category) queryParams.category = category;
      if (status) queryParams.status = status;
      if (dateFrom) queryParams.date_from = dateFrom;
      if (dateTo) queryParams.date_to = dateTo;

      const res = await apiClient.GET('/api/reports', {
        params: { query: queryParams },
      });
      if (res.error) {
        throw new Error('Failed to fetch reports');
      }
      return res.data;
    },
  });

  const clearFilters = () => {
    setSearchTerm('');
    setDebouncedSearch('');
    setType('');
    setCategory('');
    setStatus('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const hasActiveFilters = !!(debouncedSearch || type || category || status || dateFrom || dateTo);

  return (
    <div className="fade-in">
      {/* Header */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
          marginBottom: '2rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h1 style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
              {t('reports.browseTitle')}
            </h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>
              {t('reports.browseSubtitle')}
            </p>
          </div>
          <Link to="/reports/create" className="btn btn-primary">
            <PlusCircle size={18} />
            {t('nav.createReport')}
          </Link>
        </div>
      </div>

      {/* Filter and Search Bar Card */}
      <div
        className="card"
        style={{
          marginBottom: '2rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
        }}
      >
        {/* Search Input Row */}
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '260px' }}>
            <input
              type="text"
              placeholder={t('reports.searchPlaceholder')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{ paddingLeft: '2.5rem' }}
              aria-label={t('reports.searchPlaceholder')}
            />
            <Search
              size={18}
              style={{
                position: 'absolute',
                left: '0.85rem',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-subtle)',
              }}
            />
          </div>

          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="btn btn-secondary"
              style={{ fontSize: '0.85rem' }}
              title={t('reports.clearFilters')}
            >
              <RotateCcw size={15} />
              {t('reports.clearFilters')}
            </button>
          )}
        </div>

        {/* Filters Controls Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: '0.75rem',
          }}
        >
          {/* Type Filter */}
          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('reports.filterType')}
            </label>
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setPage(1);
              }}
              aria-label={t('reports.filterType')}
            >
              <option value="">{t('reports.allTypes')}</option>
              <option value="lost">{t('reports.lost')}</option>
              <option value="found">{t('reports.found')}</option>
            </select>
          </div>

          {/* Category Filter */}
          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('reports.filterCategory')}
            </label>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              aria-label={t('reports.filterCategory')}
            >
              <option value="">{t('reports.allCategories')}</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {t(`categories.${cat}`)}
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('reports.filterStatus')}
            </label>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              aria-label={t('reports.filterStatus')}
            >
              <option value="">{t('reports.allStatuses')}</option>
              <option value="submitted">{t('statuses.submitted')}</option>
              <option value="under_review">{t('statuses.searching')}</option>
              <option value="matched">{t('statuses.matched')}</option>
              <option value="resolved">{t('statuses.resolved')}</option>
            </select>
          </div>

          {/* Date From */}
          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('reports.filterDateFrom')}
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              aria-label={t('reports.filterDateFrom')}
            />
          </div>

          {/* Date To */}
          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('reports.filterDateTo')}
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              aria-label={t('reports.filterDateTo')}
            />
          </div>
        </div>
      </div>

      {/* Results Count & Status */}
      {data && !isLoading && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1rem',
            fontSize: '0.875rem',
            color: 'var(--text-muted)',
          }}
        >
          <span>
            {t(data.total === 1 ? 'reports.resultsFound' : 'reports.resultsFound_other', {
              count: data.total,
            })}
          </span>
          {data.total_pages > 1 && (
            <span>
              {t('pagination.page', { current: data.page, total: data.total_pages })}
            </span>
          )}
        </div>
      )}

      {/* Content: Skeletons vs Error vs Empty vs Cards */}
      {isLoading ? (
        <CardGridSkeleton count={8} />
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
      ) : !data?.items || data.items.length === 0 ? (
        <EmptyState
          title={t('reports.emptyBrowseTitle')}
          description={t('reports.emptyBrowseDesc')}
          action={
            hasActiveFilters ? (
              <button className="btn btn-secondary" onClick={clearFilters}>
                {t('reports.clearFilters')}
              </button>
            ) : (
              <Link to="/reports/create" className="btn btn-primary">
                {t('nav.createReport')}
              </Link>
            )
          }
        />
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
            gap: '1.5rem',
          }}
        >
          {data.items.map((item) => (
            <Link
              key={item.id}
              to={`/reports/${item.id}`}
              className="card card-hover"
              style={{
                textDecoration: 'none',
                color: 'inherit',
                display: 'flex',
                flexDirection: 'column',
                padding: '0',
                overflow: 'hidden',
              }}
            >
              {/* Photo or placeholder */}
              <div
                style={{
                  height: '190px',
                  backgroundColor: 'var(--bg-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative',
                  overflow: 'hidden',
                }}
              >
                {item.image_url ? (
                  <img
                    src={item.image_url}
                    alt={item.name}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                    }}
                    loading="lazy"
                  />
                ) : (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '0.5rem',
                      color: 'var(--text-subtle)',
                    }}
                  >
                    <ImageIcon size={36} />
                  </div>
                )}

                {/* Type Badge on Top Left */}
                <div style={{ position: 'absolute', top: '0.75rem', left: '0.75rem' }}>
                  <Badge type={item.type as 'lost' | 'found'} />
                </div>

                {/* Status Badge on Top Right */}
                <div style={{ position: 'absolute', top: '0.75rem', right: '0.75rem' }}>
                  <Badge status={item.status} />
                </div>
              </div>

              {/* Card Body */}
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
                  title={item.name}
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
                    minHeight: '2.5rem',
                  }}
                >
                  {item.description}
                </p>

                <div
                  style={{
                    marginTop: 'auto',
                    paddingTop: '0.75rem',
                    borderTop: '1px solid var(--border-color)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.35rem',
                    fontSize: '0.775rem',
                    color: 'var(--text-muted)',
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
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Pagination Controls */}
      {data && data.total_pages > 1 && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: '1rem',
            marginTop: '2.5rem',
          }}
        >
          <button
            className="btn btn-secondary"
            onClick={() => setPage((p) => Math.max(p - 1, 1))}
            disabled={page <= 1}
            style={{ fontSize: '0.85rem' }}
          >
            <ChevronLeft size={16} />
            {t('pagination.prev')}
          </button>

          <span style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
            {t('pagination.page', { current: data.page, total: data.total_pages })}
          </span>

          <button
            className="btn btn-secondary"
            onClick={() => setPage((p) => Math.min(p + 1, data.total_pages))}
            disabled={page >= data.total_pages}
            style={{ fontSize: '0.85rem' }}
          >
            {t('pagination.next')}
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
};
