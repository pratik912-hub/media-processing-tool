import { NextRequest, NextResponse } from 'next/server';
import { writeFile, unlink, readFile } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';
import { runPython } from '@/lib/python';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  let texturePath = '';
  let outputPath = '';

  try {
    const formData = await req.formData();

    const textureFile = formData.get('texture') as File | null;
    const shapesJson  = formData.get('shapes')  as string | null;
    const canvasWidth  = formData.get('canvasWidth')  as string | null;
    const canvasHeight = formData.get('canvasHeight') as string | null;

    if (!textureFile) {
      return NextResponse.json({ error: 'Missing texture file' }, { status: 400 });
    }
    if (!shapesJson) {
      return NextResponse.json({ error: 'Missing shapes data' }, { status: 400 });
    }

    // Validate shapes JSON
    let shapes: unknown[];
    try {
      const parsed = JSON.parse(shapesJson);
      if (!Array.isArray(parsed)) throw new Error('shapes must be an array');
      shapes = parsed;
    } catch {
      return NextResponse.json({ error: 'Invalid shapes JSON' }, { status: 400 });
    }

    const cw = Math.max(1, parseInt(canvasWidth  || '387') || 387);
    const ch = Math.max(1, parseInt(canvasHeight || '740') || 740);

    // Write texture to temp file
    // Keep only letters/digits so the client-supplied name can't escape tmpdir
    const ext = (textureFile.name.split('.').pop() || '').replace(/[^a-z0-9]/gi, '').slice(0, 10) || 'png';
    const ts  = Date.now();
    texturePath = join(tmpdir(), `door_tex_${ts}.${ext}`);
    outputPath  = join(tmpdir(), `door_out_${ts}.png`);

    await writeFile(texturePath, Buffer.from(await textureFile.arrayBuffer()));

    const scriptPath = join(process.cwd(), 'scripts', 'door_texture.py');
    const { stderr } = await runPython(
      scriptPath,
      [texturePath, JSON.stringify(shapes), cw, ch, outputPath],
      { timeout: 90_000 }
    );
    if (stderr && !stderr.includes('Saved:')) {
      console.error('[door-texture] python stderr:', stderr);
    }

    const outputBuffer = await readFile(outputPath);

    return new NextResponse(outputBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Content-Disposition': 'attachment; filename="door_texture_output.png"',
        'Content-Length': outputBuffer.byteLength.toString(),
      },
    });
  } catch (error) {
    console.error('[door-texture] Error:', error);
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: `Processing failed: ${message}` }, { status: 500 });
  } finally {
    const cleanup = async (p: string) => {
      if (p) try { await unlink(p); } catch { /* ignore */ }
    };
    await Promise.all([cleanup(texturePath), cleanup(outputPath)]);
  }
}
