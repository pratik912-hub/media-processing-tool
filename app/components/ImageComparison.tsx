'use client';

import { useState, useRef, useEffect, useCallback } from 'react';

interface ImageComparisonProps {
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

export default function ImageComparison({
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
}: ImageComparisonProps) {
  const [sliderPosition, setSliderPosition] = useState(50);
  const [isDragging, setIsDragging] = useState(false);
  const [zoom, setZoom] = useState(100);
  const containerRef = useRef<HTMLDivElement>(null);
  const originalImgRef = useRef<HTMLImageElement>(null);
  const processedImgRef = useRef<HTMLImageElement>(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);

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
        setImageSize({
          width: Math.max(originalImg.width, processedImg.width),
          height: Math.max(originalImg.height, processedImg.height),
        });
      }
    };

    originalImg.onload = checkLoaded;
    processedImg.onload = checkLoaded;
    
    originalImg.src = originalSrc;
    processedImg.src = processedSrc;
  }, [originalSrc, processedSrc]);

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    updateSliderPosition(e);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging) {
      updateSliderPosition(e);
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    setIsDragging(true);
    updateSliderPositionTouch(e);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (isDragging) {
      updateSliderPositionTouch(e);
    }
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
  };

  const updateSliderPosition = (e: React.MouseEvent) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percentage = Math.max(0, Math.min(100, (x / rect.width) * 100));
    setSliderPosition(percentage);
  };

  const updateSliderPositionTouch = (e: React.TouchEvent) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const touch = e.touches[0];
    const x = touch.clientX - rect.left;
    const percentage = Math.max(0, Math.min(100, (x / rect.width) * 100));
    setSliderPosition(percentage);
  };

  const handleZoomChange = useCallback((delta: number) => {
    setZoom((prev) => Math.max(25, Math.min(300, prev + delta)));
  }, []);

  const resetZoom = useCallback(() => {
    setZoom(100);
  }, []);

  useEffect(() => {
    if (isDragging) {
      const handleMouseMove = (e: MouseEvent) => {
        if (containerRef.current) {
          const rect = containerRef.current.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const percentage = Math.max(0, Math.min(100, (x / rect.width) * 100));
          setSliderPosition(percentage);
        }
      };

      const handleMouseUp = () => {
        setIsDragging(false);
      };

      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);

      return () => {
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isDragging]);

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
        <div className="flex items-center gap-4">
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
              disabled={zoom >= 300}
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
        className="relative w-full bg-zinc-100 dark:bg-zinc-800 rounded-lg overflow-hidden cursor-col-resize"
        style={{ minHeight: '500px', height: '70vh', maxHeight: '900px' }}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {!imageLoaded && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-zinc-500 dark:text-zinc-400">Loading images...</div>
          </div>
        )}
        <div className="absolute inset-0 flex items-center justify-center">
          <img
            ref={originalImgRef}
            src={originalSrc}
            alt="Original"
            className="max-w-full max-h-full w-auto h-auto object-contain pointer-events-none"
            style={{ 
              transform: `scale(${zoom / 100})`,
              transformOrigin: 'center center',
              imageRendering: 'auto'
            }}
            draggable={false}
          />
        </div>

        <div
          className="absolute inset-0 flex items-center justify-center overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - sliderPosition}% 0 0)` }}
        >
          <img
            ref={processedImgRef}
            src={processedSrc}
            alt="Processed"
            className="max-w-full max-h-full w-auto h-auto object-contain pointer-events-none"
            style={{ 
              transform: `scale(${zoom / 100})`,
              transformOrigin: 'center center',
              imageRendering: 'auto'
            }}
            draggable={false}
          />
        </div>

        <div
          className="absolute top-0 bottom-0 w-1 bg-white dark:bg-zinc-200 shadow-lg cursor-col-resize z-10"
          style={{ left: `${sliderPosition}%`, transform: 'translateX(-50%)' }}
          onMouseDown={handleMouseDown}
          onTouchStart={handleTouchStart}
        >
          <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-10 h-10 bg-white dark:bg-zinc-200 rounded-full shadow-lg flex items-center justify-center border-2 border-zinc-300 dark:border-zinc-600">
            <div className="flex items-center gap-1">
              <svg
                className="w-4 h-4 text-zinc-600 dark:text-zinc-700"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2.5}
                  d="M15 19l-7-7 7-7"
                />
              </svg>
              <svg
                className="w-4 h-4 text-zinc-600 dark:text-zinc-700"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2.5}
                  d="M9 5l7 7-7 7"
                />
              </svg>
            </div>
          </div>
        </div>

        <div className="absolute top-4 left-4 bg-black/70 text-white px-3 py-1 rounded text-sm font-semibold">
          BEFORE
        </div>
        <div className="absolute top-4 right-4 bg-green-600/90 text-white px-3 py-1 rounded text-sm font-semibold">
          AFTER
        </div>
      </div>

      <div className="mt-2 text-xs text-center text-zinc-500 dark:text-zinc-500">
        Drag the slider to compare • Use +/- keys or buttons to zoom • Press 0 to reset zoom
      </div>
    </div>
  );
}

