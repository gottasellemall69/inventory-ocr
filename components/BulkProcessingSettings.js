export default function BulkProcessingSettings() {
  return (
    <section className="surface-panel section-enter">
      <div className="section-heading">
        <div>
          <span className="section-label">Processing</span>
          <h2 className="section-title">Batch controls</h2>
          <p className="section-copy">
            Keep the queue conservative when OCR quality matters more than raw throughput.
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="control-label">Concurrent workers</label>
          <select id="concurrentProcesses" defaultValue="1" className="field-shell">
            <option value="1">1 recommended</option>
            <option value="2">2 workers</option>
          </select>
        </div>

        <div>
          <label className="control-label">Batch size</label>
          <select id="batchSizeSelect" defaultValue="0" className="field-shell">
            <option value="10">10 scans</option>
            <option value="25">25 scans</option>
            <option value="50">50 scans</option>
            <option value="100">100 scans</option>
            <option value="0">Process all</option>
          </select>
        </div>

        <div>
          <label className="control-label">Error handling</label>
          <select id="errorHandling" defaultValue="continue" className="field-shell">
            <option value="continue">Continue on error</option>
            <option value="pause">Pause on error</option>
            <option value="stop">Stop on error</option>
          </select>
        </div>

        <div>
          <label className="control-label">Per-image timeout</label>
          <select id="processingTimeoutMs" defaultValue="180000" className="field-shell">
            <option value="180000">3 minutes</option>
            <option value="300000">5 minutes</option>
            <option value="420000">7 minutes</option>
          </select>
        </div>
      </div>

      <div className="settings-stack mt-5">
        <label className="checkbox-row">
          <input type="checkbox" id="skipDuplicates" defaultChecked />
          <div>
            <div className="font-semibold text-sm text-[color:var(--ink-950)]">Skip duplicate filenames</div>
            <div className="text-sm text-[color:var(--ink-600)]">Useful when scans are re-exported into the same folder more than once.</div>
          </div>
        </label>

        <label className="checkbox-row">
          <input type="checkbox" id="autoRetry" defaultChecked />
          <div>
            <div className="font-semibold text-sm text-[color:var(--ink-950)]">Retry weak OCR automatically</div>
            <div className="text-sm text-[color:var(--ink-600)]">Failed scans get up to two more passes before the queue gives up.</div>
          </div>
        </label>
      </div>

      <div className="surface-inset mt-5">
        <span className="section-label mb-2">Operating note</span>
        <p className="control-hint mt-0">
          If titles are hard to read, keep concurrency at 1 and let the queue spend its time on cleaner OCR instead of faster OCR.
        </p>
      </div>
    </section>
  );
}
