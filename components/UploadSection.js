import { useEffect, useRef, useState } from 'react';
import Papa from 'papaparse';
import ImagePreviewGrid from './ImagePreviewGrid';

export default function UploadSection( {
  uploadedImages,
  setUploadedImages,
  inventory,
  setInventory,
  processingState
} ) {
  const [ batchInfo, setBatchInfo ] = useState( { show: false, count: 0, size: '' } );
  const [ dragActive, setDragActive ] = useState( false );
  const [ customRegions, setCustomRegions ] = useState( {} );
  const [ globalRegions, setGlobalRegions ] = useState( null );
  const fileInputRef = useRef( null );
  const csvInputRef = useRef( null );

  const handleImageFiles = ( files ) => {
    const imageFiles = Array.from( files ).filter( file =>
      file.type.startsWith( 'image/' )
    );

    setUploadedImages( imageFiles );
    updateBatchInfo( imageFiles );
    setCustomRegions( {} );

    console.log( `Selected ${ imageFiles.length } images` );
  };

  const handleCSVFile = ( e ) => {
    const file = e.target.files[ 0 ];
    if ( !file ) return;

    Papa.parse( file, {
      complete: ( results ) => {
        const filteredData = results.data.filter( row =>
          row.some( cell => cell && cell.trim() )
        );
        setInventory( filteredData );
        console.log( `Loaded ${ filteredData.length } items from inventory` );
      },
      error: ( error ) => {
        console.error( `CSV parse error: ${ error.message }` );
      }
    } );
  };

  const updateBatchInfo = ( images ) => {
    if ( images.length > 0 ) {
      const totalSize = images.reduce( ( sum, file ) => sum + file.size, 0 );
      const sizeText = totalSize < 1024 * 1024
        ? `${ ( totalSize / 1024 ).toFixed( 1 ) } KB`
        : `${ ( totalSize / 1024 / 1024 ).toFixed( 1 ) } MB`;

      setBatchInfo( {
        show: true,
        count: images.length,
        size: sizeText
      } );
    } else {
      setBatchInfo( { show: false, count: 0, size: '' } );
    }
  };

  const clearBatchImages = () => {
    setUploadedImages( [] );
    setCustomRegions( {} );
    setBatchInfo( { show: false, count: 0, size: '' } );
    if ( fileInputRef.current ) fileInputRef.current.value = '';
    console.log( 'Cleared all images from batch' );
  };

  const clearGlobalTemplate = () => {
    setGlobalRegions( null );
    setCustomRegions( {} );
    console.log( 'Cleared global region template' );
  };

  const handleDrop = ( e ) => {
    e.preventDefault();
    setDragActive( false );
    handleImageFiles( e.dataTransfer.files );
  };

  const handleDragOver = ( e ) => {
    e.preventDefault();
    setDragActive( true );
  };

  const handleDragLeave = ( e ) => {
    e.preventDefault();
    setDragActive( false );
  };

  const handleRegionsUpdate = ( imageIndex, regions, allRegions = null ) => {
    if ( allRegions !== null ) {
      setCustomRegions( allRegions );
    } else if ( imageIndex !== null && regions !== null ) {
      console.log( `Updating custom regions for image ${ imageIndex }:`, regions );
      setCustomRegions( prev => ( {
        ...prev,
        [ imageIndex ]: regions
      } ) );
    }
  };

  const handleGlobalRegionsUpdate = ( regions ) => {
    console.log( 'Updating global region template:', regions );
    setGlobalRegions( regions );
  };

  useEffect( () => {
    if ( typeof window === 'undefined' ) {
      return undefined;
    }

    window.getCustomRegions = () => ( {
      customRegions,
      globalRegions
    } );

    return () => {
      delete window.getCustomRegions;
    };
  }, [ customRegions, globalRegions ] );

  return (
    <section className="surface-panel section-enter">
      <div className="section-heading">
        <div>
          <span className="section-label">Intake</span>
          <h2 className="section-title">Load scans and region templates</h2>
          <p className="section-copy">
            Bring in inventory data, stage your card images, and keep one clean OCR template across the batch.
          </p>
        </div>

        <div className="inline-meta">
          <span className="neutral-chip">
            <span className="status-dot"></span>
            <strong>{ uploadedImages.length }</strong> scans
          </span>
          <span className="neutral-chip">
            <span className="status-dot success"></span>
            <strong>{ inventory.length }</strong> inventory rows
          </span>
          <span className="neutral-chip">
            <span className="status-dot warning"></span>
            { globalRegions ? 'Template active' : 'Default regions' }
          </span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="surface-inset">
          <label className="control-label">Inventory CSV</label>
          <input
            ref={ csvInputRef }
            type="file"
            accept=".csv"
            onChange={ handleCSVFile }
            disabled={ processingState.isProcessing }
            className="field-shell"
          />
          <p className="control-hint">
            Optional, but useful when you want OCR output cross-checked against your own list.
          </p>
        </div>

        <div
          onClick={ () => !processingState.isProcessing && fileInputRef.current?.click() }
          onDrop={ handleDrop }
          onDragOver={ handleDragOver }
          onDragLeave={ handleDragLeave }
          className={ `dropzone ${ dragActive ? 'active' : '' } ${ processingState.isProcessing ? 'disabled' : '' }` }
        >
          <div className="dropzone-mark">+</div>
          <h3 className="dropzone-title">
            { processingState.isProcessing ? 'OCR in progress' : 'Drop card images here' }
          </h3>
          <p className="dropzone-copy">
            Use a single batch of JPG, PNG, or WebP files. Click anywhere in this panel to browse manually.
          </p>
          <input
            ref={ fileInputRef }
            type="file"
            multiple
            accept="image/*"
            onChange={ ( e ) => handleImageFiles( e.target.files ) }
            disabled={ processingState.isProcessing }
            className="hidden"
          />
        </div>
      </div>

      { batchInfo.show && (
        <div className="batch-band mt-6">
          <div className="inline-meta">
            <span className="neutral-chip">
              <strong>{ batchInfo.count }</strong> selected
            </span>
            <span className="neutral-chip">
              <strong>{ batchInfo.size }</strong> total size
            </span>
            <span className="neutral-chip">
              <strong>{ Object.keys( customRegions ).length }</strong> custom regions
            </span>
            { globalRegions && (
              <span className="neutral-chip">
                <span className="status-dot success"></span>
                shared template on
              </span>
            ) }
          </div>

          <div className="button-row">
            { globalRegions && (
              <button
                onClick={ clearGlobalTemplate }
                disabled={ processingState.isProcessing }
                className="button-ghost"
              >
                Clear template
              </button>
            ) }
            <button
              onClick={ clearBatchImages }
              disabled={ processingState.isProcessing }
              className="button-secondary"
            >
              Clear images
            </button>
          </div>
        </div>
      ) }

      <ImagePreviewGrid
        images={ uploadedImages }
        onImagesUpdate={ setUploadedImages }
        customRegions={ customRegions }
        onRegionsUpdate={ handleRegionsUpdate }
        isProcessing={ processingState.isProcessing }
        globalRegions={ globalRegions }
        onGlobalRegionsUpdate={ handleGlobalRegionsUpdate }
      />

      { uploadedImages.length > 0 && (
        <div className="grid gap-4 mt-6 md:grid-cols-2">
          <div className="surface-inset">
            <h3 className="control-label">Region Strategy</h3>
            <p className="control-hint mt-0">
              Set one clean template on the first useful scan. Keep the name band tight and trim the effect region to text only.
            </p>
          </div>
          <div className="surface-inset">
            <h3 className="control-label">Status Labels</h3>
            <p className="control-hint mt-0">
              Custom means the scan has its own OCR bounds. Template means it inherits the shared setup. Default falls back to built-in regions.
            </p>
          </div>
        </div>
      ) }
    </section>
  );
}
