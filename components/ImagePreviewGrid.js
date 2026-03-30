import { useEffect, useState } from 'react';
import ImagePreviewModal from './ImagePreviewModal';

export default function ImagePreviewGrid( {
  images,
  onImagesUpdate,
  customRegions,
  onRegionsUpdate,
  isProcessing,
  globalRegions,
  onGlobalRegionsUpdate
} ) {
  const [ selectedImageIndex, setSelectedImageIndex ] = useState( null );
  const [ previewModalOpen, setPreviewModalOpen ] = useState( false );
  const [ previewUrls, setPreviewUrls ] = useState( [] );

  useEffect( () => {
    const nextPreviewUrls = images.map( file => URL.createObjectURL( file ) );
    setPreviewUrls( nextPreviewUrls );

    return () => {
      nextPreviewUrls.forEach( url => URL.revokeObjectURL( url ) );
    };
  }, [ images ] );

  const openPreview = ( index ) => {
    setSelectedImageIndex( index );
    setPreviewModalOpen( true );
  };

  const handleRegionsConfirmed = ( regions ) => {
    if ( selectedImageIndex !== null ) {
      onRegionsUpdate( selectedImageIndex, regions );
      onGlobalRegionsUpdate( regions );
    }
  };

  const removeImage = ( index ) => {
    const newImages = images.filter( ( _, imageIndex ) => imageIndex !== index );
    onImagesUpdate( newImages );

    const newRegions = { ...customRegions };
    delete newRegions[ index ];

    const reindexedRegions = {};
    Object.entries( newRegions ).forEach( ( [ oldIndex, regions ] ) => {
      const numericOldIndex = parseInt( oldIndex );
      if ( numericOldIndex > index ) {
        reindexedRegions[ numericOldIndex - 1 ] = regions;
      } else {
        reindexedRegions[ oldIndex ] = regions;
      }
    } );

    onRegionsUpdate( null, null, reindexedRegions );
  };

  const formatFileSize = ( bytes ) => {
    if ( bytes < 1024 ) return `${ bytes } B`;
    if ( bytes < 1024 * 1024 ) return `${ ( bytes / 1024 ).toFixed( 1 ) } KB`;
    return `${ ( bytes / 1024 / 1024 ).toFixed( 1 ) } MB`;
  };

  const getRegionsForImage = ( index ) => {
    if ( customRegions[ index ] ) {
      return customRegions[ index ];
    }

    if ( globalRegions ) {
      return globalRegions;
    }

    return null;
  };

  if ( images.length === 0 ) {
    return null;
  }

  return (
    <>
      <div className="mt-6">
        <div className="section-heading">
          <div>
            <span className="section-label">Preview</span>
            <h3 className="text-2xl font-semibold m-0">Image staging</h3>
            <p className="section-copy">
              Open any scan to tune its OCR regions, or let the shared template carry the batch.
            </p>
          </div>

          <div className="inline-meta">
            { globalRegions && (
              <span className="neutral-chip">
                <span className="status-dot success"></span>
                template active
              </span>
            ) }
            <span className="neutral-chip">Click a scan to tune OCR bands</span>
          </div>
        </div>

        <div className="preview-grid">
          { images.map( ( file, index ) => (
            <div key={ `${ file.name }-${ index }` } className="preview-tile group">
              <div
                className="preview-image cursor-pointer"
                onClick={ () => !isProcessing && openPreview( index ) }
              >
                { previewUrls[ index ] && (
                  <img
                    src={ previewUrls[ index ] }
                    alt={ file.name }
                    loading="lazy"
                    decoding="async"
                  />
                ) }

                <div className="preview-overlay">
                  <span className="neutral-chip text-white border-white/20 bg-white/10">
                    Tune regions
                  </span>
                </div>

                <div className="absolute top-3 left-3 flex flex-col gap-2">
                  { customRegions[ index ] && (
                    <span className="neutral-chip text-xs">Custom</span>
                  ) }
                  { !customRegions[ index ] && globalRegions && (
                    <span className="neutral-chip text-xs">Template</span>
                  ) }
                  { !customRegions[ index ] && !globalRegions && (
                    <span className="neutral-chip text-xs">Default</span>
                  ) }
                </div>

                { isProcessing && (
                  <div className="absolute inset-0 flex items-center justify-center bg-[rgba(22,18,14,0.46)] backdrop-blur-[2px]">
                    <div className="inline-flex items-center gap-3 rounded-full border border-white/10 bg-[rgba(0,0,0,0.18)] px-4 py-2 text-sm text-white">
                      <div className="spinner"></div>
                      Processing
                    </div>
                  </div>
                ) }
              </div>

              <div className="preview-meta">
                <strong title={ file.name }>{ file.name }</strong>
                <span>{ formatFileSize( file.size ) }</span>
              </div>

              { !isProcessing && (
                <button
                  onClick={ ( event ) => {
                    event.stopPropagation();
                    removeImage( index );
                  } }
                  className="button-danger absolute top-3 right-3 min-h-0 px-3 py-2 text-xs opacity-0 group-hover:opacity-100"
                >
                  Remove
                </button>
              ) }
            </div>
          ) ) }
        </div>

        <div className="summary-band mt-5">
          <div className="inline-meta">
            <span className="neutral-chip">
              <strong>{ images.length }</strong> images selected
            </span>
            <span className="neutral-chip">
              <strong>{ Object.keys( customRegions ).length }</strong> custom overrides
            </span>
            <span className="neutral-chip">
              total size <strong>{ formatFileSize( images.reduce( ( sum, file ) => sum + file.size, 0 ) ) }</strong>
            </span>
          </div>
        </div>
      </div>

      <ImagePreviewModal
        isOpen={ previewModalOpen }
        onClose={ () => setPreviewModalOpen( false ) }
        imageFile={ selectedImageIndex !== null ? images[ selectedImageIndex ] : null }
        onRegionsConfirmed={ handleRegionsConfirmed }
        initialRegions={ selectedImageIndex !== null ? getRegionsForImage( selectedImageIndex ) : null }
      />
    </>
  );
}
