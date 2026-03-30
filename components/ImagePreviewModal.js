import { useState, useRef, useEffect } from 'react';
import { cardNameRegion, effectTextRegion, OCR_REFERENCE_WIDTH } from '@/lib/ocrUtils';

export default function ImagePreviewModal({ 
  isOpen, 
  onClose, 
  imageFile, 
  onRegionsConfirmed,
  initialRegions 
}) {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const [image, setImage] = useState(null);
  const [scale, setScale] = useState(1);
  const [regions, setRegions] = useState({
    cardName: { ...cardNameRegion },
    effectText: { ...effectTextRegion }
  });
  const [selectedRegion, setSelectedRegion] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [regionStart, setRegionStart] = useState({ left: 0, top: 0, width: 0, height: 0 });
  const [hasChanges, setHasChanges] = useState(false);
  const [originalRegions, setOriginalRegions] = useState(null);

  const getReferenceBounds = () => {
    if (!image?.width || !image?.height) {
      return { width: OCR_REFERENCE_WIDTH, height: 0 };
    }

    const referenceHeight = image.height * (OCR_REFERENCE_WIDTH / image.width);
    return {
      width: OCR_REFERENCE_WIDTH,
      height: referenceHeight
    };
  };

  const getCanvasRegionScale = () => {
    const canvas = canvasRef.current;
    return canvas ? canvas.width / OCR_REFERENCE_WIDTH : 1;
  };

  const toReferencePoint = (canvasPoint) => {
    const scaleToCanvas = getCanvasRegionScale();
    return {
      x: canvasPoint.x / scaleToCanvas,
      y: canvasPoint.y / scaleToCanvas
    };
  };

  // Initialize regions when modal opens or initialRegions changes
  useEffect(() => {
    if (isOpen) {
      const defaultRegions = {
        cardName: { ...cardNameRegion },
        effectText: { ...effectTextRegion }
      };
      
      const regionsToUse = initialRegions || defaultRegions;
      
      console.log('Modal: Loading regions:', regionsToUse);
      setRegions({
        cardName: { ...regionsToUse.cardName },
        effectText: { ...regionsToUse.effectText }
      });
      
      // Store original regions for comparison
      setOriginalRegions({
        cardName: { ...regionsToUse.cardName },
        effectText: { ...regionsToUse.effectText }
      });
      
      setSelectedRegion(null);
      setHasChanges(false);
    }
  }, [isOpen, initialRegions]);

  // Track changes to regions - IMPROVED CHANGE DETECTION
  useEffect(() => {
    if (isOpen && originalRegions) {
      const regionsChanged = 
        Math.abs(regions.cardName.left - originalRegions.cardName.left) > 1 ||
        Math.abs(regions.cardName.top - originalRegions.cardName.top) > 1 ||
        Math.abs(regions.cardName.width - originalRegions.cardName.width) > 1 ||
        Math.abs(regions.cardName.height - originalRegions.cardName.height) > 1 ||
        Math.abs(regions.effectText.left - originalRegions.effectText.left) > 1 ||
        Math.abs(regions.effectText.top - originalRegions.effectText.top) > 1 ||
        Math.abs(regions.effectText.width - originalRegions.effectText.width) > 1 ||
        Math.abs(regions.effectText.height - originalRegions.effectText.height) > 1;

      if (regionsChanged !== hasChanges) {
        setHasChanges(regionsChanged);
        console.log('Modal: Changes detected:', regionsChanged);
        console.log('Current regions:', regions);
        console.log('Original regions:', originalRegions);
      }
    }
  }, [regions, originalRegions, isOpen, hasChanges]);

  // Load image when modal opens
  useEffect(() => {
    if (isOpen && imageFile) {
      const img = new Image();
      const objectUrl = URL.createObjectURL(imageFile);

      img.onload = () => {
        setImage(img);
        // Calculate scale to fit canvas container
        const maxWidth = 700;
        const maxHeight = 400;
        const scaleX = maxWidth / img.width;
        const scaleY = maxHeight / img.height;
        const newScale = Math.min(scaleX, scaleY, 1); // Don't scale up
        setScale(newScale);
      };
      img.src = objectUrl;

      return () => {
        URL.revokeObjectURL(objectUrl);
      };
    }

    return undefined;
  }, [isOpen, imageFile]);

  // Draw canvas
  useEffect(() => {
    if (image && canvasRef.current) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      
      canvas.width = image.width * scale;
      canvas.height = image.height * scale;
      
      // Clear canvas
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      
      // Draw image
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      
      // Draw regions
      drawRegions(ctx);
    }
  }, [image, scale, regions, selectedRegion]);

  const drawRegions = (ctx) => {
    // Draw card name region
    drawRegion(ctx, regions.cardName, 'cardName', '#3B82F6', 'Card Name');
    
    // Draw effect text region
    drawRegion(ctx, regions.effectText, 'effectText', '#10B981', 'Effect Text');
  };

  const drawRegion = (ctx, region, regionKey, color, label) => {
    const isSelected = selectedRegion === regionKey;
    const scaleToCanvas = getCanvasRegionScale();

    // Scale region coordinates
    const scaledRegion = {
      left: region.left * scaleToCanvas,
      top: region.top * scaleToCanvas,
      width: region.width * scaleToCanvas,
      height: region.height * scaleToCanvas
    };
    
    // Draw region rectangle
    ctx.strokeStyle = color;
    ctx.lineWidth = isSelected ? 3 : 2;
    ctx.setLineDash(isSelected ? [] : [8, 4]);
    ctx.strokeRect(scaledRegion.left, scaledRegion.top, scaledRegion.width, scaledRegion.height);
    
    // Draw semi-transparent fill
    ctx.fillStyle = color + (isSelected ? '30' : '15');
    ctx.fillRect(scaledRegion.left, scaledRegion.top, scaledRegion.width, scaledRegion.height);
    
    // Draw label background
    ctx.fillStyle = color;
    const labelPadding = 4;
    const labelHeight = 20;
    ctx.fillRect(scaledRegion.left, scaledRegion.top - labelHeight, 120, labelHeight);
    
    // Draw label text
    ctx.fillStyle = 'white';
    ctx.font = 'bold 12px Arial';
    ctx.fillText(label, scaledRegion.left + labelPadding, scaledRegion.top - labelPadding);
    
    // Draw resize handles if selected
    if (isSelected) {
      drawResizeHandles(ctx, scaledRegion, color);
    }
    
    // Reset line dash
    ctx.setLineDash([]);
  };

  const drawResizeHandles = (ctx, region, color) => {
    const handleSize = 10;
    ctx.fillStyle = color;
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 2;
    
    // Corner handles
    const handles = [
      { x: region.left, y: region.top, cursor: 'nw-resize' }, // Top-left
      { x: region.left + region.width, y: region.top, cursor: 'ne-resize' }, // Top-right
      { x: region.left, y: region.top + region.height, cursor: 'sw-resize' }, // Bottom-left
      { x: region.left + region.width, y: region.top + region.height, cursor: 'se-resize' }, // Bottom-right
    ];
    
    handles.forEach(handle => {
      ctx.fillRect(handle.x - handleSize/2, handle.y - handleSize/2, handleSize, handleSize);
      ctx.strokeRect(handle.x - handleSize/2, handle.y - handleSize/2, handleSize, handleSize);
    });
  };

  const getMousePos = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height)
    };
  };

  const isPointInRegion = (point, region) => {
    const scaleToCanvas = getCanvasRegionScale();
    const scaledRegion = {
      left: region.left * scaleToCanvas,
      top: region.top * scaleToCanvas,
      width: region.width * scaleToCanvas,
      height: region.height * scaleToCanvas
    };
    
    return point.x >= scaledRegion.left && 
           point.x <= scaledRegion.left + scaledRegion.width &&
           point.y >= scaledRegion.top && 
           point.y <= scaledRegion.top + scaledRegion.height;
  };

  const isPointOnHandle = (point, region) => {
    const scaleToCanvas = getCanvasRegionScale();
    const scaledRegion = {
      left: region.left * scaleToCanvas,
      top: region.top * scaleToCanvas,
      width: region.width * scaleToCanvas,
      height: region.height * scaleToCanvas
    };
    
    const handleSize = 10;
    const handles = [
      { x: scaledRegion.left, y: scaledRegion.top, type: 'tl' },
      { x: scaledRegion.left + scaledRegion.width, y: scaledRegion.top, type: 'tr' },
      { x: scaledRegion.left, y: scaledRegion.top + scaledRegion.height, type: 'bl' },
      { x: scaledRegion.left + scaledRegion.width, y: scaledRegion.top + scaledRegion.height, type: 'br' },
    ];
    
    for (const handle of handles) {
      if (Math.abs(point.x - handle.x) <= handleSize/2 && 
          Math.abs(point.y - handle.y) <= handleSize/2) {
        return handle.type;
      }
    }
    return null;
  };

  const handleMouseDown = (e) => {
    e.preventDefault();
    const mousePos = getMousePos(e);
    const referenceMousePos = toReferencePoint(mousePos);
    
    // Check if clicking on a resize handle first
    for (const [regionKey, region] of Object.entries(regions)) {
      if (selectedRegion === regionKey) {
        const handleType = isPointOnHandle(mousePos, region);
        if (handleType) {
          setIsResizing(handleType);
          setIsDragging(false);
          setDragStart(referenceMousePos);
          setRegionStart({ ...region });
          return;
        }
      }
    }
    
    // Check if clicking inside a region for dragging
    let clickedRegion = null;
    for (const [regionKey, region] of Object.entries(regions)) {
      if (isPointInRegion(mousePos, region)) {
        clickedRegion = regionKey;
        break;
      }
    }
    
    if (clickedRegion) {
      setSelectedRegion(clickedRegion);
      setIsDragging(true);
      setIsResizing(false);
      setDragStart(referenceMousePos);
      setRegionStart({ ...regions[clickedRegion] });
    } else {
      // Clicking outside any region
      setSelectedRegion(null);
      setIsDragging(false);
      setIsResizing(false);
    }
  };

  const handleMouseMove = (e) => {
    if (!isDragging && !isResizing) return;
    
    e.preventDefault();
    const referenceMousePos = toReferencePoint(getMousePos(e));
    const deltaX = referenceMousePos.x - dragStart.x;
    const deltaY = referenceMousePos.y - dragStart.y;
    const referenceBounds = getReferenceBounds();
    
    if (isDragging && selectedRegion) {
      // Move region
      const newLeft = Math.max(0, Math.min(regionStart.left + deltaX, referenceBounds.width - regionStart.width));
      const newTop = Math.max(0, Math.min(regionStart.top + deltaY, referenceBounds.height - regionStart.height));
      
      setRegions(prev => ({
        ...prev,
        [selectedRegion]: {
          ...prev[selectedRegion],
          left: newLeft,
          top: newTop
        }
      }));
    } else if (isResizing && selectedRegion) {
      // Resize region
      setRegions(prev => {
        const region = regionStart;
        let newRegion = { ...region };
        
        switch (isResizing) {
          case 'tl': // Top-left
            newRegion.left = Math.max(0, Math.min(region.left + deltaX, region.left + region.width - 50));
            newRegion.top = Math.max(0, Math.min(region.top + deltaY, region.top + region.height - 30));
            newRegion.width = region.width - (newRegion.left - region.left);
            newRegion.height = region.height - (newRegion.top - region.top);
            break;
          case 'tr': // Top-right
            newRegion.top = Math.max(0, Math.min(region.top + deltaY, region.top + region.height - 30));
            newRegion.width = Math.max(50, Math.min(region.width + deltaX, referenceBounds.width - region.left));
            newRegion.height = region.height - (newRegion.top - region.top);
            break;
          case 'bl': // Bottom-left
            newRegion.left = Math.max(0, Math.min(region.left + deltaX, region.left + region.width - 50));
            newRegion.width = region.width - (newRegion.left - region.left);
            newRegion.height = Math.max(30, Math.min(region.height + deltaY, referenceBounds.height - region.top));
            break;
          case 'br': // Bottom-right
            newRegion.width = Math.max(50, Math.min(region.width + deltaX, referenceBounds.width - region.left));
            newRegion.height = Math.max(30, Math.min(region.height + deltaY, referenceBounds.height - region.top));
            break;
        }
        
        // Ensure region stays within image bounds
        newRegion.left = Math.max(0, Math.min(newRegion.left, referenceBounds.width - newRegion.width));
        newRegion.top = Math.max(0, Math.min(newRegion.top, referenceBounds.height - newRegion.height));
        
        return {
          ...prev,
          [selectedRegion]: newRegion
        };
      });
    }
  };

  const handleMouseUp = (e) => {
    e.preventDefault();
    setIsDragging(false);
    setIsResizing(false);
  };

  // Handle mouse cursor changes
  const handleMouseHover = (e) => {
    if (isDragging || isResizing) return;
    
    const mousePos = getMousePos(e);
    let cursor = 'default';
    
    // Check for resize handles
    if (selectedRegion) {
      const handleType = isPointOnHandle(mousePos, regions[selectedRegion]);
      if (handleType) {
        switch (handleType) {
          case 'tl':
          case 'br':
            cursor = 'nw-resize';
            break;
          case 'tr':
          case 'bl':
            cursor = 'ne-resize';
            break;
        }
      }
    }
    
    // Check for draggable regions
    if (cursor === 'default') {
      for (const [regionKey, region] of Object.entries(regions)) {
        if (isPointInRegion(mousePos, region)) {
          cursor = 'move';
          break;
        }
      }
    }
    
    if (canvasRef.current) {
      canvasRef.current.style.cursor = cursor;
    }
  };

  const resetRegions = () => {
    const defaultRegions = {
      cardName: { ...cardNameRegion },
      effectText: { ...effectTextRegion }
    };
    
    setRegions(defaultRegions);
    setSelectedRegion(null);
    console.log('Modal: Reset to default regions');
  };

  const handleSaveChanges = () => {
    console.log('Modal: Saving changes - regions:', regions);
    
    // Call the callback with the current regions
    if (onRegionsConfirmed) {
      onRegionsConfirmed(regions);
    }
    
    // Update original regions to match current (so hasChanges becomes false)
    setOriginalRegions({
      cardName: { ...regions.cardName },
      effectText: { ...regions.effectText }
    });
    
    setHasChanges(false);
    
    // Close the modal
    onClose();
  };

  const handleCancel = () => {
    console.log('Modal: Cancelled - reverting changes');
    
    // Reset to original regions if there were changes
    if (hasChanges && originalRegions) {
      setRegions({
        cardName: { ...originalRegions.cardName },
        effectText: { ...originalRegions.effectText }
      });
    }
    
    onClose();
  };

  // Prevent closing if there are unsaved changes
  const handleCloseAttempt = () => {
    if (hasChanges) {
      const shouldClose = window.confirm(
        'You have unsaved changes to the OCR regions. Are you sure you want to close without saving?'
      );
      if (shouldClose) {
        handleCancel();
      }
    } else {
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(20,16,12,0.58)] p-4 backdrop-blur-sm">
      <div className="w-full max-w-6xl h-[90vh] flex flex-col rounded-[2rem] border border-[rgba(70,58,47,0.16)] bg-[rgba(248,244,239,0.86)] shadow-[0_32px_100px_rgba(31,24,18,0.24)] backdrop-blur-2xl">
        
        {/* FIXED HEADER */}
        <div className="flex-shrink-0 p-6 border-b border-[rgba(70,58,47,0.12)]">
          <div className="flex items-center justify-between">
            <div>
              <span className="section-label">OCR editor</span>
              <h2 className="text-3xl font-semibold mb-2 tracking-[-0.03em]">Adjust OCR regions</h2>
              <p className="text-[color:var(--ink-700)]">
                Click a region to select it, drag to reposition it, and use the corner handles to tighten the crop.
              </p>
              {initialRegions && !hasChanges && (
                <p className="text-sm text-[color:var(--success)] mt-2">
                  Using your saved regions
                </p>
              )}
              {hasChanges && (
                <p className="text-sm text-[color:var(--warning)] mt-2 font-semibold">
                  Unsaved changes detected. Save before closing if you want to keep this template.
                </p>
              )}
            </div>
            <button
              onClick={handleCloseAttempt}
              aria-label="Close OCR region editor"
              className="button-ghost w-11 h-11 p-0 rounded-full text-3xl font-semibold"
            >
              ×
            </button>
          </div>
        </div>

        {/* SCROLLABLE CONTENT AREA */}
        <div className="flex-1 overflow-y-auto">
          
          {/* Canvas Container */}
          <div className="p-6 flex justify-center bg-[rgba(255,255,255,0.24)]">
            <div ref={containerRef} className="relative">
              <canvas
                ref={canvasRef}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseHover}
                onMouseUp={handleMouseUp}
                className="rounded-[1.4rem] border border-[rgba(70,58,47,0.16)] shadow-[0_18px_45px_rgba(42,34,26,0.14)]"
                style={{ 
                  cursor: 'default',
                  maxWidth: '100%',
                  height: 'auto'
                }}
              />
              {/* Mouse move handler overlay */}
              {(isDragging || isResizing) && (
                <div
                  className="fixed inset-0 z-10"
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                  style={{ cursor: isDragging ? 'move' : 'nw-resize' }}
                />
              )}
            </div>
          </div>

          {/* Region Info */}
          <div className="px-6 py-4 bg-[rgba(255,255,255,0.2)]">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div 
                className={`p-4 rounded-[1.2rem] border cursor-pointer transition-all ${
                  selectedRegion === 'cardName' 
                    ? 'border-blue-500 bg-blue-50/80 shadow-md' 
                    : 'border-[rgba(70,58,47,0.12)] bg-white/40 hover:border-blue-300'
                }`} 
                onClick={() => setSelectedRegion('cardName')}
              >
                <h4 className="font-semibold text-blue-700 mb-2 flex items-center">
                  <div className="w-4 h-4 bg-blue-500 rounded mr-2"></div>
                  Card Name Region
                </h4>
                <div className="text-sm text-[color:var(--ink-700)] space-y-1">
                  <p>Position: ({Math.round(regions.cardName.left)}, {Math.round(regions.cardName.top)})</p>
                  <p>Size: {Math.round(regions.cardName.width)} × {Math.round(regions.cardName.height)}</p>
                </div>
              </div>
              
              <div 
                className={`p-4 rounded-[1.2rem] border cursor-pointer transition-all ${
                  selectedRegion === 'effectText' 
                    ? 'border-green-500 bg-green-50/80 shadow-md' 
                    : 'border-[rgba(70,58,47,0.12)] bg-white/40 hover:border-green-300'
                }`} 
                onClick={() => setSelectedRegion('effectText')}
              >
                <h4 className="font-semibold text-green-700 mb-2 flex items-center">
                  <div className="w-4 h-4 bg-green-500 rounded mr-2"></div>
                  Effect Text Region
                </h4>
                <div className="text-sm text-[color:var(--ink-700)] space-y-1">
                  <p>Position: ({Math.round(regions.effectText.left)}, {Math.round(regions.effectText.top)})</p>
                  <p>Size: {Math.round(regions.effectText.width)} × {Math.round(regions.effectText.height)}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Instructions */}
          <div className="px-6 py-4 border-t border-[rgba(70,58,47,0.12)] bg-[rgba(255,255,255,0.18)]">
            <div className="text-sm text-[color:var(--ink-700)]">
              <p className="font-semibold mb-2 text-[color:var(--ink-950)]">How to use</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <ul className="space-y-1">
                  <li>• <strong>Select:</strong> Click on a region or info box to select it</li>
                  <li>• <strong>Move:</strong> Click and drag the region to reposition</li>
                  <li>• <strong>Resize:</strong> Drag the corner handles to adjust size</li>
                </ul>
                <ul className="space-y-1">
                  <li>• <strong>Blue region:</strong> Position over card name area</li>
                  <li>• <strong>Green region:</strong> Position over effect text area</li>
                  <li>• <strong>Precision:</strong> Make regions tight around text</li>
                </ul>
              </div>
            </div>
          </div>

          {/* Additional Save Reminder */}
          {hasChanges && (
            <div className="mx-6 mb-4 p-4 rounded-[1.2rem] border border-[rgba(154,119,81,0.28)] bg-[rgba(154,119,81,0.12)]">
              <div className="flex items-center text-[color:var(--warning)]">
                <span className="text-xl mr-3">!</span>
                <div>
                  <p className="font-semibold">Unsaved changes detected</p>
                  <p className="text-sm">Your region adjustments will be lost unless you save them below.</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* FIXED FOOTER - ALWAYS VISIBLE */}
        <div className="flex-shrink-0 p-6 border-t border-[rgba(70,58,47,0.12)] bg-[rgba(255,255,255,0.28)]">
          <div className="flex justify-between items-center">
            <button
              onClick={resetRegions}
              className="button-ghost"
            >
              Reset to default
            </button>
            
            <div className="flex gap-3">
              <button
                onClick={handleCancel}
                className="button-secondary"
              >
                Cancel
              </button>
              
              {/* MAIN SAVE BUTTON - ALWAYS VISIBLE AND PROMINENT */}
              <button
                onClick={handleSaveChanges}
                className={`button-primary px-8 text-base ${
                  hasChanges 
                    ? 'ring-4 ring-[rgba(154,119,81,0.16)]'
                    : ''
                }`}
              >
                {hasChanges ? (
                  <span className="flex items-center">
                    <span className="ml-2">Save changes</span>
                  </span>
                ) : (
                  <span className="flex items-center">
                    <span className="ml-2">Confirm regions</span>
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
