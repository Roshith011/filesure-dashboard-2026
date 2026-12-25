import { useMemo, useState } from 'react';
import { Eye, Search } from 'lucide-react';
import { formatDisplayDate, formatMoney } from '../utils/formatters.js';

export default function FilingsExplorer({ processedData, displayUnit, onSelectRecord }) {
  const { normalizedRecords, anomalies } = processedData;

  const [query, setQuery] = useState('');
  const [formFilter, setFormFilter] = useState('ALL');
  const [fyFilter, setFyFilter] = useState('ALL');
  const [showDuplicates, setShowDuplicates] = useState(true);
  const [showSuperseded, setShowSuperseded] = useState(true);

  const flaggedIds = useMemo(() => {
    const map = new Map();
    for (const a of anomalies.anomalies) {
      if (a.severity === 'critical') {
        for (const id of a.filingIds) {
          if (id === 'S1239' || id === 'S1190') {
            map.set(id, a.title);
          }
        }
      }
    }
    return map;
  }, [anomalies]);

  const formOptions = useMemo(() => {
    const set = new Set(normalizedRecords.map((r) => r.form).filter(Boolean));
    return [...set].sort();
  }, [normalizedRecords]);

  const fyOptions = useMemo(() => {
    const set = new Set(
      normalizedRecords.map((r) => r.financialYear).filter((v) => v !== null && v !== undefined)
    );
    return [...set].sort();
  }, [normalizedRecords]);

  const filteredRecords = useMemo(() => {
    const q = query.trim().toLowerCase();
    return normalizedRecords
      .filter((r) => {
        if (!showDuplicates && r.isDuplicate) return false;
        if (!showSuperseded && r.isSuperseded) return false;
        if (formFilter !== 'ALL' && r.form !== formFilter) return false;
        if (fyFilter === 'NONE' && r.financialYear !== null) return false;
        if (fyFilter !== 'ALL' && fyFilter !== 'NONE' && r.financialYear !== fyFilter) return false;

        if (!q) return true;
        const haystack = [
          r.id,
          r.form,
          r.financialYear,
          r.originalFiled,
          r.filedDate,
          r.originalUnit,
          r.note,
          r.original?.lender,
          r.original?.name,
          ...(r.original?.directors ?? []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => (a.filedDate ?? '').localeCompare(b.filedDate ?? '') || a.sourceIndex - b.sourceIndex);
  }, [normalizedRecords, query, formFilter, fyFilter, showDuplicates, showSuperseded]);

  return (
    <section id="explorer" className="section" aria-labelledby="explorer-heading">
      <div className="section-header">
        <div>
          <p className="section-eyebrow">Filings Explorer</p>
          <h2 id="explorer-heading" className="section-title">
            Complete MCA Filing Ledger
          </h2>
          <p className="section-subtitle">
            Includes original, duplicate, and superseded filings for full auditability. Click any
            row to view processed and verbatim JSON details.
          </p>
        </div>
      </div>

      <div className="card">
        <div className="explorer-controls">
          <div className="search-box">
            <Search size={15} className="search-icon" aria-hidden="true" />
            <input
              type="search"
              className="search-input"
              placeholder="Search ID, form, FY, lender, director…"
              aria-label="Search filings"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <select
            className="filter-select"
            aria-label="Filter by filing type"
            value={formFilter}
            onChange={(e) => setFormFilter(e.target.value)}
          >
            <option value="ALL">All filing types</option>
            {formOptions.map((form) => (
              <option key={form} value={form}>
                {form}
              </option>
            ))}
          </select>

          <select
            className="filter-select"
            aria-label="Filter by financial year"
            value={fyFilter}
            onChange={(e) => setFyFilter(e.target.value)}
          >
            <option value="ALL">All financial years</option>
            {fyOptions.map((fy) => (
              <option key={fy} value={fy}>
                FY {fy}
              </option>
            ))}
            <option value="NONE">No FY (event filings)</option>
          </select>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={showDuplicates}
              onChange={(e) => setShowDuplicates(e.target.checked)}
            />
            Show duplicates
          </label>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={showSuperseded}
              onChange={(e) => setShowSuperseded(e.target.checked)}
            />
            Show superseded
          </label>
        </div>

        <div className="table-scroll">
          {filteredRecords.length === 0 ? (
            <div className="empty-state">
              <p>No filings match your search and filter criteria.</p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setQuery('');
                  setFormFilter('ALL');
                  setFyFilter('ALL');
                  setShowDuplicates(true);
                  setShowSuperseded(true);
                }}
              >
                Reset filters
              </button>
            </div>
          ) : (
            <table className="filings-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Form Type</th>
                  <th>Filed Date</th>
                  <th>FY</th>
                  <th className="align-right">Key Value</th>
                  <th>Status / Flags</th>
                  <th className="align-right">Inspect</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((r) => {
                  const isFlagged = flaggedIds.has(r.id);
                  const rowClass = r.isDuplicate
                    ? 'row-duplicate'
                    : r.isSuperseded
                      ? 'row-superseded'
                      : isFlagged
                        ? 'row-flagged'
                        : '';

                  let valueCell = '—';
                  if (r.form === 'Accounts') {
                    valueCell = `${formatMoney(r.revenueInr, displayUnit)} / ${formatMoney(
                      r.profitInr,
                      displayUnit
                    )}`;
                  } else if (r.amountInr !== null) {
                    valueCell = formatMoney(r.amountInr, displayUnit);
                  } else if (r.original.shareholders !== undefined) {
                    valueCell = `${r.original.shareholders} shareholders`;
                  } else if (r.original.name) {
                    valueCell = r.original.name;
                  }

                  return (
                    <tr
                      key={`${r.id}-${r.sourceIndex}`}
                      className={rowClass}
                      onClick={() => onSelectRecord(r)}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectRecord(r);
                        }
                      }}
                    >
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {r.id}
                      </td>
                      <td>{r.form}</td>
                      <td className="tabular nowrap">
                        <div>{formatDisplayDate(r.filedDate)}</div>
                        {r.dateInfo.isNonIso && (
                          <div className="mono" style={{ fontSize: 11, color: '#b45309' }}>
                            raw: {r.originalFiled}
                          </div>
                        )}
                      </td>
                      <td className="tabular nowrap">{r.financialYear ?? '—'}</td>
                      <td className="align-right tabular nowrap" style={{ fontSize: 12.5 }}>
                        {valueCell}
                      </td>
                      <td>
                        <div className="status-badges">
                          {r.isDuplicate && <span className="badge badge-medium">Duplicate</span>}
                          {r.isSuperseded && <span className="badge badge-neutral">Superseded</span>}
                          {r.isMarkedRevised && <span className="badge badge-positive">Revised</span>}
                          {!r.isDuplicate && !r.isSuperseded && !r.isMarkedRevised && !isFlagged && (
                            <span className="badge badge-positive">Active</span>
                          )}
                          {r.dateInfo.isNonIso && (
                            <span className="badge badge-medium">Non-ISO date</span>
                          )}
                          {isFlagged && <span className="badge badge-critical">Flagged</span>}
                        </div>
                      </td>
                      <td className="align-right">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          aria-label={`Inspect filing ${r.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectRecord(r);
                          }}
                        >
                          <Eye size={14} /> View
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="explorer-footer">
          <span>
            Showing <strong>{filteredRecords.length}</strong> of{' '}
            <strong>{normalizedRecords.length}</strong> raw records
          </span>
          <span>Click any row to compare normalized values against verbatim JSON</span>
        </div>
      </div>
    </section>
  );
}
