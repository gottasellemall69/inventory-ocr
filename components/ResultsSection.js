import { memo, useDeferredValue, useMemo, useState } from 'react';
import Papa from 'papaparse';

function formatPercent( value ) {
  return `${ Math.round( ( value || 0 ) * 100 ) }%`;
}

function getResultStateLabel( result ) {
  if ( result.match?.matchType ) {
    return result.match.matchType.replace( /-/g, ' ' );
  }

  return 'unmatched';
}

export default function ResultsSection( { results } ) {
  const [ sortBy, setSortBy ] = useState( 'filename' );
  const [ filterBy, setFilterBy ] = useState( 'all' );
  const [ searchTerm, setSearchTerm ] = useState( '' );
  const deferredSearchTerm = useDeferredValue( searchTerm );

  const safeResults = Array.isArray( results ) ? results : [];

  const stats = useMemo( () => {
    const total = safeResults.length;
    const matched = safeResults.filter( result => result.match ).length;
    const failed = safeResults.filter( result => !result.match ).length;
    const correlated = safeResults.filter( result => result.inventoryMatch ).length;

    return { total, matched, failed, correlated };
  }, [ safeResults ] );

  const filteredResults = useMemo( () => {
    let filtered = [ ...safeResults ];
    const normalizedSearchTerm = deferredSearchTerm.trim().toLowerCase();

    if ( normalizedSearchTerm ) {
      filtered = filtered.filter( result =>
        ( result.filename || '' ).toLowerCase().includes( normalizedSearchTerm ) ||
        ( result.cardName || '' ).toLowerCase().includes( normalizedSearchTerm ) ||
        ( result.match?.name || '' ).toLowerCase().includes( normalizedSearchTerm ) ||
        ( result.inventoryMatch?.name || '' ).toLowerCase().includes( normalizedSearchTerm )
      );
    }

    switch ( filterBy ) {
      case 'matched':
        filtered = filtered.filter( result => result.match );
        break;
      case 'failed':
        filtered = filtered.filter( result => !result.match );
        break;
    }

    filtered.sort( ( left, right ) => {
      switch ( sortBy ) {
        case 'filename':
          return ( left.filename || '' ).localeCompare( right.filename || '' );
        case 'cardName':
          return ( left.match?.name || left.cardName || '' )
            .localeCompare( right.match?.name || right.cardName || '' );
        case 'confidence':
          return ( right.confidence || 0 ) - ( left.confidence || 0 );
        case 'processingTime':
          return ( left.processingTime || 0 ) - ( right.processingTime || 0 );
        default:
          return 0;
      }
    } );

    return filtered;
  }, [ safeResults, deferredSearchTerm, filterBy, sortBy ] );

  const exportResults = () => {
    if ( safeResults.length === 0 ) return;

    const csvData = safeResults.map( result => ( {
      Filename: result.filename || '',
      'Card Name': result.match?.name || result.cardName || 'Unknown',
      'OCR Card Name': result.cardName || '',
      'OCR Effect Text': result.effectText || '',
      'Match Type': result.match?.matchType || 'none',
      'Inventory Match': result.inventoryMatch?.name || '',
      'Inventory Match Type': result.inventoryMatch?.matchType || '',
      'Inventory Match Score': result.inventoryMatch?.score
        ? `${ Math.round( result.inventoryMatch.score * 100 ) }%`
        : '',
      'Inventory Row': Number.isFinite( result.inventoryMatch?.lineNumber ) || Number.isFinite( result.inventoryMatch?.rowIndex )
        ? ( result.inventoryMatch.lineNumber || result.inventoryMatch.rowIndex + 1 )
        : '',
      'Card Type': result.match?.type || '',
      'Card Race': result.match?.race || '',
      Archetype: result.match?.archetype || '',
      Description: result.match?.desc || '',
      'Image URL': result.imageUrl || '',
      'eBay Price': result.prices?.ebay || '0.00',
      'TCGPlayer Price': result.prices?.tcgplayer || '0.00',
      'Cardmarket Price': result.prices?.cardmarket || '0.00',
      Confidence: result.confidence ? `${ Math.round( result.confidence * 100 ) }%` : '',
      'Processing Time': result.processingTime ? `${ result.processingTime }ms` : ''
    } ) );

    const csv = Papa.unparse( csvData );
    const blob = new Blob( [ csv ], { type: 'text/csv' } );
    const url = URL.createObjectURL( blob );

    const anchor = document.createElement( 'a' );
    anchor.href = url;
    anchor.download = `card_recognition_results_${ new Date().toISOString().split( 'T' )[ 0 ] }.csv`;
    anchor.click();

    URL.revokeObjectURL( url );
  };

  if ( safeResults.length === 0 ) {
    return null;
  }

  return (
    <section className="surface-panel section-enter mt-6">
      <div className="section-heading">
        <div>
          <span className="section-label">Review</span>
          <h2 className="section-title">Recognition results</h2>
          <p className="section-copy">
            Compare the OCR output against the matched card record, inventory correlation, and live pricing in one pass.
          </p>
        </div>

        <div className="button-row">
          <span className="neutral-chip">
            <strong>{ stats.total }</strong> total
          </span>
          <span className="neutral-chip">
            <strong>{ stats.matched }</strong> matched
          </span>
          <span className="neutral-chip">
            <strong>{ stats.correlated }</strong> inventory
          </span>
          <button onClick={ exportResults } className="button-primary">
            Export CSV
          </button>
        </div>
      </div>

      <div className="toolbar-grid mb-6">
        <div>
          <label className="control-label">Search</label>
          <input
            type="text"
            placeholder="Search filename, OCR name, or matched name"
            value={ searchTerm }
            onChange={ ( event ) => setSearchTerm( event.target.value ) }
            className="field-shell"
          />
        </div>

        <div>
          <label className="control-label">Filter</label>
          <select
            value={ filterBy }
            onChange={ ( event ) => setFilterBy( event.target.value ) }
            className="field-shell"
          >
            <option value="all">All results</option>
            <option value="matched">Matched only</option>
            <option value="failed">Unmatched only</option>
          </select>
        </div>

        <div>
          <label className="control-label">Sort</label>
          <select
            value={ sortBy }
            onChange={ ( event ) => setSortBy( event.target.value ) }
            className="field-shell"
          >
            <option value="filename">Filename</option>
            <option value="cardName">Card name</option>
            <option value="confidence">Confidence</option>
            <option value="processingTime">Processing time</option>
          </select>
        </div>
      </div>

      <div className="summary-band mb-6">
        <div className="inline-meta">
          <span className="neutral-chip">
            Showing <strong>{ filteredResults.length }</strong> of { safeResults.length }
          </span>
          { deferredSearchTerm.trim() && (
            <span className="neutral-chip">
              Search <strong>{ deferredSearchTerm.trim() }</strong>
            </span>
          ) }
        </div>
      </div>

      <div className="results-list">
        { filteredResults.map( ( result, index ) => (
          <ResultItem key={ `${ result.filename || 'unknown' }-${ index }` } result={ result } />
        ) ) }
      </div>

      { filteredResults.length === 0 && (
        <div className="empty-state">
          No results match the current search or filter.
        </div>
      ) }
    </section>
  );
}

const ResultItem = memo( function ResultItem( { result } ) {
  const [ showFullText, setShowFullText ] = useState( false );
  const inventoryLineNumber = Number.isFinite( result?.inventoryMatch?.lineNumber )
    ? result.inventoryMatch.lineNumber
    : Number.isFinite( result?.inventoryMatch?.rowIndex )
      ? result.inventoryMatch.rowIndex + 1
      : null;

  const safeResult = {
    filename: result?.filename || 'Unknown',
    imageUrl: result?.imageUrl || '',
    cardName: result?.cardName || '',
    effectText: result?.effectText || '',
    match: result?.match || null,
    inventoryMatch: result?.inventoryMatch || null,
    inventoryLineNumber,
    confidence: result?.confidence || 0,
    processingTime: result?.processingTime || 0,
    prices: result?.prices || null
  };

  return (
    <article className="result-item">
      <div className="result-main">
        <div className="result-media">
          { safeResult.imageUrl ? (
            <img
              src={ safeResult.imageUrl }
              alt={ safeResult.filename }
              className="result-image cursor-pointer"
              loading="lazy"
              decoding="async"
              onClick={ () => window.open( safeResult.imageUrl, '_blank' ) }
              onError={ ( event ) => {
                event.target.style.display = 'none';
              } }
            />
          ) : (
            <div className="result-image flex items-center justify-center text-sm text-[color:var(--ink-500)]">
              No image
            </div>
          ) }

          <div className="surface-inset">
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[color:var(--ink-500)]">
              Source file
            </div>
            <div className="text-sm mt-2 break-all text-[color:var(--ink-800)]">{ safeResult.filename }</div>
          </div>
        </div>

        <div className="grid gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="result-title">
                { safeResult.match?.name || safeResult.cardName || 'Unknown card' }
              </h3>
              <p className="result-subtitle">
                { safeResult.match?.type || 'No database match yet' }
              </p>
            </div>

            <div className="inline-meta">
              <span className="neutral-chip">
                <strong>{ getResultStateLabel( safeResult ) }</strong>
              </span>
              { safeResult.inventoryMatch && (
                <span className="neutral-chip">
                  inventory <strong>{ Math.round( ( safeResult.inventoryMatch.score || 0 ) * 100 ) }%</strong>
                </span>
              ) }
              { safeResult.inventoryLineNumber && (
                <span className="neutral-chip">
                  line <strong>{ safeResult.inventoryLineNumber }</strong>
                </span>
              ) }
              { safeResult.confidence > 0 && (
                <span className="neutral-chip">
                  confidence <strong>{ formatPercent( safeResult.confidence ) }</strong>
                </span>
              ) }
            </div>
          </div>

          <div className="result-grid">
            <div className="result-block">
              <h4>OCR capture</h4>
              <p><strong>Name:</strong> { safeResult.cardName || 'Not detected' }</p>
              <p className={ `${ showFullText ? '' : 'line-clamp-3' } mt-3` }>
                <strong>Effect:</strong> { safeResult.effectText || 'Not detected' }
              </p>
              { safeResult.effectText && safeResult.effectText.length > 180 && (
                <button
                  onClick={ () => setShowFullText( !showFullText ) }
                  className="button-ghost mt-3"
                >
                  { showFullText ? 'Show less' : 'Show more' }
                </button>
              ) }
            </div>

            <div className="result-block">
              <h4>Matched card</h4>
              { safeResult.match ? (
                <>
                  <p><strong>Name:</strong> { safeResult.match.name }</p>
                  <p className="mt-2"><strong>Race:</strong> { safeResult.match.race || 'Unknown' }</p>
                  { safeResult.match.archetype && (
                    <p className="mt-2"><strong>Archetype:</strong> { safeResult.match.archetype }</p>
                  ) }
                </>
              ) : (
                <p>No database match found.</p>
              ) }
            </div>

            <div className="result-block">
              <h4>Inventory correlation</h4>
              { safeResult.inventoryMatch ? (
                <>
                  <p><strong>Name:</strong> { safeResult.inventoryMatch.name }</p>
                  { safeResult.inventoryLineNumber && (
                    <p className="mt-2"><strong>Line:</strong> { safeResult.inventoryLineNumber }</p>
                  ) }
                  <p className="mt-2">
                    <strong>Score:</strong> { Math.round( ( safeResult.inventoryMatch.score || 0 ) * 100 ) }%
                  </p>
                  <p className="mt-2">
                    <strong>Type:</strong> { safeResult.inventoryMatch.matchType }
                  </p>
                </>
              ) : (
                <p>No inventory correlation found.</p>
              ) }
            </div>
          </div>

          <div className="result-metadata">
            <div className="result-block">
              <h4>Processing</h4>
              <p><strong>Time:</strong> { safeResult.processingTime ? `${ safeResult.processingTime }ms` : 'Unknown' }</p>
              { safeResult.match?.id && (
                <p className="mt-2"><strong>Card ID:</strong> { safeResult.match.id }</p>
              ) }
            </div>

            <div className="result-block">
              <h4>Description</h4>
              <p className="line-clamp-3">
                { safeResult.match?.desc || 'No description available.' }
              </p>
            </div>
          </div>

          { safeResult.prices && (
            <div className="price-grid">
              <div className="price-cell">
                <span>eBay</span>
                <strong>${ safeResult.prices.ebay || '0.00' }</strong>
              </div>
              <div className="price-cell">
                <span>TCGPlayer</span>
                <strong>${ safeResult.prices.tcgplayer || '0.00' }</strong>
              </div>
              <div className="price-cell">
                <span>Cardmarket</span>
                <strong>${ safeResult.prices.cardmarket || '0.00' }</strong>
              </div>
            </div>
          ) }
        </div>
      </div>
    </article>
  );
} );

ResultItem.displayName = 'ResultItem';
