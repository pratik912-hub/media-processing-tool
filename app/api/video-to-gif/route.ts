import { NextRequest, NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';
import { writeFile, unlink } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';

const execAsync = promisify(exec);

export const runtime = 'nodejs';
export const maxDuration = 300;

async function convertVideoToGif(
  buffer: Buffer,
  duration?: number,
  fps: number = 10,
  width?: number,
  height?: number,
  optimize: boolean = true
): Promise<{ buffer: Buffer; originalSize: number; outputSize: number }> {
  try {
    const scriptPath = join(process.cwd(), 'scripts', 'mp4_to_gif.py');
    
    const fs = await import('fs/promises');
    try {
      await fs.access(scriptPath);
    } catch (e) {
      throw new Error(`Python script not found at: ${scriptPath}. Please ensure the script exists.`);
    }
    
    const tempInput = join(tmpdir(), `video_input_${Date.now()}_${Math.random().toString(36).substring(7)}.mp4`);
    const tempOutput = join(tmpdir(), `gif_output_${Date.now()}_${Math.random().toString(36).substring(7)}.gif`);
    
    await writeFile(tempInput, buffer);
    const originalSize = buffer.length;
    
    try {
      const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
      const durationArg = duration ? duration.toString() : 'none';
      const widthArg = width ? width.toString() : 'none';
      const heightArg = height ? height.toString() : 'none';
      const optimizeArg = optimize.toString();
      const command = `${pythonCmd} "${scriptPath}" "${tempInput}" "${tempOutput}" "${durationArg}" ${fps} "${widthArg}" "${heightArg}" ${optimizeArg}`;
      
      let stdout: string;
      let stderr: string;
      
      try {
        const result = await execAsync(command, {
          timeout: 180000, // 3 minutes timeout for video processing
          maxBuffer: 100 * 1024 * 1024, // 100MB buffer
        });
        stdout = result.stdout || '';
        stderr = result.stderr || '';
      } catch (execError: any) {
        if (execError.code === 'ENOENT') {
          throw new Error('Python not found. Please install Python 3.8+ and ensure it is in your PATH');
        }
        if (execError.code === 'ETIMEDOUT' || execError.message?.includes('timeout')) {
          throw new Error('Video conversion timed out. The video may be too long or complex.');
        }
        stdout = execError.stdout || '';
        stderr = execError.stderr || execError.message || '';
        
        if (!stdout && stderr) {
          throw new Error(`Video conversion failed: ${stderr.substring(0, 500)}`);
        }
      }
      
      if (stderr) {
        const stderrLower = stderr.toLowerCase();
        if (stderrLower.includes('modulenotfounderror') || 
            stderrLower.includes('importerror') ||
            stderrLower.includes('no module named')) {
          throw new Error('Python dependencies not installed. Please install: pip install Pillow');
        }
        if (stderrLower.includes('ffmpeg') || stderrLower.includes('not found')) {
          throw new Error('ffmpeg not found. Please install ffmpeg: sudo apt-get install ffmpeg (Linux) or brew install ffmpeg (Mac)');
        }
        console.warn('Python script stderr:', stderr);
      }
      
      if (!stdout || !stdout.trim()) {
        throw new Error('Video conversion script returned no output');
      }
      
      let result;
      try {
        result = JSON.parse(stdout.trim());
      } catch (parseError) {
        console.error('Failed to parse Python output:', stdout);
        throw new Error(`Video conversion output parsing failed: ${stdout.substring(0, 200)}`);
      }
      
      if (!result.success) {
        throw new Error(result.error || 'Video conversion failed');
      }
      
      const outputBuffer = await fs.readFile(tempOutput);
      
      if (!outputBuffer || outputBuffer.length === 0) {
        throw new Error(`Output GIF file was not created or is empty: ${tempOutput}`);
      }
      
      return {
        buffer: outputBuffer,
        originalSize,
        outputSize: outputBuffer.length,
      };
    } finally {
      // Clean up temp files - only delete if they exist
      try {
        const fs = await import('fs/promises');
        try {
          await fs.access(tempInput);
          await unlink(tempInput);
        } catch (e) {
          // File doesn't exist, ignore
        }
        try {
          await fs.access(tempOutput);
          await unlink(tempOutput);
        } catch (e) {
          // File doesn't exist, ignore
        }
      } catch (e) {
        console.warn('Failed to delete temp files:', e);
      }
    }
  } catch (error: any) {
    if (error.code === 'ENOENT') {
      throw new Error('Python not found. Please install Python 3.8+ and ensure it is in your PATH');
    }
    throw error;
  }
}

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const files = formData.getAll('videos') as File[];
    
    if (files.length === 0) {
      return NextResponse.json(
        { error: 'No video files provided' },
        { status: 400 }
      );
    }
    
    const duration = formData.get('duration') ? parseFloat(formData.get('duration') as string) : undefined;
    const fps = formData.get('fps') ? parseInt(formData.get('fps') as string) : 10;
    const width = formData.get('width') ? parseInt(formData.get('width') as string) : undefined;
    const height = formData.get('height') ? parseInt(formData.get('height') as string) : undefined;
    const optimize = formData.get('optimize') !== 'false';
    
    const processedGifs = await Promise.all(
      files.map(async (file) => {
        const buffer = Buffer.from(await file.arrayBuffer());
        const originalSize = buffer.length;
        const processed = await convertVideoToGif(buffer, duration, fps, width, height, optimize);
        const processedSize = processed.outputSize;
        
        return {
          filename: file.name.replace(/\.(mp4|mov|avi|mkv)$/i, '.gif'),
          originalFilename: file.name,
          mimetype: 'image/gif',
          data: processed.buffer.toString('base64'),
          originalSize,
          processedSize,
          sizeReduction: ((originalSize - processedSize) / originalSize) * 100,
        };
      })
    );
    
    return NextResponse.json({ images: processedGifs });
  } catch (error) {
    console.error('Error converting videos to GIF:', error);
    return NextResponse.json(
      { error: 'Failed to convert videos to GIF', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

