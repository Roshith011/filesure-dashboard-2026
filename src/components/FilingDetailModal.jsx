import { useEffect } from 'react';
import { AlertOctagon, X } from 'lucide-react';
import { formatDisplayDate, formatMoney } from '../utils/formatters.js';

export default function FilingDetailModal({
  record,
  relatedAnomalies,
  displayUnit,
  onClose,
}) {
  useEffect(() => {
    if (!record) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [record, onClose]);

  if (!record) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="filing-modal-title"
      onClick={onClose}
    >
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2 id="filing-modal-title" style={{ fontSize: 18, fontWeight: 700, color: '#0b1628' }}>
                Filing {record.id}
              </h2>
              <span className="badge badge-neutral">{record.form}</span>
              {record.isDuplicate && <span className="badge badge-medium">Duplicate</span>}
              {record.isSuperseded && <span className="badge badge-neutral">Superseded</span>}
              {record.isMarkedRevised && <span className="badge badge-positive">Revised</span>}
            </div>
            <p style={{ fontSize: 12.5, color: '#64748b', marginTop: 4 }}>
              Source array index {record.sourceIndex} · Status: {record.status}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
            aria-label="Close filing detail modal"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="detail-grid">
            <div className="detail-box">
              <div className="detail-box-label">Normalized Filing Date</div>
              <div className="detail-box-value tabular">
                {formatDisplayDate(record.filedDate)}{' '}
                <span className="mono" style={{ fontSize: 11.5, color: '#64748b' }}>
                  ({record.filedDate})
                </span>
              </div>
            </div>
            <div className="detail-box">
              <div className="detail-box-label">Original Raw Date &amp; Format</div>
              <div className="detail-box-value mono">
                {record.originalFiled} ({record.filedDateFormat})
              </div>
            </div>
            <div className="detail-box">
              <div className="detail-box-label">Financial Year</div>
              <div className="detail-box-value tabular">
                {record.financialYear ?? (
                  <span>
                    null{' '}
                    {record.derivedEventFinancialYear && (
                      <span style={{ fontSize: 11.5, color: '#64748b', fontWeight: 400 }}>
                        (event date in FY {record.derivedEventFinancialYear})
                      </span>
                    )}
                  </span>
                )}
              </div>
            </div>
            <div className="detail-box">
              <div className="detail-box-label">Original Monetary Unit</div>
              <div className="detail-box-value mono">{record.originalUnit ?? 'N/A'}</div>
            </div>

            {record.form === 'Accounts' && (
              <>
                <div className="detail-box">
                  <div className="detail-box-label">Normalized Revenue</div>
                  <div className="detail-box-value tabular">
                    {formatMoney(record.revenueInr, displayUnit)}
                    <div style={{ fontSize: 11, color: '#64748b', fontWeight: 400 }}>
                      Raw: {record.originalRevenue} {record.originalUnit} ·{' '}
                      {record.revenueInr?.toLocaleString('en-IN')} INR
                    </div>
                  </div>
                </div>
                <div className="detail-box">
                  <div className="detail-box-label">Normalized Profit</div>
                  <div
                    className="detail-box-value tabular"
                    style={{ color: record.profitInr < 0 ? '#b91c1c' : '#047857' }}
                  >
                    {formatMoney(record.profitInr, displayUnit)}
                    <div style={{ fontSize: 11, color: '#64748b', fontWeight: 400 }}>
                      Raw: {record.originalProfit} {record.originalUnit} ·{' '}
                      {record.profitInr?.toLocaleString('en-IN')} INR
                    </div>
                  </div>
                </div>
              </>
            )}

            {record.amountInr !== null && (
              <div className="detail-box">
                <div className="detail-box-label">Normalized Amount</div>
                <div className="detail-box-value tabular">
                  {formatMoney(record.amountInr, displayUnit)}
                  <div style={{ fontSize: 11, color: '#64748b', fontWeight: 400 }}>
                    {record.amountInr.toLocaleString('en-IN')} INR ({record.amountField})
                  </div>
                </div>
              </div>
            )}
          </div>

          {record.supersededById && (
            <div className="diag-callout">
              This filing was superseded by revised filing <strong>{record.supersededById}</strong>{' '}
              ({formatDisplayDate(record.supersededByFiledDate)}). Preserved strictly for historical
              auditability.
            </div>
          )}

          {relatedAnomalies.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h3 style={{ fontSize: 13, fontWeight: 700, color: '#0b1628' }}>
                Linked Data Quality Alerts ({relatedAnomalies.length})
              </h3>
              {relatedAnomalies.map((a) => (
                <div
                  key={a.anomalyId}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: a.severity === 'critical' ? '1px solid #fecaca' : '1px solid #e2e8f0',
                    background: a.severity === 'critical' ? '#fef2f2' : '#f8fafc',
                    fontSize: 12.5,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                    <AlertOctagon
                      size={13}
                      color={a.severity === 'critical' ? '#b91c1c' : '#b45309'}
                    />
                    <span>{a.title}</span>
                  </div>
                  <p style={{ marginTop: 4, color: '#475569' }}>{a.description}</p>
                </div>
              ))}
            </div>
          )}

          <div>
            <h3 style={{ fontSize: 13, fontWeight: 700, color: '#0b1628', marginBottom: 6 }}>
              Original Verbatim JSON Record
            </h3>
            <pre className="evidence-pre">{JSON.stringify(record.original, null, 2)}</pre>
          </div>
        </div>
      </div>
    </div>
  );
}
