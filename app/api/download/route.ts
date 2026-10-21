import { NextRequest, NextResponse } from 'next/server';
import JSZip from 'jszip';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  try {
    const { images } = await request.json();

    if (!images || !Array.isArray(images) || images.length === 0) {
      return NextResponse.json(
        { error: 'No images provided' },
        { status: 400 }
      );
    }

    const zip = new JSZip();

    images.forEach((img: { filename: string; data: string }) => {
      const buffer = Buffer.from(img.data, 'base64');
      zip.file(img.filename, buffer);
    });

    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
    });

    return new NextResponse(new Uint8Array(zipBuffer), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="processed-images.zip"',
      },
    });
  } catch (error) {
    console.error('Error creating ZIP:', error);

    return NextResponse.json(
      {
        error: 'Failed to create ZIP file',
        details:
          error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
