import Tesseract from 'tesseract.js';
import { analyzeCardNameQuality, cleanCardNameText, normalizeText } from '@/lib/utils';

export const OCR_REFERENCE_WIDTH = 800;

// Regions are stored in the 800px-wide OCR reference space so they can be reused across images.
export const cardNameRegion = { left: 60, top: 70, width: 650, height: 160 };
export const effectTextRegion = { left: 60, top: 740, width: 680, height: 210 };

function clamp( value, min, max ) {
  return Math.min( Math.max( value, min ), max );
}

function reportProgress( onProgress, message ) {
  if ( typeof onProgress === 'function' ) {
    onProgress( { message } );
  }
}

export function getReferenceCanvasHeight( width, height ) {
  if ( !width || !height ) {
    return 0;
  }

  return Math.round( height * ( OCR_REFERENCE_WIDTH / width ) );
}

export function cleanOCR( text = '' ) {
  return String( text )
    .replace( /[|]/g, 'I' )
    .replace( /[`´]/g, '\'' )
    .replace( /[“”]/g, '"' )
    .replace( /[^\w\s\-,'".:!?()/]/g, ' ' )
    .replace( /\s+/g, ' ' )
    .trim();
}

export function normalizeRegion( region, canvas ) {
  if ( !canvas ) {
    return { ...region };
  }

  const safeWidth = Math.max( 1, Math.round( canvas.width || OCR_REFERENCE_WIDTH ) );
  const safeHeight = Math.max( 1, Math.round( canvas.height || 1 ) );

  const width = clamp( Math.round( region.width || 1 ), 1, safeWidth );
  const height = clamp( Math.round( region.height || 1 ), 1, safeHeight );
  const left = clamp( Math.round( region.left || 0 ), 0, safeWidth - width );
  const top = clamp( Math.round( region.top || 0 ), 0, safeHeight - height );

  return { left, top, width, height };
}

export function createProcessingCanvas( image ) {
  const canvas = document.createElement( 'canvas' );
  const context = canvas.getContext( '2d', { willReadFrequently: true } );
  const scale = OCR_REFERENCE_WIDTH / image.width;

  canvas.width = OCR_REFERENCE_WIDTH;
  canvas.height = Math.round( image.height * scale );

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage( image, 0, 0, canvas.width, canvas.height );

  return canvas;
}

function calculateLuminanceStats( imageData ) {
  const { data } = imageData;
  let min = 255;
  let max = 0;
  let total = 0;
  let pixels = 0;

  for ( let index = 0; index < data.length; index += 4 ) {
    const gray = Math.round( ( data[ index ] * 0.299 ) + ( data[ index + 1 ] * 0.587 ) + ( data[ index + 2 ] * 0.114 ) );
    min = Math.min( min, gray );
    max = Math.max( max, gray );
    total += gray;
    pixels++;
  }

  return {
    min,
    max,
    average: pixels > 0 ? total / pixels : 0
  };
}

function stretchContrast( gray, min, max, contrastBoost = 1.15 ) {
  const range = Math.max( max - min, 1 );
  const normalized = ( ( gray - min ) / range ) * 255;
  return clamp( Math.round( ( ( normalized - 128 ) * contrastBoost ) + 128 ), 0, 255 );
}

function applyPreprocessing( imageData, { threshold, invert = false, contrastBoost = 1.15, binary = true } ) {
  const { data } = imageData;
  const stats = calculateLuminanceStats( imageData );

  for ( let index = 0; index < data.length; index += 4 ) {
    const gray = Math.round( ( data[ index ] * 0.299 ) + ( data[ index + 1 ] * 0.587 ) + ( data[ index + 2 ] * 0.114 ) );
    const contrasted = stretchContrast( gray, stats.min, stats.max, contrastBoost );
    const output = binary
      ? ( contrasted >= threshold ? 255 : 0 )
      : contrasted;
    const value = invert ? 255 - output : output;

    data[ index ] = value;
    data[ index + 1 ] = value;
    data[ index + 2 ] = value;
  }
}

function copyRegionToCanvas( canvas, region, { padding = 12, upscale = 2 } = {} ) {
  const safeRegion = normalizeRegion( region, canvas );
  const paddedWidth = safeRegion.width + ( padding * 2 );
  const paddedHeight = safeRegion.height + ( padding * 2 );
  const extractedCanvas = document.createElement( 'canvas' );
  const extractedContext = extractedCanvas.getContext( '2d', { willReadFrequently: true } );

  extractedCanvas.width = Math.round( paddedWidth * upscale );
  extractedCanvas.height = Math.round( paddedHeight * upscale );

  extractedContext.fillStyle = '#ffffff';
  extractedContext.fillRect( 0, 0, extractedCanvas.width, extractedCanvas.height );
  extractedContext.imageSmoothingEnabled = true;
  extractedContext.imageSmoothingQuality = 'high';

  extractedContext.drawImage(
    canvas,
    safeRegion.left,
    safeRegion.top,
    safeRegion.width,
    safeRegion.height,
    padding * upscale,
    padding * upscale,
    safeRegion.width * upscale,
    safeRegion.height * upscale
  );

  return extractedCanvas;
}

function createVariantCanvas( canvas, variant ) {
  const variantCanvas = copyRegionToCanvas( canvas, variant.region, {
    padding: variant.padding,
    upscale: variant.upscale
  } );

  const context = variantCanvas.getContext( '2d', { willReadFrequently: true } );
  const maskRightRatio = variant.maskRightRatio || 0;
  const maskTopRatio = variant.maskTopRatio || 0;
  const maskBottomRatio = variant.maskBottomRatio || 0;

  if ( maskRightRatio > 0 || maskTopRatio > 0 || maskBottomRatio > 0 ) {
    context.fillStyle = '#ffffff';

    if ( maskRightRatio > 0 ) {
      const maskWidth = Math.round( variantCanvas.width * maskRightRatio );
      context.fillRect( variantCanvas.width - maskWidth, 0, maskWidth, variantCanvas.height );
    }

    if ( maskTopRatio > 0 ) {
      const maskHeight = Math.round( variantCanvas.height * maskTopRatio );
      context.fillRect( 0, 0, variantCanvas.width, maskHeight );
    }

    if ( maskBottomRatio > 0 ) {
      const maskHeight = Math.round( variantCanvas.height * maskBottomRatio );
      context.fillRect( 0, variantCanvas.height - maskHeight, variantCanvas.width, maskHeight );
    }
  }

  return variantCanvas;
}

function createAdjustedRegion( region, canvas, adjustments = {} ) {
  const safeRegion = normalizeRegion( region, canvas );

  return normalizeRegion( {
    left: safeRegion.left + ( adjustments.left || 0 ),
    top: safeRegion.top + ( adjustments.top || 0 ),
    width: Math.max( 80, safeRegion.width + ( adjustments.width || 0 ) ),
    height: Math.max( 36, safeRegion.height + ( adjustments.height || 0 ) )
  }, canvas );
}

function getRegionInkProfiles( canvas, region ) {
  const safeRegion = normalizeRegion( region, canvas );
  const context = canvas.getContext( '2d', { willReadFrequently: true } );
  const imageData = context.getImageData(
    safeRegion.left,
    safeRegion.top,
    safeRegion.width,
    safeRegion.height
  );
  const rowProfile = new Array( safeRegion.height ).fill( 0 );
  const columnProfile = new Array( safeRegion.width ).fill( 0 );

  for ( let y = 0; y < safeRegion.height; y++ ) {
    for ( let x = 0; x < safeRegion.width; x++ ) {
      const index = ( ( y * safeRegion.width ) + x ) * 4;
      const gray = Math.round(
        ( imageData.data[ index ] * 0.299 ) +
        ( imageData.data[ index + 1 ] * 0.587 ) +
        ( imageData.data[ index + 2 ] * 0.114 )
      );
      const ink = Math.max( 0, 235 - gray );

      rowProfile[ y ] += ink;
      columnProfile[ x ] += ink;
    }
  }

  return { safeRegion, rowProfile, columnProfile };
}

function findFocusedNameRegion( canvas, region ) {
  const { safeRegion, rowProfile, columnProfile } = getRegionInkProfiles( canvas, region );
  const maxSearchRow = Math.max( Math.round( safeRegion.height * 0.46 ), 1 );
  const windowHeight = clamp( Math.round( safeRegion.height * 0.24 ), 34, Math.max( 34, maxSearchRow ) );

  let bestRowStart = 0;
  let bestRowScore = -1;

  for ( let start = 0; start <= Math.max( maxSearchRow - windowHeight, 0 ); start++ ) {
    let score = 0;
    for ( let row = start; row < start + windowHeight; row++ ) {
      score += rowProfile[ row ] || 0;
    }

    if ( score > bestRowScore ) {
      bestRowScore = score;
      bestRowStart = start;
    }
  }

  const rowPadding = Math.round( safeRegion.height * 0.05 );
  const focusedTop = clamp( bestRowStart - rowPadding, 0, Math.max( safeRegion.height - 1, 0 ) );
  const focusedBottom = clamp(
    bestRowStart + windowHeight + rowPadding,
    focusedTop + 30,
    safeRegion.height
  );

  const maxColumnIndex = Math.max( Math.round( safeRegion.width * 0.88 ), 1 );
  const visibleColumns = columnProfile.slice( 0, maxColumnIndex );
  const averageColumnInk = visibleColumns.length > 0
    ? visibleColumns.reduce( ( total, value ) => total + value, 0 ) / visibleColumns.length
    : 0;
  const columnThreshold = averageColumnInk * 0.48;

  let leftColumn = 0;
  while ( leftColumn < visibleColumns.length && visibleColumns[ leftColumn ] < columnThreshold ) {
    leftColumn++;
  }

  let rightColumn = visibleColumns.length - 1;
  while ( rightColumn > leftColumn && visibleColumns[ rightColumn ] < columnThreshold ) {
    rightColumn--;
  }

  const columnPadding = Math.round( safeRegion.width * 0.025 );
  const focusedLeft = clamp( leftColumn - columnPadding, 0, safeRegion.width - 1 );
  const focusedRight = clamp(
    rightColumn + columnPadding,
    focusedLeft + 160,
    safeRegion.width
  );

  return normalizeRegion( {
    left: safeRegion.left + focusedLeft,
    top: safeRegion.top + focusedTop,
    width: focusedRight - focusedLeft,
    height: focusedBottom - focusedTop
  }, canvas );
}

function createCardNameRegionVariants( canvas, region ) {
  const focusedRegion = findFocusedNameRegion( canvas, region );

  return [
    {
      label: 'full-line',
      region: normalizeRegion( region, canvas ),
      padding: 20,
      upscale: 3.2,
      maskRightRatio: 0.1
    },
    {
      label: 'trimmed-right',
      region: createAdjustedRegion( region, canvas, {
        left: 6,
        top: 4,
        width: -86,
        height: -46
      } ),
      padding: 18,
      upscale: 3.8,
      maskRightRatio: 0.06,
      maskTopRatio: 0.08,
      maskBottomRatio: 0.12
    },
    {
      label: 'title-band',
      region: createAdjustedRegion( region, canvas, {
        left: -6,
        top: 6,
        width: -112,
        height: -92
      } ),
      padding: 18,
      upscale: 4.1,
      maskRightRatio: 0.08,
      maskTopRatio: 0.08,
      maskBottomRatio: 0.22
    },
    {
      label: 'name-line',
      region: createAdjustedRegion( region, canvas, {
        left: 0,
        top: 2,
        width: -104,
        height: -104
      } ),
      padding: 18,
      upscale: 4.4,
      maskRightRatio: 0.1,
      maskTopRatio: 0.06,
      maskBottomRatio: 0.26
    },
    {
      label: 'focused-band',
      region: focusedRegion,
      padding: 16,
      upscale: 4.4,
      maskRightRatio: 0.08,
      maskTopRatio: 0.06,
      maskBottomRatio: 0.24
    }
  ];
}

function createOCRPasses( canvas, region, isCardName ) {
  if ( isCardName ) {
    const passes = [];
    const regionVariants = createCardNameRegionVariants( canvas, region );

    for ( const variant of regionVariants ) {
      const baseCanvas = createVariantCanvas( canvas, variant );
      const baseContext = baseCanvas.getContext( '2d', { willReadFrequently: true } );
      const baseData = baseContext.getImageData( 0, 0, baseCanvas.width, baseCanvas.height );
      const stats = calculateLuminanceStats( baseData );
      const binaryThreshold = clamp( Math.round( stats.average * 0.91 ), 96, 186 );

      passes.push( {
        label: `${ variant.label }-binary`,
        canvas: baseCanvas,
        psm: 7,
        threshold: binaryThreshold,
        contrastBoost: 1.38,
        binary: true,
        invert: false
      } );

      passes.push( {
        label: `${ variant.label }-grayscale`,
        canvas: createVariantCanvas( canvas, variant ),
        psm: 7,
        threshold: binaryThreshold,
        contrastBoost: 1.22,
        binary: false,
        invert: false
      } );

      if ( variant.label !== 'full-line' ) {
        passes.push( {
          label: `${ variant.label }-single-word`,
          canvas: createVariantCanvas( canvas, variant ),
          psm: 8,
          threshold: clamp( binaryThreshold - 6, 90, 174 ),
          contrastBoost: 1.4,
          binary: true,
          invert: false
        } );

        passes.push( {
          label: `${ variant.label }-raw-line`,
          canvas: createVariantCanvas( canvas, {
            ...variant,
            upscale: variant.upscale + 0.2
          } ),
          psm: 13,
          threshold: clamp( binaryThreshold - 8, 90, 172 ),
          contrastBoost: 1.42,
          binary: true,
          invert: false
        } );

        passes.push( {
          label: `${ variant.label }-inverted`,
          canvas: createVariantCanvas( canvas, variant ),
          psm: 7,
          threshold: clamp( binaryThreshold - 14, 90, 170 ),
          contrastBoost: 1.34,
          binary: true,
          invert: true
        } );
      }
    }

    for ( const pass of passes ) {
      const context = pass.canvas.getContext( '2d', { willReadFrequently: true } );
      const imageData = context.getImageData( 0, 0, pass.canvas.width, pass.canvas.height );
      applyPreprocessing( imageData, pass );
      context.putImageData( imageData, 0, 0 );
    }

    return passes;
  }

  const baseCanvas = copyRegionToCanvas( canvas, region, {
    padding: 12,
    upscale: 2.5
  } );
  const baseContext = baseCanvas.getContext( '2d', { willReadFrequently: true } );
  const baseData = baseContext.getImageData( 0, 0, baseCanvas.width, baseCanvas.height );
  const stats = calculateLuminanceStats( baseData );
  const binaryThreshold = clamp( Math.round( stats.average * 0.98 ), 105, 190 );
  const passes = [
    {
      label: 'binary-effect',
      canvas: baseCanvas,
      psm: 6,
      threshold: binaryThreshold,
      contrastBoost: 1.2,
      binary: true,
      invert: false
    },
    {
      label: 'grayscale',
      canvas: copyRegionToCanvas( canvas, region, {
        padding: 12,
        upscale: 2.5
      } ),
      psm: 6,
      threshold: binaryThreshold,
      contrastBoost: 1.15,
      binary: false,
      invert: false
    }
  ];

  for ( const pass of passes ) {
    const context = pass.canvas.getContext( '2d', { willReadFrequently: true } );
    const imageData = context.getImageData( 0, 0, pass.canvas.width, pass.canvas.height );
    applyPreprocessing( imageData, pass );
    context.putImageData( imageData, 0, 0 );
  }

  return passes;
}

function scoreOCRResult( text, confidence, isCardName ) {
  if ( !text ) {
    return -1;
  }

  const safeConfidence = Number.isFinite( confidence ) ? confidence / 100 : 0;
  const quality = isCardName
    ? analyzeCardNameQuality( text )
    : null;
  const effectiveText = quality?.cleanedText || text;
  const lengthScore = isCardName
    ? Math.min( effectiveText.length / 18, 1 )
    : Math.min( effectiveText.length / 120, 1 );
  const wordPenalty = /[^a-zA-Z0-9\s\-,'".:!?()/]/.test( text ) ? -0.1 : 0;

  if ( isCardName ) {
    return ( safeConfidence * 0.45 ) + ( lengthScore * 0.2 ) + ( quality.score * 0.75 ) + wordPenalty;
  }

  return safeConfidence + ( lengthScore * 0.35 ) + wordPenalty;
}

export async function performOCR( canvas, region, label, isCardName = false, onProgress ) {
  const passes = createOCRPasses( canvas, region, isCardName );
  let bestText = '';
  let bestScore = -1;
  const candidateMap = new Map();

  reportProgress( onProgress, `🔍 Running OCR for ${ label }...` );

  for ( let passIndex = 0; passIndex < passes.length; passIndex++ ) {
    const pass = passes[ passIndex ];

    try {
      const result = await Tesseract.recognize( pass.canvas, 'eng', {
        tessedit_pageseg_mode: pass.psm,
        preserve_interword_spaces: '1',
        user_defined_dpi: '300',
        ...( isCardName ? {
          tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-,:&/:\'"!.() '
        } : {} ),
        logger: message => {
          if ( message.status === 'recognizing text' ) {
            reportProgress(
              onProgress,
              `🔍 OCR ${ label } (${ pass.label }) ${ Math.round( message.progress * 100 ) }%`
            );
          }
        }
      } );

      const cleanedText = cleanOCR( result.data.text || '' );
      const candidateText = isCardName
        ? cleanCardNameText( cleanedText )
        : cleanedText;
      const score = scoreOCRResult( candidateText, result.data.confidence, isCardName );

      if ( isCardName && candidateText ) {
        const candidateKey = normalizeText( candidateText );
        const currentCandidate = candidateMap.get( candidateKey ) || {
          text: candidateText,
          bestScore: -1,
          totalScore: 0,
          hits: 0
        };

        if ( score > currentCandidate.bestScore ) {
          currentCandidate.text = candidateText;
          currentCandidate.bestScore = score;
        }

        currentCandidate.totalScore += score;
        currentCandidate.hits += 1;
        candidateMap.set( candidateKey, currentCandidate );
      }

      if ( score > bestScore ) {
        bestScore = score;
        bestText = candidateText;
      }
    } catch ( error ) {
      console.error( `OCR pass failed for ${ label } (${ pass.label }):`, error );
    }
  }

  if ( isCardName && candidateMap.size > 0 ) {
    const bestCandidate = Array.from( candidateMap.values() )
      .map( candidate => ( {
        ...candidate,
        finalScore: candidate.bestScore + ( ( candidate.hits - 1 ) * 0.18 ) + ( ( candidate.totalScore / candidate.hits ) * 0.35 )
      } ) )
      .sort( ( left, right ) => right.finalScore - left.finalScore )[ 0 ];

    if ( bestCandidate && bestCandidate.finalScore >= bestScore ) {
      bestText = bestCandidate.text;
      bestScore = bestCandidate.finalScore;
    }
  }

  reportProgress( onProgress, `✅ OCR ${ label } result: "${ bestText }"` );
  return bestText;
}
