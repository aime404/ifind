import React, { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { apiClient } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { Badge } from '../../components/Badge';
import { CardGridSkeleton } from '../../components/LoadingSkeleton';
import { EmptyState } from '../../components/EmptyState';
import { CountUp, PageTransition, StaggerGrid, StaggerItem } from '../../components/Motion';
import { formatRelativeTime } from '../../utils/time';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Cpu,
  ShoppingBag,
  IdCard,
  Key,
  Shirt,
  BookOpen,
  Wallet,
  Package,
  ArrowRight,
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

const CATEGORY_ICONS: Record<string, React.ComponentType<{ size?: number | string }>> = {
  phone: Smartphone,
  electronics: Cpu,
  bag: ShoppingBag,
  documents_id: IdCard,
  keys: Key,
  clothing: Shirt,
  books: BookOpen,
  wallet: Wallet,
  other: Package,
};

const SoftNoPhotoIllustration: React.FC<{ category?: string }> = () => (
  <div
    style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      width: '100%',
      height: '100%',
      background:
        'radial-gradient(circle at 30% 30%, rgba(59, 130, 246, 0.14), transparent 55%), radial-gradient(circle at 75% 75%, rgba(245, 158, 11, 0.1), transparent 50%), var(--bg-subtle)',
    }}
  >
    <svg width="78" height="60" viewBox="0 0 68 52" fill="none" aria-hidden="true">
      <rect
        x="4"
        y="6"
        width="60"
        height="40"
        rx="10"
        fill="var(--bg-card)"
        stroke="var(--border-color)"
        strokeWidth="2"
      />
      <circle cx="22" cy="21" r="5" fill="var(--primary-light)" stroke="var(--primary)" strokeWidth="1.5" />
      <path
        d="M12 38L24 27L33 35L42 25L56 38H12Z"
        fill="var(--primary-light)"
        stroke="var(--primary-border)"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  </div>
);

export const BrowseReports: React.FC = () => {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [searchTerm, setSearchTerm] = useState(searchParams.get('q') || '');
  const [debouncedSearch, setDebouncedSearch] = useState(searchParams.get('q') || '');
  const [type, setType] = useState(searchParams.get('type') || '');
  const [category, setCategory] = useState(searchParams.get('category') || '');
  const [status, setStatus] = useState(searchParams.get('status') || '');
  const [dateFrom, setDateFrom] = useState(searchParams.get('date_from') || '');
  const [dateTo, setDateTo] = useState(searchParams.get('date_to') || '');
  const [sort, setSort] = useState(searchParams.get('sort') || 'newest');
  const [page, setPage] = useState(parseInt(searchParams.get('page') || '1', 10));
  const [isMoreOpen, setIsMoreOpen] = useState(false);

  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setIsMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    const params: Record<string, string> = {};
    if (debouncedSearch) params.q = debouncedSearch;
    if (type) params.type = type;
    if (category) params.category = category;
    if (status) params.status = status;
    if (dateFrom) params.date_from = dateFrom;
    if (dateTo) params.date_to = dateTo;
    if (sort && sort !== 'newest') params.sort = sort;
    if (page > 1) params.page = page.toString();
    setSearchParams(params, { replace: true });
  }, [debouncedSearch, type, category, status, dateFrom, dateTo, sort, page, setSearchParams]);

  const { data: statsData } = useQuery({
    queryKey: ['public-stats'],
    queryFn: async () => {
      const res = await apiClient.GET('/api/stats/public');
      return res.data ?? null;
    },
    enabled: isAuthenticated,
    staleTime: 1000 * 60,
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['reports', debouncedSearch, type, category, status, dateFrom, dateTo, sort, page],
    queryFn: async () => {
      const queryParams: Record<string, any> = {
        page,
        limit: 12,
        sort,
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
      if (res.error) throw new Error('Failed to fetch reports');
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
    setSort('newest');
    setPage(1);
    setIsMoreOpen(false);
  };

  const hasActiveFilters = !!(debouncedSearch || type || category || status || dateFrom || dateTo);
  const reunitedCount = statsData?.items_reunited_last_30_days ?? 0;

  return (
    <PageTransition>
      {/* Hero with soft blue gradient */}
      <section
        style={{
          background: 'var(--hero-gradient)',
          padding: '2.25rem 0 1.5rem',
        }}
      >
        <div className="container">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.85rem' }}>
              <h1
                style={{
                  fontSize: 'clamp(1.75rem, 3vw, 2.25rem)',
                  fontWeight: 800,
                  color: 'var(--text-main)',
                  letterSpacing: '-0.03em',
                  lineHeight: 1.15,
                }}
              >
                {t('reports.browseTitle')}
              </h1>

              {isAuthenticated && (
                <span
                  className="glass-surface"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    padding: '0.32rem 0.8rem',
                    borderRadius: 'var(--radius-full)',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: 'var(--text-main)',
                    boxShadow: 'var(--shadow-sm)',
                  }}
                >
                  <span
                    style={{
                      width: '8px',
                      height: '8px',
                      borderRadius: '50%',
                      backgroundColor: '#10b981',
                      boxShadow: '0 0 0 3px rgba(16, 185, 129, 0.2)',
                    }}
                  />
                  <span>
                    <CountUp value={reunitedCount} />{' '}
                    {reunitedCount === 1
                      ? t('reports.reunitedThisMonthLabelSingular', 'item reunited this month')
                      : t('reports.reunitedThisMonthLabel', 'items reunited this month')}
                  </span>
                </span>
              )}
            </div>

            <p style={{ color: 'var(--text-muted)', fontSize: '0.96rem', maxWidth: '640px' }}>
              {t('reports.browseSubtitle')}
            </p>
          </div>

          {/* Large Rounded Glass Search Pill with Integrated Segmented Control */}
          <div className="search-pill-shell" style={{ marginBottom: '1rem' }}>
            <Search size={18} style={{ color: 'var(--text-subtle)', flexShrink: 0 }} />
            <input
              type="text"
              placeholder={t('reports.searchPlaceholder')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label={t('reports.searchPlaceholder')}
              style={{
                flex: 1,
                minWidth: '180px',
                border: 'none',
                background: 'transparent',
                boxShadow: 'none',
                padding: '0.45rem 0.25rem',
                fontSize: '0.95rem',
              }}
            />

            {/* All / Lost / Found Segmented Control */}
            <div className="segmented-control" role="group" aria-label={t('reports.filterType')}>
              {[
                { val: '', label: t('reports.segmentAll', 'All') },
                { val: 'lost', label: t('reports.lost', 'Lost') },
                { val: 'found', label: t('reports.found', 'Found') },
              ].map((opt) => (
                <button
                  key={opt.val || 'all'}
                  type="button"
                  onClick={() => {
                    setType(opt.val);
                    setPage(1);
                  }}
                  className={`segmented-btn${type === opt.val ? ' active' : ''}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Category icon chip row */}
          <div className="category-chips" role="group" aria-label={t('reports.filterCategory')}>
            <button
              type="button"
              className={`category-chip${category === '' ? ' active' : ''}`}
              onClick={() => { setCategory(''); setPage(1); }}
            >
              <Package size={15} />
              <span>{t('reports.categoryAll', 'All')}</span>
            </button>
            {CATEGORIES.map((cat) => {
              const Icon = CATEGORY_ICONS[cat] ?? Package;
              return (
                <button
                  key={cat}
                  type="button"
                  className={`category-chip${category === cat ? ' active' : ''}`}
                  onClick={() => { setCategory(cat); setPage(1); }}
                >
                  <Icon size={15} />
                  <span>{t(`categories.${cat}`)}</span>
                </button>
              );
            })}
          </div>

          {/* Secondary Filter Pills + Sort + Result Count */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.75rem',
              marginTop: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
              {/* Status Select */}
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
                aria-label={t('reports.filterStatus')}
                style={{
                  width: 'auto',
                  minWidth: '140px',
                  borderRadius: 'var(--radius-md)',
                  padding: '0.5rem 0.85rem',
                  fontSize: '0.85rem',
                  fontWeight: 500,
                }}
              >
                <option value="">{t('reports.filterStatus', 'Status')}</option>
                <option value="submitted">{t('statuses.submitted')}</option>
                <option value="under_review">{t('statuses.under_review', t('statuses.searching'))}</option>
                <option value="matched">{t('statuses.matched')}</option>
                <option value="resolved">{t('statuses.resolved')}</option>
              </select>

              {/* Sort Select */}
              <select
                value={sort}
                onChange={(e) => { setSort(e.target.value); setPage(1); }}
                aria-label={t('reports.sortBy', 'Sort by')}
                style={{
                  width: 'auto',
                  minWidth: '140px',
                  borderRadius: 'var(--radius-md)',
                  padding: '0.5rem 0.85rem',
                  fontSize: '0.85rem',
                  fontWeight: 500,
                }}
              >
                <option value="newest">{t('reports.sortNewest', 'Newest first')}</option>
                <option value="oldest">{t('reports.sortOldest', 'Oldest first')}</option>
              </select>

              {/* More Filters Popover (Date Range) */}
              <div style={{ position: 'relative' }} ref={moreRef}>
                <button
                  type="button"
                  onClick={() => setIsMoreOpen((v) => !v)}
                  className="btn btn-secondary"
                  style={{
                    padding: '0.5rem 0.9rem',
                    fontSize: '0.85rem',
                    backgroundColor: dateFrom || dateTo ? 'var(--primary-light)' : 'var(--bg-card)',
                    borderColor: dateFrom || dateTo ? 'var(--primary-border)' : 'var(--border-color)',
                    color: dateFrom || dateTo ? 'var(--primary-text)' : 'var(--text-main)',
                  }}
                >
                  <SlidersHorizontal size={15} />
                  <span>{t('reports.moreFilters', 'More Filters')}</span>
                  {(dateFrom || dateTo) && (
                    <span
                      style={{
                        width: '7px',
                        height: '7px',
                        borderRadius: '50%',
                        backgroundColor: 'var(--primary)',
                      }}
                    />
                  )}
                </button>

                <AnimatePresence>
                  {isMoreOpen && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.96, y: -4 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96, y: -4 }}
                      transition={{ duration: 0.16 }}
                      className="card"
                      style={{
                        position: 'absolute',
                        top: 'calc(100% + 0.5rem)',
                        left: 0,
                        width: '280px',
                        zIndex: 180,
                        padding: '1.1rem',
                        backgroundColor: 'var(--bg-elevated)',
                        boxShadow: 'var(--shadow-xl)',
                        borderRadius: 'var(--radius-lg)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.85rem',
                      }}
                    >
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

                      {hasActiveFilters && (
                        <button
                          type="button"
                          onClick={clearFilters}
                          className="btn btn-secondary"
                          style={{ fontSize: '0.8rem', width: '100%' }}
                        >
                          <RotateCcw size={14} />
                          {t('reports.clearFilters')}
                        </button>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.82rem', padding: '0.45rem 0.75rem' }}
                  title={t('reports.clearFilters')}
                >
                  <RotateCcw size={14} />
                  {t('reports.clearFilters')}
                </button>
              )}
            </div>

            {/* Right: Result Count Chip */}
            {data && !isLoading && (
              <span
                style={{
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: 'var(--text-muted)',
                  backgroundColor: 'var(--bg-subtle)',
                  border: '1px solid var(--border-color)',
                  padding: '0.3rem 0.75rem',
                  borderRadius: 'var(--radius-full)',
                }}
              >
                {t(data.total === 1 ? 'reports.resultsFound' : 'reports.resultsFound_other', {
                  count: data.total,
                })}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Reports Grid Section */}
      <section className="container" style={{ paddingTop: '0.75rem' }}>
        {isLoading ? (
          <CardGridSkeleton count={6} />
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
                <Link to="/reports/create" className="btn btn-primary btn-pill">
                  {t('nav.createReport')}
                </Link>
              )
            }
          />
        ) : (
          <StaggerGrid className="browse-grid">
            {data.items.map((item) => {
              const isResolved = item.status === 'resolved';
              return (
                <StaggerItem key={item.id}>
                  <Link
                    to={`/reports/${item.id}`}
                    className={`report-card${isResolved ? ' is-resolved' : ''}`}
                  >
                    {/* 4:3 Image with overlaid frosted-glass badges */}
                    <div className="report-card-media">
                      {item.image_url ? (
                        <img src={item.image_url} alt={item.name} loading="lazy" />
                      ) : (
                        <SoftNoPhotoIllustration />
                      )}

                      <div style={{ position: 'absolute', top: '0.75rem', left: '0.75rem' }}>
                        <Badge type={item.type as 'lost' | 'found'} frosted />
                      </div>

                      <div style={{ position: 'absolute', top: '0.75rem', right: '0.75rem' }}>
                        <Badge status={item.status} frosted />
                      </div>
                    </div>

                    {/* Card Content */}
                    <div style={{ padding: '1.1rem 1.25rem 0.65rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      <Badge category={item.category} />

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

                      <div
                        style={{
                          fontSize: '0.82rem',
                          color: 'var(--text-muted)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.location} · {formatRelativeTime(item.created_at || item.event_date, t)}
                      </div>
                    </div>

                    {/* Card Footer — "View details" hover row */}
                    <div className="report-card-footer">
                      <span className="report-card-footer-label">
                        {t('reports.viewDetails', 'View details')}
                      </span>
                      <ArrowRight size={14} className="report-card-footer-arrow" />
                    </div>
                  </Link>
                </StaggerItem>
              );
            })}
          </StaggerGrid>
        )}

        {/* Pagination */}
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
              className="btn btn-secondary btn-pill"
              onClick={() => setPage((p) => Math.max(p - 1, 1))}
              disabled={page <= 1}
            >
              <ChevronLeft size={16} />
              {t('pagination.prev')}
            </button>

            <span style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
              {t('pagination.page', { current: data.page, total: data.total_pages })}
            </span>

            <button
              className="btn btn-secondary btn-pill"
              onClick={() => setPage((p) => Math.min(p + 1, data.total_pages))}
              disabled={page >= data.total_pages}
            >
              {t('pagination.next')}
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </section>
    </PageTransition>
  );
};
