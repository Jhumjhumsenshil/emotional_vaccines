'use client';

import React, { useState, useEffect, useCallback } from 'react';
import StatsChart, { VideoItem } from '../components/StatsChart';
import api from '@/utils/api';

interface TimeseriesItem {
  date: string;
  views: number;
  engagement: number;
  shares: number;
}

interface CategoryPerformanceItem {
  category: string;
  reach: number;
  avgEngagementRate: number;
}

interface ActivityItem {
  id: string;
  title: string;
  time: string;
  type: 'outreach' | 'milestone' | 'recipient' | 'campaign';
}

interface CustomerOption {
  customer_id: number;
  customer_name: string;
  customer_email: string;
  total_views: number;
  distinct_videos: number;
  en_views: number;
  sp_views: number;
  last_watched_at: string | null;
}

interface ChampionProp {
  id: number;
  name?: string;
  email?: string;
}

interface StatisticsProps {
  champion?: ChampionProp | null;
}

interface DashboardStatsResponse {
  customer: {
    id: number;
    name: string;
    email: string;
  } | null;
  customers: CustomerOption[];
  overview: {
    totalViews: number;
    viewsGrowthPercent: number;
    totalEngagement: number;
    engagementGrowthPercent: number;
    activeRecipients: number;
    recipientsGrowthPercent: number;
    campaignConversionRate: number;
    conversionGrowthPercent: number;
  };
  timeseries: TimeseriesItem[];
  viewsByVideo: VideoItem[];
  categoryPerformance: CategoryPerformanceItem[];
  recentActivities: ActivityItem[];
}

const EMPTY_STATS: DashboardStatsResponse = {
  customer: null,
  customers: [],
  overview: {
    totalViews: 0,
    viewsGrowthPercent: 0,
    totalEngagement: 0,
    engagementGrowthPercent: 0,
    activeRecipients: 0,
    recipientsGrowthPercent: 0,
    campaignConversionRate: 0,
    conversionGrowthPercent: 0,
  },
  timeseries: [],
  viewsByVideo: [],
  categoryPerformance: [],
  recentActivities: [],
};

const ACTIVITY_TYPE_COLORS: Record<string, { bg: string; text: string }> = {
  outreach: { bg: '#f0fbfa', text: '#0d6e63' },
  milestone: { bg: '#fef3c7', text: '#b45309' },
  recipient: { bg: '#ede9fe', text: '#5b21b6' },
  campaign: { bg: '#dbeafe', text: '#1e40af' },
};

const BAR_COLORS = ['#0d6e63', '#17bfaf', '#7c3aed', '#f97316'];

function formatNum(n: number) {
  if (!n) return '0';
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
  return n.toLocaleString();
}

export default function Statistics({ champion = null }: StatisticsProps) {
  const isScopedCustomer = Boolean(champion?.id);

  const [stats, setStats] = useState<DashboardStatsResponse>(EMPTY_STATS);
  const [customerOptions, setCustomerOptions] = useState<CustomerOption[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    champion?.id ? String(champion.id) : 'all'
  );
  const currentYear = new Date().getFullYear();
  const [startDate, setStartDate] = useState(`${currentYear}-01-01`);
  const [endDate, setEndDate] = useState(`${currentYear}-12-31`);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Sync selectedCustomerId whenever champion prop arrives or changes
  useEffect(() => {
    if (champion?.id) {
      setSelectedCustomerId(String(champion.id));
    }
  }, [champion?.id]);

  const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';

  const fetchDashboardStats = useCallback(async () => {
    const effectiveCustomerId = champion?.id ? String(champion.id) : selectedCustomerId;

    setLoading(true);
    setError(null);

    try {
      const params: Record<string, string> = {};
      if (effectiveCustomerId && effectiveCustomerId !== 'all') {
        params.customer_id = effectiveCustomerId;
      }
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;

      const res = await api.get(`${API_BASE_URL}/videos/stats/dashboard`, { params });
      const data: DashboardStatsResponse = res.data || EMPTY_STATS;

      setStats(data);
      if (!isScopedCustomer && Array.isArray(data.customers) && data.customers.length > 0) {
        setCustomerOptions(data.customers);
      }
    } catch (err: any) {
      console.error('Failed to load dashboard statistics:', err);
      setError(err?.response?.data?.detail || 'Unable to load analytics from server.');
    } finally {
      setLoading(false);
    }
  }, [champion?.id, isScopedCustomer, selectedCustomerId, startDate, endDate]);

  useEffect(() => {
    fetchDashboardStats();
  }, [fetchDashboardStats]);

  const kw = keyword.trim().toLowerCase();

  const filteredVideos = kw
    ? (stats.viewsByVideo || []).filter((v) => {
        const haystack = [
          v.title || '',
          v.category || '',
          v.description || '',
          ...(v.tags || []),
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(kw);
      })
    : stats.viewsByVideo || [];

  const filteredCategories = kw
    ? (stats.categoryPerformance || []).filter((cat) =>
        cat.category.toLowerCase().includes(kw)
      )
    : stats.categoryPerformance || [];

  const activeCustomerName = stats.customer?.name || champion?.name || '';
  const activeCustomerEmail = stats.customer?.email || champion?.email || '';

  const kpis = [
    {
      label: 'Total Video Views',
      value: formatNum(stats.overview.totalViews),
      growth: stats.overview.viewsGrowthPercent,
      key: 'views',
    },
    {
      label: 'Total Engagements',
      value: formatNum(stats.overview.totalEngagement),
      growth: stats.overview.engagementGrowthPercent,
      key: 'engagement',
    },
    {
      label: isScopedCustomer ? 'Videos Watched' : 'Active Recipients',
      value: isScopedCustomer
        ? (stats.viewsByVideo || []).length
        : stats.overview.activeRecipients,
      growth: stats.overview.recipientsGrowthPercent,
      key: 'recipients',
    },
    {
      label: 'Campaign Conversion',
      value: `${stats.overview.campaignConversionRate}%`,
      growth: stats.overview.conversionGrowthPercent,
      key: 'conversion',
    },
  ];

  const maxReach =
    filteredCategories.length > 0
      ? Math.max(...filteredCategories.map((c) => c.reach), 1)
      : 1;

  return (
    <div style={{marginBottom:'180px'}}>
      <div className="section-heading">
        <h2 className="section-title">
          Analytics &amp; Insights
          {activeCustomerName ? ` — ${activeCustomerName}` : ''}
        </h2>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {/* Show customer dropdown only in Admin (unscoped) mode */}
          {!isScopedCustomer && (
            <select
              aria-label="Filter by customer"
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              style={{
                padding: '7px 10px',
                fontSize: 12.5,
                border: `1px solid ${selectedCustomerId !== 'all' ? '#0d6e63' : '#e5e7eb'}`,
                borderRadius: 8,
                background: '#fff',
                color: '#111827',
                cursor: 'pointer',
                fontWeight: selectedCustomerId !== 'all' ? 600 : 400,
              }}
            >
              <option value="all">All Customers</option>
              {customerOptions.map((c) => (
                <option key={c.customer_id} value={String(c.customer_id)}>
                  {c.customer_name} ({c.total_views})
                </option>
              ))}
            </select>
          )}

          {/* Keyword Filter */}
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#9ca3af"
              strokeWidth="2.2"
              style={{ position: 'absolute', left: 10, pointerEvents: 'none' }}
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.35-4.35" />
            </svg>
            <input
              id="stats-keyword-filter"
              type="text"
              placeholder="Filter by keyword…"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              style={{
                paddingLeft: 32,
                paddingRight: keyword ? 32 : 12,
                paddingTop: 7,
                paddingBottom: 7,
                fontSize: 12.5,
                border: `1px solid ${kw ? '#0d6e63' : '#e5e7eb'}`,
                borderRadius: 8,
                background: '#fff',
                color: '#111827',
                outline: 'none',
                width: 185,
                transition: 'border-color 0.15s, box-shadow 0.15s',
                boxShadow: kw ? '0 0 0 2px rgba(13,110,99,0.15)' : 'none',
              }}
              onFocus={(e) => {
                e.target.style.borderColor = '#0d6e63';
                e.target.style.boxShadow = '0 0 0 2px rgba(13,110,99,0.15)';
              }}
              onBlur={(e) => {
                if (!kw) {
                  e.target.style.borderColor = '#e5e7eb';
                  e.target.style.boxShadow = 'none';
                }
              }}
            />
            {keyword && (
              <button
                type="button"
                onClick={() => setKeyword('')}
                title="Clear filter"
                style={{
                  position: 'absolute',
                  right: 8,
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#9ca3af',
                  padding: 2,
                  display: 'flex',
                  alignItems: 'center',
                  lineHeight: 1,
                }}
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>

          {/* Date Range */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="date"
              className="date-input"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <span style={{ fontSize: 13, color: '#9ca3af' }}>–</span>
            <input
              type="date"
              className="date-input"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
            <button type="button" className="filter-btn" onClick={fetchDashboardStats}>
              Filter
            </button>
          </div>
        </div>
      </div>

      {/* Customer Badge */}
      {(stats.customer || isScopedCustomer) && activeCustomerName && (
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            background: '#e6f7f6',
            border: '1px solid #b2ebe7',
            borderRadius: 20,
            padding: '4px 12px',
            fontSize: 12,
            fontWeight: 600,
            color: '#0d6e63',
            marginBottom: 14,
            marginRight: 8,
          }}
        >
          <span>
            Customer: {activeCustomerName}
            {activeCustomerEmail ? ` (${activeCustomerEmail})` : ''}
          </span>
          {!isScopedCustomer && (
            <button
              type="button"
              onClick={() => setSelectedCustomerId('all')}
              title="Show all customers"
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: '#0d6e63',
                display: 'flex',
                alignItems: 'center',
                padding: 0,
              }}
            >
              <svg
                width="11"
                height="11"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
      )}

      {kw && (
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            background: '#e6f7f6',
            border: '1px solid #b2ebe7',
            borderRadius: 20,
            padding: '4px 12px',
            fontSize: 12,
            fontWeight: 600,
            color: '#0d6e63',
            marginBottom: 18,
          }}
        >
          <svg
            width="11"
            height="11"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.35-4.35" />
          </svg>
          Filtered by:{' '}
          <em style={{ fontStyle: 'normal', color: '#0f7a6e' }}>&ldquo;{keyword}&rdquo;</em>
          <button
            type="button"
            onClick={() => setKeyword('')}
            style={{
              marginLeft: 2,
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: '#0d6e63',
              display: 'flex',
              alignItems: 'center',
              padding: 0,
            }}
          >
            <svg
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {error && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 8,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#b91c1c',
            fontSize: 12.5,
            marginBottom: 16,
          }}
        >
          {error}
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="stats-kpi-grid">
        {kpis.map((k) => (
          <div key={k.key} className="kpi-card">
            <div className="kpi-label">{k.label}</div>
            <div className="kpi-value">{loading ? '…' : k.value}</div>
            {/* <div className="kpi-growth">
              {k.growth >= 0 ? `+${k.growth}%` : `${k.growth}%`} <span>vs last period</span>
            </div> */}
          </div>
        ))}
      </div>

      {/* Charts Grid */}
      <StatsChart
        videos={filteredVideos}
        timeseries={stats.timeseries}
        startDate={startDate}
        endDate={endDate}

        // categoryRadar={stats.categoryRadar}
        // contentDistribution={stats.contentDistribution}
        // funnel={stats.funnel}
      />

      {/* Category Reach & Recent Activity */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 16 }}>
        <div className="chart-card">
          <div className="chart-card-header">
            <div>
              <div className="chart-card-title">Content Category Reach</div>
              <div className="chart-card-sub">
                Reach volume and avg. engagement rate per content category
              </div>
            </div>
          </div>
          {filteredCategories.length === 0 ? (
            <div style={{ padding: '28px 0', textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>
              {loading
                ? 'Loading category reach…'
                : kw
                ? `No categories match "${keyword}"`
                : 'No category click data available yet.'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 4 }}>
              {filteredCategories.map((cat, i) => {
                const barPct = ((cat.reach / maxReach) * 100).toFixed(1);
                const color = BAR_COLORS[i % BAR_COLORS.length];
                return (
                  <div key={cat.category}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                      <span style={{ fontSize: 12.5, fontWeight: 600, color: '#374151' }}>
                        {cat.category}
                      </span>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                        <span style={{ fontSize: 12, color: '#6b7280' }}>
                          {formatNum(cat.reach)} reach
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: '#059669',
                            background: '#d1fae5',
                            borderRadius: 4,
                            padding: '1px 6px',
                          }}
                        >
                          {cat.avgEngagementRate}% eng.
                        </span>
                      </div>
                    </div>
                    <div
                      style={{
                        height: 10,
                        background: '#f3f4f6',
                        borderRadius: 6,
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          height: '100%',
                          width: `${barPct}%`,
                          background: color,
                          borderRadius: 6,
                          transition: 'width 0.6s ease',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="chart-card">
          <div className="chart-card-header">
            <div>
              <div className="chart-card-title">Recent Activity</div>
              <div className="chart-card-sub">
                {activeCustomerName
                  ? `Latest activity for ${activeCustomerName}`
                  : 'Latest video click events'}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {stats.recentActivities.length === 0 ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>
                {loading ? 'Loading activity…' : 'No recent video click activity found.'}
              </div>
            ) : (
              stats.recentActivities.map((act) => {
                const c = ACTIVITY_TYPE_COLORS[act.type] || ACTIVITY_TYPE_COLORS.outreach;
                return (
                  <div
                    key={act.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: c.bg,
                      border: `1px solid ${c.bg}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 8,
                      }}
                    >
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: '#111827', flex: 1 }}>
                        {act.title}
                      </div>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: c.text,
                          background: 'white',
                          borderRadius: 4,
                          padding: '1px 6px',
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          whiteSpace: 'nowrap',
                          border: `1px solid ${c.text}22`,
                        }}
                      >
                        {act.type}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: '#9ca3af' }}>{act.time}</div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}