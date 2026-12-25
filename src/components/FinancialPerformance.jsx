import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, CalendarX2, Info } from 'lucide-react';
import {
  formatDisplayDate,
  formatMoney,
  formatSignedPct,
  profitTrendText,
  toDisplayNumber,
  unitLabel,
  unitShortSuffix,
} from '../utils/formatters.js';

function ChartTooltip({ active, payload, label, displayUnit, metricKey }) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="custom-tooltip">
      <div className="tooltip-title">
        <span>FY {label}</span>
        {row.filingId && <span className="mono">{row.filingId}</span>}
      </div>

      {row.isMissing ? (
        <div className="tooltip-amber">
          Accounts filing missing — value is <strong>null</strong> (never treated as zero).
        </div>
      ) : (
        <>
          {(metricKey === 'revenue' || metricKey === 'all') && (
            <div className="tooltip-row">
              <span>Revenue</span>
              <strong className="tabular">{formatMoney(row.revenueInr, displayUnit)}</strong>
            </div>
          )}
          {(metricKey === 'profit' || metricKey === 'all') && (
            <div className="tooltip-row">
              <span>Profit</span>
              <strong
                className="tabular"
                style={{ color: row.profitInr < 0 ? '#b91c1c' : '#047857' }}
              >
                {formatMoney(row.profitInr, displayUnit)}
              </strong>
            </div>
          )}
          {(metricKey === 'margin' || metricKey === 'all') && (
            <div className="tooltip-row">
              <span>Net Margin</span>
              <strong className="tabular">
                {row.netProfitMarginPct !== null ? `${row.netProfitMarginPct}%` : 'N/A'}
              </strong>
            </div>
          )}
          <div className="tooltip-row">
            <span>Raw filed</span>
            <span className="mono">
              {metricKey === 'profit'
                ? `${row.originalProfit} ${row.originalUnit}`
                : `${row.originalRevenue} ${row.originalUnit}`}
            </span>
          </div>
          {row.hasRevisionHistory && (
            <div className="tooltip-amber">
              Revised filing active (supersedes {row.revisionSummary?.originalId}).
            </div>
          )}
          {row.hasUnitFlag && (
            <div className="tooltip-warn">
              Possible 100× unit mismatch — stated as &quot;{row.originalUnit}&quot; after prior
              &quot;crores&quot; filing. Not auto-corrected.
            </div>
          )}
        </>
      )}
    </div>
  );
}

function renderFlaggedDot(props, normalColor) {
  const { cx, cy, payload } = props;
  if (cx === undefined || cy === undefined || !payload || payload.isMissing) {
    return null;
  }
  if (payload.hasUnitFlag) {
    return (
      <circle
        key={`dot-${payload.financialYear}`}
        cx={cx}
        cy={cy}
        r={6}
        fill="#dc2626"
        stroke="#ffffff"
        strokeWidth={2}
      />
    );
  }
  return (
    <circle
      key={`dot-${payload.financialYear}`}
      cx={cx}
      cy={cy}
      r={4}
      fill={normalColor}
      stroke="#ffffff"
      strokeWidth={1.5}
    />
  );
}

export default function FinancialPerformance({ processedData, displayUnit, onSelectFilingId }) {
  const { metrics, anomalies } = processedData;
  const [selectedFy, setSelectedFy] = useState('ALL');

  const flaggedFys = useMemo(() => {
    const set = new Set();
    for (const a of anomalies.anomalies) {
      if (a.code === 'POSSIBLE_UNIT_MISMATCH' && a.financialYear) {
        set.add(a.financialYear);
      }
    }
    return set;
  }, [anomalies]);

  const chartData = useMemo(
    () =>
      metrics.byYear.map((m) => ({
        ...m,
        revenueDisplay: m.isMissing ? null : toDisplayNumber(m.revenueInr, displayUnit),
        profitDisplay: m.isMissing ? null : toDisplayNumber(m.profitInr, displayUnit),
        marginDisplay: m.isMissing ? null : m.netProfitMarginPct,
        hasUnitFlag: flaggedFys.has(m.financialYear),
      })),
    [metrics.byYear, displayUnit, flaggedFys]
  );

  const missingFys = chartData.filter((d) => d.isMissing).map((d) => d.financialYear);
  const selectedRow =
    selectedFy === 'ALL' ? null : chartData.find((d) => d.financialYear === selectedFy) ?? null;

  const yTickFormat = (val) => {
    if (displayUnit === 'rupees') {
      return `${(val / 100_000).toFixed(0)}L`;
    }
    return `${val}`;
  };

  const suffix = unitShortSuffix(displayUnit);

  return (
    <section id="financials" className="section" aria-labelledby="financials-heading">
      <div className="section-header">
        <div>
          <p className="section-eyebrow">Financial Performance</p>
          <h2 id="financials-heading" className="section-title">
            Revenue, Profit &amp; Margin Trends ({unitLabel(displayUnit)})
          </h2>
          <p className="section-subtitle">
            Normalized directly from filed units. Missing FYs remain blank gaps (lines never bridge
            across unfiled years).
          </p>
        </div>
      </div>

      {/* Financial Year Selector */}
      <div className="fy-selector-bar" role="group" aria-label="Financial year selector">
        <span className="fy-selector-label">Financial Year:</span>
        <button
          type="button"
          className={`fy-pill ${selectedFy === 'ALL' ? 'active' : ''}`}
          aria-pressed={selectedFy === 'ALL'}
          onClick={() => setSelectedFy('ALL')}
        >
          All FYs
        </button>
        {chartData.map((row) => (
          <button
            key={row.financialYear}
            type="button"
            className={`fy-pill ${selectedFy === row.financialYear ? 'active' : ''} ${
              row.isMissing ? 'missing' : ''
            } ${row.hasUnitFlag ? 'flagged' : ''}`}
            aria-pressed={selectedFy === row.financialYear}
            onClick={() => setSelectedFy(row.financialYear)}
            title={
              row.isMissing
                ? `FY ${row.financialYear}: Missing filing`
                : row.hasUnitFlag
                  ? `FY ${row.financialYear}: Flagged possible unit mismatch`
                  : `Inspect FY ${row.financialYear}`
            }
          >
            {row.financialYear}
            {row.isMissing && ' (missing)'}
          </button>
        ))}
      </div>

      {/* Selected FY Detail Panel */}
      {selectedRow && (
        <div
          className={`card fy-focus-panel ${
            selectedRow.isMissing
              ? 'missing-panel'
              : selectedRow.hasUnitFlag
                ? 'flagged-panel'
                : ''
          }`}
          role="region"
          aria-label={`Details for financial year ${selectedRow.financialYear}`}
        >
          <div className="fy-focus-top">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: '#0b1628' }}>
                FY {selectedRow.financialYear}
              </h3>
              {selectedRow.isMissing ? (
                <span className="badge badge-medium">
                  <CalendarX2 size={12} /> Missing / Not Filed
                </span>
              ) : (
                <button
                  type="button"
                  className="id-chip"
                  onClick={() => onSelectFilingId(selectedRow.filingId)}
                >
                  {selectedRow.filingId} · {formatDisplayDate(selectedRow.filedDate)}
                </button>
              )}
              {selectedRow.isPartialYear && (
                <span className="badge badge-neutral">
                  Partial year ({selectedRow.operatingDays} days)
                </span>
              )}
              {selectedRow.hasRevisionHistory && (
                <span className="badge badge-medium">
                  Revised (supersedes {selectedRow.revisionSummary?.originalId})
                </span>
              )}
              {selectedRow.hasUnitFlag && (
                <span className="badge badge-critical">
                  <AlertTriangle size={12} /> Possible unit mismatch
                </span>
              )}
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setSelectedFy('ALL')}
            >
              Clear selection
            </button>
          </div>

          {selectedRow.isMissing ? (
            <p style={{ fontSize: 13, color: '#92400e' }}>{selectedRow.note}</p>
          ) : (
            <div className="fy-focus-metrics">
              <div className="focus-stat">
                <div className="focus-stat-label">Revenue</div>
                <div className="focus-stat-val tabular">
                  {formatMoney(selectedRow.revenueInr, displayUnit)}
                </div>
                <div className="focus-stat-sub mono">
                  Raw: {selectedRow.originalRevenue} {selectedRow.originalUnit}
                </div>
              </div>
              <div className="focus-stat">
                <div className="focus-stat-label">Profit</div>
                <div
                  className="focus-stat-val tabular"
                  style={{ color: selectedRow.profitInr < 0 ? '#b91c1c' : '#047857' }}
                >
                  {formatMoney(selectedRow.profitInr, displayUnit)}
                </div>
                <div className="focus-stat-sub mono">
                  Raw: {selectedRow.originalProfit} {selectedRow.originalUnit}
                </div>
              </div>
              <div className="focus-stat">
                <div className="focus-stat-label">Net Profit Margin</div>
                <div className="focus-stat-val tabular">
                  {selectedRow.netProfitMarginPct !== null
                    ? `${selectedRow.netProfitMarginPct}%`
                    : 'N/A'}
                </div>
                <div className="focus-stat-sub">Profit ÷ Revenue</div>
              </div>
              <div className="focus-stat">
                <div className="focus-stat-label">YoY Revenue / Profit</div>
                <div className="focus-stat-val tabular" style={{ fontSize: 14.5 }}>
                  {selectedRow.yoyRevenueGrowthPct !== null
                    ? formatSignedPct(selectedRow.yoyRevenueGrowthPct)
                    : selectedRow.multiYearBridge
                      ? `${selectedRow.multiYearBridge.revenueCagrPct}% CAGR`
                      : 'N/A'}
                </div>
                <div className="focus-stat-sub">
                  {selectedRow.multiYearBridge
                    ? `${selectedRow.multiYearBridge.spanYears}-yr bridge (${selectedRow.multiYearBridge.fromFinancialYear} → ${selectedRow.financialYear})`
                    : selectedRow.yoyProfitGrowthPct !== null
                      ? `Profit: ${formatSignedPct(selectedRow.yoyProfitGrowthPct)}`
                      : profitTrendText(selectedRow.profitTrendLabel)}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Charts */}
      <div className="charts-grid">
        {/* Revenue Trend */}
        <article className="card chart-card full-span" aria-labelledby="rev-chart-title">
          <div className="chart-card-head">
            <div>
              <h3 id="rev-chart-title" className="chart-title">
                Revenue Trend ({unitLabel(displayUnit)})
              </h3>
              <p className="chart-subtitle">
                As-stated normalized figures. Line intentionally breaks across missing FY 2020-21.
                FY 2023-24 (S1239) is highlighted red as a suspected unit mismatch.
              </p>
            </div>
          </div>

          <div className="chart-container" role="img" aria-label="Revenue trend line chart across financial years">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 14, right: 32, left: 6, bottom: 6 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                {missingFys.map((fy) => (
                  <ReferenceArea
                    key={`gap-rev-${fy}`}
                    x1={fy}
                    x2={fy}
                    ifOverflow="extendDomain"
                    fill="#fef3c7"
                    fillOpacity={0.7}
                    stroke="#d97706"
                    strokeDasharray="4 4"
                    label={{
                      value: 'Not filed',
                      position: 'insideTop',
                      fill: '#b45309',
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                  />
                ))}
                <XAxis
                  dataKey="financialYear"
                  padding={{ left: 10, right: 12 }}
                  tick={{ fill: '#475569', fontSize: 12 }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={yTickFormat}
                  tick={{ fill: '#475569', fontSize: 11.5 }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip content={<ChartTooltip displayUnit={displayUnit} metricKey="revenue" />} />
                <Line
                  type="monotone"
                  dataKey="revenueDisplay"
                  name={`Revenue (${suffix})`}
                  stroke="#1a3358"
                  strokeWidth={2.5}
                  connectNulls={false}
                  dot={(props) => renderFlaggedDot(props, '#1a3358')}
                  activeDot={{ r: 6 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="chart-legend-note">
            <span className="legend-item">
              <span className="legend-dot" style={{ background: '#1a3358' }} /> Filed revenue
            </span>
            <span className="legend-item">
              <span className="legend-dot" style={{ background: '#dc2626' }} /> Flagged unit
              mismatch (S1239)
            </span>
            <span className="legend-item">
              <span className="legend-gap" /> Missing FY 2020-21 (line disconnected)
            </span>
            <span className="legend-item" style={{ marginLeft: 'auto' }}>
              <Info size={13} aria-hidden="true" /> Values shown strictly as filed
            </span>
          </div>
        </article>

        {/* Profit Trend */}
        <article className="card chart-card" aria-labelledby="profit-chart-title">
          <div className="chart-card-head">
            <div>
              <h3 id="profit-chart-title" className="chart-title">
                Profit / Loss Trend ({unitLabel(displayUnit)})
              </h3>
              <p className="chart-subtitle">
                Green indicates profit; red indicates loss or flagged record (S1239).
              </p>
            </div>
          </div>

          <div className="chart-container compact" role="img" aria-label="Profit and loss bar chart across financial years">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 14, right: 24, left: 4, bottom: 6 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <ReferenceLine y={0} stroke="#64748b" strokeWidth={1.2} />
                <XAxis
                  dataKey="financialYear"
                  padding={{ left: 8, right: 12 }}
                  tick={{ fill: '#475569', fontSize: 11 }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={yTickFormat}
                  tick={{ fill: '#475569', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <Tooltip content={<ChartTooltip displayUnit={displayUnit} metricKey="profit" />} />
                <Bar dataKey="profitDisplay" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                  {chartData.map((entry) => {
                    let fill = '#059669';
                    if (entry.isMissing) fill = 'transparent';
                    else if (entry.profitInr < 0) fill = '#dc2626';
                    else if (entry.hasUnitFlag) fill = '#d97706';
                    return <Cell key={`cell-${entry.financialYear}`} fill={fill} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="chart-legend-note">
            <span className="legend-item">
              <span className="legend-dot" style={{ background: '#059669' }} /> Profit
            </span>
            <span className="legend-item">
              <span className="legend-dot" style={{ background: '#dc2626' }} /> Net loss
            </span>
            <span className="legend-item">
              <span className="legend-dot" style={{ background: '#d97706' }} /> Flagged unit (S1239)
            </span>
          </div>
        </article>

        {/* Profit Margin Trend */}
        <article className="card chart-card" aria-labelledby="margin-chart-title">
          <div className="chart-card-head">
            <div>
              <h3 id="margin-chart-title" className="chart-title">
                Net Profit Margin (%)
              </h3>
              <p className="chart-subtitle">
                Notice FY 2023-24 margin (8.64%) closely matches 2022-23 (8.46%) &amp; 2024-25
                (9.10%) despite the 100× scale drop.
              </p>
            </div>
          </div>

          <div className="chart-container compact" role="img" aria-label="Net profit margin percentage line chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 14, right: 28, left: 4, bottom: 6 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <ReferenceLine y={0} stroke="#64748b" strokeDasharray="3 3" />
                <XAxis
                  dataKey="financialYear"
                  padding={{ left: 8, right: 12 }}
                  tick={{ fill: '#475569', fontSize: 11 }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fill: '#475569', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                />
                <Tooltip content={<ChartTooltip displayUnit={displayUnit} metricKey="margin" />} />
                <Line
                  type="monotone"
                  dataKey="marginDisplay"
                  name="Net Margin (%)"
                  stroke="#059669"
                  strokeWidth={2.3}
                  connectNulls={false}
                  dot={(props) => renderFlaggedDot(props, '#059669')}
                  activeDot={{ r: 5 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="chart-legend-note">
            <span className="legend-item">
              <span className="legend-dot" style={{ background: '#059669' }} /> Margin (%)
            </span>
            <span className="legend-item">
              <span className="legend-dot" style={{ background: '#dc2626' }} /> Suspect unit (S1239)
            </span>
            <span className="legend-item">FY 2020-21 gap left disconnected</span>
          </div>
        </article>
      </div>
    </section>
  );
}
