import { useMemo } from 'react';
import { buildBusinessStory } from '../utils/storyBuilder.js';

export default function BusinessStory({ processedData, displayUnit, onSelectFilingId }) {
  const storyCards = useMemo(
    () => buildBusinessStory(processedData, displayUnit),
    [processedData, displayUnit]
  );

  return (
    <section id="story" className="section" aria-labelledby="story-heading">
      <div className="section-header">
        <div>
          <p className="section-eyebrow">Business Story</p>
          <h2 id="story-heading" className="section-title">
            Year-by-Year Financial Narrative
          </h2>
          <p className="section-subtitle">
            Every figure, margin, and gap is generated directly from the verified MCA filing
            pipeline. Click any filing ID badge to inspect its source record.
          </p>
        </div>
      </div>

      <div className="story-grid">
        {storyCards.map((card) => (
          <article key={card.financialYear} className={`card story-card tone-${card.tone}`}>
            <div className="story-card-head">
              <span className="story-fy">FY {card.financialYear}</span>
              <span className={`badge ${card.badgeClass}`}>{card.badge}</span>
            </div>

            <h3 className="story-title">{card.title}</h3>
            <p className="story-body">{card.body}</p>

            <div className="story-metrics tabular">
              <div className="story-metric-pair">
                <span>Revenue</span>
                <strong>{card.revenueDisplay}</strong>
              </div>
              <div className="story-metric-pair">
                <span>Profit</span>
                <strong>{card.profitDisplay}</strong>
              </div>
              <div className="story-metric-pair">
                <span>Margin</span>
                <strong>{card.marginDisplay}</strong>
              </div>
            </div>

            {card.filingIds.length > 0 && (
              <div className="story-evidence" aria-label={`Evidence filings for FY ${card.financialYear}`}>
                <span style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>Evidence:</span>
                {card.filingIds.map((id) => (
                  <button
                    key={`${card.financialYear}-${id}`}
                    type="button"
                    className="id-chip"
                    onClick={() => onSelectFilingId(id)}
                  >
                    {id}
                  </button>
                ))}
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
