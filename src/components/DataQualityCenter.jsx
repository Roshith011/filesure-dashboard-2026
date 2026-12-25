import { useMemo, useState } from 'react';
import { AlertOctagon, AlertTriangle, Info, ShieldAlert } from 'lucide-react';
import { formatMoney } from '../utils/formatters.js';

const SEVERITY_TABS = ['all', 'critical', 'high', 'medium', 'low'];

function severityBadgeClass(severity) {
  if (severity === 'critical') return 'badge-critical';
  if (severity === 'high') return 'badge-high';
  if (severity === 'medium') return 'badge-medium';
  return 'badge-low';
}

function severityIcon(severity) {
  if (severity === 'critical') return <AlertOctagon size={12} />;
  if (severity === 'high') return <ShieldAlert size={12} />;
  if (severity === 'medium') return <AlertTriangle size={12} />;
  return <Info size={12} />;
}

export default function DataQualityCenter({ processedData, displayUnit, onSelectFilingId }) {
  const { anomalies } = processedData;
  const [severityFilter, setSeverityFilter] = useState('all');

  const criticalSpotlights = useMemo(
    () =>
      anomalies.anomalies.filter(
        (a) =>
          a.code === 'POSSIBLE_UNIT_MISMATCH' || a.code === 'LOAN_REPAID_BEFORE_REGISTERED'
      ),
    [anomalies]
  );

  const filtered = useMemo(() => {
    if (severityFilter === 'all') return anomalies.anomalies;
    return anomalies.anomalies.filter((a) => a.severity === severityFilter);
  }, [anomalies, severityFilter]);

  return (
    <section id="quality" className="section" aria-labelledby="quality-heading">
      <div className="section-header">
        <div>
          <p className="section-eyebrow">Data Quality Center</p>
          <h2 id="quality-heading" className="section-title">
            Detected Anomalies &amp; Integrity Checks ({anomalies.totalAnomalies})
          </h2>
          <p className="section-subtitle">
            Suspicious records are never silently corrected. Every issue lists its filing IDs,
            source evidence, and recommended handling.
          </p>
        </div>
      </div>

      {/* Prominent Critical Issues Spotlight */}
      {criticalSpotlights.length > 0 && (
        <div className="critical-spotlight-grid" role="region" aria-label="Critical anomalies spotlight">
          {criticalSpotlights.map((item) => {
            const hyp = item.evidence?.hypotheticalIfCroresUnverified;
            return (
              <article key={`spot-${item.anomalyId}`} className="critical-spotlight-card">
                <div className="anomaly-head">
                  <span className="badge badge-critical">
                    <AlertOctagon size={12} /> CRITICAL · NOT AUTO-CORRECTED
                  </span>
                  <span className="mono" style={{ fontSize: 11, color: '#64748b' }}>
                    {item.anomalyId}
                  </span>
                </div>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: '#7f1d1d' }}>{item.title}</h3>
                <p className="anomaly-desc">{item.description}</p>

                {hyp && (
                  <div className="diag-callout">
                    <strong>Diagnostic only (unverified, not applied):</strong> If{' '}
                    <code>S1239</code> had actually been meant as <code>crores</code>, revenue
                    would be {formatMoney(hyp.revenueLakhs * 100_000, displayUnit)} (+
                    {hyp.impliedYoYFromPrevRevPct}% vs FY 2022-23) and profit would be{' '}
                    {formatMoney(hyp.profitLakhs * 100_000, displayUnit)}. The app intentionally
                    keeps the as-stated value.
                  </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  <span style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>
                    Filings:
                  </span>
                  {item.filingIds.map((id) => (
                    <button
                      key={`spot-${item.anomalyId}-${id}`}
                      type="button"
                      className="id-chip"
                      onClick={() => onSelectFilingId(id)}
                    >
                      {id}
                    </button>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Filter Tabs */}
      <div className="filter-tabs" role="tablist" aria-label="Filter anomalies by severity">
        {SEVERITY_TABS.map((sev) => {
          const count =
            sev === 'all' ? anomalies.totalAnomalies : anomalies.countsBySeverity[sev] ?? 0;
          return (
            <button
              key={sev}
              type="button"
              role="tab"
              aria-selected={severityFilter === sev}
              className={`filter-tab ${severityFilter === sev ? 'active' : ''}`}
              onClick={() => setSeverityFilter(sev)}
            >
              <span>{sev.charAt(0).toUpperCase() + sev.slice(1)}</span>
              <span className="filter-count tabular">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Full Anomaly Cards */}
      {filtered.length === 0 ? (
        <div className="card empty-state">
          <p>No anomalies found for the selected severity filter.</p>
        </div>
      ) : (
        <div className="anomaly-list">
          {filtered.map((item) => (
            <article key={item.anomalyId} className={`card anomaly-card sev-${item.severity}`}>
              <div className="anomaly-head">
                <span className={`badge ${severityBadgeClass(item.severity)}`}>
                  {severityIcon(item.severity)} {item.severity.toUpperCase()}
                </span>
                <span className="mono" style={{ fontSize: 11, color: '#64748b' }}>
                  {item.anomalyId} · {item.code}
                </span>
              </div>

              <h3 className="anomaly-title">{item.title}</h3>
              <p className="anomaly-desc">{item.description}</p>

              {item.filingIds.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  <span style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>
                    Filing IDs:
                  </span>
                  {item.filingIds.map((id) => (
                    <button
                      key={`${item.anomalyId}-${id}`}
                      type="button"
                      className="id-chip"
                      onClick={() => onSelectFilingId(id)}
                    >
                      {id}
                    </button>
                  ))}
                </div>
              )}

              <div className="anomaly-rec">
                <strong>Recommended handling:</strong> {item.recommendation}
              </div>

              <details className="evidence-details">
                <summary>View JSON evidence</summary>
                <pre className="evidence-pre">{JSON.stringify(item.evidence, null, 2)}</pre>
              </details>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
