export function logProgress( message ) {
  const timestamp = new Date().toLocaleTimeString();
  console.log( `[${ timestamp }] ${ message }` );

  // If there's a log element, update it
  if ( typeof document !== 'undefined' ) {
    const log = document.getElementById( 'progressLog' );
    if ( log ) {
      log.innerHTML += `<div>[${ timestamp }] ${ message }</div>`;
      log.scrollTop = log.scrollHeight;
    }
  }
}

function clamp( value, min, max ) {
  return Math.min( Math.max( value, min ), max );
}

export function normalizeText( value = '' ) {
  return String( value )
    .normalize( 'NFKD' )
    .replace( /[\u0300-\u036f]/g, '' )
    .replace( /[^a-zA-Z0-9]+/g, ' ' )
    .toLowerCase()
    .replace( /\s+/g, ' ' )
    .trim();
}

export function cleanCardNameText( value = '' ) {
  const compact = String( value )
    .replace( /[`´]/g, '\'' )
    .replace( /[“”]/g, '"' )
    .replace( /\s+/g, ' ' )
    .trim();

  return compact
    .replace( /^(?:[|Il1]\s+)+(?!$)/g, '' )
    .replace( /^(?:[|Il1])(?=[A-Z]\.)/g, '' )
    .replace( /(?:\s+[|Il1])+$/g, '' )
    .replace( /^\W+/, '' )
    .replace( /\W+$/, '' )
    .replace( /\s+([,.:!?')])/g, '$1' )
    .replace( /([("'`])\s+/g, '$1' )
    .replace( /\s{2,}/g, ' ' )
    .trim();
}

export function analyzeCardNameQuality( value = '' ) {
  const cleanedText = cleanCardNameText( value );
  const compact = cleanedText.replace( /\s/g, '' );
  const tokens = cleanedText.split( ' ' ).filter( Boolean );
  const letters = ( compact.match( /[A-Za-z]/g ) || [] ).length;
  const digits = ( compact.match( /\d/g ) || [] ).length;
  const nonAlphanumeric = ( compact.match( /[^A-Za-z0-9]/g ) || [] ).length;
  const singleCharNoiseTokens = tokens.filter( token => /^[|Il1]$/.test( token ) ).length;
  const shortOrNumericTokens = tokens.filter( token => token.length <= 2 || /\d/.test( token ) ).length;
  const multiLetterTokens = tokens.filter( token => ( token.match( /[A-Za-z]/g ) || [] ).length >= 2 ).length;
  const alphaRatio = compact.length > 0 ? letters / compact.length : 0;
  const tokenReliability = tokens.length > 0 ? multiLetterTokens / tokens.length : 0;
  const digitRatio = compact.length > 0 ? digits / compact.length : 0;
  const uppercaseLetters = ( cleanedText.match( /[A-Z]/g ) || [] ).length;
  const lowercaseLetters = ( cleanedText.match( /[a-z]/g ) || [] ).length;
  const uppercaseRatio = ( uppercaseLetters + lowercaseLetters ) > 0
    ? uppercaseLetters / ( uppercaseLetters + lowercaseLetters )
    : 0;

  let penalty = 0;
  let bonus = 0;

  if ( cleanedText.length < 3 ) {
    penalty += 0.55;
  }

  if ( cleanedText.length > 8 && !/[AEIOUYaeiouy]/.test( cleanedText ) ) {
    penalty += 0.18;
  }

  if ( alphaRatio < 0.55 ) {
    penalty += 0.28;
  }

  if ( tokenReliability < 0.34 && tokens.length > 2 ) {
    penalty += 0.22;
  }

  if ( singleCharNoiseTokens > 0 && ( singleCharNoiseTokens / Math.max( tokens.length, 1 ) ) >= 0.34 ) {
    penalty += 0.28;
  }

  if ( shortOrNumericTokens > 0 && ( shortOrNumericTokens / Math.max( tokens.length, 1 ) ) >= 0.4 ) {
    penalty += 0.18;
  }

  if ( nonAlphanumeric > Math.max( letters, 1 ) ) {
    penalty += 0.2;
  }

  if ( digitRatio > 0.45 ) {
    penalty += 0.12;
  }

  if ( /[^A-Za-z0-9]{3,}/.test( compact ) ) {
    penalty += 0.15;
  }

  if ( tokens.length > 2 ) {
    const suffixTokens = tokens.slice( 1 );
    const suspiciousSuffixRatio = suffixTokens.filter( token => token.length <= 2 || /\d/.test( token ) ).length / Math.max( suffixTokens.length, 1 );
    if ( suspiciousSuffixRatio >= 0.5 ) {
      penalty += 0.22;
    }
  }

  if ( tokens.length === 1 && letters >= 5 && digitRatio === 0 ) {
    bonus += 0.08;
  }

  if ( uppercaseRatio >= 0.8 && lowercaseLetters > 0 && tokens.length <= 2 ) {
    bonus += 0.05;
  }

  const score = clamp(
    0.18 +
      ( Math.min( cleanedText.length / 18, 1 ) * 0.18 ) +
      ( alphaRatio * 0.34 ) +
      ( tokenReliability * 0.22 ) +
      ( Math.max( 0, 1 - digitRatio ) * 0.08 ) +
      bonus -
      penalty,
    0,
    1
  );

  return {
    cleanedText,
    score,
    isUsable: score >= 0.4,
    isReliable: score >= 0.58
  };
}

export function tokenizeText( value = '' ) {
  return normalizeText( value )
    .split( ' ' )
    .filter( token => token.length > 1 );
}

function createBigrams( value ) {
  const text = normalizeText( value ).replace( /\s/g, '' );

  if ( text.length < 2 ) {
    return text ? [ text ] : [];
  }

  const bigrams = [];
  for ( let index = 0; index < text.length - 1; index++ ) {
    bigrams.push( text.slice( index, index + 2 ) );
  }

  return bigrams;
}

export function calculateDiceCoefficient( text1, text2 ) {
  const bigrams1 = createBigrams( text1 );
  const bigrams2 = createBigrams( text2 );

  if ( bigrams1.length === 0 || bigrams2.length === 0 ) {
    return 0;
  }

  const counts = new Map();
  for ( const bigram of bigrams1 ) {
    counts.set( bigram, ( counts.get( bigram ) || 0 ) + 1 );
  }

  let matches = 0;
  for ( const bigram of bigrams2 ) {
    const currentCount = counts.get( bigram ) || 0;
    if ( currentCount > 0 ) {
      matches++;
      counts.set( bigram, currentCount - 1 );
    }
  }

  return ( 2 * matches ) / ( bigrams1.length + bigrams2.length );
}

export function calculateSimilarity( text1, text2 ) {
  const normalized1 = normalizeText( text1 );
  const normalized2 = normalizeText( text2 );

  if ( !normalized1 || !normalized2 ) {
    return 0;
  }

  const words1 = tokenizeText( normalized1 );
  const words2 = tokenizeText( normalized2 );

  const wordSet2 = new Set( words2 );
  let wordMatches = 0;

  for ( const word of words1 ) {
    if ( wordSet2.has( word ) ) {
      wordMatches++;
      continue;
    }

    const partialMatch = words2.some( candidate =>
      candidate.includes( word ) ||
      word.includes( candidate ) ||
      calculateDiceCoefficient( word, candidate ) >= 0.75
    );

    if ( partialMatch ) {
      wordMatches++;
    }
  }

  const tokenScore = wordMatches / Math.max( words1.length, 1 );
  const charScore = calculateDiceCoefficient( normalized1, normalized2 );

  if ( normalized1.includes( normalized2 ) || normalized2.includes( normalized1 ) ) {
    return Math.max( tokenScore, charScore, 0.92 );
  }

  return ( tokenScore * 0.7 ) + ( charScore * 0.3 );
}

export function formatFileSize( bytes ) {
  if ( bytes < 1024 ) return `${ bytes } B`;
  if ( bytes < 1024 * 1024 ) return `${ ( bytes / 1024 ).toFixed( 1 ) } KB`;
  return `${ ( bytes / 1024 / 1024 ).toFixed( 1 ) } MB`;
}

export function formatDuration( milliseconds ) {
  const seconds = milliseconds / 1000;
  if ( seconds < 60 ) return `${ seconds.toFixed( 1 ) }s`;
  const minutes = Math.floor( seconds / 60 );
  const remainingSeconds = Math.floor( seconds % 60 );
  return `${ minutes }m ${ remainingSeconds }s`;
}

export function generateUniqueId() {
  return `${ Date.now() }-${ Math.random().toString( 36 ).substr( 2, 9 ) }`;
}

export function debounce( func, wait ) {
  let timeout;
  return function executedFunction( ...args ) {
    const later = () => {
      clearTimeout( timeout );
      func( ...args );
    };
    clearTimeout( timeout );
    timeout = setTimeout( later, wait );
  };
}

export function sanitizeFilename( filename ) {
  return filename.replace( /[^a-z0-9\.\-_]/gi, '_' ).toLowerCase();
}

export function validateImageFile( file ) {
  const validTypes = [ 'image/jpeg', 'image/jpg', 'image/png', 'image/webp' ];
  const maxSize = 10 * 1024 * 1024; // 10MB

  if ( !validTypes.includes( file.type ) ) {
    throw new Error( `Invalid file type: ${ file.type }` );
  }

  if ( file.size > maxSize ) {
    throw new Error( `File too large: ${ formatFileSize( file.size ) }` );
  }

  return true;
}
