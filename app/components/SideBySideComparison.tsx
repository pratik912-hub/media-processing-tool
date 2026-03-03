'use client';

import { useState, useRef, useEffect, useCallback } from 'react';

interface SideBySideComparisonProps {
  originalSrc: string;
  processedSrc: string;
  originalFilename: string;
  processedFilename: string;
  originalSize: number;
  processedSize: number;
  sizeReduction: number;
  ssimScore?: number | null;
  qualityLabel?: string | null;
  onDownload: () => void;
}

export default function SideBySideComparison({
  originalSrc,
  processedSrc,
  originalFilename,
  processedFilename,
  originalSize,
  processedSize,
  sizeReduction,
  ssimScore,
  qualityLabel,
  onDownload,
}: SideBySideComparisonProps) {
  const [zoom, setZoom] = useState(100);
  const [imageLoaded, setImageLoaded] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const originalImgRef = useRef<HTMLImageElement>(null);
  const processedImgRef = useRef<HTMLImageElement>(null);
  const originalContainerRef = useRef<HTMLDivElement>(null);
  const processedContainerRef = useRef<HTMLDivElement>(null);
  const [zoomOrigin, setZoomOrigin] = useState({ x: 0.5, y: 0.5 });

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
  };

  const getQualityColor = (label: string): string => {
    switch (label) {
      case 'Excellent': return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700';
      case 'Very Good': return 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300 border-green-300 dark:border-green-700';
      case 'Good':      return 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 border-blue-300 dark:border-blue-700';
      case 'Average':   return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300 border-yellow-300 dark:border-yellow-700';
      default:          return 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 border-red-300 dark:border-red-700';
    }
  };

  useEffect(() => {
    const originalImg = new Image();
    const processedImg = new Image();
    let loadedCount = 0;

    const checkLoaded = () => {
      loadedCount++;
      if (loadedCount === 2) {
        setImageLoaded(true);
      }
    };

    originalImg.onload = checkLoaded;
    processedImg.onload = checkLoaded;
    
    originalImg.src = originalSrc;
    processedImg.src = processedSrc;
  }, [originalSrc, processedSrc]);

  const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    const rect = target.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) {
      return;
    }
    
    e.preventDefault();
    e.stopPropagation();
    
    const relativeX = Math.max(0, Math.min(1, x / rect.width));
    const relativeY = Math.max(0, Math.min(1, y / rect.height));
    
    setZoomOrigin({ x: relativeX, y: relativeY });
    
    const delta = e.deltaY > 0 ? -5 : 5;
    setZoom((prev) => {
      const newZoom = Math.max(25, Math.min(500, prev + delta));
      return newZoom;
    });
  }, []);

  const handleZoomChange = useCallback((delta: number) => {
    setZoom((prev) => Math.max(25, Math.min(500, prev + delta)));
  }, []);

  const resetZoom = useCallback(() => {
    setZoom(100);
  }, []);

  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoomChange(10);
      } else if (e.key === '-') {
        e.preventDefault();
        handleZoomChange(-10);
      } else if (e.key === '0') {
        e.preventDefault();
        resetZoom();
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [handleZoomChange, resetZoom]);

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-lg p-4 shadow-sm">
      <div className="mb-4 flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="text-sm">
            <span className="text-zinc-600 dark:text-zinc-400">Before: </span>
            <span className="font-semibold text-zinc-800 dark:text-zinc-200">
              {formatFileSize(originalSize)}
            </span>
          </div>
          <div className="text-sm">
            <span className="text-zinc-600 dark:text-zinc-400">After: </span>
            <span className="font-semibold text-green-600 dark:text-green-400">
              {formatFileSize(processedSize)}
            </span>
          </div>
          <div className="text-sm">
            <span className="text-zinc-600 dark:text-zinc-400">Reduction: </span>
            <span
              className={`font-bold ${
                sizeReduction > 0
                  ? 'text-green-600 dark:text-green-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {sizeReduction > 0 ? '-' : '+'}
              {Math.abs(sizeReduction).toFixed(1)}%
            </span>
          </div>
          {ssimScore != null && qualityLabel && (
            <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold ${getQualityColor(qualityLabel)}`}>
              <span>Similarity (SSIM): {ssimScore.toFixed(2)}%</span>
              <span className="opacity-50">·</span>
              <span>{qualityLabel}</span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 border border-zinc-300 dark:border-zinc-700 rounded">
            <button
              onClick={() => handleZoomChange(-10)}
              className="px-2 py-1 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
              disabled={zoom <= 25}
            >
              −
            </button>
            <span className="px-2 py-1 text-sm text-zinc-600 dark:text-zinc-400 min-w-[60px] text-center">
              {zoom}%
            </span>
            <button
              onClick={() => handleZoomChange(10)}
              className="px-2 py-1 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
              disabled={zoom >= 500}
            >
              +
            </button>
            <button
              onClick={resetZoom}
              className="px-2 py-1 text-xs text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 border-l border-zinc-300 dark:border-zinc-700"
            >
              Reset
            </button>
          </div>
          <button
            onClick={onDownload}
            className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 text-sm"
          >
            Download
          </button>
        </div>
      </div>

      <div className="mb-2 text-xs text-zinc-500 dark:text-zinc-500">
        <div className="truncate">
          <span className="font-semibold">Original:</span> {originalFilename}
        </div>
        <div className="truncate">
          <span className="font-semibold">Processed:</span> {processedFilename}
        </div>
      </div>

      <div
        ref={containerRef}
        className="relative w-full bg-zinc-100 dark:bg-zinc-800 rounded-lg overflow-hidden"
        style={{ minHeight: '500px', height: '70vh', maxHeight: '900px', touchAction: 'none' }}
        data-image-container
        onWheel={(e) => {
          const target = e.target as HTMLElement;
          if (!target.closest('[data-image-container]')) {
            return;
          }
          e.stopPropagation();
        }}
      >
        {!imageLoaded && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-zinc-500 dark:text-zinc-400">Loading images...</div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-4 h-full p-4">
          <div 
            ref={originalContainerRef}
            className="relative flex items-center justify-center bg-white dark:bg-black rounded border border-zinc-300 dark:border-zinc-600 overflow-hidden"
            onWheel={handleWheel}
            style={{ overflow: 'hidden', touchAction: 'none' }}
            onMouseEnter={() => {
              if (containerRef.current) {
                containerRef.current.style.overflow = 'hidden';
              }
            }}
          >
            <div className="absolute top-2 left-2 bg-black/70 text-white px-2 py-1 rounded text-xs font-semibold z-10">
              BEFORE
            </div>
            <img
              ref={originalImgRef}
              src={originalSrc}
              alt="Original"
              className="max-w-full max-h-full w-auto h-auto object-contain pointer-events-none select-none"
              style={{
                transform: `scale(${zoom / 100})`,
                transformOrigin: `${zoomOrigin.x * 100}% ${zoomOrigin.y * 100}%`,
                imageRendering: 'auto',
                transition: zoom === 100 ? 'transform 0.2s' : 'none',
              }}
              draggable={false}
              onContextMenu={(e) => e.preventDefault()}
            />
            <div className="absolute bottom-2 left-2 right-2 bg-black/70 text-white px-2 py-1 rounded text-xs z-10">
              <div className="font-semibold truncate">{originalFilename}</div>
              <div>{formatFileSize(originalSize)}</div>
            </div>
          </div>

          <div 
            ref={processedContainerRef}
            className="relative flex items-center justify-center bg-white dark:bg-black rounded border border-zinc-300 dark:border-zinc-600 overflow-hidden"
            onWheel={handleWheel}
            style={{ overflow: 'hidden', touchAction: 'none' }}
            onMouseEnter={() => {
              if (containerRef.current) {
                containerRef.current.style.overflow = 'hidden';
              }
            }}
          >
            <div className="absolute top-2 right-2 bg-green-600/90 text-white px-2 py-1 rounded text-xs font-semibold z-10">
              AFTER
            </div>
            <img
              ref={processedImgRef}
              src={processedSrc}
              alt="Processed"
              className="max-w-full max-h-full w-auto h-auto object-contain pointer-events-none select-none"
              style={{
                transform: `scale(${zoom / 100})`,
                transformOrigin: `${zoomOrigin.x * 100}% ${zoomOrigin.y * 100}%`,
                imageRendering: 'auto',
                transition: zoom === 100 ? 'transform 0.2s' : 'none',
              }}
              draggable={false}
              onContextMenu={(e) => e.preventDefault()}
            />
            <div className="absolute bottom-2 left-2 right-2 bg-green-600/90 text-white px-2 py-1 rounded text-xs z-10">
              <div className="font-semibold truncate">{processedFilename}</div>
              <div>{formatFileSize(processedSize)}</div>
              <div className="mt-1">
                <span className="font-bold">
                  {sizeReduction > 0 ? '-' : '+'}
                  {Math.abs(sizeReduction).toFixed(1)}% reduction
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-2 text-xs text-center text-zinc-500 dark:text-zinc-500">
        Scroll with mouse wheel to zoom • Use +/- keys or buttons to zoom • Press 0 to reset zoom
      </div>
    </div>
  );
}

