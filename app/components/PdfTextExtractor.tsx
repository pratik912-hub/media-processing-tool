'use client';

import { useEffect, useRef, useState } from 'react';
import { useToast } from './Toast';
import {
  CheckCircleIcon,
  CopyIcon,
  DownloadIcon,
  ErrorIcon,
  FileTextIcon,
  ImageIcon,
  LockIcon,
  Spinner,
  TrashIcon,
  UploadIcon,
  XIcon,
} from './icons';
import {
  ExtractCancelled,
  extractText,
  isImage,
  isPdf,
  OCR_LANGUAGES,
  type ExtractMode,
  type ExtractResult,
} from '@/lib/pdf-text';

type Status = 'queued' | 'working' | 'done' | 'error' | 'cancelled';

interface Item {
  id: string;
  file: File;
  status: Status;
  progress: number;
  label: string;
  result?: ExtractResult;
  error?: string;
}

const MODES: { value: ExtractMode; title: string; detail: string }[] = [
  { value: 'auto', title: 'Auto (recommended)', detail: "Uses the PDF's own text; OCR only for scanned pages and images." },
  { value: 'ocr', title: 'OCR every page', detail: 'For scans with a little typed text, or PDFs whose text copies out as gibberish.' },
  { value: 'text', title: 'Text layer only', detail: 'Fastest. Skips OCR, so scanned pages come out empty.' },
];

const formatSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const baseName = (name: string) => name.replace(/\.[^.]+$/, '') || 'extracted-text';

function downloadText(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function describe(result: ExtractResult) {
  const ocrPages = result.pages.filter((p) => p.method === 'ocr');
  const conf = ocrPages.filter((p) => p.confidence != null);
  const avg = conf.length ? Math.round(conf.reduce((s, p) => s + (p.confidence ?? 0), 0) / conf.length) : null;
  if (result.kind === 'image') return avg != null ? `Read with OCR · ${avg}% confidence` : 'Read with OCR';
  const pages = `${result.pages.length} page${result.pages.length === 1 ? '' : 's'}`;
  if (!ocrPages.length) return `${pages} · text layer`;
  return `${pages} · ${ocrPages.length} read with OCR${avg != null ? ` (${avg}% confidence)` : ''}`;
}

export default function PdfTextExtractor() {
  const toast = useToast();
  const [items, setItems] = useState<Item[]>([]);
  const [mode, setMode] = useState<ExtractMode>('auto');
  const [language, setLanguage] = useState('eng');
  const [running, setRunning] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const nextId = useRef(1);

  // Switching to another tool unmounts this one — stop any OCR still running
  useEffect(() => () => abortRef.current?.abort(), []);

  const update =(id: string, patch: Partial<Item>) =>
    setItems((all) => all.map((it) => (it.id === id ? { ...it, ...patch } : it)));

  const addFiles = (list: FileList | File[]) => {
    const files = Array.from(list);
    const supported = files.filter((f) => isPdf(f) || isImage(f));
    const unsupported = files.length - supported.length;
    const existing = new Set(items.map((it) => `${it.file.name}:${it.file.size}`));
    const fresh = supported.filter((f) => !existing.has(`${f.name}:${f.size}`));
    const duplicates = supported.length - fresh.length;

    if (fresh.length) {
      setItems((all) => [
        ...all,
        ...fresh.map((file) => ({ id: String(nextId.current++), file, status: 'queued' as const, progress: 0, label: 'Ready' })),
      ]);
    }
    if (unsupported) toast.warning(`${unsupported} file(s) skipped — only PDFs and images (PNG, JPG, WebP…) are supported.`);
    if (duplicates) toast.info(`${duplicates} file(s) already in the list were skipped.`);
  };

  const pending = items.filter((it) => it.status !== 'done');
  const toProcess = pending.length ? pending : items;

  const run = async () => {
    if (!toProcess.length || running) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    let done = 0;
    let failed = 0;

    for (const item of toProcess) {
      if (controller.signal.aborted) break;
      update(item.id, { status: 'working', progress: 0, label: 'Starting…', error: undefined });
      try {
        const result = await extractText(item.file, {
          mode,
          language,
          signal: controller.signal,
          onProgress: ({ label, fraction }) => update(item.id, { label, progress: fraction }),
        });
        update(item.id, { status: 'done', progress: 1, label: 'Done', result });
        // Show the first finished file straight away
        setSelectedId((current) => current ?? item.id);
        done++;
      } catch (err) {
        if (err instanceof ExtractCancelled) {
          update(item.id, { status: 'cancelled', progress: 0, label: 'Cancelled' });
          break;
        }
        failed++;
        update(item.id, { status: 'error', progress: 0, label: 'Failed', error: err instanceof Error ? err.message : String(err) });
      }
    }

    // Anything that never started stays queued
    setItems((all) => all.map((it) => (it.status === 'working' ? { ...it, status: 'cancelled', label: 'Cancelled' } : it)));
    setRunning(false);
    abortRef.current = null;

    if (controller.signal.aborted) toast.info('Extraction cancelled.');
    else if (failed && done) toast.warning(`${done} file(s) done, ${failed} failed — see the file list for details.`);
    else if (failed) toast.error('Text could not be extracted. See the file list for details.');
    else if (done) toast.success(`Extracted text from ${done} file${done === 1 ? '' : 's'}.`);
  };

  const removeItem = (id: string) => {
    setItems((all) => all.filter((it) => it.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const clearAll = () => {
    setItems([]);
    setSelectedId(null);
  };

  const finished = items.filter((it) => it.status === 'done' && it.result);
  const selected = items.find((it) => it.id === selectedId && it.result) ?? finished[0];

  const combinedText = finished.map((it) => `===== ${it.file.name} =====\n\n${it.result!.text}`).join('\n\n\n');

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copied to clipboard.');
    } catch {
      toast.error('Copy failed — select the text and press Ctrl+C instead.');
    }
  };

  const openPicker = () => inputRef.current?.click();

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        {/* Upload */}
        <div
          role="button"
          tabIndex={0}
          aria-label="Upload PDFs or images"
          onClick={openPicker}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openPicker();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            addFiles(e.dataTransfer.files);
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed text-center transition-colors ${
            items.length ? 'gap-1 px-6 py-5' : 'gap-3 px-6 py-12'
          } ${
            dragging
              ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40'
              : 'border-zinc-300 bg-white hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-indigo-500 dark:hover:bg-indigo-950/20'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="application/pdf,.pdf,image/*"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = ''; // allow choosing the same file again later
            }}
          />
          {!items.length && (
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
              <UploadIcon size={24} />
            </span>
          )}
          <p className="text-sm text-zinc-700 dark:text-zinc-200">
            <span className="font-semibold text-indigo-600 dark:text-indigo-400">
              {items.length ? 'Add more files' : 'Click to upload'}
            </span>{' '}
            or drag and drop
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            PDFs (typed or scanned) and images — PNG, JPG, WebP, BMP, GIF · multiple files
          </p>
        </div>

        {/* File list */}
        {items.length > 0 && (
          <section className="card p-4" aria-label="Files">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-semibold text-zinc-900 dark:text-zinc-50">
                Files <span className="font-normal text-zinc-500 dark:text-zinc-400">({items.length})</span>
              </h3>
              <button type="button" onClick={clearAll} disabled={running} className="btn-ghost-danger disabled:opacity-40">
                <TrashIcon size={16} /> Clear all
              </button>
            </div>
            <ul className="space-y-2">
              {items.map((it) => {
                const isSelected = selected?.id === it.id;
                const Icon = isPdf(it.file) ? FileTextIcon : ImageIcon;
                return (
                  <li
                    key={it.id}
                    className={`rounded-lg border p-3 transition-colors ${
                      isSelected
                        ? 'border-indigo-300 bg-indigo-50/60 dark:border-indigo-700 dark:bg-indigo-950/30'
                        : 'border-zinc-200 bg-zinc-50/60 dark:border-zinc-800 dark:bg-zinc-950/40'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon size={22} className="shrink-0 text-zinc-500 dark:text-zinc-400" />
                      <button
                        type="button"
                        disabled={it.status !== 'done'}
                        onClick={() => setSelectedId(it.id)}
                        className="min-w-0 flex-1 text-left disabled:cursor-default"
                        title={it.status === 'done' ? 'Show extracted text' : undefined}
                      >
                        <p className="truncate text-sm font-medium text-zinc-800 dark:text-zinc-100">{it.file.name}</p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {formatSize(it.file.size)}
                          {it.result && ` · ${describe(it.result)} · ${it.result.words.toLocaleString()} words`}
                        </p>
                      </button>
                      <StatusBadge item={it} />
                      {it.status !== 'working' && (
                        <button
                          type="button"
                          onClick={() => removeItem(it.id)}
                          disabled={running}
                          aria-label={`Remove ${it.file.name}`}
                          className="rounded-md p-1 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700 disabled:opacity-40 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                        >
                          <XIcon size={16} />
                        </button>
                      )}
                    </div>
                    {it.status === 'working' && (
                      <div className="mt-2.5">
                        <div className="h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                          <div
                            className="h-full rounded-full bg-indigo-500 transition-[width] duration-300"
                            style={{ width: `${Math.max(3, it.progress * 100)}%` }}
                          />
                        </div>
                        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400" aria-live="polite">
                          {it.label}
                        </p>
                      </div>
                    )}
                    {it.status === 'error' && it.error && (
                      <p className="mt-2 text-xs text-red-600 dark:text-red-400">{it.error}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Extracted text */}
        {selected?.result && (
          <section className="card overflow-hidden" aria-label="Extracted text">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
              <div className="min-w-0">
                <h3 className="truncate font-semibold text-zinc-900 dark:text-zinc-50">{selected.file.name}</h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {describe(selected.result)} · {selected.result.words.toLocaleString()} words ·{' '}
                  {selected.result.characters.toLocaleString()} characters
                </p>
              </div>
              <div className="flex gap-2">
                <button type="button" className="btn-secondary" onClick={() => copy(selected.result!.text)}>
                  <CopyIcon size={16} /> Copy
                </button>
                <button
                  type="button"
                  className="btn-primary py-2"
                  onClick={() => downloadText(`${baseName(selected.file.name)}.txt`, selected.result!.text)}
                >
                  <DownloadIcon size={16} /> Download .txt
                </button>
              </div>
            </div>
            {selected.result.words === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
                No text was found.{' '}
                {mode === 'text'
                  ? 'This looks like a scanned file — switch to "Auto" or "OCR every page" and extract again.'
                  : 'The file may be blank, or the writing too small or blurry to read.'}
              </div>
            ) : (
              <textarea
                readOnly
                value={selected.result.text}
                aria-label={`Text extracted from ${selected.file.name}`}
                className="block h-112 w-full resize-y bg-transparent px-4 py-3 font-mono text-[13px] leading-relaxed text-zinc-800 focus:outline-none dark:text-zinc-200"
              />
            )}
          </section>
        )}
      </div>

      {/* Options */}
      <aside className="lg:sticky lg:top-32 lg:self-start">
        <div className="card p-5">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">Extraction options</h2>

          <fieldset className="mt-4" disabled={running}>
            <legend className="section-title">Read mode</legend>
            <div className="space-y-2">
              {MODES.map((m) => (
                <label
                  key={m.value}
                  className={`flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors ${
                    mode === m.value
                      ? 'border-indigo-400 bg-indigo-50/70 dark:border-indigo-600 dark:bg-indigo-950/40'
                      : 'border-zinc-200 hover:border-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="pdf-read-mode"
                    value={m.value}
                    checked={mode === m.value}
                    onChange={() => setMode(m.value)}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="block text-sm font-medium text-zinc-800 dark:text-zinc-100">{m.title}</span>
                    <span className="block text-xs text-zinc-500 dark:text-zinc-400">{m.detail}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="mt-5">
            <label htmlFor="pdf-ocr-language" className="field-label">
              OCR language
            </label>
            <select
              id="pdf-ocr-language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              disabled={running || mode === 'text'}
              className="field disabled:opacity-50"
            >
              {OCR_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
            <p className="hint">The language written in your scans and images.</p>
          </div>

          <div className="mt-6 space-y-2">
            {running ? (
              <button type="button" onClick={() => abortRef.current?.abort()} className="btn-secondary w-full py-2.5">
                <Spinner size={16} /> Extracting… · Cancel
              </button>
            ) : (
              <button type="button" onClick={run} disabled={!items.length} className="btn-primary w-full">
                <FileTextIcon size={18} />
                {!items.length
                  ? 'Extract text'
                  : pending.length
                    ? `Extract text from ${pending.length} file${pending.length === 1 ? '' : 's'}`
                    : 'Extract again with these settings'}
              </button>
            )}
            {!items.length && (
              <p className="text-center text-xs text-zinc-500 dark:text-zinc-400">Add a PDF or image to get started.</p>
            )}
          </div>

          {finished.length > 1 && (
            <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <p className="section-title">All files ({finished.length})</p>
              <div className="flex gap-2">
                <button type="button" className="btn-secondary flex-1" onClick={() => copy(combinedText)}>
                  <CopyIcon size={16} /> Copy all
                </button>
                <button type="button" className="btn-secondary flex-1" onClick={() => downloadText('extracted-text.txt', combinedText)}>
                  <DownloadIcon size={16} /> Download all
                </button>
              </div>
            </div>
          )}

          <p className="mt-5 flex gap-2 rounded-lg bg-zinc-50 p-3 text-xs text-zinc-600 dark:bg-zinc-950/60 dark:text-zinc-400">
            <LockIcon size={16} className="mt-px shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              Runs entirely in your browser — files are never uploaded. The first OCR in each language downloads its
              language data (a few MB), then it is cached.
            </span>
          </p>
        </div>
      </aside>
    </div>
  );
}

function StatusBadge({ item }: { item: Item }) {
  const base = 'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium';
  switch (item.status) {
    case 'working':
      return (
        <span className={`${base} bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300`}>
          <Spinner size={12} /> {Math.round(item.progress * 100)}%
        </span>
      );
    case 'done':
      return (
        <span className={`${base} bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300`}>
          <CheckCircleIcon size={14} /> Done
        </span>
      );
    case 'error':
      return (
        <span className={`${base} bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300`}>
          <ErrorIcon size={14} /> Failed
        </span>
      );
    case 'cancelled':
      return <span className={`${base} bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300`}>Cancelled</span>;
    default:
      return <span className={`${base} bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400`}>Ready</span>;
  }
}
