// Browser-only text extraction for the PDF Text Extractor tool.
//
// Text-based PDFs are read straight from the PDF's text layer with pdf.js.
// Scanned pages and image files have no text layer, so they are rendered and
// read with Tesseract OCR. Everything runs in the user's browser — files are
// never uploaded. Tesseract downloads its engine and language data from the
// jsDelivr CDN the first time a language is used, then caches them.
//
// Only import this from client components (it needs `window` and canvas).

import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Worker as OcrWorker } from 'tesseract.js';

/** auto = OCR only pages without a text layer; ocr = OCR every page; text = never OCR */
export type ExtractMode = 'auto' | 'ocr' | 'text';

export interface PageText {
  page: number;
  text: string;
  method: 'text' | 'ocr';
  /** Tesseract's 0–100 confidence, OCR pages only */
  confidence?: number;
}

export interface ExtractResult {
  kind: 'pdf' | 'image';
  pages: PageText[];
  /** Pages joined with "— Page N —" separators (no separators for a single page) */
  text: string;
  words: number;
  characters: number;
}

export interface ExtractProgress {
  /** Human-readable step, e.g. "Reading page 3 of 12" */
  label: string;
  /** 0–1 for the whole file */
  fraction: number;
}

export interface ExtractOptions {
  mode: ExtractMode;
  /** Tesseract language code(s), e.g. "eng" or "eng+hin" */
  language: string;
  onProgress?: (p: ExtractProgress) => void;
  signal?: AbortSignal;
}

export class ExtractCancelled extends Error {
  constructor() {
    super('Extraction cancelled');
    this.name = 'ExtractCancelled';
  }
}

// A page with fewer visible characters than this is treated as scanned
const MIN_TEXT_LAYER_CHARS = 25;
// Pages are rendered at ~200 DPI for OCR. Higher only enlarges scans (which are
// usually 150–300 DPI already) and measurably lowered accuracy in testing.
const OCR_DPI = 200;
// Keeps poster-size pages from creating huge canvases
const OCR_MAX_WIDTH = 3000;

export const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
export const isImage = (file: File) => file.type.startsWith('image/');

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

function loadPdfjs() {
  pdfjsPromise ??= import('pdfjs-dist').then((pdfjs) => {
    // Bundled with the app, so the worker version always matches the library
    pdfjs.GlobalWorkerOptions.workerPort = new Worker(
      new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url),
      { type: 'module' },
    );
    return pdfjs;
  });
  return pdfjsPromise;
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new ExtractCancelled();
}

// A terminated Tesseract worker never settles its pending job, so every long
// step is raced against the abort signal to make Cancel return immediately
function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  throwIfAborted(signal);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new ExtractCancelled());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/** Tidies whitespace without changing the words. */
function clean(text: string) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t ]+\n/g, '\n')
    .replace(/[ \t ]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const countWords = (text: string) => (text.match(/\S+/g) || []).length;

function summarise(kind: ExtractResult['kind'], pages: PageText[]): ExtractResult {
  const text =
    pages.length === 1
      ? pages[0].text
      : pages.map((p) => `— Page ${p.page} —\n${p.text || '(no text found)'}`).join('\n\n');
  const all = pages.map((p) => p.text).join(' ');
  return { kind, pages, text, words: countWords(all), characters: all.replace(/\s/g, '').length };
}

async function createOcr(language: string, onStatus: (status: string, progress: number) => void) {
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  const worker = await createWorker(language, OEM.LSTM_ONLY, {
    logger: (m) => onStatus(m.status, m.progress),
  });
  // tesseract.js defaults to "one uniform block of text", which turns tables and
  // multi-column pages into gibberish; Tesseract's automatic layout reads them properly
  await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
  return worker;
}

async function pageTextLayer(pdf: PDFDocumentProxy, pageNumber: number) {
  const page = await pdf.getPage(pageNumber);
  const content = await page.getTextContent();
  let text = '';
  for (const item of content.items) {
    if ('str' in item) text += item.str + (item.hasEOL ? '\n' : '');
  }
  return clean(text);
}

/** Renders a page as a greyscale image for OCR and returns it with its DPI. */
async function renderPage(pdf: PDFDocumentProxy, pageNumber: number) {
  const page = await pdf.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 }); // 1 unit = 1/72 inch
  const scale = Math.min(OCR_DPI / 72, OCR_MAX_WIDTH / base.width);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  await page.render({ canvas, viewport, background: 'rgb(255,255,255)' }).promise;
  page.cleanup();

  // Coloured or yellowed paper makes Tesseract's thresholding drop faint text
  // (it lost a whole table in testing); plain greyscale reads reliably
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = img.data;
  for (let i = 0; i < px.length; i += 4) {
    const y = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000;
    px[i] = px[i + 1] = px[i + 2] = y;
  }
  ctx.putImageData(img, 0, 0);
  return { canvas, dpi: Math.round(72 * scale) };
}

export async function extractText(file: File, options: ExtractOptions): Promise<ExtractResult> {
  const { mode, language, onProgress, signal } = options;
  const report = (label: string, fraction: number) => onProgress?.({ label, fraction: Math.min(1, fraction) });

  let ocr: OcrWorker | null = null;
  // Where the OCR step currently sits in the file's progress bar
  const slot = { label: '', start: 0, size: 1 };
  const onOcrStatus = (status: string, progress: number) => {
    const pct = Math.round(progress * 100);
    if (status === 'recognizing text') {
      report(`${slot.label} · ${pct}%`, slot.start + slot.size * progress);
    } else {
      // First use downloads the engine and language data, so say what is happening
      report(`Loading OCR (${status}) · ${pct}%`, slot.start);
    }
  };
  const getOcr = async () => {
    ocr ??= await abortable(createOcr(language, onOcrStatus), signal);
    return ocr;
  };
  const stopOcr = () => ocr?.terminate().catch(() => {});
  signal?.addEventListener('abort', stopOcr, { once: true });

  try {
    if (isImage(file)) {
      if (mode === 'text') {
        throw new Error('Images have no text layer — choose "Auto" or "OCR every page" to read them.');
      }
      Object.assign(slot, { label: 'Reading text (OCR)', start: 0, size: 1 });
      const worker = await getOcr();
      const { data } = await abortable(worker.recognize(file), signal);
      throwIfAborted(signal);
      report('Done', 1);
      return summarise('image', [{ page: 1, text: clean(data.text), method: 'ocr', confidence: data.confidence }]);
    }

    if (!isPdf(file)) throw new Error('Unsupported file type. Upload a PDF or an image.');

    report('Opening PDF…', 0.01);
    const pdfjs = await loadPdfjs();
    const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    signal?.addEventListener('abort', () => task.destroy(), { once: true });

    let pdf: PDFDocumentProxy;
    try {
      pdf = await task.promise;
    } catch (err) {
      throwIfAborted(signal);
      if (err instanceof Error && err.name === 'PasswordException') {
        throw new Error('This PDF is password-protected. Remove the password and try again.');
      }
      if (err instanceof Error && err.name === 'InvalidPDFException') {
        throw new Error('This file is not a valid PDF, or it is damaged.');
      }
      throw err;
    }

    const total = pdf.numPages;
    const pages: PageText[] = [];
    try {
      for (let n = 1; n <= total; n++) {
        throwIfAborted(signal);
        const start = (n - 1) / total;
        const step = 1 / total;
        report(`Reading page ${n} of ${total}`, start);

        const layer = mode === 'ocr' ? '' : await pageTextLayer(pdf, n);
        const hasText = layer.replace(/\s/g, '').length >= MIN_TEXT_LAYER_CHARS;

        if (mode === 'text' || (mode === 'auto' && hasText)) {
          pages.push({ page: n, text: layer, method: 'text' });
          continue;
        }

        Object.assign(slot, { label: `OCR page ${n} of ${total}`, start: start + step * 0.15, size: step * 0.85 });
        const worker = await getOcr();
        throwIfAborted(signal);
        report(`Rendering page ${n} of ${total}`, start + step * 0.05);
        const { canvas, dpi } = await abortable(renderPage(pdf, n), signal);
        // Telling Tesseract the real DPI skips its guess (and its console noise)
        await worker.setParameters({ user_defined_dpi: String(dpi) });
        const { data } = await abortable(worker.recognize(canvas), signal);
        canvas.width = canvas.height = 0; // free the bitmap memory straight away
        const ocrText = clean(data.text);
        // In Auto mode keep whichever reading found more text
        const useLayer = mode === 'auto' && layer.length > ocrText.length;
        pages.push(useLayer ? { page: n, text: layer, method: 'text' } : { page: n, text: ocrText, method: 'ocr', confidence: data.confidence });
      }
    } finally {
      task.destroy().catch(() => {}); // frees the document inside the pdf.js worker
    }

    throwIfAborted(signal);
    report('Done', 1);
    return summarise('pdf', pages);
  } catch (err) {
    if (signal?.aborted) throw new ExtractCancelled();
    throw err;
  } finally {
    signal?.removeEventListener('abort', stopOcr);
    await stopOcr();
  }
}

/** Languages offered in the UI (Tesseract codes). More can be combined with "+". */
export const OCR_LANGUAGES: { code: string; label: string }[] = [
  { code: 'eng', label: 'English' },
  { code: 'hin', label: 'Hindi' },
  { code: 'guj', label: 'Gujarati' },
  { code: 'mar', label: 'Marathi' },
  { code: 'eng+hin', label: 'English + Hindi' },
  { code: 'eng+guj', label: 'English + Gujarati' },
  { code: 'spa', label: 'Spanish' },
  { code: 'fra', label: 'French' },
  { code: 'deu', label: 'German' },
  { code: 'ara', label: 'Arabic' },
  { code: 'chi_sim', label: 'Chinese (Simplified)' },
];
