import { useState, useEffect, useRef } from 'react';
import { startBulkProcessing } from '@/lib/bulkProcessor';

export default function ProgressSection( {
  processingState,
  uploadedImages,
  inventory,
  results,
  setResults,
  updateProcessingState,
  resetProcessingState
} ) {
  const [ progressLog, setProgressLog ] = useState( [] );
  const [ processingRate, setProcessingRate ] = useState( 0 );
  const [ eta, setETA ] = useState( 'Calculating...' );
  const logRef = useRef( null );

  useEffect( () => {
    if ( logRef.current ) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [ progressLog ] );

  useEffect( () => {
    if ( processingState.isProcessing && processingState.startTime ) {
      const interval = setInterval( () => {
        const elapsed = ( Date.now() - processingState.startTime ) / 1000 / 60;
        const rate = elapsed > 0 ? ( processingState.processedCount / elapsed ).toFixed( 1 ) : 0;
        setProcessingRate( rate );

        const remaining = processingState.processQueue ? processingState.processQueue.length : 0;
        if ( remaining === 0 ) {
          setETA( 'Complete' );
        } else if ( rate > 0 ) {
          const etaMinutes = remaining / rate;
          const etaText = etaMinutes < 1 ? '<1 min' : `${ Math.round( etaMinutes ) } min`;
          setETA( etaText );
        } else {
          setETA( 'Calculating...' );
        }
      }, 1000 );

      return () => clearInterval( interval );
    }
  }, [ processingState ] );

  const addToLog = ( message ) => {
    const timestamp = new Date().toLocaleTimeString();
    setProgressLog( prev => [ ...prev, { timestamp, message } ] );
  };

  const clearLog = () => {
    setProgressLog( [] );
  };

  const startProcessing = async () => {
    if ( uploadedImages.length === 0 ) {
      addToLog( 'No images selected for processing.' );
      return;
    }

    try {
      resetProcessingState();
      setResults( [] );
      setProgressLog( [] );
      const processingStartTime = Date.now();

      addToLog( `Starting OCR batch for ${ uploadedImages.length } images.` );
      addToLog( 'Using live Yu-Gi-Oh API for card matching.' );
      if ( inventory.length > 0 ) {
        addToLog( `Loaded ${ inventory.length } inventory rows for correlation.` );
      }

      const requestedConcurrent = parseInt( document.getElementById( 'concurrentProcesses' )?.value || '1' );
      const requestedTimeoutMs = parseInt( document.getElementById( 'processingTimeoutMs' )?.value || '180000' );
      const settings = {
        maxConcurrent: Number.isFinite( requestedConcurrent ) ? requestedConcurrent : 1,
        batchSize: parseInt( document.getElementById( 'batchSizeSelect' )?.value || '0' ),
        processingTimeoutMs: Number.isFinite( requestedTimeoutMs ) ? requestedTimeoutMs : 180000,
        skipDuplicates: document.getElementById( 'skipDuplicates' )?.checked ?? true,
        autoRetry: document.getElementById( 'autoRetry' )?.checked ?? true,
        errorHandling: document.getElementById( 'errorHandling' )?.value || 'continue'
      };

      addToLog(
        `Queue configured for ${ settings.maxConcurrent } worker${ settings.maxConcurrent > 1 ? 's' : '' }, ${
          settings.batchSize === 0 ? 'full batch' : `${ settings.batchSize } scans`
        }, ${ Math.round( settings.processingTimeoutMs / 1000 ) }s timeout.`
      );

      updateProcessingState( {
        isProcessing: true,
        startTime: processingStartTime,
        processQueue: [ ...uploadedImages ],
        processedCount: 0,
        matchedCount: 0,
        failedCount: 0
      } );

      await startBulkProcessing( {
        images: uploadedImages,
        cardDatabase: [],
        inventory,
        settings,
        onProgress: ( progress ) => {
          try {
            updateProcessingState( progress );
            if ( progress.message ) {
              addToLog( progress.message );
            }
          } catch ( progressError ) {
            console.error( 'Progress update error:', progressError );
          }
        },
        onResult: ( result ) => {
          try {
            setResults( prev => [ ...prev, result ] );
          } catch ( resultError ) {
            console.error( 'Result update error:', resultError );
          }
        },
        onComplete: ( finalResults ) => {
          try {
            const duration = ( Date.now() - processingStartTime ) / 1000;
            const matched = finalResults.filter( result => result.match ).length;
            const failed = finalResults.filter( result => !result.match ).length;
            const correlated = finalResults.filter( result => result.inventoryMatch ).length;

            addToLog( `Batch finished in ${ duration.toFixed( 1 ) }s.` );
            addToLog( `${ finalResults.length } processed, ${ matched } matched, ${ failed } unresolved.` );
            if ( inventory.length > 0 ) {
              addToLog( `${ correlated } results were correlated against inventory.` );
            }
            if ( matched > 0 ) {
              addToLog( `Current market prices fetched for ${ matched } matched cards.` );
            }

            updateProcessingState( { isProcessing: false } );
          } catch ( completeError ) {
            console.error( 'Completion handler error:', completeError );
            addToLog( `Completion handler failed: ${ completeError.message }` );
            updateProcessingState( { isProcessing: false } );
          }
        }
      } );
    } catch ( error ) {
      console.error( 'Processing startup error:', error );
      addToLog( `Critical error: ${ error.message }` );
      updateProcessingState( { isProcessing: false } );
    }
  };

  const handleProcessButton = async () => {
    try {
      if ( processingState.isProcessing ) {
        if ( processingState.isPaused ) {
          updateProcessingState( { isPaused: false } );
          addToLog( 'Queue resumed.' );
        } else {
          updateProcessingState( { isPaused: true } );
          addToLog( 'Queue paused.' );
        }
      } else {
        await startProcessing();
      }
    } catch ( error ) {
      console.error( 'Process button error:', error );
      addToLog( `Process control error: ${ error.message }` );
    }
  };

  const stopProcessing = () => {
    try {
      updateProcessingState( { isStopped: true, isProcessing: false } );
      addToLog( 'Queue stopped by user.' );
    } catch ( error ) {
      console.error( 'Stop processing error:', error );
      addToLog( `Stop error: ${ error.message }` );
    }
  };

  const getProcessButtonText = () => {
    if ( processingState.isProcessing ) {
      return processingState.isPaused ? 'Resume queue' : 'Pause queue';
    }

    return 'Run OCR';
  };

  const overallProgress = () => {
    try {
      const total = ( processingState.processQueue?.length || 0 ) + ( processingState.processedCount || 0 );
      return total > 0 ? ( ( processingState.processedCount || 0 ) / total ) * 100 : 0;
    } catch ( error ) {
      console.error( 'Progress calculation error:', error );
      return 0;
    }
  };

  const canStart = uploadedImages.length > 0;

  if ( !processingState.isProcessing && results.length === 0 ) {
    return (
      <section className="surface-panel section-enter">
        <div className="section-heading">
          <div>
            <span className="section-label">Queue</span>
            <h2 className="section-title">Processing ready</h2>
            <p className="section-copy">
              Start the batch once the scans and region template look stable.
            </p>
          </div>
        </div>

        <div className="summary-band">
          <div className="inline-meta">
            <span className="neutral-chip">
              <strong>{ uploadedImages.length }</strong> scans queued
            </span>
            <span className="neutral-chip">
              <strong>{ inventory.length }</strong> inventory rows
            </span>
            <span className="neutral-chip">
              { canStart ? 'Ready to run' : 'Waiting for images' }
            </span>
          </div>

          <button
            onClick={ handleProcessButton }
            disabled={ !canStart }
            className="button-primary"
          >
            { !canStart ? 'Load images first' : 'Run OCR' }
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="surface-panel section-enter">
      <div className="section-heading">
        <div>
          <span className="section-label">Queue</span>
          <h2 className="section-title">Processing overview</h2>
          <p className="section-copy">
            Track throughput, active workers, and the live OCR log while the batch is running.
          </p>
        </div>

        <div className="button-row">
          <button
            onClick={ handleProcessButton }
            disabled={ !canStart && !processingState.isProcessing }
            className="button-primary"
          >
            { getProcessButtonText() }
          </button>
          { processingState.isProcessing && (
            <button onClick={ stopProcessing } className="button-danger">
              Stop queue
            </button>
          ) }
        </div>
      </div>

      <div className="surface-inset mb-5">
        <div className="inline-meta">
          <span className="neutral-chip">
            <span className="status-dot success"></span>
            live API matching
          </span>
          <span className="neutral-chip">
            <span className="status-dot"></span>
            OCR worker cap enforced
          </span>
          <span className="neutral-chip">
            { processingState.isProcessing ? `ETA ${ eta }` : 'Queue idle' }
          </span>
        </div>
      </div>

      <div className="stats-grid mb-6">
        <div className="stat-block">
          <strong>{ uploadedImages.length }</strong>
          <span>Total scans</span>
        </div>
        <div className="stat-block">
          <strong>{ processingState.processedCount || 0 }</strong>
          <span>Processed</span>
        </div>
        <div className="stat-block">
          <strong>{ processingState.matchedCount || 0 }</strong>
          <span>Matched</span>
        </div>
        <div className="stat-block">
          <strong>{ processingState.failedCount || 0 }</strong>
          <span>Unresolved</span>
        </div>
      </div>

      <div className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="text-sm font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-500)]">
            Overall progress
          </div>
          <div className="inline-meta">
            <span className="neutral-chip">
              <strong>{ Math.round( overallProgress() ) }%</strong> complete
            </span>
            { processingState.isProcessing && (
              <span className="neutral-chip">
                <strong>{ processingRate }</strong> scans / min
              </span>
            ) }
          </div>
        </div>

        <div className="progress-track">
          <div className="progress-fill" style={ { width: `${ overallProgress() }%` } }></div>
        </div>
      </div>

      { processingState.activeProcesses && processingState.activeProcesses.size > 0 && (
        <div className="surface-inset mb-6">
          <div className="control-label mb-3">Active workers</div>
          <div className="grid gap-2">
            { Array.from( processingState.activeProcesses ).map( processId => (
              <div key={ processId } className="inline-flex items-center gap-3 text-sm text-[color:var(--ink-700)]">
                <div className="spinner"></div>
                { processId.replace( /^thread_/, 'worker ' ) }
              </div>
            ) ) }
          </div>
        </div>
      ) }

      <div className="section-heading mb-3">
        <div>
          <span className="section-label">Log</span>
          <h3 className="text-xl font-semibold m-0">Processing transcript</h3>
        </div>

        <div className="button-row">
          <span className="neutral-chip">
            <strong>{ progressLog.length }</strong> entries
          </span>
          <button onClick={ clearLog } className="button-ghost">
            Clear log
          </button>
        </div>
      </div>

      <div ref={ logRef } className="surface-dark log-shell">
        { progressLog.length === 0 ? (
          <div className="empty-state">No log entries yet.</div>
        ) : (
          progressLog.map( ( entry, index ) => (
            <div key={ index } className="log-entry">
              <span className="text-[rgba(255,255,255,0.45)]">[{ entry.timestamp }]</span>{ ' ' }
              <span>{ entry.message }</span>
            </div>
          ) )
        ) }
      </div>
    </section>
  );
}
