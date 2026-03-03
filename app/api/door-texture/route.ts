import { NextRequest, NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';
import { writeFile, unlink, readFile } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';

const execAsync = promisify(exec);

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  let texturePath = '';
  let outputPath = '';

  try {
    const formData = await req.formData();

    const textureFile = formData.get('texture') as File | null;
    const offsetsJson = formData.get('offsets') as string | null;

    if (!textureFile) {
      return NextResponse.json({ error: 'Missing texture file' }, { status: 400 });
    }
    if (!offsetsJson) {
      return NextResponse.json({ error: 'Missing offsets' }, { status: 400 });
    }

    // Validate offsets JSON
    let offsets: Record<string, { x: number; y: number }>;
    try {
      offsets = JSON.parse(offsetsJson);
    } catch {
      return NextResponse.json({ error: 'Invalid offsets JSON' }, { status: 400 });
    }

    // Write texture to temp file
    const ext = textureFile.name.split('.').pop() || 'png';
    const ts = Date.now();
    texturePath = join(tmpdir(), `door_tex_${ts}.${ext}`);
    outputPath = join(tmpdir(), `door_out_${ts}.png`);

    const textureBuffer = Buffer.from(await textureFile.arrayBuffer());
    await writeFile(texturePath, textureBuffer);

    // Escape offsets JSON for shell
    const offsetsArg = JSON.stringify(JSON.stringify(offsets));

    // Resolve script path
    const scriptPath = join(process.cwd(), 'scripts', 'door_texture.py');

    const cmd = `python3 "${scriptPath}" "${texturePath}" ${offsetsArg} "${outputPath}"`;

    const { stderr } = await execAsync(cmd, { timeout: 90_000 });
    if (stderr && !stderr.includes('Saved:')) {
      console.error('[door-texture] python stderr:', stderr);
    }

    // Read output PNG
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
    // Cleanup temp files
    const cleanup = async (path: string) => {
      if (path) {
        try { await unlink(path); } catch { /* ignore */ }
      }
    };
    await Promise.all([cleanup(texturePath), cleanup(outputPath)]);
  }
}

