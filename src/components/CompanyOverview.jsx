import {
  AlertOctagon,
  ArrowRight,
  Calendar,
  Clock,
  FileStack,
  FlaskConical,
  IndianRupee,
  TrendingUp,
} from 'lucide-react';
import { formatDisplayDate, formatMoney, unitLabel } from '../utils/formatters.js';

export default function CompanyOverview({
  metadata,
  processedData,
  displayUnit,
  onSelectFilingId,
}) {
  const { metrics, anomalies, timeline } = processedData;
  const { summaryAsStated } = metrics;

  const incorporationRecord = timeline.find((t) => t.form === 'Incorporation');
  const latestFiling = timeline.length > 0 ? timeline[timeline.length - 1] : null;
  const criticalAnomalies = anomalies.anomalies.filter((a) => a.severity === 'critical');

  return (
    <section id="overview" className="section" aria-labelledby="overview-heading">
      <div className="card overview-hero">
        <div className="overview-top">
          <div className="company-heading-group">
            <div className="company-title-row">
              <h1 id="overview-heading" className="company-name">
                {metadata.company}
              </h1>
              <span className="badge badge-sample" title={metadata.datasetNote ?? ''}>
                <FlaskConical size={12} /> Fictional / Sample Data
              </span>
            </div>
            <div className="company-meta-row">
              <span className="meta-item">
                <Calendar size={14} aria-hidden="true" />
                Incorporated:{' '}
                <strong>
                  {incorporationRecord ? formatDisplayDate(incorporationRecord.filedDate) : 'N/A'}
                </strong>
                {incorporationRecord && (
                  <button
                    type="button"
                    className="id-chip"
                    onClick={() => onSelectFilingId(incorporationRecord.id)}
                  >
                    {incorporationRecord.id}
                  </button>
                )}
              </span>
              <span className="meta-item">
                <Clock size={14} aria-hidden="true" />
                Latest Filing:{' '}
                <strong>
                  {latestFiling ? formatDisplayDate(latestFiling.filedDate) : 'N/A'}
                </strong>
                {latestFiling && (
                  <button
                    type="button"
                    className="id-chip"
                    onClick={() => onSelectFilingId(latestFiling.id)}
                  >
                    {latestFiling.id}
                  </button>
                )}
              </span>
              <span className="meta-item">
                Display Unit: <strong>{unitLabel(displayUnit)}</strong>
              </span>
            </div>
          </div>
        </div>

        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">
              <span>Total Revenue (As Stated)</span>
              <IndianRupee size={15} color="#1a3358" aria-hidden="true" />
            </div>
            <div className="kpi-value tabular">
              {formatMoney(summaryAsStated.totalRevenueInr, displayUnit)}
            </div>
            <div className="kpi-foot">
              Across {summaryAsStated.filedYearCount} active filed FYs · FY 2020-21 missing ·
              includes flagged S1239
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <span>Total Reported Profit</span>
              <TrendingUp size={15} color="#047857" aria-hidden="true" />
            </div>
            <div
              className={`kpi-value tabular ${
                summaryAsStated.totalProfitInr >= 0 ? 'positive' : 'critical'
              }`}
            >
              {formatMoney(summaryAsStated.totalProfitInr, displayUnit)}
            </div>
            <div className="kpi-foot">
              Excludes duplicate S1081 &amp; superseded S1166 · uses revised S1171 · includes
              unverified as-reported S1239
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <span>Number of Filings</span>
              <FileStack size={15} color="#1a3358" aria-hidden="true" />
            </div>
            <div className="kpi-value tabular">{metadata.processedRecordCount}</div>
            <div className="kpi-foot">
              {metadata.uniqueRecordCount} unique · {metadata.duplicateRecordCount} duplicate ·{' '}
              {metadata.supersededAccountsCount} superseded original
            </div>
          </div>

          <div className="kpi-card kpi-alert">
            <div className="kpi-label" style={{ color: '#991b1b' }}>
              <span>Detected Issues</span>
              <AlertOctagon size={15} color="#b91c1c" aria-hidden="true" />
            </div>
            <div className="kpi-value critical tabular">{anomalies.totalAnomalies}</div>
            <div className="kpi-foot" style={{ color: '#991b1b' }}>
              {anomalies.countsBySeverity.critical} critical · {anomalies.countsBySeverity.high}{' '}
              high · {anomalies.countsBySeverity.medium} medium · {anomalies.countsBySeverity.low}{' '}
              low
            </div>
          </div>
        </div>

        {criticalAnomalies.length > 0 && (
          <div className="critical-strip" role="region" aria-label="Critical data warnings">
            <div className="critical-strip-left">
              <AlertOctagon size={18} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              <div>
                <strong>{criticalAnomalies.length} Critical Data Integrity Warnings:</strong>{' '}
                {criticalAnomalies.map((a) => a.title).join(' · ')}. Values are displayed as filed
                and have not been silently altered.
              </div>
            </div>
            <a href="#quality" className="btn btn-secondary btn-sm">
              Review issues <ArrowRight size={13} />
            </a>
          </div>
        )}
      </div>
    </section>
  );
}
