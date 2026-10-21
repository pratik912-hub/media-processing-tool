'use client';

import { useMemo, useState } from 'react';
import {
  extractUrlsFromHtml,
  resolveUrl,
  dedupePreserveOrder,
  filenameFromUrl,
  isAbsoluteUrl,
  type UrlSource,
} from '@/lib/url-extractor';
import { uniqueFilename } from '@/lib/filename-utils';

interface ExtractedImage {
  id: string;
  url: string;
  filename: string;
  source: UrlSource;
  selected: boolean;
  needsBaseUrl: boolean;
  broken: boolean;
}

interface ZipProgress {
  completed: number;
  total: number;
  failed: number;
}

interface ZipDoneEvent {
  type: 'done';
  zip: string;
  succeeded: number;
  failed: number;
  failedUrls: Array<{ url: string; error: string }>;
}

const SOURCE_LABELS: Record<UrlSource, string> = {
  'img-src': 'IMG SRC',
  'img-srcset': 'IMG SRCSET',
  'source-srcset': 'SOURCE SRCSET',
  'css-background-image': 'BACKGROUND-IMAGE',
  'css-background': 'BACKGROUND',
};

const EXAMPLE_HTML = `<img src="https://example.com/image.jpg">
<img srcset="https://example.com/a.jpg 400w, https://example.com/b.jpg 800w">
<source srcset="https://example.com/image.webp">
<div style="background-image:url('https://example.com/banner.jpg')"></div>`;

export default function HtmlImageExtractor() {
  const [htmlInput, setHtmlInput] = useState('');
  const [baseUrl, setBaseUrl] = useState('');

  const [optImgSrc, setOptImgSrc] = useState(true);
  const [optImgSrcset, setOptImgSrcset] = useState(true);
  const [optSourceSrcset, setOptSourceSrcset] = useState(false);
  const [optCssBgImage, setOptCssBgImage] = useState(false);
  const [optCssBg, setOptCssBg] = useState(false);
  const [optAll, setOptAll] = useState(false);

  const [images, setImages] = useState<ExtractedImage[]>([]);
  const [duplicateCount, setDuplicateCount] = useState(0);
  const [filterText, setFilterText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [zipNotice, setZipNotice] = useState<{ text: string; hasFailures: boolean } | null>(null);

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [zipProgress, setZipProgress] = useState<ZipProgress | null>(null);

  const hasAnySourceSelected =
    optAll || optImgSrc || optImgSrcset || optSourceSrcset || optCssBgImage || optCssBg;

  const toggleExtractAll = (checked: boolean) => {
    setOptAll(checked);
    if (checked) {
      setOptImgSrc(true);
      setOptImgSrcset(true);
      setOptSourceSrcset(true);
      setOptCssBgImage(true);
      setOptCssBg(true);
    }
  };

  const handleExtract = () => {
    setError(null);
    setZipNotice(null);

    if (!htmlInput.trim()) {
      setError('Paste some HTML first.');
      return;
    }
    if (!hasAnySourceSelected) {
      setError('Select at least one source type to extract from.');
      return;
    }

    try {
      const rawUrls = extractUrlsFromHtml(htmlInput, {
        imgSrc: optImgSrc,
        imgSrcset: optImgSrcset,
        sourceSrcset: optSourceSrcset,
        cssBackgroundImage: optCssBgImage,
        cssBackground: optCssBg,
        all: optAll,
      });

      const resolved = rawUrls
        .map((r) => {
          const url = resolveUrl(r.raw, baseUrl);
          return url ? { url, source: r.source } : null;
        })
        .filter((x): x is { url: string; source: UrlSource } => x !== null);

      const { unique, duplicateCount: dupCount } = dedupePreserveOrder(resolved);

      const usedNames = new Set<string>();
      const nextImages: ExtractedImage[] = unique.map((item, index) => ({
        id: `img-${index}`,
        url: item.url,
        source: item.source,
        filename: uniqueFilename(filenameFromUrl(item.url), usedNames),
        selected: true,
        needsBaseUrl: !isAbsoluteUrl(item.url),
        broken: false,
      }));

      setImages(nextImages);
      setDuplicateCount(dupCount);
      setFilterText('');
    } catch (err) {
      setError(err instanceof Error ? `Failed to parse HTML: ${err.message}` : 'Failed to parse HTML.');
    }
  };

  const handleClear = () => {
    setHtmlInput('');
    setBaseUrl('');
    setImages([]);
    setDuplicateCount(0);
    setFilterText('');
    setError(null);
    setZipNotice(null);
  };

  const filteredImages = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return images;
    return images.filter((img) => img.filename.toLowerCase().includes(q) || img.url.toLowerCase().includes(q));
  }, [images, filterText]);

  const selectedImages = useMemo(() => images.filter((img) => img.selected), [images]);

  const toggleSelected = (id: string) => {
    setImages((prev) => prev.map((img) => (img.id === id ? { ...img, selected: !img.selected } : img)));
  };

  const setVisibleSelected = (selected: boolean) => {
    const visibleIds = new Set(filteredImages.map((img) => img.id));
    setImages((prev) => prev.map((img) => (visibleIds.has(img.id) ? { ...img, selected } : img)));
  };

  const markBroken = (id: string) => {
    setImages((prev) => prev.map((img) => (img.id === id ? { ...img, broken: true } : img)));
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  };

  const copyText = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  };

  const handleCopyUrl = async (img: ExtractedImage) => {
    const ok = await copyText(img.url);
    if (ok) {
      setCopiedId(img.id);
      setTimeout(() => setCopiedId((cur) => (cur === img.id ? null : cur)), 1500);
    } else {
      setError('Could not copy to clipboard.');
    }
  };

  const handleCopySelected = async () => {
    if (selectedImages.length === 0) return;
    const ok = await copyText(selectedImages.map((img) => img.url).join('\n'));
    if (ok) {
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1500);
    } else {
      setError('Could not copy to clipboard.');
    }
  };

  const handleDownloadSingle = async (img: ExtractedImage) => {
    setDownloadingId(img.id);
    setError(null);
    try {
      try {
        const res = await fetch(img.url);
        if (!res.ok) throw new Error('direct fetch failed');
        const blob = await res.blob();
        triggerBlobDownload(blob, img.filename);
      } catch {
        // Direct fetch likely blocked by CORS — fall back to our same-origin proxy.
        const proxyUrl = `/api/html-extractor/proxy-image?url=${encodeURIComponent(img.url)}&filename=${encodeURIComponent(img.filename)}`;
        const res = await fetch(proxyUrl);
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          throw new Error(data?.error || 'Failed to download image');
        }
        const blob = await res.blob();
        triggerBlobDownload(blob, img.filename);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download image');
    } finally {
      setDownloadingId(null);
    }
  };

  const downloadZip = async (targets: ExtractedImage[], zipFilename: string) => {
    if (targets.length === 0) return;

    setIsZipping(true);
    setZipNotice(null);
    setError(null);
    setZipProgress({ completed: 0, total: targets.length, failed: 0 });

    try {
      const response = await fetch('/api/html-extractor/zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: targets.map((img) => ({ url: img.url, filename: img.filename })),
        }),
      });

      if (!response.ok || !response.body) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || 'Failed to start ZIP download');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalPayload: ZipDoneEvent | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let newlineIndex;
        while ((newlineIndex = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newlineIndex);
          buffer = buffer.slice(newlineIndex + 1);
          if (!line.trim()) continue;

          const event = JSON.parse(line);
          if (event.type === 'progress') {
            setZipProgress((prev) => ({
              completed: event.completed,
              total: event.total,
              failed: (prev?.failed || 0) + (event.status === 'failed' ? 1 : 0),
            }));
          } else if (event.type === 'done') {
            finalPayload = event as ZipDoneEvent;
          }
        }
      }

      if (!finalPayload) throw new Error('No response received from server');

      const byteChars = atob(finalPayload.zip);
      const byteNumbers = new Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) byteNumbers[i] = byteChars.charCodeAt(i);
      const blob = new Blob([new Uint8Array(byteNumbers)], { type: 'application/zip' });
      triggerBlobDownload(blob, zipFilename);

      setZipNotice(
        finalPayload.failed > 0
          ? { text: `${finalPayload.succeeded} image(s) zipped. ${finalPayload.failed} failed and were skipped.`, hasFailures: true }
          : { text: `${finalPayload.succeeded} image(s) zipped successfully.`, hasFailures: false }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create ZIP file');
    } finally {
      setIsZipping(false);
      setZipProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-zinc-900 rounded-xl p-6 shadow-sm border border-zinc-100 dark:border-zinc-800">
        <div className="flex items-center gap-3 mb-1">
          <span className="text-2xl">🔗</span>
          <h2 className="text-xl font-bold text-black dark:text-zinc-50">HTML Image Extractor</h2>
        </div>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 ml-10">
          Paste any HTML snippet to pull out image URLs from &lt;img&gt;, &lt;source&gt;, and inline CSS backgrounds.
        </p>
      </div>

      {/* Source type selection */}
      <div className="bg-white dark:bg-zinc-900 rounded-xl p-6 shadow-sm border border-zinc-100 dark:border-zinc-800">
        <label className="block text-sm font-semibold text-black dark:text-zinc-100 mb-3">Extract URLs From</label>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <label className="flex items-center gap-1.5 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={optImgSrc || optAll}
              disabled={optAll}
              onChange={(e) => setOptImgSrc(e.target.checked)}
            />
            IMG SRC
          </label>
          <label className="flex items-center gap-1.5 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={optImgSrcset || optAll}
              disabled={optAll}
              onChange={(e) => setOptImgSrcset(e.target.checked)}
            />
            IMG SRCSET
          </label>
          <label className="flex items-center gap-1.5 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={optSourceSrcset || optAll}
              disabled={optAll}
              onChange={(e) => setOptSourceSrcset(e.target.checked)}
            />
            SOURCE SRCSET
          </label>
          <label className="flex items-center gap-1.5 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={optCssBgImage || optAll}
              disabled={optAll}
              onChange={(e) => setOptCssBgImage(e.target.checked)}
            />
            CSS BACKGROUND-IMAGE
          </label>
          <label className="flex items-center gap-1.5 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={optCssBg || optAll}
              disabled={optAll}
              onChange={(e) => setOptCssBg(e.target.checked)}
            />
            CSS BACKGROUND
          </label>
          <span className="w-px h-4 bg-zinc-300 dark:bg-zinc-700" />
          <label className="flex items-center gap-1.5 text-sm font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer">
            <input type="checkbox" checked={optAll} onChange={(e) => toggleExtractAll(e.target.checked)} />
            EXTRACT ALL
          </label>
        </div>
      </div>

      {/* Base URL + HTML input */}
      <div className="bg-white dark:bg-zinc-900 rounded-xl p-6 shadow-sm border border-zinc-100 dark:border-zinc-800 space-y-4">
        <div>
          <label className="block text-sm font-semibold text-black dark:text-zinc-100 mb-2">
            Base Website URL <span className="font-normal text-zinc-400">(optional — resolves relative URLs like /media/image.jpg)</span>
          </label>
          <input
            type="text"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://example.com"
            className="w-full px-4 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-black dark:text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="block text-sm font-semibold text-black dark:text-zinc-100">HTML Source</label>
            {htmlInput && (
              <button onClick={() => setHtmlInput('')} className="text-xs text-zinc-400 hover:text-red-500 transition-colors">
                Clear
              </button>
            )}
          </div>
          <textarea
            value={htmlInput}
            onChange={(e) => setHtmlInput(e.target.value)}
            placeholder={EXAMPLE_HTML}
            rows={12}
            spellCheck={false}
            className="w-full px-4 py-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-black dark:text-zinc-100 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
          />
          {htmlInput && <p className="mt-1.5 text-xs text-zinc-400">{htmlInput.length.toLocaleString()} characters</p>}
        </div>

        <div className="flex gap-3">
          <button
            onClick={handleExtract}
            className="flex-1 py-3 rounded-xl font-bold text-white text-sm transition-all bg-indigo-600 hover:bg-indigo-700"
          >
            Extract Images
          </button>
          <button
            onClick={handleClear}
            className="px-6 py-3 rounded-xl font-semibold text-sm transition-colors bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-700"
          >
            Clear
          </button>
        </div>

        {error && (
          <div className="rounded-xl p-4 border bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-800">
            <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
          </div>
        )}
      </div>

      {/* Results */}
      {images.length > 0 && (
        <div className="bg-white dark:bg-zinc-900 rounded-xl p-6 shadow-sm border border-zinc-100 dark:border-zinc-800" data-results-section>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              <span className="font-bold text-black dark:text-zinc-100">{images.length}</span> Images Found
              <span className="mx-2 opacity-40">|</span>
              <span className="font-bold text-black dark:text-zinc-100">{duplicateCount}</span> Duplicates Removed
            </p>
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Search by filename or URL…"
              className="w-full sm:w-72 px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-black dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 mb-4">
            <button
              onClick={() => setVisibleSelected(true)}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-700"
            >
              Select All
            </button>
            <button
              onClick={() => setVisibleSelected(false)}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-700"
            >
              Deselect All
            </button>
            <button
              onClick={handleCopySelected}
              disabled={selectedImages.length === 0}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {copiedAll ? 'Copied!' : `Copy Selected URLs (${selectedImages.length})`}
            </button>
            <button
              onClick={() => downloadZip(selectedImages, 'selected-images.zip')}
              disabled={selectedImages.length === 0 || isZipping}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Download Selected ({selectedImages.length})
            </button>
            <button
              onClick={() => downloadZip(images, 'all-images.zip')}
              disabled={images.length === 0 || isZipping}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-green-600 hover:bg-green-700 text-white disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Download All ({images.length})
            </button>
          </div>

          {isZipping && zipProgress && (
            <div className="mb-4">
              <div className="flex justify-between text-xs text-zinc-500 dark:text-zinc-400 mb-1">
                <span>
                  Zipping images… {zipProgress.completed}/{zipProgress.total}
                  {zipProgress.failed > 0 ? ` (${zipProgress.failed} failed)` : ''}
                </span>
                <span>{Math.round((zipProgress.completed / zipProgress.total) * 100)}%</span>
              </div>
              <div className="w-full h-2 bg-zinc-200 dark:bg-zinc-700 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all"
                  style={{ width: `${(zipProgress.completed / zipProgress.total) * 100}%` }}
                />
              </div>
            </div>
          )}

          {zipNotice && (
            <div
              className={`mb-4 rounded-xl p-3 border text-sm ${
                zipNotice.hasFailures
                  ? 'bg-yellow-50 dark:bg-yellow-900/20 border-yellow-200 dark:border-yellow-800 text-yellow-800 dark:text-yellow-200'
                  : 'bg-green-50 dark:bg-green-950 border-green-200 dark:border-green-800 text-green-700 dark:text-green-300'
              }`}
            >
              {zipNotice.text}
            </div>
          )}

          {filteredImages.length === 0 ? (
            <p className="text-center py-10 text-sm text-zinc-400 dark:text-zinc-600">No images match your search.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredImages.map((img) => (
                <div
                  key={img.id}
                  className={`border rounded-lg p-3 bg-zinc-50 dark:bg-zinc-800 transition-colors ${
                    img.selected
                      ? 'border-blue-400 dark:border-blue-600 ring-1 ring-blue-400/40'
                      : 'border-zinc-200 dark:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <label className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer">
                      <input type="checkbox" checked={img.selected} onChange={() => toggleSelected(img.id)} />
                      Select
                    </label>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                      {SOURCE_LABELS[img.source]}
                    </span>
                  </div>

                  <div className="w-full h-32 rounded border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-black mb-2 flex items-center justify-center overflow-hidden">
                    {img.broken ? (
                      <span className="text-xs text-zinc-400 px-2 text-center">⚠️ Preview unavailable</span>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={img.url}
                        alt={img.filename}
                        className="max-w-full max-h-full object-contain"
                        onError={() => markBroken(img.id)}
                        onContextMenu={(e) => e.preventDefault()}
                        onDragStart={(e) => e.preventDefault()}
                      />
                    )}
                  </div>

                  <p className="text-xs font-medium text-zinc-700 dark:text-zinc-200 truncate" title={img.filename}>
                    {img.filename}
                  </p>
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate" title={img.url}>
                    {img.url}
                  </p>
                  {img.needsBaseUrl && (
                    <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">
                      ⚠️ Relative URL — set Base URL to resolve
                    </p>
                  )}

                  <div className="flex gap-1.5 mt-2">
                    <button
                      onClick={() => handleCopyUrl(img)}
                      className="flex-1 px-2 py-1 text-xs rounded bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 dark:hover:bg-zinc-600 text-zinc-700 dark:text-zinc-200"
                    >
                      {copiedId === img.id ? 'Copied!' : 'Copy URL'}
                    </button>
                    <button
                      onClick={() => handleDownloadSingle(img)}
                      disabled={downloadingId === img.id}
                      className="flex-1 px-2 py-1 text-xs rounded bg-green-600 hover:bg-green-700 text-white disabled:opacity-50"
                    >
                      {downloadingId === img.id ? '…' : 'Download'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
