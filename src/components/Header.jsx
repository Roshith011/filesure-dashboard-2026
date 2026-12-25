import { useState } from 'react';
import { Download, Menu, ShieldCheck, X } from 'lucide-react';

const NAV_ITEMS = [
  { href: '#overview', label: 'Overview' },
  { href: '#financials', label: 'Financials' },
  { href: '#story', label: 'Business Story' },
  { href: '#quality', label: 'Data Quality' },
  { href: '#timeline', label: 'Timeline' },
  { href: '#explorer', label: 'Filings' },
];

export default function Header({ displayUnit, onUnitChange, onDownloadJson }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="app-header">
      <div className="container header-inner">
        <a href="#overview" className="brand" aria-label="FileSure home">
          <span className="brand-mark" aria-hidden="true">
            <ShieldCheck size={18} strokeWidth={2.2} />
          </span>
          <span className="brand-text">
            <span className="brand-name">FileSure</span>
            <span className="brand-tag">MCA Intelligence</span>
          </span>
        </a>

        <nav className="header-nav" aria-label="Primary sections">
          {NAV_ITEMS.map((item) => (
            <a key={item.href} href={item.href} className="nav-link">
              {item.label}
            </a>
          ))}
        </nav>

        <div className="header-actions">
          <div className="segmented-control" role="group" aria-label="Display currency unit">
            {[
              { id: 'lakhs', label: '₹L' },
              { id: 'crores', label: '₹Cr' },
              { id: 'rupees', label: '₹' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`segment-btn ${displayUnit === opt.id ? 'active' : ''}`}
                aria-pressed={displayUnit === opt.id}
                title={`Display amounts in ${opt.id}`}
                onClick={() => onUnitChange(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onDownloadJson}
            aria-label="Download original unmodified filings.json"
          >
            <Download size={14} />
            <span className="download-label">Download JSON</span>
          </button>

          <button
            type="button"
            className="mobile-menu-btn"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      <nav
        className={`mobile-nav-drawer ${mobileOpen ? 'open' : ''}`}
        aria-label="Mobile sections"
      >
        {NAV_ITEMS.map((item) => (
          <a
            key={item.href}
            href={item.href}
            className="nav-link"
            onClick={() => setMobileOpen(false)}
          >
            {item.label}
          </a>
        ))}
      </nav>
    </header>
  );
}
