'use client';

import { useState, useRef, useEffect } from 'react';
import dynamic from 'next/dynamic';
import ImageComparison from './components/ImageComparison';
import SideBySideComparison from './components/SideBySideComparison';
import ImageModal from './components/ImageModal';

// Dynamically imported so Konva (which needs window) never runs on the server
const DoorConfigurator = dynamic(() => import('./components/DoorConfigurator'), { ssr: false });
import EmailTool from './components/EmailTool';
import HtmlImageExtractor from './components/HtmlImageExtractor';
// Loaded only when its tab opens; pdf.js and Tesseract are large and browser-only
const PdfTextExtractor = dynamic(() => import('./components/PdfTextExtractor'), {
  ssr: false,
  loading: () => (
    <div className="card flex items-center justify-center gap-3 p-12 text-sm text-zinc-500 dark:text-zinc-400">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
      Loading PDF Text Extractor…
    </div>
  ),
});
import ToolDemo from './components/ToolDemo';
import AppHeader, { TOOLS, type ToolId } from './components/AppHeader';
import { useToast } from './components/Toast';
import { TOOL_DEMOS } from '@/lib/tool-demos';

interface ProcessedImage {
  filename: string;
  originalFilename: string;
  mimetype: string;
  data: string;
  originalSize: number;
  processedSize: number;
  sizeReduction: number;
  ssimScore?: number | null;
  qualityLabel?: string | null;
}

interface OriginalFileData {
  file: File;
  preview: string;
}

export default function Home() {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [originalFilesData, setOriginalFilesData] = useState<Map<string, OriginalFileData>>(new Map());
  const [processedImages, setProcessedImages] = useState<ProcessedImage[]>([]);
  // Which tab produced processedImages, so image results never show on the
  // Video tab (or GIFs on the Image tab) after switching tabs
  const [resultsMode, setResultsMode] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [width, setWidth] = useState<string>('');
  const [height, setHeight] = useState<string>('');
  const [maintainAspectRatio, setMaintainAspectRatio] = useState(true);
  const [quality, setQuality] = useState(85); // Quality range: 50-100%
  const [viewMode, setViewMode] = useState<'slider' | 'side-by-side' | 'grid' | 'list'>('side-by-side');
  const [selectedImageIndex, setSelectedImageIndex] = useState<number | null>(null);
  const [gridDisplayCount, setGridDisplayCount] = useState(10);
  const [outputFormat, setOutputFormat] = useState<string>('');
  const [smartCrop, setSmartCrop] = useState(false);
  const [pythonSmartCrop, setPythonSmartCrop] = useState(false);
  const [pythonOutputWidth, setPythonOutputWidth] = useState(1200);
  const [pythonOutputHeight, setPythonOutputHeight] = useState(1200);
  const [dpi, setDpi] = useState(72);
  const [padding, setPadding] = useState(20);
  const [renameFiles, setRenameFiles] = useState(true);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [activeMode, setActiveMode] = useState<'process' | 'dimensions' | 'video' | 'door' | 'email' | 'htmlExtractor' | 'pdfText'>('process');
  const [isDragging, setIsDragging] = useState(false);
  const [selectedVideos, setSelectedVideos] = useState<File[]>([]);
  const [gifDuration, setGifDuration] = useState<string>('');
  const [gifFps, setGifFps] = useState(10);
  const [gifWidth, setGifWidth] = useState<string>('');
  const [gifHeight, setGifHeight] = useState<string>('');
  const [gifOptimize, setGifOptimize] = useState(true);
  const [inputFolderPath, setInputFolderPath] = useState<string>('');
  const [outputFolderPath, setOutputFolderPath] = useState<string>('');
  const [useFolderPaths, setUseFolderPaths] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const toast = useToast();

  // Open the tool named in the URL (e.g. /#video-to-gif) so links can point at one tool
  useEffect(() => {
    const openFromHash = () => {
      const tool = TOOLS.find(t => `#${t.hash}` === window.location.hash);
      if (tool) setActiveMode(tool.id);
    };
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  }, []);

  const selectTool = (id: ToolId) => {
    setActiveMode(id);
    const tool = TOOLS.find(t => t.id === id);
    if (tool) window.history.replaceState(null, '', `#${tool.hash}`);
  };

  // New uploads are appended to the existing list instead of replacing it.
  // Files are keyed by name (previews, results and output names all use it),
  // so a file whose name is already in the list is skipped.
  const addImageFiles = (imageFiles: File[]) => {
    const existingNames = new Set(selectedFiles.map(f => f.name));
    const newFiles: File[] = [];
    const skipped: string[] = [];
    for (const file of imageFiles) {
      if (existingNames.has(file.name)) {
        skipped.push(file.name);
      } else {
        existingNames.add(file.name);
        newFiles.push(file);
      }
    }

    if (newFiles.length > 0) {
      setSelectedFiles(prev => [...prev, ...newFiles]);
      setOriginalFilesData(prev => {
        const fileDataMap = new Map(prev);
        for (const file of newFiles) {
          fileDataMap.set(file.name, { file, preview: URL.createObjectURL(file) });
        }
        return fileDataMap;
      });
    }
    if (skipped.length > 0) {
      toast.info(`Skipped ${skipped.length} file(s) already in the list:\n${skipped.join('\n')}`);
    }
  };

  const addVideoFiles = (videoFiles: File[]) => {
    const existingNames = new Set(selectedVideos.map(f => f.name));
    const newFiles = videoFiles.filter(file => {
      if (existingNames.has(file.name)) return false;
      existingNames.add(file.name);
      return true;
    });
    const skippedCount = videoFiles.length - newFiles.length;

    if (newFiles.length > 0) {
      setSelectedVideos(prev => [...prev, ...newFiles]);
    }
    if (skippedCount > 0) {
      toast.info(`Skipped ${skippedCount} video(s) already in the list`);
    }
  };

  const clearAllFiles = () => {
    originalFilesData.forEach(({ preview }) => URL.revokeObjectURL(preview));
    setOriginalFilesData(new Map());
    setSelectedFiles([]);
    setProcessedImages([]);
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    addImageFiles(files.filter(file => file.type.startsWith('image/')));
    // Reset so picking the same file again (e.g. after removing it) still fires onChange
    e.target.value = '';
  };

  const handleVideoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    addVideoFiles(files.filter(file => file.type.startsWith('video/') || file.name.match(/\.(mp4|mov|avi|mkv)$/i)));
    e.target.value = '';
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    
    const files = Array.from(e.dataTransfer.files);
    const imageFiles = files.filter(file => file.type.startsWith('image/'));
    const videoFiles = files.filter(file => file.type.startsWith('video/') || file.name.match(/\.(mp4|mov|avi|mkv)$/i));
    const csvFiles = files.filter(file => file.type === 'text/csv' || file.name.endsWith('.csv'));
    
    // Handle CSV files only in dimensions mode
    if (csvFiles.length > 0 && activeMode === 'dimensions') {
      setCsvFile(csvFiles[0]);
    }
    
    // Handle video files in video mode
    if (videoFiles.length > 0 && activeMode === 'video') {
      addVideoFiles(videoFiles);
    }

    // Handle image files
    if (imageFiles.length > 0 && activeMode !== 'video') {
      addImageFiles(imageFiles);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    // Set dropEffect to show it's a valid drop target
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    // Only set dragging to false if we're leaving the drop zone (not entering a child element)
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX;
    const y = e.clientY;
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) {
      setIsDragging(false);
    }
  };

  const handleProcess = async () => {
    if (!useFolderPaths && selectedFiles.length === 0) return;
    if (useFolderPaths && (!inputFolderPath || !outputFolderPath)) {
      toast.error('Please provide both input and output folder paths');
      return;
    }

    setIsProcessing(true);
    try {
      const formData = new FormData();
      
      if (useFolderPaths) {
        formData.append('inputFolderPath', inputFolderPath);
        formData.append('outputFolderPath', outputFolderPath);
        formData.append('useFolderPaths', 'true');
      } else {
        selectedFiles.forEach(file => {
          formData.append('images', file);
        });
      }
      
      if (width) formData.append('width', width);
      if (height) formData.append('height', height);
      formData.append('maintainAspectRatio', maintainAspectRatio.toString());
      formData.append('quality', quality.toString());
      if (outputFormat) formData.append('outputFormat', outputFormat);
      formData.append('smartCrop', smartCrop.toString());
      formData.append('pythonSmartCrop', pythonSmartCrop.toString());
      if (pythonSmartCrop) {
        formData.append('pythonOutputWidth', pythonOutputWidth.toString());
        formData.append('pythonOutputHeight', pythonOutputHeight.toString());
      }
      formData.append('dpi', dpi.toString());
      formData.append('padding', padding.toString());
      formData.append('renameFiles', renameFiles.toString());

      const response = await fetch('/api/process', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        let errorMessage = 'Failed to process images';
        try {
          const error = await response.json();
          errorMessage = error.error || error.details || errorMessage;
        } catch (e) {
          errorMessage = `Server error: ${response.status} ${response.statusText}`;
        }
        throw new Error(errorMessage);
      }

      const data = await response.json();
      
      if (useFolderPaths && data.success) {
        toast.success(`Processed ${data.processedCount || 0} images and saved them to: ${outputFolderPath}`);
        setProcessedImages([]);
      } else {
        setProcessedImages(data.images || []);
        setResultsMode(activeMode);
        setGridDisplayCount(Math.min(10, (data.images || []).length));
        
        // Scroll to results section after a short delay to ensure DOM is updated
        setTimeout(() => {
          const resultsSection = document.querySelector('[data-results-section]');
          if (resultsSection) {
            resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
          } else {
            // Fallback: scroll to top of page
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }, 300);
      }
    } catch (error) {
      console.error('Error processing images:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to process images');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownloadZip = async () => {
    if (processedImages.length === 0) return;

    try {
      const response = await fetch('/api/download', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ images: processedImages }),
      });

      if (!response.ok) {
        throw new Error('Failed to create ZIP file');
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'processed-images.zip';
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error) {
      console.error('Error downloading ZIP:', error);
      toast.error('Failed to download ZIP file');
    }
  };

  const handleDownloadIndividual = (image: ProcessedImage) => {
    const byteCharacters = atob(image.data);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    const blob = new Blob([byteArray], { type: image.mimetype });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = image.filename;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  };

  const removeFile = (index: number) => {
    const fileToRemove = selectedFiles[index];
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
    
    const fileData = originalFilesData.get(fileToRemove.name);
    if (fileData) {
      URL.revokeObjectURL(fileData.preview);
      const newMap = new Map(originalFilesData);
      newMap.delete(fileToRemove.name);
      setOriginalFilesData(newMap);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
  };

  const handleCsvSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && file.type === 'text/csv' || file?.name.endsWith('.csv')) {
      setCsvFile(file);
    } else {
      toast.error('Please select a valid CSV file');
    }
  };

  const handleAnnotateDimensions = async () => {
    if (selectedFiles.length === 0) {
      toast.error('Please select at least one image');
      return;
    }
    if (!csvFile) {
      toast.error('Please upload a CSV file with dimension data');
      return;
    }

    setIsProcessing(true);
    try {
      const formData = new FormData();
      formData.append('csv', csvFile);
      selectedFiles.forEach(file => {
        formData.append('images', file);
      });

      const response = await fetch('/api/annotate-dimensions', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        let errorMessage = 'Failed to annotate dimensions';
        try {
          const error = await response.json();
          errorMessage = error.error || error.details || errorMessage;
        } catch (e) {
          errorMessage = `Server error: ${response.status} ${response.statusText}`;
        }
        throw new Error(errorMessage);
      }

      const data = await response.json();
      
      if (!data.images || data.images.length === 0) {
        throw new Error('No images were processed. Please check that image filenames match the CSV image_name column.');
      }
      
      console.log('Processed images:', data.images.length);
      setProcessedImages(data.images);
      setResultsMode(activeMode);
      setGridDisplayCount(Math.min(10, data.images.length));
      
      // Scroll to results section after a short delay to ensure DOM is updated
      setTimeout(() => {
        const resultsSection = document.querySelector('[data-results-section]');
        if (resultsSection) {
          resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          // Fallback: scroll to top of page
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 300);
    } catch (error) {
      console.error('Error annotating dimensions:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to annotate dimensions');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleVideoToGif = async () => {
    if (selectedVideos.length === 0) {
      toast.error('Please select at least one video file');
      return;
    }

    setIsProcessing(true);
    try {
      const formData = new FormData();
      selectedVideos.forEach(file => {
        formData.append('videos', file);
      });
      if (gifDuration) formData.append('duration', gifDuration);
      formData.append('fps', gifFps.toString());
      if (gifWidth) formData.append('width', gifWidth);
      if (gifHeight) formData.append('height', gifHeight);
      formData.append('optimize', gifOptimize.toString());

      const response = await fetch('/api/video-to-gif', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        let errorMessage = 'Failed to convert video to GIF';
        try {
          const error = await response.json();
          errorMessage = error.error || error.details || errorMessage;
        } catch (e) {
          errorMessage = `Server error: ${response.status} ${response.statusText}`;
        }
        throw new Error(errorMessage);
      }

      const data = await response.json();
      setProcessedImages(data.images);
      setResultsMode(activeMode);
      setGridDisplayCount(Math.min(10, data.images.length));
      
      // Scroll to results section
      setTimeout(() => {
        const resultsSection = document.querySelector('[data-results-section]');
        if (resultsSection) {
          resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 300);
    } catch (error) {
      console.error('Error converting video to GIF:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to convert video to GIF');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <AppHeader active={activeMode} onSelect={selectTool} />

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-6 sm:py-8">

        {/* ── Demo: examples + full feature list for the active tool (hidden tab has none) ── */}
        {activeMode !== 'dimensions' && (
          <ToolDemo key={activeMode} id={activeMode} content={TOOL_DEMOS[activeMode]} />
        )}

        {/* ── Door Configurator tab — fully isolated, no impact on other tabs ── */}
        {activeMode === 'door' && (
          <DoorConfigurator />
        )}

        {/* ── Email Tool tab ── */}
        {activeMode === 'email' && (
          <EmailTool />
        )}

        {/* ── HTML Image Extractor tab — fully isolated, no impact on other tabs ── */}
        {activeMode === 'htmlExtractor' && (
          <HtmlImageExtractor />
        )}

        {/* ── PDF Text Extractor tab — runs in the browser, no server calls ── */}
        {activeMode === 'pdfText' && (
          <PdfTextExtractor />
        )}

        {activeMode !== 'door' && activeMode !== 'email' && activeMode !== 'htmlExtractor' && activeMode !== 'pdfText' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div
              className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-all ${
                isDragging
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 border-solid scale-105'
                  : 'border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-600'
              }`}
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragEnter={handleDragEnter}
              onDragLeave={handleDragLeave}
              onClick={() => {
                if (activeMode === 'video') {
                  videoInputRef.current?.click();
                } else {
                  fileInputRef.current?.click();
                }
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*"
                onChange={handleFileSelect}
                className="hidden"
              />
              <input
                ref={videoInputRef}
                type="file"
                multiple
                accept="video/*,.mp4,.mov,.avi,.mkv"
                onChange={handleVideoSelect}
                className="hidden"
              />
              <div className="space-y-2">
                <svg
                  className="mx-auto h-12 w-12 text-zinc-400"
                  stroke="currentColor"
                  fill="none"
                  viewBox="0 0 48 48"
                >
                  <path
                    d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <p className="text-zinc-600 dark:text-zinc-400">
                  <span className="font-semibold">Click to upload</span> or drag and drop
                </p>
                <p className="text-sm text-zinc-500 dark:text-zinc-500">
                  {activeMode === 'video'
                    ? 'MP4, MOV, AVI, MKV up to multiple files'
                    : 'PNG, JPG, WEBP up to multiple files'}
                </p>
              </div>
            </div>

            {activeMode === 'dimensions' && (
              <div className="hidden bg-white dark:bg-zinc-900 rounded-lg p-4 shadow-sm">
                <h3 className="font-semibold mb-3 text-black dark:text-zinc-50">
                  📋 Step 1: Upload CSV File with Dimensions
                </h3>
                <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-3 mb-3">
                  <p className="text-sm text-blue-800 dark:text-blue-200 font-semibold mb-1">📝 CSV Format Required:</p>
                  <p className="text-xs text-blue-700 dark:text-blue-300">Columns: <code>image_name, height_cm, width_cm, depth_cm</code></p>
                  <p className="text-xs text-blue-700 dark:text-blue-300 mt-1">Example: <code>3DB12.png,210,90,45</code></p>
                </div>
                <div className="space-y-3">
                  <div
                    className="border-2 border-dashed border-zinc-300 dark:border-zinc-700 rounded-lg p-4 text-center cursor-pointer hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors"
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const files = Array.from(e.dataTransfer.files);
                      const csvFiles = files.filter(file => file.type === 'text/csv' || file.name.endsWith('.csv'));
                      if (csvFiles.length > 0) {
                        setCsvFile(csvFiles[0]);
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onClick={() => csvInputRef.current?.click()}
                  >
                    <input
                      ref={csvInputRef}
                      type="file"
                      accept=".csv,text/csv"
                      onChange={handleCsvSelect}
                      className="hidden"
                    />
                    <div className="space-y-2">
                      <svg
                        className="mx-auto h-8 w-8 text-zinc-400"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400">
                        {csvFile ? csvFile.name : 'Click to upload CSV file'}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-500">
                        Required columns: image_name, height (or height_cm), width (or width_cm), depth (or depth_cm)
                      </p>
                      <p className="text-xs text-blue-600 dark:text-blue-400 mt-1">
                        💡 You can drag and drop CSV files here too!
                      </p>
                    </div>
                  </div>
                  {csvFile && (
                    <div className="flex items-center justify-between p-2 bg-zinc-50 dark:bg-zinc-800 rounded">
                      <span className="text-sm text-zinc-700 dark:text-zinc-300 truncate flex-1">
                        {csvFile.name}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setCsvFile(null);
                          if (csvInputRef.current) {
                            csvInputRef.current.value = '';
                          }
                        }}
                        className="ml-2 text-red-500 hover:text-red-700 text-sm"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {selectedFiles.length > 0 && (
              <div className="bg-white dark:bg-zinc-900 rounded-lg p-4 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-semibold text-black dark:text-zinc-50">
                    {activeMode === 'dimensions'
                      ? `📷 Step 2: Upload Images (${selectedFiles.length} selected)`
                      : `📷 Selected Files (${selectedFiles.length})`}
                  </h3>
                  <button
                    onClick={clearAllFiles}
                    className="text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20 px-2 py-1 rounded text-sm font-medium transition-colors"
                    title="Remove all selected images and results"
                  >
                    Clear all
                  </button>
                </div>
                {activeMode === 'dimensions' && (
                  <div className="hidden bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg p-2 mb-3">
                    <p className="text-xs text-green-700 dark:text-green-300">
                      ✅ Make sure image filenames match the CSV <code>image_name</code> column exactly!
                    </p>
                  </div>
                )}
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {selectedFiles.map((file, index) => {
                    const fileSize = (file.size / 1024).toFixed(2);
                    return (
                      <div
                        key={index}
                        className="flex items-center justify-between p-3 bg-zinc-50 dark:bg-zinc-800 rounded border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors"
                      >
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <div className="flex-shrink-0">
                            <svg className="w-5 h-5 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                            </svg>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300 truncate">
                              {file.name}
                            </p>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400">
                              {fileSize} KB • {file.type || 'image'}
                            </p>
                          </div>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removeFile(index);
                          }}
                          className="ml-3 flex-shrink-0 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20 px-2 py-1 rounded text-sm font-medium transition-colors"
                          title="Remove file"
                        >
                          Remove
                        </button>
                      </div>
                    );
                  })}
                </div>
                {activeMode === 'process' && (
                  <div className="mt-3 pt-3 border-t border-zinc-200 dark:border-zinc-700">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center">
                      💡 Click "Process All Images" button to start processing
                    </p>
                  </div>
                )}
              </div>
            )}

            {activeMode === 'video' && selectedVideos.length > 0 && (
              <div className="bg-white dark:bg-zinc-900 rounded-lg p-4 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-semibold text-black dark:text-zinc-50">
                    🎬 Selected Videos ({selectedVideos.length})
                  </h3>
                  <button
                    onClick={() => {
                      setSelectedVideos([]);
                      setProcessedImages([]);
                    }}
                    className="text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20 px-2 py-1 rounded text-sm font-medium transition-colors"
                    title="Remove all selected videos and results"
                  >
                    Clear all
                  </button>
                </div>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {selectedVideos.map((file, index) => {
                    const fileSize = (file.size / 1024 / 1024).toFixed(2);
                    return (
                      <div
                        key={index}
                        className="flex items-center justify-between p-3 bg-zinc-50 dark:bg-zinc-800 rounded border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors"
                      >
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <div className="flex-shrink-0">
                            <svg className="w-5 h-5 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                            </svg>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300 truncate">
                              {file.name}
                            </p>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400">
                              {fileSize} MB • {file.type || 'video'}
                            </p>
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            const newVideos = selectedVideos.filter((_, i) => i !== index);
                            setSelectedVideos(newVideos);
                          }}
                          className="ml-3 flex-shrink-0 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20 px-2 py-1 rounded text-sm font-medium transition-colors"
                          title="Remove file"
                        >
                          Remove
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {processedImages.length > 0 && resultsMode === activeMode && (
              <div className="bg-white dark:bg-zinc-900 rounded-lg p-4 shadow-sm" data-results-section>
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="font-semibold text-black dark:text-zinc-50">
                      {activeMode === 'dimensions'
                        ? `✅ Annotated Images (${processedImages.length}) - Ready to Download`
                        : activeMode === 'video'
                        ? `🎞️ Converted GIFs (${processedImages.length})`
                        : `Before / After Comparison (${processedImages.length})`}
                    </h3>
                    {activeMode === 'dimensions' && (
                      <p className="hidden text-sm text-green-600 dark:text-green-400 mt-1">
                        Your images have been annotated with dimension lines. Use the buttons below to download individual images or all as ZIP.
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {/* Before/after view modes only apply to images, not GIFs made from videos */}
                    {activeMode !== 'video' && (
                    <div className="flex border border-zinc-300 dark:border-zinc-700 rounded overflow-hidden">
                      <button
                        onClick={() => setViewMode('side-by-side')}
                        className={`px-3 py-1 text-sm ${
                          viewMode === 'side-by-side'
                            ? 'bg-blue-600 text-white'
                            : 'bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700'
                        }`}
                      >
                        Side-by-Side
                      </button>
                      <button
                        onClick={() => setViewMode('slider')}
                        className={`px-3 py-1 text-sm ${
                          viewMode === 'slider'
                            ? 'bg-blue-600 text-white'
                            : 'bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700'
                        }`}
                      >
                        Slider
                      </button>
                      <button
                        onClick={() => setViewMode('grid')}
                        className={`px-3 py-1 text-sm ${
                          viewMode === 'grid'
                            ? 'bg-blue-600 text-white'
                            : 'bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700'
                        }`}
                      >
                        Grid
                      </button>
                      <button
                        onClick={() => setViewMode('list')}
                        className={`px-3 py-1 text-sm ${
                          viewMode === 'list'
                            ? 'bg-blue-600 text-white'
                            : 'bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700'
                        }`}
                      >
                        List
                      </button>
                    </div>
                    )}
                    <button
                      onClick={handleDownloadZip}
                      className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 text-sm font-semibold"
                      title="Download all annotated images as a ZIP file"
                    >
                      📥 Download All (ZIP)
                    </button>
                  </div>
                </div>

                {activeMode === 'video' ? (
                  // GIF results have no "before" image (the source is a video), so they
                  // get their own cards instead of the before/after comparison views
                  <div className="grid sm:grid-cols-2 gap-4">
                    {processedImages.map((image, index) => (
                      <div
                        key={index}
                        className="border border-zinc-200 dark:border-zinc-700 rounded-lg p-3 bg-zinc-50 dark:bg-zinc-800"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`data:${image.mimetype};base64,${image.data}`}
                          alt={image.filename}
                          className="w-full h-48 object-contain rounded border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-black"
                        />
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div className="min-w-0 text-xs text-zinc-600 dark:text-zinc-400">
                            <div className="truncate font-medium text-zinc-800 dark:text-zinc-200">{image.filename}</div>
                            <div>
                              {formatFileSize(image.originalSize)} video → {formatFileSize(image.processedSize)} GIF
                            </div>
                          </div>
                          <button
                            onClick={() => handleDownloadIndividual(image)}
                            className="shrink-0 px-3 py-1.5 bg-blue-600 text-white rounded hover:bg-blue-700 text-xs font-semibold"
                          >
                            Download
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : viewMode === 'side-by-side' ? (
                  <div className="space-y-6">
                    {processedImages.map((image, index) => {
                      const originalData = originalFilesData.get(image.originalFilename);
                      if (!originalData) return null;
                      return (
                        <SideBySideComparison
                          key={index}
                          originalSrc={originalData.preview}
                          processedSrc={`data:${image.mimetype};base64,${image.data}`}
                          originalFilename={image.originalFilename}
                          processedFilename={image.filename}
                          originalSize={image.originalSize}
                          processedSize={image.processedSize}
                          sizeReduction={image.sizeReduction}
                          ssimScore={image.ssimScore}
                          qualityLabel={image.qualityLabel}
                          onDownload={() => handleDownloadIndividual(image)}
                        />
                      );
                    })}
                  </div>
                ) : viewMode === 'slider' ? (
                  <div className="space-y-6">
                    {processedImages.map((image, index) => {
                      const originalData = originalFilesData.get(image.originalFilename);
                      if (!originalData) return null;
                      return (
                        <ImageComparison
                          key={index}
                          originalSrc={originalData.preview}
                          processedSrc={`data:${image.mimetype};base64,${image.data}`}
                          originalFilename={image.originalFilename}
                          processedFilename={image.filename}
                          originalSize={image.originalSize}
                          processedSize={image.processedSize}
                          sizeReduction={image.sizeReduction}
                          ssimScore={image.ssimScore}
                          qualityLabel={image.qualityLabel}
                          onDownload={() => handleDownloadIndividual(image)}
                        />
                      );
                    })}
                  </div>
                ) : viewMode === 'grid' ? (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {processedImages.slice(0, gridDisplayCount).map((image, index) => {
                      const originalData = originalFilesData.get(image.originalFilename);
                      if (!originalData) return null;
                      return (
                        <div
                          key={index}
                          className="border border-zinc-200 dark:border-zinc-700 rounded-lg p-4 bg-zinc-50 dark:bg-zinc-800 cursor-pointer hover:border-blue-500 dark:hover:border-blue-500 hover:shadow-lg transition-all"
                          onClick={() => setSelectedImageIndex(index)}
                        >
                          <div className="grid grid-cols-2 gap-3 mb-3">
                            <div>
                              <div className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                                BEFORE
                              </div>
                              <img
                                src={originalData.preview}
                                alt={image.originalFilename}
                                className="w-full h-32 object-contain rounded border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-black mb-2"
                                onContextMenu={(e) => e.preventDefault()}
                                onDragStart={(e) => e.preventDefault()}
                              />
                              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                                <div className="font-medium">{image.originalFilename}</div>
                                <div>{formatFileSize(image.originalSize)}</div>
                              </div>
                            </div>
                            <div>
                              <div className="text-xs font-semibold text-green-600 dark:text-green-400 mb-1">
                                AFTER
                              </div>
                              <img
                                src={`data:${image.mimetype};base64,${image.data}`}
                                alt={image.filename}
                                className="w-full h-32 object-contain rounded border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-black mb-2"
                                onContextMenu={(e) => e.preventDefault()}
                                onDragStart={(e) => e.preventDefault()}
                              />
                              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                                <div className="font-medium">{image.filename}</div>
                                <div>{formatFileSize(image.processedSize)}</div>
                              </div>
                            </div>
                          </div>
                          <div className="pt-3 border-t border-zinc-300 dark:border-zinc-600 space-y-2">
                            <div className="flex items-center justify-between">
                              <div className="text-sm">
                                <span className="text-zinc-600 dark:text-zinc-400">Reduction: </span>
                                <span className={`font-semibold ${
                                  image.sizeReduction > 0 
                                    ? 'text-green-600 dark:text-green-400' 
                                    : 'text-red-600 dark:text-red-400'
                                }`}>
                                  {image.sizeReduction > 0 ? '-' : '+'}{Math.abs(image.sizeReduction).toFixed(1)}%
                                </span>
                              </div>
                              <div className="flex gap-2">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedImageIndex(index);
                                }}
                                className="px-3 py-1 bg-blue-600 text-white rounded hover:bg-blue-700 text-xs font-medium"
                              >
                                View Large
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDownloadIndividual(image);
                                }}
                                className="px-3 py-1 bg-green-600 text-white rounded hover:bg-green-700 text-xs"
                              >
                                Download
                              </button>
                            </div>
                          </div>
                          {image.ssimScore != null && image.qualityLabel && (
                            <div className="flex items-center justify-center gap-2 text-xs font-semibold">
                              <span className="text-zinc-500 dark:text-zinc-400">Similarity:</span>
                              <span className="text-zinc-700 dark:text-zinc-300">{image.ssimScore.toFixed(2)}%</span>
                              <span className="opacity-40">·</span>
                              <span className={`px-2 py-0.5 rounded-full border ${
                                image.qualityLabel === 'Excellent' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700' :
                                image.qualityLabel === 'Very Good' ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300 border-green-300 dark:border-green-700' :
                                image.qualityLabel === 'Good'      ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 border-blue-300 dark:border-blue-700' :
                                image.qualityLabel === 'Average'   ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300 border-yellow-300 dark:border-yellow-700' :
                                                                      'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 border-red-300 dark:border-red-700'
                              }`}>{image.qualityLabel}</span>
                            </div>
                          )}
                          <div className="mt-2 text-xs text-center text-zinc-500 dark:text-zinc-400 italic">
                            Click anywhere to view large comparison
                          </div>
                        </div>
                        </div>
                      );
                    })}
                    </div>
                    {processedImages.length > gridDisplayCount && (
                      <div className="mt-6 text-center">
                        <button
                          onClick={() => setGridDisplayCount(prev => Math.min(prev + 10, processedImages.length))}
                          className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-semibold"
                        >
                          Load More ({processedImages.length - gridDisplayCount} remaining)
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="space-y-4">
                      {processedImages.slice(0, gridDisplayCount).map((image, index) => {
                      const originalData = originalFilesData.get(image.originalFilename);
                      if (!originalData) return null;
                      return (
                        <div
                          key={index}
                          className="border border-zinc-200 dark:border-zinc-700 rounded-lg p-4 bg-zinc-50 dark:bg-zinc-800"
                        >
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 items-center">
                            <div>
                              <div className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-2">
                                BEFORE
                              </div>
                              {originalData && (
                                <img
                                  src={originalData.preview}
                                  alt={image.originalFilename}
                                  className="w-full h-24 object-contain rounded border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-black mb-2"
                                  onContextMenu={(e) => e.preventDefault()}
                                  onDragStart={(e) => e.preventDefault()}
                                />
                              )}
                              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                                <div className="truncate font-medium">{image.originalFilename}</div>
                                <div>{formatFileSize(image.originalSize)}</div>
                              </div>
                            </div>
                            <div>
                              <div className="text-xs font-semibold text-green-600 dark:text-green-400 mb-2">
                                AFTER
                              </div>
                              <img
                                src={`data:${image.mimetype};base64,${image.data}`}
                                alt={image.filename}
                                className="w-full h-24 object-contain rounded border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-black mb-2"
                                onContextMenu={(e) => e.preventDefault()}
                                onDragStart={(e) => e.preventDefault()}
                              />
                              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                                <div className="truncate font-medium">{image.filename}</div>
                                <div>{formatFileSize(image.processedSize)}</div>
                              </div>
                            </div>
                            <div className="text-center space-y-1">
                              <div className="text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                                Size Reduction
                              </div>
                              <div className={`text-lg font-bold ${
                                image.sizeReduction > 0 
                                  ? 'text-green-600 dark:text-green-400' 
                                  : 'text-red-600 dark:text-red-400'
                              }`}>
                                {image.sizeReduction > 0 ? '-' : '+'}{Math.abs(image.sizeReduction).toFixed(1)}%
                              </div>
                              {image.ssimScore != null && image.qualityLabel && (
                                <div className="flex flex-col items-center gap-1 pt-1">
                                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                                    Similarity (SSIM): <span className="font-semibold text-zinc-700 dark:text-zinc-300">{image.ssimScore.toFixed(2)}%</span>
                                  </div>
                                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${
                                    image.qualityLabel === 'Excellent' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700' :
                                    image.qualityLabel === 'Very Good' ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300 border-green-300 dark:border-green-700' :
                                    image.qualityLabel === 'Good'      ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 border-blue-300 dark:border-blue-700' :
                                    image.qualityLabel === 'Average'   ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300 border-yellow-300 dark:border-yellow-700' :
                                                                          'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 border-red-300 dark:border-red-700'
                                  }`}>{image.qualityLabel}</span>
                                </div>
                              )}
                            </div>
                            <div className="flex justify-center">
                              <button
                                onClick={() => handleDownloadIndividual(image)}
                                className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 text-sm"
                              >
                                Download
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    </div>
                    {processedImages.length > gridDisplayCount && (
                      <div className="mt-6 text-center">
                        <button
                          onClick={() => setGridDisplayCount(prev => Math.min(prev + 10, processedImages.length))}
                          className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-semibold"
                        >
                          Load More ({processedImages.length - gridDisplayCount} remaining)
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          <div className="space-y-6">
            {activeMode === 'dimensions' && (
              <div className="hidden bg-white dark:bg-zinc-900 rounded-lg p-6 shadow-sm">
                <h2 className="text-xl font-semibold mb-4 text-black dark:text-zinc-50">
                  🚀 Step 3: Process Images
                </h2>
                <div className="space-y-4">
                  <div className="bg-gradient-to-r from-green-50 to-blue-50 dark:from-green-900/20 dark:to-blue-900/20 rounded-lg p-4 border border-green-200 dark:border-green-800">
                    <p className="text-sm text-green-800 dark:text-green-200 font-semibold mb-2">
                      Ready to annotate your images?
                    </p>
                    <p className="text-xs text-green-700 dark:text-green-300 mb-3">
                      Make sure you have:
                    </p>
                    <ul className="text-xs text-green-700 dark:text-green-300 space-y-1 list-disc list-inside">
                      <li>✅ CSV file uploaded</li>
                      <li>✅ Images uploaded (matching CSV filenames)</li>
                    </ul>
                  </div>
                  <button
                    onClick={handleAnnotateDimensions}
                    disabled={selectedFiles.length === 0 || !csvFile || isProcessing}
                    className="w-full px-4 py-4 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:bg-zinc-400 disabled:cursor-not-allowed font-semibold text-lg shadow-lg transition-all"
                  >
                    {isProcessing ? (
                      <span className="flex items-center justify-center">
                        <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Annotating Images...
                      </span>
                    ) : (
                      '🎨 Annotate Dimensions'
                    )}
                  </button>
                  {(!csvFile || selectedFiles.length === 0) && (
                    <div className="text-xs text-red-600 dark:text-red-400">
                      {!csvFile && <p>⚠️ Please upload a CSV file first</p>}
                      {selectedFiles.length === 0 && <p>⚠️ Please upload images first</p>}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeMode === 'video' && (
            <div className="bg-white dark:bg-zinc-900 rounded-lg p-6 shadow-sm">
              <h2 className="text-xl font-semibold mb-4 text-black dark:text-zinc-50">
                GIF Conversion Options
              </h2>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-2 text-zinc-700 dark:text-zinc-300">
                    Duration (seconds) - Optional
                  </label>
                  <input
                    type="number"
                    value={gifDuration}
                    onChange={(e) => setGifDuration(e.target.value)}
                    placeholder="Full video (leave empty)"
                    min="1"
                    step="0.1"
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded bg-white dark:bg-zinc-800 text-black dark:text-zinc-50"
                  />
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    Convert first N seconds. Leave empty to convert entire video.
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2 text-zinc-700 dark:text-zinc-300">
                    FPS (Frames Per Second): {gifFps}
                  </label>
                  <input
                    type="range"
                    min="5"
                    max="30"
                    value={gifFps}
                    onChange={(e) => setGifFps(parseInt(e.target.value))}
                    className="w-full"
                  />
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    Lower FPS = smaller file size. Recommended: 10-15 FPS
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2 text-zinc-700 dark:text-zinc-300">
                    Width (px) - Optional
                  </label>
                  <input
                    type="number"
                    value={gifWidth}
                    onChange={(e) => setGifWidth(e.target.value)}
                    placeholder="Keep original width"
                    min="100"
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded bg-white dark:bg-zinc-800 text-black dark:text-zinc-50"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2 text-zinc-700 dark:text-zinc-300">
                    Height (px) - Optional
                  </label>
                  <input
                    type="number"
                    value={gifHeight}
                    onChange={(e) => setGifHeight(e.target.value)}
                    placeholder="Keep original height"
                    min="100"
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded bg-white dark:bg-zinc-800 text-black dark:text-zinc-50"
                  />
                </div>

                <div className="flex items-center">
                  <input
                    type="checkbox"
                    id="gifOptimize"
                    checked={gifOptimize}
                    onChange={(e) => setGifOptimize(e.target.checked)}
                    className="mr-2"
                  />
                  <label
                    htmlFor="gifOptimize"
                    className="text-sm text-zinc-700 dark:text-zinc-300"
                  >
                    Optimize GIF file size (recommended)
                  </label>
                </div>

                <div className="pt-4 border-t border-zinc-200 dark:border-zinc-700">
                  <button
                    onClick={handleVideoToGif}
                    disabled={selectedVideos.length === 0 || isProcessing}
                    className="w-full px-4 py-3 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:bg-zinc-400 disabled:cursor-not-allowed font-semibold"
                  >
                    {isProcessing ? (
                      <span className="flex items-center justify-center">
                        <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Converting Videos...
                      </span>
                    ) : (
                      '🎬 Convert Videos to GIF'
                    )}
                  </button>
                  {selectedVideos.length === 0 && (
                    <div className="text-xs text-red-600 dark:text-red-400 mt-2">
                      ⚠️ Please upload videos first
                    </div>
                  )}
                </div>
              </div>
            </div>
            )}

            {activeMode === 'process' && (
            <div className="bg-white dark:bg-zinc-900 rounded-lg p-6 shadow-sm">
              <h2 className="text-xl font-semibold mb-4 text-black dark:text-zinc-50">
                Processing Options
              </h2>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-2 text-zinc-700 dark:text-zinc-300">
                    Width (px) - Optional
                  </label>
                  <input
                    type="number"
                    value={width}
                    onChange={(e) => setWidth(e.target.value)}
                    placeholder="Auto"
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded bg-white dark:bg-zinc-800 text-black dark:text-zinc-50"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2 text-zinc-700 dark:text-zinc-300">
                    Height (px) - Optional
                  </label>
                  <input
                    type="number"
                    value={height}
                    onChange={(e) => setHeight(e.target.value)}
                    placeholder="Auto"
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded bg-white dark:bg-zinc-800 text-black dark:text-zinc-50"
                  />
                </div>

                <div className="flex items-center">
                  <input
                    type="checkbox"
                    id="aspectRatio"
                    checked={maintainAspectRatio}
                    onChange={(e) => setMaintainAspectRatio(e.target.checked)}
                    className="mr-2"
                  />
                  <label
                    htmlFor="aspectRatio"
                    className="text-sm text-zinc-700 dark:text-zinc-300"
                  >
                    Maintain aspect ratio
                  </label>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2 text-zinc-700 dark:text-zinc-300">
                    Quality: {quality}%
                  </label>
                  <input
                    type="range"
                    min="50"
                    max="100"
                    value={quality}
                    onChange={(e) => setQuality(parseInt(e.target.value))}
                    className="w-full"
                  />
                  <p className="text-xs text-zinc-500 dark:text-zinc-500 mt-1">
                    {quality === 100 
                      ? 'Maximum quality - file size matches original'
                      : quality >= 80
                      ? 'High quality - minimal file size reduction'
                      : quality >= 60
                      ? 'Good quality - moderate compression'
                      : 'Maximum compression - significant file size reduction'}
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2 text-zinc-700 dark:text-zinc-300">
                    Convert Format (Optional)
                  </label>
                  <select
                    value={outputFormat}
                    onChange={(e) => setOutputFormat(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded bg-white dark:bg-zinc-800 text-black dark:text-zinc-50"
                  >
                    <option value="">Keep Original Format</option>
                    <option value="png">PNG</option>
                    <option value="jpg">JPG/JPEG</option>
                    <option value="webp">WEBP</option>
                    <option value="avif">AVIF</option>
                    <option value="tiff">TIFF</option>
                    <option value="gif">GIF</option>
                  </select>
                  <p className="text-xs text-zinc-500 dark:text-zinc-500 mt-1">
                    Convert all images to selected format
                  </p>
                </div>

                <div>
                  <div className="flex items-center">
                    <input
                      type="checkbox"
                      id="renameFiles"
                      checked={renameFiles}
                      onChange={(e) => setRenameFiles(e.target.checked)}
                      className="mr-2"
                    />
                    <label
                      htmlFor="renameFiles"
                      className="text-sm font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Rename Files (lowercase, spaces to hyphens)
                    </label>
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-500 mt-1 ml-6">
                    {renameFiles 
                      ? 'File names will be converted to lowercase with spaces replaced by hyphens'
                      : 'File names will remain unchanged'}
                  </p>
                </div>

                <div className="border-t border-zinc-200 dark:border-zinc-700 pt-4">
                  <div className="mb-4">
                    <div className="flex items-center mb-2">
                      <input
                        type="checkbox"
                        id="useFolderPaths"
                        checked={useFolderPaths}
                        onChange={(e) => setUseFolderPaths(e.target.checked)}
                        className="mr-2"
                      />
                      <label
                        htmlFor="useFolderPaths"
                        className="text-sm font-semibold text-zinc-700 dark:text-zinc-300"
                      >
                        Use Folder Paths (Direct File System Access)
                      </label>
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-500 mb-3 ml-6">
                      Process images directly from folder and save to output folder (no ZIP download)
                    </p>
                    <div className="bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg p-2 mb-3 ml-6">
                      <p className="text-xs text-yellow-700 dark:text-yellow-300">
                        ⚠️ Note: Requires absolute paths. Windows: C:\\Users\\Path | Linux: /home/user/path
                      </p>
                    </div>
                    
                    {useFolderPaths && (
                      <div className="ml-6 space-y-3">
                        <div>
                          <label className="block text-sm font-medium mb-1 text-zinc-700 dark:text-zinc-300">
                            Input Folder Path
                          </label>
                          <input
                            type="text"
                            value={inputFolderPath}
                            onChange={(e) => setInputFolderPath(e.target.value)}
                            placeholder="C:\\Users\\YourName\\Pictures or /home/username/Pictures"
                            className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded bg-white dark:bg-zinc-800 text-black dark:text-zinc-50 text-sm"
                          />
                          <p className="text-xs text-zinc-500 dark:text-zinc-500 mt-1">
                            Windows: C:\\Users\\YourName\\Pictures | Linux/Ubuntu: /home/username/Pictures
                          </p>
                        </div>
                        <div>
                          <label className="block text-sm font-medium mb-1 text-zinc-700 dark:text-zinc-300">
                            Output Folder Path
                          </label>
                          <input
                            type="text"
                            value={outputFolderPath}
                            onChange={(e) => setOutputFolderPath(e.target.value)}
                            placeholder="C:\\Users\\YourName\\Processed or /home/username/Processed"
                            className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded bg-white dark:bg-zinc-800 text-black dark:text-zinc-50 text-sm"
                          />
                          <p className="text-xs text-zinc-500 dark:text-zinc-500 mt-1">
                            Folder will be created if it doesn't exist
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center mb-2">
                    <input
                      type="checkbox"
                      id="pythonSmartCrop"
                      checked={pythonSmartCrop}
                      onChange={(e) => {
                        setPythonSmartCrop(e.target.checked);
                        if (e.target.checked) setSmartCrop(false);
                      }}
                      className="mr-2"
                    />
                    <label
                      htmlFor="pythonSmartCrop"
                      className="text-sm font-semibold text-zinc-700 dark:text-zinc-300"
                    >
                      Python Smart Crop (Dynamic Canvas)
                    </label>
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-500 mb-4 ml-6">
                    Python-based detection, centers object in dynamic showcase area
                  </p>

                  {pythonSmartCrop && (
                    <>
                      <div className="mb-4 ml-6">
                        <label className="block text-sm font-medium mb-2 text-zinc-700 dark:text-zinc-300">
                          Output Width (px)
                        </label>
                        <input
                          type="number"
                          min="100"
                          max="5000"
                          value={pythonOutputWidth}
                          onChange={(e) => setPythonOutputWidth(parseInt(e.target.value) || 1200)}
                          className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded bg-white dark:bg-zinc-800 text-black dark:text-zinc-50"
                        />
                      </div>
                      <div className="mb-4 ml-6">
                        <label className="block text-sm font-medium mb-2 text-zinc-700 dark:text-zinc-300">
                          Output Height (px)
                        </label>
                        <input
                          type="number"
                          min="100"
                          max="5000"
                          value={pythonOutputHeight}
                          onChange={(e) => setPythonOutputHeight(parseInt(e.target.value) || 1200)}
                          className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded bg-white dark:bg-zinc-800 text-black dark:text-zinc-50"
                        />
                        <p className="text-xs text-zinc-500 dark:text-zinc-500 mt-1">
                          Showcase area: {Math.round(Math.min(pythonOutputWidth, pythonOutputHeight) * 0.88)}×{Math.round(Math.min(pythonOutputWidth, pythonOutputHeight) * 0.88)}px
                        </p>
                      </div>
                    </>
                  )}

                  <div className="flex items-center mb-4">
                    <input
                      type="checkbox"
                      id="smartCrop"
                      checked={smartCrop}
                      onChange={(e) => {
                        setSmartCrop(e.target.checked);
                        if (e.target.checked) setPythonSmartCrop(false);
                      }}
                      className="mr-2"
                    />
                    <label
                      htmlFor="smartCrop"
                      className="text-sm font-semibold text-zinc-700 dark:text-zinc-300"
                    >
                      Smart Crop & Square Format (Node.js)
                    </label>
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-500 mb-4 ml-6">
                    Auto-detect object, remove white space, crop to 1080×1080 square
                  </p>

                  {(smartCrop || pythonSmartCrop) && (
                    <>
                      <div className="mb-4">
                        <label className="block text-sm font-medium mb-2 text-zinc-700 dark:text-zinc-300">
                          DPI: {dpi}
                        </label>
                        <select
                          value={dpi}
                          onChange={(e) => setDpi(parseInt(e.target.value))}
                          className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded bg-white dark:bg-zinc-800 text-black dark:text-zinc-50"
                        >
                          <option value={72}>72 DPI (Web)</option>
                          <option value={150}>150 DPI (Standard Print)</option>
                          <option value={300}>300 DPI (High Quality Print)</option>
                        </select>
                        <p className="text-xs text-zinc-500 dark:text-zinc-500 mt-1">
                          {dpi > 72 && 'Light sharpening will be applied for better clarity'}
                        </p>
                      </div>

                      <div>
                        <label className="block text-sm font-medium mb-2 text-zinc-700 dark:text-zinc-300">
                          Padding: {padding}px
                        </label>
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={padding}
                          onChange={(e) => setPadding(parseInt(e.target.value))}
                          className="w-full"
                        />
                        <p className="text-xs text-zinc-500 dark:text-zinc-500 mt-1">
                          Space around object after cropping
                        </p>
                      </div>
                    </>
                  )}
                </div>

                {activeMode === 'process' ? (
                  <button
                    onClick={handleProcess}
                    disabled={(useFolderPaths ? (!inputFolderPath || !outputFolderPath) : selectedFiles.length === 0) || isProcessing}
                    className="w-full px-4 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-zinc-400 disabled:cursor-not-allowed font-semibold"
                  >
                    {isProcessing ? 'Processing...' : useFolderPaths ? 'Process Folder' : 'Process All Images'}
                  </button>
                ) : (
                  <button
                    onClick={handleAnnotateDimensions}
                    disabled={selectedFiles.length === 0 || !csvFile || isProcessing}
                    className="hidden w-full px-4 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-zinc-400 disabled:cursor-not-allowed font-semibold"
                  >
                    {isProcessing ? 'Annotating...' : 'Annotate Dimensions'}
                  </button>
                )}
              </div>
            </div>
            )}

            {activeMode === 'dimensions' && (
              <div className="hidden bg-white dark:bg-zinc-900 rounded-lg p-6 shadow-sm">
                <h2 className="text-xl font-semibold mb-4 text-black dark:text-zinc-50">
                  📖 Complete Guide: How to Get Annotated Images
                </h2>
                <div className="space-y-4">
                  <div className="bg-gradient-to-r from-blue-50 to-purple-50 dark:from-blue-900/20 dark:to-purple-900/20 rounded-lg p-4 border border-blue-200 dark:border-blue-800">
                    <h3 className="font-semibold text-black dark:text-zinc-50 mb-3">🎯 Step-by-Step Process:</h3>
                    <ol className="list-decimal list-inside space-y-3 text-sm text-zinc-700 dark:text-zinc-300">
                      <li>
                        <strong>Step 1 - Upload CSV:</strong> Drag & drop or click to upload your CSV file 
                        <br/><span className="text-xs text-zinc-500 ml-6">Example: <code>dimensions_cm.csv</code> with columns: image_name, height_cm, width_cm, depth_cm</span>
                      </li>
                      <li>
                        <strong>Step 2 - Upload Images:</strong> Upload images that match filenames in your CSV
                        <br/><span className="text-xs text-zinc-500 ml-6">Example: If CSV has <code>3DB12.png</code>, upload image named <code>3DB12.png</code></span>
                      </li>
                      <li>
                        <strong>Step 3 - Click "Annotate Dimensions":</strong> The button is in the right sidebar
                        <br/><span className="text-xs text-zinc-500 ml-6">Wait for processing to complete (you'll see "Annotating..." message)</span>
                      </li>
                      <li>
                        <strong>Step 4 - View Results:</strong> Scroll down to see "✅ Annotated Images" section
                        <br/><span className="text-xs text-zinc-500 ml-6">Page will auto-scroll to show your annotated images with dimension lines</span>
                      </li>
                      <li>
                        <strong>Step 5 - Download:</strong> 
                        <br/><span className="text-xs text-zinc-500 ml-6">• Click <strong>"📥 Download All (ZIP)"</strong> to get all images in one ZIP file</span>
                        <br/><span className="text-xs text-zinc-500 ml-6">• Or click <strong>"Download"</strong> button on each individual image</span>
                      </li>
                    </ol>
                  </div>
                  <div className="bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg p-3">
                    <p className="text-sm text-yellow-800 dark:text-yellow-200 font-semibold mb-2">⚠️ Important Notes:</p>
                    <ul className="text-xs text-yellow-700 dark:text-yellow-300 space-y-1 list-disc list-inside">
                      <li>Image filenames must match CSV <code>image_name</code> column exactly (case doesn't matter)</li>
                      <li>If images don't appear after processing, check browser console (F12) for error messages</li>
                      <li>The processed images will have dimension lines drawn on them automatically</li>
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
        )} {/* end activeMode !== 'door' && activeMode !== 'email' && activeMode !== 'htmlExtractor' && activeMode !== 'pdfText' */}
      </main>

      <footer className="border-t border-zinc-200 dark:border-zinc-800 py-5 text-center text-xs text-zinc-500 dark:text-zinc-400">
        Media Processing Studio · Built with Next.js, React, Node.js and Python (OpenCV, ffmpeg)
      </footer>

      {selectedImageIndex !== null && processedImages[selectedImageIndex] && (() => {
        const image = processedImages[selectedImageIndex];
        const originalData = originalFilesData.get(image.originalFilename);
        if (!originalData) return null;
        return (
          <ImageModal
            isOpen={selectedImageIndex !== null}
            onClose={() => setSelectedImageIndex(null)}
            originalSrc={originalData.preview}
            processedSrc={`data:${image.mimetype};base64,${image.data}`}
            originalFilename={image.originalFilename}
            processedFilename={image.filename}
            originalSize={image.originalSize}
            processedSize={image.processedSize}
            sizeReduction={image.sizeReduction}
            onDownload={() => {
              handleDownloadIndividual(image);
              setSelectedImageIndex(null);
            }}
          />
        );
      })()}
    </div>
  );
}
