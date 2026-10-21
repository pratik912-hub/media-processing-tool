import { NextRequest, NextResponse } from 'next/server';
import { secureFetchImage, SecureFetchError } from '@/lib/secure-fetch';
import { sanitizeFilename } from '@/lib/filename-utils';

export const runtime = 'nodejs';
export const maxDuration = 30;

// Fallback used by the client when a direct cross-origin fetch of an
// extracted image fails (typically CORS). Fetches the image server-side
// through the SSRF-guarded fetcher and streams it back same-origin so the
// browser can save it without hitting CORS at all.
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const url = searchParams.get('url');
  const filenameParam = searchParams.get('filename');

  if (!url) {
    return NextResponse.json({ error: 'Missing url parameter' }, { status: 400 });
  }

  try {
    const { buffer, contentType } = await secureFetchImage(url);
    const filename = sanitizeFilename(filenameParam || 'image');

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': buffer.byteLength.toString(),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    const status = error instanceof SecureFetchError ? error.status : 500;
    const message = error instanceof Error ? error.message : 'Failed to fetch image';
    return NextResponse.json({ error: message }, { status });
  }
}
