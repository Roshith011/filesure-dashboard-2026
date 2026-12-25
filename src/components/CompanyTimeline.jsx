import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Building2,
  Coins,
  FileCheck2,
  FileSpreadsheet,
  Landmark,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import { formatDisplayDate, formatMoney } from '../utils/formatters.js';

function eventIcon(form) {
  switch (form) {
    case 'Incorporation':
      return <Building2 size={13} />;
    case 'Share allotment':
      return <Coins size={13} />;
    case 'Loan registered':
    case 'Loan repaid':
      return <Landmark size={13} />;
    case 'Director left':
      return <UserMinus size={13} />;
    case 'Director joined':
      return <UserPlus size={13} />;
    case 'Accounts':
      return <FileSpreadsheet size={13} />;
    case 'Annual return':
      return <FileCheck2 size={13} />;
    default:
      return <FileCheck2 size={13} />;
  }
}

function summarizeEventDetails(entry, displayUnit) {
  const { details } = entry;
  switch (entry.form) {
    case 'Incorporation':
      return `Directors: ${(details.directors ?? []).join(', ')} · Initial capital: ${formatMoney(
        details.amountLakhs * 100_000,
        displayUnit
      )}`;
    case 'Share allotment':
      return `Issued ${details.shares?.toLocaleString('en-IN')} shares · Raised ${formatMoney(
        details.amountLakhs * 100_000,
        displayUnit
      )}`;
    case 'Loan registered':
      return `Lender: ${details.lender} · Amount: ${formatMoney(
        details.amountLakhs * 100_000,
        displayUnit
      )}`;
    case 'Loan repaid':
      return `Lender: ${details.lender} · Amount: ${formatMoney(
        details.amountLakhs * 100_000,
        displayUnit
      )}`;
    case 'Director left':
      return `Director departed: ${details.directorName}`;
    case 'Director joined':
      return `Director appointed: ${details.directorName}`;
    case 'Accounts':
      return `FY ${entry.financialYear} · Rev: ${formatMoney(
        details.revenueLakhs * 100_000,
        displayUnit
      )} · Profit: ${formatMoney(details.profitLakhs * 100_000, displayUnit)} (raw unit: ${
        details.originalUnit
      })${details.note ? ` · ${details.note}` : ''}`;
    case 'Annual return':
      return `FY ${entry.financialYear} · Shareholders reported: ${details.shareholders}`;
    default:
      return entry.financialYear ? `FY ${entry.financialYear}` : 'Corporate filing';
  }
}

export default function CompanyTimeline({ processedData, displayUnit, onSelectFilingId }) {
  const [filterMode, setFilterMode] = useState('all');

  const items = useMemo(() => {
    const base = processedData.timeline;
    if (filterMode === 'events') {
      return base.filter((t) => t.form !== 'Accounts' && t.form !== 'Annual return');
    }
    if (filterMode === 'flagged') {
      return base.filter((t) => t.hasContradictoryDate || t.isOutOfSourceOrder);
    }
    return base;
  }, [processedData.timeline, filterMode]);

  return (
    <section id="timeline" className="section" aria-labelledby="timeline-heading">
      <div className="section-header">
        <div>
          <p className="section-eyebrow">Company Timeline</p>
          <h2 id="timeline-heading" className="section-title">
            Chronological Filing History ({items.length})
          </h2>
          <p className="section-subtitle">
            Sorted strictly by normalized ISO filing date (original dates preserved). Contradictory
            dates and out-of-order source entries are flagged.
          </p>
        </div>

        <div className="segmented-control" role="group" aria-label="Filter timeline items">
          {[
            { id: 'all', label: 'All (18)' },
            { id: 'events', label: 'Events' },
            { id: 'flagged', label: 'Flagged' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`segment-btn ${filterMode === opt.id ? 'active' : ''}`}
              aria-pressed={filterMode === opt.id}
              onClick={() => setFilterMode(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="card timeline-card">
        {items.length === 0 ? (
          <div className="empty-state">
            <p>No timeline items match the selected filter.</p>
          </div>
        ) : (
          <ol className="timeline-list">
            {items.map((entry) => {
              const isSuperseded = entry.status === 'superseded';
              const isAccounts = entry.form === 'Accounts';
              const nodeClass = entry.hasContradictoryDate
                ? 'contradictory'
                : isSuperseded
                  ? 'superseded'
                  : isAccounts
                    ? 'accounts'
                    : '';

              return (
                <li key={`${entry.id}-${entry.sourceIndex}`} className="timeline-item">
                  <div className="timeline-date-col tabular">
                    <div className="timeline-date-iso">{formatDisplayDate(entry.filedDate)}</div>
                    <div className="timeline-date-orig">{entry.originalDate}</div>
                  </div>

                  <div className="timeline-node-col" aria-hidden="true">
                    <span className={`timeline-node ${nodeClass}`}>{eventIcon(entry.form)}</span>
                  </div>

                  <div
                    className={`timeline-body ${
                      entry.hasContradictoryDate
                        ? 'contradictory'
                        : isSuperseded
                          ? 'superseded'
                          : ''
                    }`}
                  >
                    <div className="timeline-body-head">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className="timeline-form-title">{entry.form}</span>
                        <button
                          type="button"
                          className="id-chip"
                          onClick={() => onSelectFilingId(entry.id)}
                        >
                          {entry.id}
                        </button>
                        {isSuperseded && (
                          <span className="badge badge-medium">Superseded original</span>
                        )}
                        {entry.details.note === 'Revised' && (
                          <span className="badge badge-positive">Revised</span>
                        )}
                        {entry.hasContradictoryDate && (
                          <span className="badge badge-critical">
                            <AlertOctagon size={11} /> Contradictory date
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: 11, color: '#64748b' }}>
                        Source idx {entry.sourceIndex}
                      </span>
                    </div>

                    <p className="timeline-detail-text">
                      {summarizeEventDetails(entry, displayUnit)}
                    </p>

                    {entry.dateFlags.length > 0 && (
                      <div className="timeline-flags">
                        {entry.dateFlags.map((flag, i) => {
                          const isCritical = flag.severity === 'critical';
                          return (
                            <span
                              key={`${entry.id}-flag-${i}`}
                              className={`timeline-flag-line ${isCritical ? '' : 'warn'}`}
                            >
                              {isCritical ? (
                                <AlertOctagon size={12} aria-hidden="true" />
                              ) : (
                                <AlertTriangle size={12} aria-hidden="true" />
                              )}
                              {flag.message}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
