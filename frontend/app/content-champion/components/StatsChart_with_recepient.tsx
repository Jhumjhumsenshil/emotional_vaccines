'use client';

import React, { useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  AreaChart, Area,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  PieChart, Pie, Cell,
  ComposedChart, Line,
} from 'recharts';

/* ── Palette ─────────────────────────────────────────── */
const C = {
  teal:    '#0d6e63',
  tealLt:  '#17bfaf',
  orange:  '#f97316',
  violet:  '#7c3aed',
  sky:     '#0ea5e9',
  rose:    '#f43f5e',
};

const DONUT_PALETTE = [C.teal, C.orange, C.violet, C.sky, C.tealLt, C.rose];

export interface VideoItem {
  id: string;
  title: string;
  views: number;
  engagement?: number;
  shares?: number;
  recipientCount?: number;
  category?: string;
  contentType?: string;
  [key: string]: any;
}

export interface TimeseriesItem {
  date: string;
  views: number;
  engagement: number;
  shares: number;
  engagementRate?: number;
  [key: string]: any;
}

export interface CategoryRadarItem {
  subject: string;
  Reach: number;
  Engagement: number;
  Shares: number;
}

export interface DonutSliceItem {
  name: string;
  value: number;
  color?: string;
}

export interface FunnelStageItem {
  stage: string;
  count: number;
  fill?: string;
}

export interface StatsChartProps {
  videos?: VideoItem[];
  timeseries?: TimeseriesItem[];
  categoryRadar?: CategoryRadarItem[];
  contentDistribution?: DonutSliceItem[];
  funnel?: FunnelStageItem[];
  startDate?: string;
  endDate?: string;
}

interface TooltipPayloadItem {
  dataKey: string;
  name: string;
  value: number | string;
  color?: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
}

/* ── Shared custom tooltip ───────────────────────────── */
const CustomTooltip = ({ active, payload, label }: CustomTooltipProps) => {
  if (!active || !payload || !payload.length) return null;
  return (
    <div style={{
      background: 'white',
      border: '1px solid #e5e7eb',
      borderRadius: 10,
      padding: '10px 14px',
      boxShadow: '0 8px 24px rgba(0,0,0,0.10)',
      fontSize: 12,
      minWidth: 140,
    }}>
      <div style={{ fontWeight: 700, color: '#111827', marginBottom: 6, borderBottom: '1px solid #f3f4f6', paddingBottom: 4 }}>{label}</div>
      {payload.map(p => (
        <div key={p.dataKey} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontWeight: 600, marginTop: 3 }}>
          <span style={{ color: '#6b7280', fontWeight: 500 }}>{p.name}</span>
          <span style={{ color: p.color }}>{typeof p.value === 'number' && p.value > 999 ? p.value.toLocaleString() : p.value}</span>
        </div>
      ))}
    </div>
  );
};

interface ChartHeaderProps {
  title: string;
  sub: string;
}

/* ── Section header ──────────────────────────────────── */
const ChartHeader = ({ title, sub }: ChartHeaderProps) => (
  <div className="chart-card-header">
    <div>
      <div className="chart-card-title">{title}</div>
      <div className="chart-card-sub">{sub}</div>
    </div>
  </div>
);

interface LegendPillProps {
  color: string;
  label: string;
}

/* ── Legend pill ─────────────────────────────────────── */
const LegendPill = ({ color, label }: LegendPillProps) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginRight: 14, fontSize: 11.5, color: '#374151' }}>
    <span style={{ width: 10, height: 10, borderRadius: 2, background: color, display: 'inline-block' }} />
    {label}
  </span>
);

interface PieLabelProps {
  cx?: number;
  cy?: number;
  midAngle?: number;
  innerRadius?: number;
  outerRadius?: number;
  percent?: number;
}

/* ── Pie inner label ─────────────────────────────────── */
const renderPieLabel = ({ cx = 0, cy = 0, midAngle = 0, innerRadius = 0, outerRadius = 0, percent = 0 }: PieLabelProps) => {
  if (percent < 0.06) return null;
  const RADIAN = Math.PI / 180;
  const r = innerRadius + (outerRadius - innerRadius) * 0.55;
  const x = cx + r * Math.cos(-midAngle * RADIAN);
  const y = cy + r * Math.sin(-midAngle * RADIAN);
  return (
    <text x={x} y={y} fill="white" textAnchor="middle" dominantBaseline="central" style={{ fontSize: 11, fontWeight: 700 }}>
      {`${(percent * 100).toFixed(0)}%`}
    </text>
  );
};

/* ══════════════════════════════════════════════════════ */
export default function StatsChart({
  videos = [],
  timeseries = [],
  categoryRadar,
  contentDistribution,
  funnel,
}: StatsChartProps) {

  /* 1. Stacked bar: views + recipients/engagement per video */
  const barData = useMemo(() => {
    return [...videos]
      .sort((a, b) => (b.views || 0) - (a.views || 0))
      .slice(0, 8)
      .map(v => ({
        name: v.title.length > 22 ? v.title.slice(0, 22) + '…' : v.title,
        Views: Number(v.views || 0),
        Recipients: Number(v.recipientCount ?? v.engagement ?? 0),
      }));
  }, [videos]);

  /* 2. Composed: bars (views) + line (engagement rate %) */
  const composedData = useMemo(() => {
    return (timeseries || []).map(d => {
      const views = Number(d.views || 0);
      const engagement = Number(d.engagement || 0);
      const shares = Number(d.shares || 0);
      const computedRate =
        typeof d.engagementRate === 'number'
          ? d.engagementRate
          : views > 0
            ? +Math.min(100, ((engagement + shares) / views) * 100).toFixed(1)
            : 0;

      return {
        ...d,
        views,
        engagement,
        shares,
        engRate: computedRate,
      };
    });
  }, [timeseries]);

  /* 3. Radar: category metrics derived from videos (normalised 0-100) */
  const radarData = useMemo<CategoryRadarItem[]>(() => {
    if (categoryRadar && categoryRadar.length > 0) {
      return categoryRadar;
    }

    if (!videos.length) {
      return [
        { subject: 'Families Thrive', Reach: 0, Engagement: 0, Shares: 0 },
        { subject: 'Self Care', Reach: 0, Engagement: 0, Shares: 0 },
        { subject: 'Community Support', Reach: 0, Engagement: 0, Shares: 0 },
        { subject: 'Crisis Resources', Reach: 0, Engagement: 0, Shares: 0 },
      ];
    }

    const grouped = new Map<string, { reach: number; engagement: number; shares: number }>();
    for (const v of videos) {
      const cat = (v.category || 'General').trim() || 'General';
      const current = grouped.get(cat) || { reach: 0, engagement: 0, shares: 0 };
      current.reach += Number(v.views || 0);
      current.engagement += Number(v.engagement ?? v.recipientCount ?? 0);
      current.shares += Number(v.shares ?? 1);
      grouped.set(cat, current);
    }

    const entries = Array.from(grouped.entries());
    const maxReach = Math.max(...entries.map(([, d]) => d.reach), 1);
    const maxEng = Math.max(...entries.map(([, d]) => d.engagement), 1);
    const maxShares = Math.max(...entries.map(([, d]) => d.shares), 1);

    return entries.map(([subject, d]) => ({
      subject,
      Reach: +((d.reach / maxReach) * 100).toFixed(1),
      Engagement: +((d.engagement / maxEng) * 100).toFixed(1),
      Shares: +((d.shares / maxShares) * 100).toFixed(1),
    }));
  }, [categoryRadar, videos]);

  /* 4. Donut: content-type / category distribution (%) */
  const donutData = useMemo<DonutSliceItem[]>(() => {
    if (contentDistribution && contentDistribution.length > 0) {
      return contentDistribution.map((item, idx) => ({
        ...item,
        color: item.color || DONUT_PALETTE[idx % DONUT_PALETTE.length],
      }));
    }

    if (!videos.length) {
      return [{ name: 'No Data', value: 100, color: '#e5e7eb' }];
    }

    const bucketMap = new Map<string, number>();
    for (const v of videos) {
      const key = (v.contentType || v.category || 'General').trim() || 'General';
      bucketMap.set(key, (bucketMap.get(key) || 0) + Number(v.views || 1));
    }

    const total = Array.from(bucketMap.values()).reduce((acc, n) => acc + n, 0) || 1;
    return Array.from(bucketMap.entries()).map(([name, val], idx) => ({
      name,
      value: +((val / total) * 100).toFixed(1),
      color: DONUT_PALETTE[idx % DONUT_PALETTE.length],
    }));
  }, [contentDistribution, videos]);

  /* 5. Conversion funnel derived from live timeseries/videos */
  const funnelData = useMemo<FunnelStageItem[]>(() => {
    if (funnel && funnel.length > 0) {
      return funnel.map((stage, idx) => ({
        ...stage,
        fill: stage.fill || DONUT_PALETTE[idx % DONUT_PALETTE.length],
      }));
    }

    const totalViews = composedData.reduce((sum, d) => sum + d.views, 0);
    const totalEngagement = composedData.reduce((sum, d) => sum + d.engagement, 0);
    const totalShares = composedData.reduce((sum, d) => sum + d.shares, 0);
    const distributed = Math.max(totalViews, totalEngagement, 1);
    const opened = Math.min(distributed, Math.round(distributed * 0.75));
    const engaged = Math.min(opened, Math.max(totalEngagement, Math.round(opened * 0.5)));
    const shared = Math.min(engaged, Math.max(totalShares, Math.round(engaged * 0.4)));
    const converted = Math.min(shared, Math.round(shared * 0.5));

    return [
      { stage: 'Distributed', count: totalViews > 0 ? distributed : 0, fill: C.teal },
      { stage: 'Opened',      count: totalViews > 0 ? opened : 0,      fill: C.tealLt },
      { stage: 'Engaged',     count: totalViews > 0 ? engaged : 0,     fill: C.sky },
      { stage: 'Shared',      count: totalViews > 0 ? shared : 0,      fill: C.violet },
      { stage: 'Converted',   count: totalViews > 0 ? converted : 0,   fill: C.orange },
    ];
  }, [funnel, composedData]);

  const funnelBase = funnelData[0]?.count || 0;
  const funnelLast = funnelData[funnelData.length - 1]?.count || 0;
  const overallConversion = funnelBase > 0 ? ((funnelLast / funnelBase) * 100).toFixed(1) : '0.0';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

      {/* ── Row 1: Stacked Bar + Area ── */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>

        {/* Stacked Bar */}
        <div className="chart-card">
          <ChartHeader
            title="Views vs Recipients per Video"
            sub="Top 8 videos — stacked views and recipient/engagement count"
          />
          <div style={{ marginBottom: 8 }}>
            <LegendPill color={C.teal}   label="Views" />
            <LegendPill color={C.orange} label="Recipients" />
          </div>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={barData} margin={{ top: 4, right: 8, left: 0, bottom: 64 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 10.5, fill: '#6b7280' }}
                angle={-38}
                textAnchor="end"
                interval={0}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#9ca3af' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v: number) => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)}
                label={{ value: 'Count', angle: -90, position: 'insideLeft', offset: 10, style: { fontSize: 10, fill: '#9ca3af' } }}
              />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: '#f0fbfa' }} />
              <Bar dataKey="Views"      stackId="a" fill={C.teal}   radius={[0, 0, 0, 0]} name="Views" />
              <Bar dataKey="Recipients" stackId="a" fill={C.orange} radius={[4, 4, 0, 0]} name="Recipients" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Area Chart */}
        <div className="chart-card">
          <ChartHeader
            title="Engagement Trend Over Time"
            sub="Views, engagement, and shares across selected date range"
          />
          <div style={{ marginBottom: 8 }}>
            <LegendPill color={C.teal}   label="Views" />
            <LegendPill color={C.tealLt} label="Engagement" />
            <LegendPill color={C.orange} label="Shares" />
          </div>
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={composedData} margin={{ top: 4, right: 8, left: 0, bottom: 5 }}>
              <defs>
                <linearGradient id="gViews"  x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={C.teal}   stopOpacity={0.22} />
                  <stop offset="95%" stopColor={C.teal}   stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gEngage" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={C.tealLt} stopOpacity={0.20} />
                  <stop offset="95%" stopColor={C.tealLt} stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gShares" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={C.orange} stopOpacity={0.18} />
                  <stop offset="95%" stopColor={C.orange} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#9ca3af' }} tickLine={false} axisLine={false} />
              <YAxis
                tick={{ fontSize: 11, fill: '#9ca3af' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v: number) => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)}
                label={{ value: 'Count', angle: -90, position: 'insideLeft', offset: 10, style: { fontSize: 10, fill: '#9ca3af' } }}
              />
              <Tooltip content={<CustomTooltip />} />
              <Area type="monotone" dataKey="views"      stroke={C.teal}   strokeWidth={2} fill="url(#gViews)"  dot={{ r: 3, fill: C.teal }}   name="Views" />
              <Area type="monotone" dataKey="engagement" stroke={C.tealLt} strokeWidth={2} fill="url(#gEngage)" dot={{ r: 3, fill: C.tealLt }} name="Engagement" />
              <Area type="monotone" dataKey="shares"     stroke={C.orange} strokeWidth={2} fill="url(#gShares)" dot={{ r: 3, fill: C.orange }} name="Shares" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ── Row 2: Composed + Radar ── */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: 16 }}>

        {/* Composed: Views bar + Engagement Rate line */}
        <div className="chart-card">
          <ChartHeader
            title="Views & Engagement Rate"
            sub="Bars = absolute views · Line = engagement rate (%) — dual Y-axis"
          />
          <div style={{ marginBottom: 8 }}>
            <LegendPill color={C.teal} label="Views (left axis)" />
            <LegendPill color={C.rose} label="Eng. Rate % (right axis)" />
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <ComposedChart data={composedData} margin={{ top: 4, right: 36, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#9ca3af' }} tickLine={false} axisLine={false} />
              <YAxis
                yAxisId="left"
                tick={{ fontSize: 11, fill: '#9ca3af' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v: number) => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)}
                label={{ value: 'Views', angle: -90, position: 'insideLeft', offset: 10, style: { fontSize: 10, fill: '#9ca3af' } }}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                domain={[0, 100]}
                tick={{ fontSize: 11, fill: '#9ca3af' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v: number) => `${v}%`}
                label={{ value: 'Eng. %', angle: 90, position: 'insideRight', offset: 12, style: { fontSize: 10, fill: '#9ca3af' } }}
              />
              <Tooltip content={<CustomTooltip />} />
              <Bar  yAxisId="left"  dataKey="views"   fill={C.teal} radius={[4, 4, 0, 0]} name="Views"     opacity={0.85} />
              <Line yAxisId="right" dataKey="engRate" stroke={C.rose} strokeWidth={2.5} dot={{ r: 4, fill: C.rose }} name="Eng. Rate %" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Radar: Category multi-metric */}
        <div className="chart-card">
          <ChartHeader
            title="Category Radar"
            sub="Normalised reach, engagement & shares per category (0–100)"
          />
          <div style={{ marginBottom: 4 }}>
            <LegendPill color={C.teal}   label="Reach" />
            <LegendPill color={C.orange} label="Engagement" />
            <LegendPill color={C.violet} label="Shares" />
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <RadarChart data={radarData} margin={{ top: 10, right: 24, left: 24, bottom: 10 }}>
              <PolarGrid stroke="#e5e7eb" />
              <PolarAngleAxis dataKey="subject" tick={{ fontSize: 11, fill: '#374151' }} />
              <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10, fill: '#9ca3af' }} tickCount={4} />
              <Radar name="Reach"      dataKey="Reach"      stroke={C.teal}   fill={C.teal}   fillOpacity={0.18} strokeWidth={2} />
              <Radar name="Engagement" dataKey="Engagement" stroke={C.orange} fill={C.orange} fillOpacity={0.15} strokeWidth={2} />
              <Radar name="Shares"     dataKey="Shares"     stroke={C.violet} fill={C.violet} fillOpacity={0.12} strokeWidth={2} />
              <Tooltip content={<CustomTooltip />} />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ── Row 3: Donut + Funnel ── */}
      <div style={{ display: 'grid', gridTemplateColumns: '0.8fr 1.2fr', gap: 16 }}>

        {/* Donut: Content-type distribution */}
        <div className="chart-card">
          <ChartHeader
            title="Content Type Distribution"
            sub="Share of distributed content by type"
          />
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie
                data={donutData}
                cx="50%"
                cy="50%"
                innerRadius={56}
                outerRadius={92}
                paddingAngle={3}
                dataKey="value"
                labelLine={false}
                label={renderPieLabel}
              >
                {donutData.map((d, i) => <Cell key={d.name || i} fill={d.color || DONUT_PALETTE[i % DONUT_PALETTE.length]} />)}
              </Pie>
              <Tooltip
                formatter={(val: any, name: any) => [`${val}%`, name]}
                contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e5e7eb' }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 0', marginTop: 4, justifyContent: 'center' }}>
            {donutData.map((d, i) => (
              <LegendPill
                key={d.name || i}
                color={d.color || DONUT_PALETTE[i % DONUT_PALETTE.length]}
                label={`${d.name} (${d.value}%)`}
              />
            ))}
          </div>
        </div>

        {/* Conversion Funnel */}
        <div className="chart-card">
          <ChartHeader
            title="Outreach Conversion Funnel"
            sub="How distributed content converts through each engagement stage"
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 }}>
            {funnelData.map(d => {
              const pct = funnelBase > 0 ? ((d.count / funnelBase) * 100).toFixed(1) : '0.0';
              return (
                <div key={d.stage}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>{d.stage}</span>
                    <span style={{ fontSize: 12, color: '#6b7280' }}>
                      {d.count.toLocaleString()}
                      <span style={{ color: '#9ca3af', fontSize: 11 }}> ({pct}%)</span>
                    </span>
                  </div>
                  <div style={{ height: 26, background: '#f3f4f6', borderRadius: 6, overflow: 'hidden' }}>
                    <div style={{
                      height: '100%',
                      width: `${pct}%`,
                      background: d.fill || C.teal,
                      borderRadius: 6,
                      transition: 'width 0.6s ease',
                    }} />
                  </div>
                </div>
              );
            })}
            <div style={{ marginTop: 8, fontSize: 11.5, color: '#9ca3af', textAlign: 'right' }}>
              Overall conversion: <strong style={{ color: C.orange }}>{overallConversion}%</strong> of distributed content
            </div>
          </div>
        </div>
      </div>

    </div>
  );
}