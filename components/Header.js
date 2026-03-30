export default function Header({
  uploadedCount = 0,
  inventoryCount = 0,
  resultCount = 0,
  processingState = {}
}) {
  const queueStatus = processingState.isProcessing
    ? ( processingState.isPaused ? 'Paused' : 'Running' )
    : 'Ready';

  return (
    <header className="page-hero">
      <div className="hero-copy">
        <p className="hero-kicker">Bolt OCR Workbench</p>
        <h1 className="brand-title">Yu-Gi-Oh OCR</h1>
        <p className="hero-caption">
          Load raw scans, tune the OCR bands, and review live matches in one calm neutral workspace.
        </p>

        <div className="hero-metric-grid">
          <div className="hero-metric">
            <strong>{ uploadedCount }</strong>
            <span>Scans Loaded</span>
          </div>
          <div className="hero-metric">
            <strong>{ inventoryCount }</strong>
            <span>Inventory Rows</span>
          </div>
          <div className="hero-metric">
            <strong>{ processingState.processedCount || 0 }</strong>
            <span>Processed</span>
          </div>
          <div className="hero-metric">
            <strong>{ resultCount }</strong>
            <span>Results Ready</span>
          </div>
        </div>
      </div>

      <div className="hero-meta">
        <div className="hero-note">
          <span className="hero-note-label">Current Queue</span>
          <p>{ queueStatus } for live OCR, database match scoring, and price lookup.</p>
        </div>
        <div className="hero-note">
          <span className="hero-note-label">Region Workflow</span>
          <p>Use one strong template, then refine only the scans that actually need custom OCR bounds.</p>
        </div>
        <div className="hero-note">
          <span className="hero-note-label">Review Surface</span>
          <p>Every result keeps the OCR text, inventory correlation, and market pricing together for faster verification.</p>
        </div>
      </div>
    </header>
  );
}
