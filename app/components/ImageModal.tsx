'use client';

import { useEffect } from 'react';
import SideBySideComparison from './SideBySideComparison';

interface ImageModalProps {
  isOpen: boolean;
  onClose: () => void;
  originalSrc: string;
  processedSrc: string;
  originalFilename: string;
  processedFilename: string;
  originalSize: number;
  processedSize: number;
  sizeReduction: number;
  onDownload: () => void;
}

export default function ImageModal({
  isOpen,
  onClose,
  originalSrc,
  processedSrc,
  originalFilename,
  processedFilename,
  originalSize,
  processedSize,
  sizeReduction,
  onDownload,
}: ImageModalProps) {
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-7xl max-h-[95vh] bg-white dark:bg-zinc-900 rounded-lg shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-700">
          <h2 className="text-xl font-semibold text-black dark:text-zinc-50">
            Image Comparison
          </h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
            aria-label="Close"
          >
            <svg
              className="w-6 h-6 text-zinc-600 dark:text-zinc-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>
        <div 
          className="flex-1 overflow-y-auto p-4 md:p-6"
          onWheel={(e) => {
            const target = e.target as HTMLElement;
            const imageContainer = target.closest('[data-image-container]');
            if (imageContainer) {
              e.preventDefault();
              e.stopPropagation();
              return false;
            }
          }}
          style={{ touchAction: 'pan-y' }}
        >
          <div className="max-w-full">
            <SideBySideComparison
              originalSrc={originalSrc}
              processedSrc={processedSrc}
              originalFilename={originalFilename}
              processedFilename={processedFilename}
              originalSize={originalSize}
              processedSize={processedSize}
              sizeReduction={sizeReduction}
              onDownload={onDownload}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

