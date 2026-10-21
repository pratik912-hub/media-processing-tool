import { NextRequest, NextResponse } from 'next/server';
import JSZip from 'jszip';
import { secureFetchImage, SecureFetchError } from '@/lib/secure-fetch';
import { sanitizeFilename, uniqueFilename } from '@/lib/filename-utils';

export const runtime = 'nodejs';
export const maxDuration = 300;

const MAX_IMAGES = 300;
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_TOTAL_BYTES = 250 * 1024 * 1024;
const CONCURRENCY = 5;

interface ImageRequestItem {
  url?: string;
  filename?: string;
}

interface ProgressEvent {
  type: 'progress';
  completed: number;
  total: number;
  filename: string;
  status: 'ok' | 'failed';
  error?: string;
}

interface DoneEvent {
  type: 'done';
  zip: string;
  succeeded: number;
  failed: number;
  failedUrls: Array<{ url: string; error: string }>;
}

// Bulk "Download Selected / Download All" endpoint. Fetches every URL
// server-side (through the SSRF-guarded fetcher, since these are
// user-pasted/extracted URLs) and assembles a single ZIP, so the browser
// only ever sees one file instead of N separate cross-origin downloads.
//
// Responds with newline-delimited JSON: one `progress` line per image as it
// completes (success or failure — a failed image never aborts the batch),
// followed by one final `done` line carrying the base64-encoded ZIP.
export async function POST(request: NextRequest) {
  let body: { images?: ImageRequestItem[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const images = body.images;
  if (!Array.isArray(images) || images.length === 0) {
    return NextResponse.json({ error: 'No images provided' }, { status: 400 });
  }
  if (images.length > MAX_IMAGES) {
    return NextResponse.json({ error: `Too many images (max ${MAX_IMAGES} per ZIP)` }, { status: 400 });
  }

  // Re-bind to a non-optional const so the array type stays narrowed inside
  // the ReadableStream closure below (control-flow narrowing on `images`
  // doesn't carry into nested function bodies).
  const validImages: ImageRequestItem[] = images;
  const encoder = new TextEncoder();
  const total = validImages.length;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const zip = new JSZip();
      const usedNames = new Set<string>();
      const failedUrls: Array<{ url: string; error: string }> = [];
      let succeeded = 0;
      let failed = 0;
      let completed = 0;
      let totalBytes = 0;
      let nextIndex = 0;

      const send = (event: ProgressEvent | DoneEvent) => {
        controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
      };

      async function worker() {
        while (true) {
          const i = nextIndex++;
          if (i >= validImages.length) return;

          const item = validImages[i];
          const fallbackName = sanitizeFilename(item?.filename || 'image');

          try {
            if (!item?.url) throw new SecureFetchError('Missing url');
            const { buffer } = await secureFetchImage(item.url, { maxBytes: MAX_FILE_BYTES });

            if (totalBytes + buffer.byteLength > MAX_TOTAL_BYTES) {
              throw new SecureFetchError('ZIP size limit reached; image skipped', 413);
            }
            totalBytes += buffer.byteLength;

            const name = uniqueFilename(fallbackName, usedNames);
            zip.file(name, buffer);
            succeeded++;
            completed++;
            send({ type: 'progress', completed, total, filename: name, status: 'ok' });
          } catch (err) {
            failed++;
            completed++;
            const message = err instanceof Error ? err.message : 'Unknown error';
            failedUrls.push({ url: item?.url || '', error: message });
            send({ type: 'progress', completed, total, filename: fallbackName, status: 'failed', error: message });
          }
        }
      }

      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, images.length) }, () => worker()));

      const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });
      send({ type: 'done', zip: zipBuffer.toString('base64'), succeeded, failed, failedUrls });
      controller.close();
    },
  });

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson',
      'Cache-Control': 'no-store',
    },
  });
}
