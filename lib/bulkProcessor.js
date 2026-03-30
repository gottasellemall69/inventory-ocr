import { normalizeInventory, processCardImage } from '@/lib/cardProcessing';

export async function startBulkProcessing({
  images,
  cardDatabase,
  inventory,
  settings,
  onProgress,
  onResult,
  onComplete
}) {
  const normalizedInventory = normalizeInventory( inventory );
  const requestedConcurrent = Math.max( Number( settings?.maxConcurrent ) || 1, 1 );
  const safeMaxConcurrent = Math.min( requestedConcurrent, 2 );
  const safeProcessingTimeoutMs = Math.max( Number( settings?.processingTimeoutMs ) || 180000, 180000 );
  const normalizedSettings = {
    ...settings,
    maxConcurrent: safeMaxConcurrent,
    processingTimeoutMs: safeProcessingTimeoutMs
  };

  const state = {
    isProcessing: true,
    isPaused: false,
    isStopped: false,
    processedCount: 0,
    matchedCount: 0,
    failedCount: 0,
    startTime: Date.now(),
    activeProcesses: new Set(),
    processQueue: [...images],
    processedFilenames: new Set()
  };

  const {
    maxConcurrent = safeMaxConcurrent,
    batchSize = 0,
    processingTimeoutMs = safeProcessingTimeoutMs,
    skipDuplicates = true,
    autoRetry = true,
    errorHandling = 'continue'
  } = normalizedSettings;

  try {
    console.log('🔥 NUCLEAR bulk processor starting...');

    if ( requestedConcurrent !== maxConcurrent ) {
      onProgress({
        message: `⚙️ Reducing concurrent OCR workers from ${requestedConcurrent} to ${maxConcurrent} to avoid browser overload`
      });
    }

    if ( safeProcessingTimeoutMs !== ( Number( settings?.processingTimeoutMs ) || 180000 ) ) {
      onProgress({
        message: `⚙️ Raising per-image timeout to ${Math.round( processingTimeoutMs / 1000 )}s minimum for OCR stability`
      });
    }
    
    // Filter duplicates if needed
    if (skipDuplicates) {
      state.processQueue = state.processQueue.filter(file => {
        if (state.processedFilenames.has(file.name)) {
          onProgress({ message: `Skipping duplicate: ${file.name}` });
          return false;
        }
        return true;
      });
    }

    // Process in batches if specified (0 means process all)
    if (batchSize > 0) {
      state.processQueue = state.processQueue.slice(0, Math.min(batchSize, state.processQueue.length));
    }

    onProgress({
      ...state,
      message: `🔥 NUCLEAR processing ${state.processQueue.length} images with ${maxConcurrent} concurrent processes (${Math.round(processingTimeoutMs / 1000)}s timeout per image)`
    });

    const results = [];

    // Get custom regions and global template if available
    const getCustomRegions = typeof window !== 'undefined' ? window.getCustomRegions : null;
    const regionsData = getCustomRegions ? getCustomRegions() : { customRegions: {}, globalRegions: null };
    const { customRegions, globalRegions } = regionsData;

    onProgress({
      message: `🔥 Region template: ${globalRegions ? 'Global template active' : 'Using default regions'}, ${Object.keys(customRegions).length} custom overrides`
    });

    // Start concurrent processing with COMPREHENSIVE error handling
    const promises = [];
    for (let i = 0; i < Math.min(maxConcurrent, state.processQueue.length); i++) {
      const promise = processNextImageSafely(state, cardDatabase, normalizedInventory, normalizedSettings, onProgress, onResult, results, customRegions, globalRegions, i);
      promises.push(promise);
    }

    console.log(`🔥 Started ${promises.length} concurrent processing threads`);

    await Promise.allSettled(promises); // Use allSettled to prevent any single failure from crashing everything
    
    console.log('🔥 All processing threads completed');
    onComplete(results);

  } catch (error) {
    console.error('❌ CRITICAL: Bulk processing error:', error);
    onProgress({ message: `❌ CRITICAL ERROR: ${error.message}` });
    onComplete([]);
  }
}

async function processNextImageSafely(state, cardDatabase, inventory, settings, onProgress, onResult, results, customRegions, globalRegions, threadId) {
  console.log(`🔥 Thread ${threadId} starting...`);
  
  try {
    while (state.processQueue.length > 0 && !state.isStopped) {
      // Wait if paused
      while (state.isPaused && !state.isStopped) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      if (state.isStopped) {
        console.log(`🔥 Thread ${threadId} stopped by user`);
        break;
      }

      const file = state.processQueue.shift();
      if (!file) {
        console.log(`🔥 Thread ${threadId} - no more files to process`);
        break;
      }

      const processId = `thread_${threadId}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      state.activeProcesses.add(processId);

      console.log(`🔥 Thread ${threadId} processing: ${file.name}`);

      try {
        // Determine which regions to use for this image
        const imageIndex = state.processedCount;
        let regionsToUse = null;

        if (customRegions[imageIndex]) {
          regionsToUse = customRegions[imageIndex];
          onProgress({ message: `🔥 Using custom regions for ${file.name}` });
        } else if (globalRegions) {
          regionsToUse = globalRegions;
          onProgress({ message: `🔥 Using global template for ${file.name}` });
        }

        // Process with comprehensive error handling
        const result = await processCardImageWithRetrySafely(
          file, 
          cardDatabase, 
          inventory,
          settings, 
          onProgress, 
          regionsToUse,
          processId
        );

        if (result) {
          results.push(result);
          onResult(result);

          if (result.match) {
            state.matchedCount++;
            const inventoryLineSuffix = Number.isFinite( result.inventoryMatch?.lineNumber )
              ? ` (inventory line ${ result.inventoryMatch.lineNumber })`
              : '';
            onProgress({ message: `✅ Thread ${threadId}: ${file.name} → ${result.match.name}${inventoryLineSuffix}` });
          } else {
            state.failedCount++;
            onProgress({ message: `⚠️ Thread ${threadId}: ${file.name} → No match (OCR: "${result.cardName}")` });
          }
        } else {
          state.failedCount++;
          onProgress({ message: `❌ Thread ${threadId}: ${file.name} → Processing failed` });
        }

        state.processedCount++;
        state.processedFilenames.add(file.name);

        onProgress({
          ...state,
          message: `🔥 Thread ${threadId} completed ${file.name}`
        });

      } catch (imageError) {
        console.error(`❌ Thread ${threadId} image processing error for ${file.name}:`, imageError);
        state.failedCount++;
        
        onProgress({
          ...state,
          message: `❌ Thread ${threadId} failed ${file.name}: ${imageError.message}`
        });

        // Handle error based on settings
        if (settings.errorHandling === 'pause') {
          state.isPaused = true;
          onProgress({ message: `⏸️ Thread ${threadId} paused due to error` });
          break;
        } else if (settings.errorHandling === 'stop') {
          state.isStopped = true;
          onProgress({ message: `⏹️ Thread ${threadId} stopped due to error` });
          break;
        }
        // Continue on error (default)
        
      } finally {
        state.activeProcesses.delete(processId);
      }
    }
    
    console.log(`🔥 Thread ${threadId} finished normally`);
    
  } catch (threadError) {
    console.error(`❌ CRITICAL: Thread ${threadId} crashed:`, threadError);
    onProgress({ message: `❌ CRITICAL: Thread ${threadId} crashed: ${threadError.message}` });
  }
}

async function processCardImageWithRetrySafely(file, cardDatabase, inventory, settings, onProgress, customRegions, processId, retryCount = 0) {
  const maxRetries = settings.autoRetry ? 2 : 0;
  const timeoutMs = Math.max(settings.processingTimeoutMs || 180000, 180000);
  let timeoutId;

  try {
    console.log(`🔥 ${processId}: Processing ${file.name} (attempt ${retryCount + 1})`);
    onProgress({
      message: `🔍 ${processId}: ${file.name} attempt ${retryCount + 1}/${maxRetries + 1} with ${Math.round(timeoutMs / 1000)}s timeout`
    });
    
    // Add timeout to prevent hanging
    const timeoutPromise = new Promise((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error(`Processing timeout (${Math.round(timeoutMs / 1000)}s)`)), timeoutMs);
    });
    
    const processingPromise = processCardImage(file, cardDatabase, onProgress, customRegions, inventory);
    
    const result = await Promise.race([processingPromise, timeoutPromise]);
    clearTimeout(timeoutId);
    
    console.log(`🔥 ${processId}: Successfully processed ${file.name}`);
    return result;
    
  } catch (error) {
    if (typeof timeoutId !== 'undefined') {
      clearTimeout(timeoutId);
    }
    console.error(`❌ ${processId}: Processing error for ${file.name} (attempt ${retryCount + 1}):`, error);
    
    if (retryCount < maxRetries) {
      onProgress({ message: `🔄 ${processId}: Retrying ${file.name} (${retryCount + 1}/${maxRetries})` });
      await new Promise(resolve => setTimeout(resolve, 2000)); // Wait 2 seconds before retry
      return await processCardImageWithRetrySafely(file, cardDatabase, inventory, settings, onProgress, customRegions, processId, retryCount + 1);
    }
    
    // All retries exhausted
    console.error(`❌ ${processId}: All retries exhausted for ${file.name}`);
    throw error;
  }
}
