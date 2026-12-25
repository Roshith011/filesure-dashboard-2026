import { useCallback, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import rawFilingsJsonText from '../filings.json?raw';
import { processFilings } from './data/processFilings.js';
import Header from './components/Header.jsx';
import CompanyOverview from './components/CompanyOverview.jsx';
import FinancialPerformance from './components/FinancialPerformance.jsx';
import BusinessStory from './components/BusinessStory.jsx';
import DataQualityCenter from './components/DataQualityCenter.jsx';
import CompanyTimeline from './components/CompanyTimeline.jsx';
import FilingsExplorer from './components/FilingsExplorer.jsx';
import FilingDetailModal from './components/FilingDetailModal.jsx';

export default function App() {
  const [displayUnit, setDisplayUnit] = useState('lakhs');
  const [selectedRecord, setSelectedRecord] = useState(null);

  const { result, loadError } = useMemo(() => {
    try {
      const parsed = JSON.parse(rawFilingsJsonText);
      return { result: processFilings(parsed), loadError: null };
    } catch (err) {
      return {
        result: null,
        loadError: err?.message || 'Failed to parse or process filings.json.',
      };
    }
  }, []);

  const handleSelectFilingId = useCallback(
    (id) => {
      if (!result) return;
      const match =
        result.processedData.normalizedRecords.find((r) => r.id === id && !r.isDuplicate) ??
        result.processedData.normalizedRecords.find((r) => r.id === id);
      if (match) {
        setSelectedRecord(match);
      }
    },
    [result]
  );

  const handleDownloadJson = useCallback(() => {
    // Serves the exact unmodified bytes imported from filings.json
    const blob = new Blob([rawFilingsJsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'filings.json';
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();

    // Defer revocation so Firefox/Safari finish reading the blob before cleanup
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }, []);

  const relatedAnomalies = useMemo(() => {
    if (!selectedRecord || !result) return [];
    return result.processedData.anomalies.anomalies.filter((a) =>
      a.filingIds.includes(selectedRecord.id)
    );
  }, [selectedRecord, result]);

  if (loadError || !result) {
    return (
      <div className="state-screen" role="alert">
        <div className="card state-card">
          <AlertTriangle size={28} color="#b91c1c" />
          <h1 style={{ fontSize: 18, color: '#0f172a' }}>Dataset could not be loaded</h1>
          <p style={{ fontSize: 13 }}>{loadError || 'No filing records found.'}</p>
        </div>
      </div>
    );
  }

  const { metadata, processedData } = result;

  return (
    <div className="app-shell">
      <Header
        displayUnit={displayUnit}
        onUnitChange={setDisplayUnit}
        onDownloadJson={handleDownloadJson}
      />

      <main className="container main-content">
        <CompanyOverview
          metadata={metadata}
          processedData={processedData}
          displayUnit={displayUnit}
          onSelectFilingId={handleSelectFilingId}
        />

        <FinancialPerformance
          processedData={processedData}
          displayUnit={displayUnit}
          onSelectFilingId={handleSelectFilingId}
        />

        <BusinessStory
          processedData={processedData}
          displayUnit={displayUnit}
          onSelectFilingId={handleSelectFilingId}
        />

        <DataQualityCenter
          processedData={processedData}
          displayUnit={displayUnit}
          onSelectFilingId={handleSelectFilingId}
        />

        <CompanyTimeline
          processedData={processedData}
          displayUnit={displayUnit}
          onSelectFilingId={handleSelectFilingId}
        />

        <FilingsExplorer
          processedData={processedData}
          displayUnit={displayUnit}
          onSelectRecord={setSelectedRecord}
        />
      </main>

      <footer className="app-footer">
        <div className="container footer-inner">
          <span>
            <strong>FileSure Assignment</strong> · {metadata.company} · {metadata.datasetNote}
          </span>
          <span>
            Powered directly by existing <code>src/data/processFilings.js</code> · Original{' '}
            <code>filings.json</code> unmodified
          </span>
        </div>
      </footer>

      <FilingDetailModal
        record={selectedRecord}
        relatedAnomalies={relatedAnomalies}
        displayUnit={displayUnit}
        onClose={() => setSelectedRecord(null)}
      />
    </div>
  );
}
