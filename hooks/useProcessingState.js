import { useState, useCallback } from 'react';

export function useProcessingState() {
  const [processingState, setProcessingState] = useState({
    isProcessing: false,
    isPaused: false,
    isStopped: false,
    processedCount: 0,
    matchedCount: 0,
    failedCount: 0,
    startTime: null,
    activeProcesses: new Set(),
    processQueue: [],
    processedFilenames: new Set()
  });

  const updateProcessingState = useCallback((updates) => {
    setProcessingState(prev => {
      // Handle Set objects properly
      const newState = { ...prev };
      
      Object.keys(updates).forEach(key => {
        if (key === 'activeProcesses' && updates[key] instanceof Set) {
          newState[key] = new Set(updates[key]);
        } else if (key === 'processedFilenames' && updates[key] instanceof Set) {
          newState[key] = new Set(updates[key]);
        } else {
          newState[key] = updates[key];
        }
      });
      
      return newState;
    });
  }, []);

  const resetProcessingState = useCallback(() => {
    setProcessingState({
      isProcessing: false,
      isPaused: false,
      isStopped: false,
      processedCount: 0,
      matchedCount: 0,
      failedCount: 0,
      startTime: null,
      activeProcesses: new Set(),
      processQueue: [],
      processedFilenames: new Set()
    });
  }, []);

  return {
    processingState,
    updateProcessingState,
    resetProcessingState
  };
}