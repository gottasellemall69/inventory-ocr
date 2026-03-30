// Image utilities with Next.js API route integration for FreeImageHost
export async function uploadImageToFreeImageHost( file, filename ) {
  try {
    console.log( `📤 Preparing to upload: ${ filename || file.name }` );

    // Convert file to base64 data URL
    const imageData = await fileToBase64( file );

    // Upload via Next.js API route (API key is handled server-side)
    const response = await fetch( '/api/upload-image', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify( {
        imageData: imageData,
        filename: filename || file.name,
      } ),
    } );

    const result = await response.json();

    if ( !response.ok ) {
      throw new Error( result.error || `Upload failed: ${ response.status }` );
    }

    if ( !result.success || !result.imageUrl ) {
      throw new Error( 'Upload response missing image URL' );
    }

    console.log( `✅ Image uploaded successfully: ${ result.imageUrl }` );
    return {
      url: result.imageUrl,
      deleteUrl: result.deleteUrl,
      thumbnailUrl: result.thumbnailUrl
    };

  } catch ( error ) {
    console.error( `❌ Image upload failed for ${ filename || file.name }:`, error );
    throw error;
  }
}

// Convert file to base64 data URL
export function fileToBase64( file ) {
  return new Promise( ( resolve, reject ) => {
    const reader = new FileReader();
    reader.onload = () => resolve( reader.result );
    reader.onerror = () => reject( new Error( 'Failed to read file' ) );
    reader.readAsDataURL( file );
  } );
}

// Create canvas from image file and resize to target width
export function createCanvasFromImage( file, targetWidth = 800 ) {
  return new Promise( ( resolve, reject ) => {
    const img = new Image();
    const canvas = document.createElement( 'canvas' );
    const ctx = canvas.getContext( '2d' );

    img.onload = () => {
      // Calculate dimensions
      const scale = targetWidth / img.width;
      canvas.width = targetWidth;
      canvas.height = img.height * scale;

      // Use high quality rendering
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage( img, 0, 0, canvas.width, canvas.height );

      resolve( canvas );
    };

    img.onerror = () => {
      reject( new Error( `Failed to load image: ${ file.name }` ) );
    };

    img.src = URL.createObjectURL( file );
  } );
}

// Convert canvas to blob for uploading
export function canvasToBlob( canvas, quality = 0.8 ) {
  return new Promise( ( resolve ) => {
    canvas.toBlob( resolve, 'image/jpeg', quality );
  } );
}

// Create compressed data URL from file for local display
export function createImageDataUrl( file, maxWidth = 400, quality = 0.7 ) {
  return new Promise( ( resolve, reject ) => {
    const img = new Image();
    const canvas = document.createElement( 'canvas' );
    const ctx = canvas.getContext( '2d' );

    img.onload = () => {
      // Calculate dimensions
      const scale = Math.min( maxWidth / img.width, maxWidth / img.height, 1 );
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;

      // Draw and compress
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage( img, 0, 0, canvas.width, canvas.height );

      const dataUrl = canvas.toDataURL( 'image/jpeg', quality );
      resolve( dataUrl );
    };

    img.onerror = () => {
      reject( new Error( `Failed to load image: ${ file.name }` ) );
    };

    img.src = URL.createObjectURL( file );
  } );
}

// Validate image file
export function validateImageFile( file ) {
  const validTypes = [ 'image/jpeg', 'image/jpg', 'image/png', 'image/webp' ];
  const maxSize = 10 * 1024 * 1024; // 10MB

  if ( !validTypes.includes( file.type ) ) {
    throw new Error( `Invalid file type: ${ file.type }. Supported: ${ validTypes.join( ', ' ) }` );
  }

  if ( file.size > maxSize ) {
    throw new Error( `File too large: ${ ( file.size / 1024 / 1024 ).toFixed( 1 ) }MB. Max: 10MB` );
  }

  return true;
}

// Get image dimensions
export function getImageDimensions( file ) {
  return new Promise( ( resolve, reject ) => {
    const img = new Image();

    img.onload = () => {
      resolve( {
        width: img.width,
        height: img.height,
        aspectRatio: img.width / img.height
      } );
    };

    img.onerror = () => {
      reject( new Error( `Failed to load image: ${ file.name }` ) );
    };

    img.src = URL.createObjectURL( file );
  } );
}

// Compress image file
export async function compressImage( file, maxWidth = 800, quality = 0.8 ) {
  try {
    const canvas = await createCanvasFromImage( file, maxWidth );
    const blob = await canvasToBlob( canvas, quality );

    // Create a new File object from the blob
    const compressedFile = new File( [ blob ], file.name, {
      type: 'image/jpeg',
      lastModified: Date.now()
    } );

    return compressedFile;
  } catch ( error ) {
    console.error( 'Image compression failed:', error );
    return file; // Return original file if compression fails
  }
}

// Batch upload multiple images
export async function batchUploadImages( files, onProgress ) {
  const results = [];
  const total = files.length;

  for ( let i = 0; i < files.length; i++ ) {
    const file = files[ i ];

    try {
      if ( onProgress ) {
        onProgress( {
          current: i + 1,
          total: total,
          filename: file.name,
          status: 'uploading'
        } );
      }

      const uploadResult = await uploadImageToFreeImageHost( file, file.name );

      results.push( {
        filename: file.name,
        success: true,
        imageUrl: uploadResult.url,
        deleteUrl: uploadResult.deleteUrl,
        thumbnailUrl: uploadResult.thumbnailUrl
      } );

      if ( onProgress ) {
        onProgress( {
          current: i + 1,
          total: total,
          filename: file.name,
          status: 'completed',
          imageUrl: uploadResult.url
        } );
      }

    } catch ( error ) {
      results.push( {
        filename: file.name,
        success: false,
        error: error.message
      } );

      if ( onProgress ) {
        onProgress( {
          current: i + 1,
          total: total,
          filename: file.name,
          status: 'failed',
          error: error.message
        } );
      }
    }
  }

  return results;
}

// Test upload functionality
