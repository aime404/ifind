import React from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  Users,
  FileText,
  GitCompare,
  CheckCircle2,
  CalendarPlus,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { apiClient, extractErrorMessage } from '../../api/client';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { EmptyState } from '../../components/EmptyState';
import { CountUp } from '../../components/Motion';

const CHART_COLORS = ['#2563eb', '#16a34a', '#d97706', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#64748b', '#0d9488'];

const OUTCOME_COLORS: Record<string, string> = {
  pending: '#d97706',
  confirmed: '#16a34a',
  rejected: '#dc2626',
};

export const AdminOverview: React.FC = () => {
  const { t } = useTranslation();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: async () => {
      const res = await apiClient.GET('/api/admin/stats');
      if (!res.data) {
        throw (res as { error?: unknown }).error ?? new Error('Failed to load dashboard stats');
      }
      return res.data;
    },
  });

  if (isLoading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '1rem' }}>
          {[1, 2, 3, 4, 5].map((i) => (
            <LoadingSkeleton key={i} height="110px" borderRadius="var(--radius-lg)" />
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem' }}>
          <LoadingSkeleton height="300px" borderRadius="var(--radius-lg)" />
          <LoadingSkeleton height="300px" borderRadius="var(--radius-lg)" />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <EmptyState
        title={t('common.errorOccurred', 'An error occurred')}
        description={extractErrorMessage(error)}
        action={
          <button className="btn btn-secondary" onClick={() => refetch()}>
            <RefreshCw size={15} />
            {t('common.refresh', 'Refresh')}
          </button>
        }
      />
    );
  }

  const lostCounts = data.reports_by_type?.lost || {};
  const foundCounts = data.reports_by_type?.found || {};
  const totalLost = Object.values(lostCounts).reduce((a, b) => a + b, 0);
  const totalFound = Object.values(foundCounts).reduce((a, b) => a + b, 0);

  const statusTotals: Record<string, number> = {};
  for (const typeMap of Object.values(data.reports_by_type || {})) {
    for (const [st, count] of Object.entries(typeMap)) {
      statusTotals[st] = (statusTotals[st] || 0) + count;
    }
  }

  const dailyData = (data.reports_per_day || []).map((entry) => ({
    date: String(entry.date || ''),
    count: Number(entry.count || 0),
  }));

  const categoryData = Object.entries(data.reports_by_category || {}).map(([cat, count]) => ({
    category: cat,
    name: t(`categories.${cat}`, { defaultValue: cat }),
    count,
  }));

  const matchOutcomeData = Object.entries(data.match_outcomes || {}).map(([st, count]) => ({
    status: st,
    name: t(`matches.status_${st}`, { defaultValue: st }),
    value: count,
  }));

  const tooltipStyle: React.CSSProperties = {
    backgroundColor: 'var(--bg-card)',
    border: '1px solid var(--border-color)',
    borderRadius: 'var(--radius-md)',
    color: 'var(--text-main)',
    fontSize: '0.825rem',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* KPI Stat Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '1rem',
        }}
      >
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.825rem', fontWeight: 600 }}>
            <span>{t('admin.totalUsers', 'Total Users')}</span>
            <Users size={18} style={{ color: 'var(--primary)' }} />
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--text-main)' }}>
            <CountUp value={data.total_users} />
          </div>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.825rem', fontWeight: 600 }}>
            <span>{t('admin.reportsSummary', 'Reports (Lost / Found)')}</span>
            <FileText size={18} style={{ color: 'var(--primary)' }} />
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--text-main)' }}>
            <CountUp value={totalLost + totalFound} />
          </div>
          <div style={{ fontSize: '0.775rem', color: 'var(--text-muted)' }}>
            {t('reports.lost', 'Lost')}: <strong>{totalLost}</strong> · {t('reports.found', 'Found')}: <strong>{totalFound}</strong>
          </div>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.825rem', fontWeight: 600 }}>
            <span>{t('admin.activeMatches', 'Active Matches')}</span>
            <GitCompare size={18} style={{ color: 'var(--amber)' }} />
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--text-main)' }}>
            <CountUp value={data.active_matches} />
          </div>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.825rem', fontWeight: 600 }}>
            <span>{t('admin.resolvedRate', 'Resolved Rate')}</span>
            <CheckCircle2 size={18} style={{ color: 'var(--color-success)' }} />
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--text-main)' }}>
            {(data.resolved_rate * 100).toFixed(1)}%
          </div>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.825rem', fontWeight: 600 }}>
            <span>{t('admin.newThisWeek', 'New This Week')}</span>
            <CalendarPlus size={18} style={{ color: 'var(--primary)' }} />
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--text-main)' }}>
            <CountUp value={data.new_reports_last_7_days} />
          </div>
        </div>
      </div>

      {/* Reports by Status Breakdown */}
      <div className="card">
        <h2 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '0.85rem', color: 'var(--text-main)' }}>
          {t('admin.reportsByStatusTitle', 'Reports Breakdown by Type & Status')}
        </h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
          {Object.keys(statusTotals).length === 0 ? (
            <span style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
              {t('admin.noReportsData', 'No report statistics available yet.')}
            </span>
          ) : (
            Object.entries(statusTotals).map(([st, count]) => (
              <div
                key={st}
                style={{
                  padding: '0.6rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: 'var(--bg-subtle)',
                  border: '1px solid var(--border-color)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.6rem',
                }}
              >
                <span className={`badge badge-status-${st.toLowerCase()}`}>
                  {t(`statuses.${st}`, { defaultValue: st })}
                </span>
                <strong style={{ fontSize: '1rem', color: 'var(--text-main)' }}>{count}</strong>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Charts Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '1.5rem',
        }}
      >
        {/* Reports per day (last 30 days) */}
        <div className="card" style={{ gridColumn: '1 / -1' }}>
          <h2 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '1rem', color: 'var(--text-main)' }}>
            {t('admin.chartReportsPerDay', 'Reports per Day (Last 30 Days)')}
          </h2>
          {dailyData.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', padding: '2rem 0', textAlign: 'center' }}>
              {t('admin.noChartData', 'No data recorded in this period.')}
            </p>
          ) : (
            <div style={{ width: '100%', height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorReports" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                  <XAxis dataKey="date" tick={{ fill: 'var(--text-muted)', fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fill: 'var(--text-muted)', fontSize: 12 }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area
                    type="monotone"
                    dataKey="count"
                    name={t('admin.navReports', 'Reports')}
                    stroke="#2563eb"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#colorReports)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Reports by category */}
        <div className="card">
          <h2 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '1rem', color: 'var(--text-main)' }}>
            {t('admin.chartReportsByCategory', 'Reports by Category')}
          </h2>
          {categoryData.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', padding: '2rem 0', textAlign: 'center' }}>
              {t('admin.noChartData', 'No data recorded in this period.')}
            </p>
          ) : (
            <div style={{ width: '100%', height: 280 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryData} margin={{ top: 10, right: 16, left: 0, bottom: 40 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                  <XAxis
                    dataKey="name"
                    angle={-25}
                    textAnchor="end"
                    interval={0}
                    tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                    height={60}
                  />
                  <YAxis allowDecimals={false} tick={{ fill: 'var(--text-muted)', fontSize: 12 }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="count" name={t('admin.navReports', 'Reports')} radius={[6, 6, 0, 0]}>
                    {categoryData.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Match outcomes */}
        <div className="card">
          <h2 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '1rem', color: 'var(--text-main)' }}>
            {t('admin.chartMatchOutcomes', 'Match Outcomes')}
          </h2>
          {matchOutcomeData.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', padding: '2rem 0', textAlign: 'center' }}>
              {t('admin.noChartData', 'No data recorded in this period.')}
            </p>
          ) : (
            <div style={{ width: '100%', height: 280 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={matchOutcomeData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={90}
                    paddingAngle={4}
                  >
                    {matchOutcomeData.map((entry, idx) => (
                      <Cell
                        key={entry.status}
                        fill={OUTCOME_COLORS[entry.status] || CHART_COLORS[idx % CHART_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '0.825rem', color: 'var(--text-main)' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
