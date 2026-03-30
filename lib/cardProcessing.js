import { cardNameRegion, createProcessingCanvas, effectTextRegion, normalizeRegion, performOCR } from '@/lib/ocrUtils';
import { fetchCardPrices } from '@/lib/cardDatabase';
import { analyzeCardNameQuality, calculateSimilarity, cleanCardNameText, normalizeText } from '@/lib/utils';

const INVENTORY_NAME_KEYS = [
  'card name',
  'cardname',
  'name',
  'card',
  'product name',
  'productname',
  'item name',
  'itemname',
  'title'
];

const INVENTORY_QTY_KEYS = [
  'qty',
  'quantity',
  'count',
  'owned',
  'owned qty',
  'ownedqty',
  'stock'
];

function reportProgress( onProgress, message ) {
  onProgress?.( { message } );
}

function loadImageFromFile( file ) {
  return new Promise( ( resolve, reject ) => {
    const image = new Image();
    const objectUrl = URL.createObjectURL( file );

    image.onload = () => {
      URL.revokeObjectURL( objectUrl );
      resolve( image );
    };

    image.onerror = () => {
      URL.revokeObjectURL( objectUrl );
      reject( new Error( `Failed to load image ${ file.name }` ) );
    };

    image.src = objectUrl;
  } );
}

function getSafeRegionSet( canvas, customRegions ) {
  return {
    cardName: normalizeRegion( customRegions?.cardName || cardNameRegion, canvas ),
    effectText: normalizeRegion( customRegions?.effectText || effectTextRegion, canvas )
  };
}

function normalizeHeaderCell( value ) {
  return normalizeText( value ).replace( /\s+/g, ' ' );
}

function matchesInventoryHeader( header, knownKeys ) {
  return knownKeys.some( key => header === key || header.includes( key ) || key.includes( header ) );
}

function looksLikeHeaderRow( row ) {
  if ( !Array.isArray( row ) ) {
    return false;
  }

  const normalizedCells = row
    .map( normalizeHeaderCell )
    .filter( Boolean );

  return normalizedCells.some( cell =>
    matchesInventoryHeader( cell, INVENTORY_NAME_KEYS ) ||
    matchesInventoryHeader( cell, INVENTORY_QTY_KEYS )
  );
}

function inferNameFromArrayRow( row ) {
  const candidates = row
    .map( cell => String( cell || '' ).trim() )
    .filter( cell => /[a-zA-Z]/.test( cell ) );

  if ( candidates.length === 0 ) {
    return '';
  }

  return candidates.sort( ( left, right ) => right.length - left.length )[ 0 ];
}

function inferQuantityFromRow( row, headers = [] ) {
  if ( Array.isArray( row ) && headers.length > 0 ) {
    for ( let index = 0; index < headers.length; index++ ) {
      if ( matchesInventoryHeader( headers[ index ], INVENTORY_QTY_KEYS ) ) {
        const numericValue = Number.parseInt( row[ index ], 10 );
        if ( Number.isFinite( numericValue ) ) {
          return numericValue;
        }
      }
    }
  }

  if ( Array.isArray( row ) ) {
    const numericCell = row.find( cell => /^\d+$/.test( String( cell || '' ).trim() ) );
    return numericCell ? Number.parseInt( numericCell, 10 ) : null;
  }

  return null;
}

export function normalizeInventory( inventoryRows = [] ) {
  if ( !Array.isArray( inventoryRows ) || inventoryRows.length === 0 ) {
    return [];
  }

  if ( inventoryRows.every( row =>
    row &&
    typeof row === 'object' &&
    !Array.isArray( row ) &&
    typeof row.normalizedName === 'string' &&
    typeof row.name === 'string'
  ) ) {
    return inventoryRows;
  }

  const headers = looksLikeHeaderRow( inventoryRows[ 0 ] )
    ? inventoryRows[ 0 ].map( normalizeHeaderCell )
    : [];
  const startIndex = headers.length > 0 ? 1 : 0;
  const normalizedEntries = [];

  for ( let rowIndex = startIndex; rowIndex < inventoryRows.length; rowIndex++ ) {
    const row = inventoryRows[ rowIndex ];
    if ( !Array.isArray( row ) ) {
      continue;
    }

    const trimmedRow = row.map( cell => String( cell || '' ).trim() );
    const fallbackName = inferNameFromArrayRow( trimmedRow );

    let name = fallbackName;
    if ( headers.length > 0 ) {
      const nameColumnIndex = headers.findIndex( header => matchesInventoryHeader( header, INVENTORY_NAME_KEYS ) );
      if ( nameColumnIndex >= 0 ) {
        name = trimmedRow[ nameColumnIndex ] || fallbackName;
      }
    }

    if ( !normalizeText( name ) ) {
      continue;
    }

    normalizedEntries.push( {
      id: `inventory-${ rowIndex }`,
      rowIndex,
      lineNumber: rowIndex + 1,
      name,
      normalizedName: normalizeText( name ),
      quantity: inferQuantityFromRow( trimmedRow, headers ),
      rawRow: trimmedRow
    } );
  }

  return normalizedEntries;
}

function hasPartialNameOverlap( left, right ) {
  return Boolean( left && right && ( left.includes( right ) || right.includes( left ) ) );
}

function rankQuotedName( candidate ) {
  const analysis = analyzeCardNameQuality( candidate );
  const words = candidate.split( ' ' ).filter( Boolean ).length;

  return analysis.score + ( words * 0.12 ) + Math.min( candidate.length / 24, 1 ) * 0.2;
}

function normalizeEffectBody( effectText = '' ) {
  let text = String( effectText || '' )
    .replace( /[“”]/g, '"' )
    .replace( /\s+/g, ' ' )
    .trim();

  const embeddedHeaderPattern = /^(?:[^A-Za-z]{0,8})?(?:[A-Z]{3,}\s*\/\s*){1,4}(?:NORMAL|EFFECT|SPELL|TRAP|LINK|RITUAL|FUSION|SYNCHRO|XYZ)\s*/i;
  if ( embeddedHeaderPattern.test( text ) ) {
    text = text.replace( embeddedHeaderPattern, '' ).trim();
  } else {
    const embeddedHeaderMatch = text.match( /(?:[A-Z]{3,}\s*\/\s*){1,4}(?:NORMAL|EFFECT|SPELL|TRAP|LINK|RITUAL|FUSION|SYNCHRO|XYZ)\s+/i );
    if ( embeddedHeaderMatch?.index >= 0 ) {
      const startIndex = embeddedHeaderMatch.index + embeddedHeaderMatch[ 0 ].length;
      const strippedText = text.slice( startIndex ).trim();
      if ( strippedText.length >= 24 ) {
        text = strippedText;
      }
    }
  }

  return text
    .replace( /\bATK\s*\/\s*[\d?]+\s*DEF\s*\/\s*[\d?]+\b.*$/i, '' )
    .replace( /\bLINK-\d+\b.*$/i, '' )
    .replace( /\bPendulum Effect\b.*$/i, '' )
    .replace( /\s+/g, ' ' )
    .trim();
}

function scoreQuotedSelfReferenceCandidate( candidate, leadingText, occurrences ) {
  const normalizedLeadingText = normalizeText( leadingText.slice( -100 ) );
  let score = rankQuotedName( candidate ) + ( ( occurrences || 1 ) - 1 ) * 0.18;

  if ( /(?:use|used|each|this)\s+effect\s+of$/.test( normalizedLeadingText ) ) {
    score += 1.2;
  }

  if ( /activate(?:\s+\d+)?$/.test( normalizedLeadingText ) || /you\s+can\s+only\s+activate(?:\s+\d+)?$/.test( normalizedLeadingText ) ) {
    score += 0.95;
  }

  if ( /except$/.test( normalizedLeadingText ) ) {
    score += 0.9;
  }

  if ( /(send|target|special\s+summon|add|equip|banish|discard)\s+\d*$/.test( normalizedLeadingText ) ) {
    score -= 0.7;
  }

  if ( /(monster|card)\s+you\s+control$/.test( normalizedLeadingText ) ) {
    score -= 0.45;
  }

  if ( candidate.split( ' ' ).filter( Boolean ).length < 2 ) {
    score -= 0.2;
  }

  return score;
}

function extractSelfReferenceName( effectText = '' ) {
  const safeText = String( effectText || '' ).replace( /[“”]/g, '"' );
  const anchoredPatterns = [
    /each effect of\s+"([^"]{3,60})"/i,
    /use this effect of\s+"([^"]{3,60})"/i,
    /use each effect of\s+"([^"]{3,60})"/i,
    /effect of\s+"([^"]{3,60})"/i,
    /activate\s+\d+\s+"([^"]{3,60})"/i,
    /activate\s+"([^"]{3,60})"/i,
    /except\s+"([^"]{3,60})"/i
  ];

  for ( const pattern of anchoredPatterns ) {
    const match = safeText.match( pattern );
    const candidate = cleanCardNameText( match?.[ 1 ] || '' );
    if ( analyzeCardNameQuality( candidate ).isUsable ) {
      return candidate;
    }
  }

  const quotedMatches = Array.from( safeText.matchAll( /"([^"]{3,60})"/g ) );
  if ( quotedMatches.length === 0 ) {
    return '';
  }

  const occurrenceCounts = new Map();
  for ( const match of quotedMatches ) {
    const candidate = cleanCardNameText( match[ 1 ] || '' );
    if ( candidate ) {
      occurrenceCounts.set( candidate, ( occurrenceCounts.get( candidate ) || 0 ) + 1 );
    }
  }

  const rankedCandidates = quotedMatches
    .map( match => {
      const candidate = cleanCardNameText( match[ 1 ] || '' );
      if ( !analyzeCardNameQuality( candidate ).isUsable ) {
        return null;
      }

      return {
        candidate,
        score: scoreQuotedSelfReferenceCandidate(
          candidate,
          safeText.slice( 0, match.index ),
          occurrenceCounts.get( candidate ) || 1
        )
      };
    } )
    .filter( Boolean )
    .sort( ( left, right ) => right.score - left.score );

  return rankedCandidates[ 0 ]?.score >= 0.9
    ? rankedCandidates[ 0 ].candidate
    : '';
}

function resolveRecognizedCardName( rawCardName, effectText ) {
  const rawAnalysis = analyzeCardNameQuality( rawCardName );
  const effectDerivedCardName = extractSelfReferenceName( effectText );
  const effectAnalysis = analyzeCardNameQuality( effectDerivedCardName );
  const shouldPreferEffectName = effectAnalysis.isUsable && (
    !rawAnalysis.isReliable ||
    !rawAnalysis.cleanedText ||
    calculateSimilarity( rawAnalysis.cleanedText, effectDerivedCardName ) >= 0.55
  );

  return {
    rawCardName: rawAnalysis.cleanedText,
    cardName: shouldPreferEffectName ? effectAnalysis.cleanedText : rawAnalysis.cleanedText,
    effectDerivedCardName: effectAnalysis.cleanedText,
    cardNameQuality: shouldPreferEffectName
      ? Math.max( rawAnalysis.score, effectAnalysis.score )
      : rawAnalysis.score,
    usedEffectDerivedCardName: shouldPreferEffectName
  };
}

function scoreInventoryEntry( entry, { cardName, matchedCardName, effectDerivedName } ) {
  const normalizedEntry = entry.normalizedName;
  const normalizedCardName = normalizeText( cardName );
  const normalizedMatchedCardName = normalizeText( matchedCardName );
  const normalizedDerivedName = normalizeText( effectDerivedName );

  const directNameScore = normalizedCardName
    ? calculateSimilarity( normalizedCardName, normalizedEntry )
    : 0;
  const matchedNameScore = normalizedMatchedCardName
    ? calculateSimilarity( normalizedMatchedCardName, normalizedEntry )
    : 0;
  const derivedNameScore = normalizedDerivedName
    ? calculateSimilarity( normalizedDerivedName, normalizedEntry )
    : 0;

  let score = Math.max( directNameScore, matchedNameScore * 0.995, derivedNameScore * 0.94 );
  let matchType = 'fuzzy';

  if ( normalizedMatchedCardName && normalizedMatchedCardName === normalizedEntry ) {
    score = 1;
    matchType = 'matched-card';
  } else if ( normalizedDerivedName && normalizedDerivedName === normalizedEntry ) {
    score = 0.97;
    matchType = 'effect-derived-exact';
  } else if ( normalizedCardName && normalizedCardName === normalizedEntry ) {
    score = 0.99;
    matchType = 'ocr-exact';
  } else if ( hasPartialNameOverlap( normalizedMatchedCardName, normalizedEntry ) ) {
    score = Math.max( score, 0.9 );
    matchType = 'matched-card-partial';
  } else if ( hasPartialNameOverlap( normalizedDerivedName, normalizedEntry ) ) {
    score = Math.max( score, 0.88 );
    matchType = 'effect-derived-partial';
  } else if ( hasPartialNameOverlap( normalizedCardName, normalizedEntry ) ) {
    score = Math.max( score, 0.85 );
    matchType = 'ocr-partial';
  }

  return { score, matchType };
}

export function findInventoryMatch(
  inventoryRows,
  { cardName = '', effectText = '', matchedCardName = '', effectDerivedName = '' } = {}
) {
  const inventory = normalizeInventory( inventoryRows );

  if ( inventory.length === 0 ) {
    return null;
  }

  const derivedName = effectDerivedName || extractSelfReferenceName( effectText );
  let bestMatch = null;
  let bestScore = 0;

  for ( const entry of inventory ) {
    const { score, matchType } = scoreInventoryEntry( entry, {
      cardName,
      matchedCardName,
      effectDerivedName: derivedName
    } );

    if ( score > bestScore ) {
      bestScore = score;
      bestMatch = {
        ...entry,
        matchType,
        score
      };
    }
  }

  const minimumScore = normalizeText( matchedCardName )
    ? 0.55
    : normalizeText( derivedName )
      ? 0.6
      : 0.68;

  return bestScore >= minimumScore ? bestMatch : null;
}

function isReliableInventoryHint( inventoryMatch, cardNameQuality, effectDerivedCardName ) {
  if ( !inventoryMatch ) {
    return false;
  }

  if (
    inventoryMatch.matchType === 'ocr-exact' ||
    inventoryMatch.matchType === 'effect-derived-exact'
  ) {
    return true;
  }

  if ( normalizeText( effectDerivedCardName ) ) {
    return inventoryMatch.score >= 0.72;
  }

  if ( cardNameQuality?.isReliable ) {
    return inventoryMatch.score >= 0.74;
  }

  return inventoryMatch.score >= 0.84;
}

function mapApiCard( card ) {
  return {
    id: card.id,
    name: card.name,
    desc: card.desc,
    type: card.type,
    race: card.race,
    archetype: card.archetype,
    atk: card.atk,
    def: card.def,
    level: card.level,
    set_codes: card.card_sets?.map( set => set.set_code ),
    card_prices: card.card_prices
  };
}

function extractPricesFromCard( card ) {
  const prices = card?.card_prices?.[ 0 ];

  if ( !prices ) {
    return null;
  }

  return {
    ebay: prices.ebay_price || '0.00',
    tcgplayer: prices.tcgplayer_price || '0.00',
    cardmarket: prices.cardmarket_price || '0.00'
  };
}

function scoreCardCandidate(
  card,
  { cardName = '', effectText = '', inventoryHintName = '', effectDerivedCardName = '', cardNameQuality = null }
) {
  const nameQuality = cardNameQuality || analyzeCardNameQuality( cardName );
  const exactName = normalizeText( cardName );
  const derivedName = normalizeText( effectDerivedCardName );
  const candidateName = normalizeText( card.name );
  const hintName = normalizeText( inventoryHintName );
  const effectCandidate = normalizeText( card.desc || '' );
  const exactEffect = normalizeText( normalizeEffectBody( effectText ) );

  const ocrNameScore = exactName ? calculateSimilarity( exactName, candidateName ) : 0;
  const derivedNameScore = derivedName ? calculateSimilarity( derivedName, candidateName ) : 0;
  const hintScore = hintName ? calculateSimilarity( hintName, candidateName ) : 0;
  const effectScore = exactEffect && effectCandidate
    ? calculateSimilarity( exactEffect.slice( 0, 180 ), effectCandidate.slice( 0, 320 ) )
    : 0;

  const strongestNameScore = Math.max(
    derivedNameScore,
    ocrNameScore * ( nameQuality.isReliable ? 1 : 0.72 )
  );

  let score = 0;
  if ( derivedName ) {
    score = ( strongestNameScore * 0.62 ) + ( effectScore * 0.28 ) + ( hintScore * 0.1 );
  } else if ( nameQuality.isReliable ) {
    score = ( strongestNameScore * 0.62 ) + ( effectScore * 0.28 ) + ( hintScore * 0.1 );
  } else {
    score = ( strongestNameScore * 0.25 ) + ( effectScore * 0.65 ) + ( hintScore * 0.1 );
  }

  let matchType = 'fuzzy';

  if ( derivedName && derivedName === candidateName ) {
    score = 0.995;
    matchType = 'effect-name';
  } else if ( exactName && exactName === candidateName ) {
    score = 1;
    matchType = 'ocr-exact';
  } else if ( hintName && hintName === candidateName ) {
    score = Math.max( score, ( nameQuality.isReliable || derivedName ) ? 0.95 : 0.88 );
    matchType = 'inventory-exact';
  } else if ( hasPartialNameOverlap( derivedName, candidateName ) ) {
    score = Math.max( score, 0.92 );
    matchType = 'effect-name-partial';
  } else if ( hasPartialNameOverlap( exactName, candidateName ) ) {
    score = Math.max( score, 0.88 );
    matchType = 'ocr-partial';
  } else if ( hasPartialNameOverlap( hintName, candidateName ) ) {
    score = Math.max( score, ( nameQuality.isReliable || derivedName ) ? 0.86 : 0.78 );
    matchType = 'inventory-partial';
  } else if ( effectScore >= ( derivedName || !nameQuality.isReliable ? 0.58 : 0.68 ) ) {
    score = Math.max( score, derivedName ? 0.82 : 0.74 );
    matchType = 'effect';
  }

  return { score, matchType };
}

function rankCandidates( cards, options ) {
  let bestMatch = null;
  let bestScore = 0;

  for ( const card of cards ) {
    const { score, matchType } = scoreCardCandidate( card, options );

    if ( score > bestScore ) {
      bestScore = score;
      bestMatch = {
        ...card,
        matchType,
        score
      };
    }
  }

  const nameQuality = options.cardNameQuality || analyzeCardNameQuality( options.cardName );
  const minimumScore = options.effectDerivedCardName || nameQuality.isReliable ? 0.4 : 0.52;

  return bestScore >= minimumScore ? bestMatch : null;
}

async function searchCardsViaApi( searchType, query, limit = 10 ) {
  if ( !normalizeText( query ) ) {
    return [];
  }

  const response = await fetch( '/api/yugioh/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify( {
      searchType,
      query,
      limit
    } )
  } );

  if ( !response.ok ) {
    throw new Error( `Card search failed (${ searchType }): ${ response.status }` );
  }

  const payload = await response.json();
  return Array.isArray( payload.data ) ? payload.data.map( mapApiCard ) : [];
}

function getEffectSearchSnippets( effectText ) {
  const normalized = normalizeText( normalizeEffectBody( effectText ) );
  if ( !normalized ) {
    return [];
  }

  const genericTokens = new Set( [
    'card',
    'cards',
    'monster',
    'monsters',
    'spell',
    'trap',
    'effect',
    'your',
    'this',
    'that',
    'turn',
    'when',
    'then',
    'once',
    'during',
    'from',
    'into',
    'with',
    'only',
    'used',
    'cannot',
    'control'
  ] );

  const baseTokens = normalized
    .split( ' ' )
    .filter( token => token.length > 2 );
  const distinctiveTokens = baseTokens.filter( token => !genericTokens.has( token ) );
  const windows = [
    distinctiveTokens.slice( 0, 8 ),
    distinctiveTokens.slice( 4, 12 ),
    baseTokens.slice( 8, 16 )
  ];

  const snippets = [];
  for ( const windowTokens of windows ) {
    const snippet = windowTokens.join( ' ' ).trim();
    if ( snippet.length >= 18 ) {
      snippets.push( snippet );
    }
  }

  return Array.from( new Set( snippets ) ).slice( 0, 3 );
}

async function fetchLiveMatchCandidates( {
  cardName,
  effectText,
  inventoryHintName,
  effectDerivedCardName,
  onProgress
} ) {
  const candidateMap = new Map();
  const searchQueue = [];

  if ( inventoryHintName ) {
    searchQueue.push( { type: 'exact', query: inventoryHintName, limit: 3 } );
    searchQueue.push( { type: 'name', query: inventoryHintName, limit: 10 } );
  }

  if ( effectDerivedCardName ) {
    searchQueue.push( { type: 'exact', query: effectDerivedCardName, limit: 3 } );
    searchQueue.push( { type: 'name', query: effectDerivedCardName, limit: 10 } );
  }

  if ( cardName ) {
    searchQueue.push( { type: 'exact', query: cardName, limit: 3 } );
    searchQueue.push( { type: 'name', query: cardName, limit: 15 } );
  }

  const effectQueries = getEffectSearchSnippets( effectText );
  for ( const effectQuery of effectQueries ) {
    searchQueue.push( { type: 'description', query: effectQuery, limit: 10 } );
  }

  const seenSearches = new Set();

  for ( const search of searchQueue ) {
    const searchKey = `${ search.type }::${ normalizeText( search.query ) }`;
    if ( seenSearches.has( searchKey ) ) {
      continue;
    }

    seenSearches.add( searchKey );
    reportProgress( onProgress, `📡 Searching live card data by ${ search.type }: "${ search.query }"` );

    try {
      const results = await searchCardsViaApi( search.type, search.query, search.limit );
      for ( const card of results ) {
        candidateMap.set( card.id || card.name, card );
      }
    } catch ( error ) {
      console.error( `Live card search failed for ${ search.type }:`, error );
    }
  }

  return Array.from( candidateMap.values() );
}

export async function findCardMatch(
  cardName,
  effectText,
  cardDatabase = [],
  inventoryRows = [],
  onProgress,
  options = {}
) {
  const effectDerivedCardName = cleanCardNameText( options.effectDerivedCardName || extractSelfReferenceName( effectText ) );
  const cardNameQuality = analyzeCardNameQuality( cardName );
  const inventoryHint = findInventoryMatch( inventoryRows, {
    cardName,
    effectText,
    effectDerivedName: effectDerivedCardName
  } );
  const inventoryHintName = isReliableInventoryHint( inventoryHint, cardNameQuality, effectDerivedCardName )
    ? inventoryHint?.name || ''
    : '';
  const candidateOptions = {
    cardName,
    effectText,
    inventoryHintName,
    effectDerivedCardName,
    cardNameQuality
  };
  const localMatch = rankCandidates( cardDatabase, candidateOptions );

  if ( localMatch ) {
    return localMatch;
  }

  const liveCandidates = await fetchLiveMatchCandidates( {
    cardName,
    effectText,
    inventoryHintName,
    effectDerivedCardName,
    onProgress
  } );

  return rankCandidates( liveCandidates, candidateOptions );
}

export function calculateMatchConfidence( cardName, effectText, match, inventoryMatch = null ) {
  if ( !match ) {
    return inventoryMatch ? Math.min( inventoryMatch.score, 0.85 ) : 0;
  }

  const normalizedEffectText = normalizeEffectBody( effectText );
  const cardNameSimilarity = cardName
    ? calculateSimilarity( cardName, match.name )
    : 0;
  const effectSimilarity = normalizedEffectText && match.desc
    ? calculateSimilarity( normalizedEffectText, match.desc )
    : 0;
  const inventorySimilarity = inventoryMatch?.name
    ? calculateSimilarity( inventoryMatch.name, match.name )
    : 0;

  if ( match.matchType === 'ocr-exact' ) {
    return 1;
  }

  if ( match.matchType === 'effect-name' ) {
    return 0.99;
  }

  if ( match.matchType === 'inventory-exact' ) {
    return Math.min(
      0.96,
      Math.max(
        match.score || 0,
        ( cardNameSimilarity * 0.35 ) + ( effectSimilarity * 0.4 ) + ( inventorySimilarity * 0.25 )
      )
    );
  }

  return Math.min(
    1,
    Math.max(
      match.score || 0,
      ( cardNameSimilarity * 0.5 ) + ( effectSimilarity * 0.32 ) + ( inventorySimilarity * 0.18 )
    )
  );
}

export async function processCardImage( file, cardDatabase, onProgress, customRegions = null, inventoryRows = [] ) {
  const startTime = Date.now();

  try {
    reportProgress( onProgress, `Processing ${ file.name }...` );

    const image = await loadImageFromFile( file );
    const canvas = createProcessingCanvas( image );
    const regions = getSafeRegionSet( canvas, customRegions );

    const rawCardNameText = await performOCR(
      canvas,
      regions.cardName,
      'Card Name',
      true,
      onProgress
    );

    const effectText = await performOCR(
      canvas,
      regions.effectText,
      'Effect Text',
      false,
      onProgress
    );

    const resolvedName = resolveRecognizedCardName( rawCardNameText, effectText );

    if ( resolvedName.usedEffectDerivedCardName && resolvedName.cardName ) {
      reportProgress( onProgress, `✨ Recovered card name from effect text: "${ resolvedName.cardName }"` );
    }

    const match = await findCardMatch(
      resolvedName.cardName,
      effectText,
      cardDatabase,
      inventoryRows,
      onProgress,
      {
        effectDerivedCardName: resolvedName.effectDerivedCardName
      }
    );
    const inventoryMatch = findInventoryMatch( inventoryRows, {
      cardName: resolvedName.cardName,
      effectText,
      matchedCardName: match?.name || '',
      effectDerivedName: resolvedName.effectDerivedCardName
    } );

    const prices = extractPricesFromCard( match ) || ( match ? await fetchCardPrices( match.name ) : null );

    return {
      filename: file.name,
      imageUrl: canvas.toDataURL( 'image/jpeg', 0.85 ),
      cardName: resolvedName.cardName,
      rawCardName: resolvedName.rawCardName,
      effectText,
      match,
      inventoryMatch,
      prices,
      confidence: calculateMatchConfidence( resolvedName.cardName, effectText, match, inventoryMatch ),
      processingTime: Date.now() - startTime
    };
  } catch ( error ) {
    console.error( `Error processing ${ file.name }:`, error );
    reportProgress( onProgress, `❌ Error processing ${ file.name }: ${ error.message }` );
    return null;
  }
}
