import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { writeFile, unlink, readdir, mkdir, stat } from 'fs/promises';
import { join, extname, basename } from 'path';
import { tmpdir } from 'os';
import { runPython, pythonCmd } from '@/lib/python';

// Output formats the UI offers; anything else is rejected because the value
// ends up in a temp-file name and is passed to the Python scripts.
const ALLOWED_OUTPUT_FORMATS = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'tiff', 'gif'];

export const runtime = 'nodejs';
export const maxDuration = 300;

// Helper function to normalize paths for Windows and Linux
function normalizePath(path: string): string {
  // Replace forward slashes with backslashes on Windows, but keep UNC paths
  if (process.platform === 'win32') {
    // Handle both forward and backslashes, normalize to backslashes
    return path.replace(/\//g, '\\');
  }
  // On Linux/Unix, ensure forward slashes
  return path.replace(/\\/g, '/');
}

// Helper function to check if path is absolute
function isAbsolutePath(path: string): boolean {
  if (process.platform === 'win32') {
    // Windows: C:\ or \\ (UNC) or / (root)
    return /^([a-zA-Z]:|\\\\|\/)/.test(path);
  }
  // Linux/Unix: starts with /
  return path.startsWith('/');
}

// Helper function to get image files from folder
async function getImageFilesFromFolder(folderPath: string): Promise<string[]> {
  const normalizedPath = normalizePath(folderPath);
  const imageExtensions = ['.jpg', '.jpeg', '.png', '.webp', '.avif', '.tiff', '.tif', '.gif', '.bmp'];
  
  try {
    const files = await readdir(normalizedPath);
    const imageFiles = files
      .filter(file => {
        const ext = extname(file).toLowerCase();
        return imageExtensions.includes(ext);
      })
      .map(file => join(normalizedPath, file));
    
    return imageFiles;
  } catch (error) {
    throw new Error(`Failed to read folder: ${normalizedPath}. Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

// Helper function to ensure output folder exists
async function ensureOutputFolder(folderPath: string): Promise<void> {
  const normalizedPath = normalizePath(folderPath);
  try {
    await mkdir(normalizedPath, { recursive: true });
  } catch (error) {
    throw new Error(`Failed to create output folder: ${normalizedPath}. Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

interface ProcessOptions {
  width?: number;
  height?: number;
  maintainAspectRatio?: boolean;
  quality?: number;
  outputFormat?: string;
  smartCrop?: boolean;
  pythonSmartCrop?: boolean;
  pythonOutputWidth?: number;
  pythonOutputHeight?: number;
  dpi?: number;
  padding?: number;
  renameFiles?: boolean;
}

function sanitizeFilename(filename: string, outputFormat?: string, renameFiles: boolean = true): string {
  const lastDotIndex = filename.lastIndexOf('.');
  let nameWithoutExt: string;
  let extension: string;
  
  if (lastDotIndex === -1 || lastDotIndex === 0) {
    nameWithoutExt = filename;
    extension = '';
  } else {
    extension = filename.substring(lastDotIndex);
    nameWithoutExt = filename.substring(0, lastDotIndex);
  }
  
  // If renameFiles is false, keep original name but still handle output format conversion
  if (!renameFiles) {
    if (outputFormat) {
      const formatExt = outputFormat.toLowerCase().trim();
      const formatMap: Record<string, string> = {
        'jpg': 'jpg',
        'jpeg': 'jpg',
        'jpe': 'jpg',
        'png': 'png',
        'webp': 'webp',
        'avif': 'avif',
        'tiff': 'tiff',
        'tif': 'tiff',
        'gif': 'gif',
        'bmp': 'bmp'
      };
      const ext = formatMap[formatExt] || formatExt;
      return nameWithoutExt + '.' + ext;
    }
    return filename; // Return original filename unchanged
  }
  
  // Apply sanitization: lowercase and replace spaces with hyphens
  const sanitizedName = nameWithoutExt
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
  
  if (outputFormat) {
    const formatExt = outputFormat.toLowerCase().trim();
    const formatMap: Record<string, string> = {
      'jpg': 'jpg',
      'jpeg': 'jpg',
      'jpe': 'jpg',
      'png': 'png',
      'webp': 'webp',
      'avif': 'avif',
      'tiff': 'tiff',
      'tif': 'tiff',
      'gif': 'gif',
      'bmp': 'bmp'
    };
    const ext = formatMap[formatExt] || formatExt;
    return sanitizedName + '.' + ext;
  }
  
  return sanitizedName + extension.toLowerCase();
}

async function detectObjectBoundsAdvanced(image: sharp.Sharp): Promise<{ left: number; top: number; width: number; height: number }> {
  const metadata = await image.metadata();
  if (!metadata.width || !metadata.height) {
    throw new Error('Unable to read image dimensions');
  }

  const width = metadata.width;
  const height = metadata.height;
  
  const stats = await image.stats();
  const mean = stats.channels[0]?.mean || 255;
  const stdev = stats.channels[0]?.stdev || 0;
  
  const threshold = Math.max(240, Math.min(250, mean + stdev * 0.5));
  
  const { data, info } = await image
    .greyscale()
    .normalise()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const channels = info.channels;
  
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  let foundContent = false;
  
  const edgeThreshold = threshold - 10;
  const contentThreshold = threshold;
  
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels;
      const pixel = data[idx];
      
      if (pixel < contentThreshold) {
        foundContent = true;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  }
  
  if (!foundContent || minX > maxX || minY > maxY) {
    return { left: 0, top: 0, width, height };
  }
  
  const objectWidth = maxX - minX + 1;
  const objectHeight = maxY - minY + 1;
  
  const objectCenterX = minX + objectWidth / 2;
  const objectCenterY = minY + objectHeight / 2;
  
  return {
    left: minX,
    top: minY,
    width: objectWidth,
    height: objectHeight,
  };
}

async function detectObjectBoundsPython(buffer: Buffer): Promise<{ left: number; top: number; width: number; height: number } | null> {
  try {
    const scriptPath = join(process.cwd(), 'scripts', 'detect_object.py');
    const tempFile = join(tmpdir(), `detect_${Date.now()}_${Math.random().toString(36).substring(7)}.jpg`);
    
    await writeFile(tempFile, buffer);
    
    try {
      const { stdout, stderr } = await runPython(scriptPath, [tempFile], {
        timeout: 15000,
        maxBuffer: 10 * 1024 * 1024,
      });
      
      if (stderr) {
        const stderrLower = stderr.toLowerCase();
        if (stderrLower.includes('modulenotfounderror') || 
            stderrLower.includes('importerror') ||
            stderrLower.includes('no module named')) {
          console.warn('Python dependencies not installed, using fallback detection');
          return null;
        }
        if (!stdout || stdout.trim().length === 0) {
          console.warn('Python detection error (non-fatal):', stderr.substring(0, 200));
          return null;
        }
      }
      
      if (!stdout || stdout.trim().length === 0) {
        return null;
      }
      
      try {
        const result = JSON.parse(stdout.trim());
        
        if (result.error) {
          console.warn('Python detection returned error (non-fatal):', result.error);
          return null;
        }
        
        if (result.width > 0 && result.height > 0) {
          return result;
        }
      } catch (parseError) {
        console.warn('Failed to parse Python detection result (non-fatal):', parseError);
        return null;
      }
      
      return null;
    } finally {
      try {
        await unlink(tempFile);
      } catch (e) {
        console.warn('Failed to delete temp file:', e);
      }
    }
  } catch (error: any) {
    if (error.code === 'ENOENT') {
      console.warn('Python not found, using fallback detection');
    } else if (error.message && error.message.includes('ModuleNotFoundError')) {
      console.warn('Python dependencies not installed, using fallback detection');
    } else {
      console.warn('Python detection failed (non-fatal), using fallback:', error.message || error);
    }
    return null;
  }
}

async function detectObjectBounds(image: sharp.Sharp, buffer?: Buffer): Promise<{ left: number; top: number; width: number; height: number }> {
  if (buffer) {
    const pythonResult = await detectObjectBoundsPython(buffer);
    if (pythonResult && pythonResult.width > 0 && pythonResult.height > 0) {
      return pythonResult;
    }
  }
  
  try {
    return await detectObjectBoundsAdvanced(image);
  } catch (error) {
    console.error('Advanced detection failed, using fallback:', error);
    const metadata = await image.metadata();
    if (!metadata.width || !metadata.height) {
      throw new Error('Unable to read image dimensions');
    }
    return { left: 0, top: 0, width: metadata.width, height: metadata.height };
  }
}

async function pythonProcessImage(
  buffer: Buffer,
  quality: number = 85,
  outputFormat?: string,
  width?: number,
  height?: number,
  maintainAspectRatio: boolean = true,
  dpi: number = 72
): Promise<{ buffer: Buffer; mimetype: string; originalSize: number; processedSize: number; ssimScore: number | null; qualityLabel: string | null }> {
  try {
    const scriptPath = join(process.cwd(), 'scripts', 'process_image.py');
    
    const fs = await import('fs/promises');
    try {
      await fs.access(scriptPath);
    } catch (e) {
      throw new Error(`Python script not found at: ${scriptPath}. Please ensure the script exists.`);
    }
    
    const tempInput = join(tmpdir(), `process_input_${Date.now()}_${Math.random().toString(36).substring(7)}.jpg`);
    const tempOutput = join(tmpdir(), `process_output_${Date.now()}_${Math.random().toString(36).substring(7)}.${outputFormat || 'jpg'}`);
    
    await writeFile(tempInput, buffer);
    const originalSize = buffer.length;
    
    try {
      const formatArg = outputFormat || 'none';
      const widthArg = width ? width.toString() : 'none';
      const heightArg = height ? height.toString() : 'none';
      const maintainAspectArg = maintainAspectRatio.toString();

      let stdout: string;
      let stderr: string;

      try {
        const result = await runPython(scriptPath, [tempInput, tempOutput, quality, formatArg, widthArg, heightArg, maintainAspectArg, dpi], {
          timeout: 30000,
          maxBuffer: 50 * 1024 * 1024,
        });
        stdout = result.stdout || '';
        stderr = result.stderr || '';
      } catch (execError: any) {
        if (execError.code === 'ENOENT') {
          throw new Error('Python not found. Please install Python 3.8+ and ensure it is in your PATH');
        }
        if (execError.code === 'ETIMEDOUT' || execError.message?.includes('timeout')) {
          throw new Error('Python script execution timed out after 30 seconds');
        }
        stdout = execError.stdout || '';
        stderr = execError.stderr || execError.message || '';
        
        if (!stdout && stderr) {
          throw new Error(`Python script execution failed: ${stderr.substring(0, 500)}`);
        }
      }
      
      if (stderr) {
        const stderrLower = stderr.toLowerCase();
        if (stderrLower.includes('modulenotfounderror') || 
            stderrLower.includes('importerror') ||
            stderrLower.includes('no module named')) {
          throw new Error('Python dependencies not installed. Please install: pip install Pillow');
        }
        console.warn('Python script stderr:', stderr);
      }
      
      if (!stdout || !stdout.trim()) {
        throw new Error('Python script returned no output');
      }
      
      let result;
      try {
        result = JSON.parse(stdout.trim());
      } catch (parseError) {
        console.error('Failed to parse Python output:', stdout);
        throw new Error(`Python script output parsing failed: ${stdout.substring(0, 200)}`);
      }
      
      if (!result.success) {
        throw new Error(result.error || 'Python processing failed');
      }
      
      const outputBuffer = await fs.readFile(tempOutput);
      
      if (!outputBuffer || outputBuffer.length === 0) {
        throw new Error(`Output file was not created or is empty: ${tempOutput}`);
      }
      
      // Determine mimetype from format
      const format = outputFormat?.toLowerCase() || 'jpeg';
      let mimetype = 'image/jpeg';
      if (format === 'png') mimetype = 'image/png';
      else if (format === 'webp') mimetype = 'image/webp';
      else if (format === 'jpeg' || format === 'jpg') mimetype = 'image/jpeg';
      
      return {
        buffer: outputBuffer,
        mimetype,
        originalSize,
        processedSize: outputBuffer.length,
        ssimScore: result.ssim_score ?? null,
        qualityLabel: result.quality_label ?? null,
      };
    } finally {
      try {
        await unlink(tempInput);
        await unlink(tempOutput);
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

async function pythonSmartCropImage(
  buffer: Buffer,
  padding: number = 20,
  dpi: number = 72,
  outputWidth: number = 1200,
  outputHeight: number = 1200
): Promise<Buffer> {
  try {
    const scriptPath = join(process.cwd(), 'scripts', 'process_smart_crop.py');
    
    const fs = await import('fs/promises');
    try {
      await fs.access(scriptPath);
    } catch (e) {
      throw new Error(`Python script not found at: ${scriptPath}. Please ensure the script exists.`);
    }
    
    const tempInput = join(tmpdir(), `input_${Date.now()}_${Math.random().toString(36).substring(7)}.jpg`);
    const tempOutput = join(tmpdir(), `output_${Date.now()}_${Math.random().toString(36).substring(7)}.png`);
    
    await writeFile(tempInput, buffer);
    
    try {
      const args = [tempInput, tempOutput, padding, dpi, outputWidth, outputHeight];
      // For logs/error messages only — the script is run without a shell
      const command = `${pythonCmd} "${scriptPath}" ${args.join(' ')}`;

      console.log('Executing Python smart crop command:', command);

      let stdout: string;
      let stderr: string;

      try {
        const result = await runPython(scriptPath, args, {
          timeout: 30000,
          maxBuffer: 50 * 1024 * 1024,
        });
        stdout = result.stdout || '';
        stderr = result.stderr || '';
        console.log('Python script stdout:', stdout.substring(0, 500));
        if (stderr) console.log('Python script stderr:', stderr.substring(0, 500));
      } catch (execError: any) {
        if (execError.code === 'ENOENT') {
          throw new Error('Python not found. Please install Python 3.8+ and ensure it is in your PATH');
        }
        if (execError.code === 'ETIMEDOUT' || execError.message?.includes('timeout')) {
          throw new Error('Python script execution timed out after 30 seconds');
        }
        stdout = execError.stdout || '';
        stderr = execError.stderr || execError.message || '';
        
        console.log('ExecError in pythonSmartCropImage - stdout:', stdout.substring(0, 500));
        console.log('ExecError in pythonSmartCropImage - stderr:', stderr.substring(0, 500));
        console.log('ExecError in pythonSmartCropImage - code:', execError.code);
        
        if (!stdout && stderr) {
          throw new Error(`Python script execution failed: ${stderr.substring(0, 500)}`);
        }
      }
      
      if (stderr) {
        const stderrLower = stderr.toLowerCase();
        if (stderrLower.includes('modulenotfounderror') || 
            stderrLower.includes('importerror') ||
            stderrLower.includes('no module named')) {
          throw new Error('Python dependencies not installed. Please install: pip3 install opencv-python numpy Pillow');
        }
        console.warn('Python script stderr:', stderr);
      }
      
      if (!stdout || !stdout.trim()) {
        // Provide more detailed error information
        const errorDetails = stderr ? `\nPython stderr: ${stderr.substring(0, 500)}` : '';
        const commandInfo = `\nCommand: ${command}`;
        console.error('Python script returned no output. Full error details:', { stdout, stderr, command });
        throw new Error(`Python script returned no output.${errorDetails}${commandInfo}`);
      }
      
      let result;
      try {
        result = JSON.parse(stdout.trim());
      } catch (parseError) {
        console.error('Failed to parse Python output:', stdout);
        throw new Error(`Python script output parsing failed: ${stdout.substring(0, 200)}`);
      }
      
      if (!result.success) {
        throw new Error(result.error || 'Python processing failed');
      }
      
      // Validate output size matches expected dimensions
      if (!result.final_size || result.final_size.width !== outputWidth || result.final_size.height !== outputHeight) {
        console.warn(`Python script output size mismatch. Expected: ${outputWidth}x${outputHeight}, Got:`, result.final_size);
      }
      
      try {
        await fs.access(tempOutput);
      } catch (e) {
        throw new Error(`Output file was not created: ${tempOutput}`);
      }
      
      const outputBuffer = await fs.readFile(tempOutput);
      
      if (!outputBuffer || outputBuffer.length === 0) {
        throw new Error('Python script produced empty output file');
      }
      
      return outputBuffer;
    } finally {
      try {
        await unlink(tempInput);
        await unlink(tempOutput);
      } catch (e) {
        console.warn('Failed to delete temp files:', e);
      }
    }
  } catch (error: any) {
    if (error.code === 'ENOENT') {
      throw new Error('Python not found. Please install Python 3.8+ and ensure it is in your PATH');
    }
    if (error.message) {
      throw error;
    }
    throw new Error(`Python smart crop failed: ${error.toString()}`);
  }
}

async function smartCropImage(
  buffer: Buffer,
  padding: number = 20,
  targetSize: number = 1080
): Promise<Buffer> {
  let image = sharp(buffer);
  const metadata = await image.metadata();
  
  if (!metadata.width || !metadata.height) {
    throw new Error('Unable to read image dimensions');
  }
  
  const bounds = await detectObjectBounds(image, buffer);
  
  const objectCenterX = bounds.left + bounds.width / 2;
  const objectCenterY = bounds.top + bounds.height / 2;
  
  const objectWidth = bounds.width;
  const objectHeight = bounds.height;
  
  const paddedWidth = objectWidth + (padding * 2);
  const paddedHeight = objectHeight + (padding * 2);
  
  let cropLeft = objectCenterX - paddedWidth / 2;
  let cropTop = objectCenterY - paddedHeight / 2;
  
  if (cropLeft < 0) {
    cropLeft = 0;
  } else if (cropLeft + paddedWidth > metadata.width) {
    cropLeft = metadata.width - paddedWidth;
  }
  
  if (cropTop < 0) {
    cropTop = 0;
  } else if (cropTop + paddedHeight > metadata.height) {
    cropTop = metadata.height - paddedHeight;
  }
  
  const actualCropWidth = Math.min(paddedWidth, metadata.width - cropLeft);
  const actualCropHeight = Math.min(paddedHeight, metadata.height - cropTop);
  
  const croppedObjectCenterX = objectCenterX - cropLeft;
  const croppedObjectCenterY = objectCenterY - cropTop;
  
  image = sharp(buffer);
  
  const cropped = await image
    .extract({
      left: Math.floor(cropLeft),
      top: Math.floor(cropTop),
      width: Math.floor(actualCropWidth),
      height: Math.floor(actualCropHeight),
    })
    .toBuffer();
  
  const croppedMetadata = await sharp(cropped).metadata();
  if (!croppedMetadata.width || !croppedMetadata.height) {
    throw new Error('Failed to crop image');
  }
  
  const aspectRatio = croppedMetadata.width / croppedMetadata.height;
  let finalWidth: number;
  let finalHeight: number;
  
  if (aspectRatio > 1) {
    finalWidth = targetSize;
    finalHeight = Math.round(targetSize / aspectRatio);
  } else {
    finalHeight = targetSize;
    finalWidth = Math.round(targetSize * aspectRatio);
  }
  
  const resized = await sharp(cropped)
    .resize(finalWidth, finalHeight, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 },
      withoutEnlargement: false,
    })
    .toBuffer();
  
  const resizedMetadata = await sharp(resized).metadata();
  if (!resizedMetadata.width || !resizedMetadata.height) {
    throw new Error('Failed to resize image');
  }
  
  const scaleX = resizedMetadata.width / actualCropWidth;
  const scaleY = resizedMetadata.height / actualCropHeight;
  
  const scaledObjectCenterX = croppedObjectCenterX * scaleX;
  const scaledObjectCenterY = croppedObjectCenterY * scaleY;
  
  const targetCenterX = targetSize / 2;
  const targetCenterY = targetSize / 2;
  
  const x = Math.round(targetCenterX - scaledObjectCenterX);
  const y = Math.round(targetCenterY - scaledObjectCenterY);
  
  const finalX = Math.max(0, Math.min(x, targetSize - resizedMetadata.width));
  const finalY = Math.max(0, Math.min(y, targetSize - resizedMetadata.height));
  
  const finalImage = sharp({
    create: {
      width: targetSize,
      height: targetSize,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  });
  
  return await finalImage
    .composite([{ input: resized, left: finalX, top: finalY }])
    .png()
    .toBuffer();
}

async function processImage(
  buffer: Buffer,
  originalFilename: string,
  options: ProcessOptions
): Promise<{ buffer: Buffer; filename: string; mimetype: string; originalFilename: string; ssimScore: number | null; qualityLabel: string | null }> {
  let image = sharp(buffer);
  const metadata = await image.metadata();
  const format = metadata.format || 'jpeg';
  const targetFormat = options.outputFormat?.toLowerCase() || format;
  
  const newFilename = sanitizeFilename(originalFilename, options.outputFormat, options.renameFiles !== false);
  
  if (options.pythonSmartCrop) {
    const padding = options.padding || 20;
    const dpi = options.dpi || 72;
    const outputWidth = options.pythonOutputWidth || 1200;
    const outputHeight = options.pythonOutputHeight || 1200;
    const pythonProcessed = await pythonSmartCropImage(buffer, padding, dpi, outputWidth, outputHeight);
    image = sharp(pythonProcessed);
    const pythonMetadata = await image.metadata();
    if (!pythonMetadata.width || !pythonMetadata.height) {
      throw new Error('Failed to process Python smart crop');
    }
  } else if (options.smartCrop) {
    const padding = options.padding || 20;
    const smartCropped = await smartCropImage(buffer, padding, 1080);
    image = sharp(smartCropped);
    const smartCroppedMetadata = await image.metadata();
    if (!smartCroppedMetadata.width || !smartCroppedMetadata.height) {
      throw new Error('Failed to process smart crop');
    }
  } else {
    let width = options.width;
    let height = options.height;
    
    if (options.maintainAspectRatio && width && height && metadata.width && metadata.height) {
      const aspectRatio = metadata.width / metadata.height;
      const targetAspectRatio = width / height;
      
      if (aspectRatio > targetAspectRatio) {
        height = Math.round(width / aspectRatio);
      } else {
        width = Math.round(height * aspectRatio);
      }
    }
    
    if (width || height) {
      image = image.resize(width, height, {
        fit: options.maintainAspectRatio ? 'inside' : 'fill',
        withoutEnlargement: true,
      });
    }
  }
  
  const quality = options.quality || 85;
  const dpi = options.dpi || 72;
  const originalBuffer = buffer;
  
  // Normalize output format
  const getOutputFormat = (targetFormat: string): string => {
    const normalized = targetFormat.toLowerCase().trim();
    switch (normalized) {
      case 'png':
        return 'png';
      case 'webp':
        return 'webp';
      case 'jpeg':
      case 'jpg':
      case 'jpe':
        return 'jpeg';
      default:
        return 'jpeg';
    }
  };
  
  const outputFormatType = getOutputFormat(targetFormat);
  
  // Use Python for conversion and compression
  try {
    // If smart crop was applied, use the processed buffer
    let bufferToProcess = buffer;
    if (options.pythonSmartCrop || options.smartCrop) {
      // Smart crop already processed, get the processed buffer
      const processedMetadata = await image.metadata();
      bufferToProcess = await image.toBuffer();
    } else if (options.width || options.height) {
      // Resize was applied, get the resized buffer
      bufferToProcess = await image.toBuffer();
    }
    
    // Use Python for conversion/compression
    const pythonResult = await pythonProcessImage(
      bufferToProcess,
      quality,
      outputFormatType,
      options.width,
      options.height,
      options.maintainAspectRatio !== false,
      dpi
    );
    
    return {
      buffer: pythonResult.buffer,
      filename: newFilename,
      mimetype: pythonResult.mimetype,
      originalFilename: originalFilename,
      ssimScore: pythonResult.ssimScore,
      qualityLabel: pythonResult.qualityLabel,
    };
  } catch (pythonError: any) {
    // Fallback to Sharp if Python fails
    console.warn('Python processing failed, falling back to Sharp:', pythonError.message);
    
    // Apply mild sharpening for better clarity (5-10% clarity increase)
    // Use conservative parameters to avoid halos and noise
    // sigma: 0.5 (small radius to avoid halos)
    // flat: 1.0 (mild sharpening)
    // jagged: 2.0 (only sharpen edges, avoid noise)
    image = image.sharpen(0.5, 1.0, 2.0);
    
    // Additional sharpening for high DPI images
    if (dpi > 72) {
      const sharpeningAmount = Math.min(1.0, (dpi - 72) / 228);
      const sigma = 0.5 + sharpeningAmount * 0.5;
      image = image.sharpen(sigma, 1.0, 2.0);
    }
    
    // Set DPI metadata
    if (dpi !== 72) {
      image = image.withMetadata({ density: dpi });
    }
    
    // Calculate target file size based on quality - maintain visual quality
    // Quality 50% → 70% size (not 50%) to maintain ~90% visual quality
    // Quality 100% → 100% size
    const targetSizeRatio = quality >= 100 ? 1.0 : quality <= 50 ? 0.7 : 0.7 + (quality - 50) * 0.006;
    const targetSize = Math.floor(originalBuffer.length * targetSizeRatio);
    
    // Fallback: Use Sharp for formats Python doesn't support or if Python fails
    let outputBuffer: Buffer;
    let outputMimetype: string;
    
    switch (outputFormatType) {
      case 'png':
        if (quality === 100) {
          // Maximum compression but lossless
          outputBuffer = await image
            .png({ compressionLevel: 9, adaptiveFiltering: true, palette: true })
            .toBuffer();
        } else {
          // Focus on compression algorithms, maintain visual quality
          // Use high quality settings - rely on compression level, not quantization
          const pngQuality = Math.max(80, Math.min(100, Math.round(80 + (quality - 50) * 0.4))); // 80-100 range
          
          let testBuffer = await image
            .png({ 
              compressionLevel: 9, 
              adaptiveFiltering: true,
              palette: true,
              quality: pngQuality
            })
            .toBuffer();
          
          // Gentle iterative compression - maintain quality
          let currentQuality = pngQuality;
          if (testBuffer.length > targetSize * 1.2 && quality < 70) {
            // Only reduce quality slightly if significantly over target
            for (let attempt = 0; attempt < 2 && testBuffer.length > targetSize * 1.2; attempt++) {
              currentQuality = Math.max(80, Math.floor(currentQuality * 0.95)); // Reduce by 5% (gentle)
              
              const newBuffer = await image
                .png({ 
                  compressionLevel: 9, 
                  adaptiveFiltering: true,
                  palette: true,
                  quality: currentQuality
                })
                .toBuffer();
              
              if (newBuffer.length < testBuffer.length) {
                testBuffer = newBuffer;
              }
              
              if (currentQuality <= 80) break;
            }
          }
          
          outputBuffer = testBuffer;
        }
        outputMimetype = 'image/png';
        break;
        
      case 'webp':
        // WebP quality directly affects compression
        const webpQuality = Math.max(50, Math.min(100, quality));
        outputBuffer = await image.webp({ 
          quality: webpQuality, 
          effort: 6,
          smartSubsample: true
        }).toBuffer();
        
        // Iterative compression if needed
        if (quality < 100 && outputBuffer.length > targetSize * 1.1) {
          for (let q = webpQuality - 5; q >= 50; q -= 5) {
            const testBuffer = await image.webp({ 
              quality: q, 
              effort: 6,
              smartSubsample: true
            }).toBuffer();
            if (testBuffer.length <= targetSize * 1.1) {
              outputBuffer = testBuffer;
              break;
            }
          }
        }
        outputMimetype = 'image/webp';
        break;
        
      case 'jpeg':
      default:
        // JPEG quality: Maintain high visual quality (75-95 range)
        // Quality 50% → JPEG quality 75, Quality 100% → JPEG quality 95
        let jpegQuality = Math.max(75, Math.min(95, Math.round(75 + (quality - 50) * 0.4)));
        
        outputBuffer = await image.jpeg({ 
          quality: jpegQuality, 
          mozjpeg: true,
          progressive: true,
          optimizeScans: true
        }).toBuffer();
        
        // Gentle iterative compression - maintain quality
        if (quality < 100 && outputBuffer.length > targetSize * 1.15) {
          for (let q = jpegQuality - 3; q >= 75; q -= 3) {
            const testBuffer = await image.jpeg({ 
              quality: q, 
              mozjpeg: true,
              progressive: true,
              optimizeScans: true
            }).toBuffer();
            if (testBuffer.length <= targetSize * 1.15) {
              outputBuffer = testBuffer;
              break;
            }
            if (q <= 75) break;
          }
        }
        outputMimetype = 'image/jpeg';
        break;
    }
    
    // Ensure at 100% quality with same format, don't increase file size
    if (quality === 100 && !options.smartCrop && !options.pythonSmartCrop && 
        outputBuffer.length > originalBuffer.length && !options.width && !options.height &&
        outputFormatType === format) {
      return {
        buffer: originalBuffer,
        filename: newFilename,
        mimetype: `image/${format}`,
        originalFilename: originalFilename,
        ssimScore: null,
        qualityLabel: null,
      };
    }
    
    return {
      buffer: outputBuffer,
      filename: newFilename,
      mimetype: outputMimetype,
      originalFilename: originalFilename,
      ssimScore: null,
      qualityLabel: null,
    };
  }
}

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const useFolderPaths = formData.get('useFolderPaths') === 'true';
    const inputFolderPath = formData.get('inputFolderPath') as string | null;
    const outputFolderPath = formData.get('outputFolderPath') as string | null;
    
    const width = formData.get('width') ? parseInt(formData.get('width') as string) : undefined;
    const height = formData.get('height') ? parseInt(formData.get('height') as string) : undefined;
    const maintainAspectRatio = formData.get('maintainAspectRatio') === 'true';
    const quality = formData.get('quality') ? parseInt(formData.get('quality') as string) : 85;
    const outputFormat = (formData.get('outputFormat') as string | null)?.toLowerCase().trim() || null;
    if (outputFormat && !ALLOWED_OUTPUT_FORMATS.includes(outputFormat)) {
      return NextResponse.json(
        { error: `Unsupported output format "${outputFormat}". Use one of: ${ALLOWED_OUTPUT_FORMATS.join(', ')}` },
        { status: 400 }
      );
    }
    const smartCrop = formData.get('smartCrop') === 'true';
    const pythonSmartCrop = formData.get('pythonSmartCrop') === 'true';
    const pythonOutputWidth = formData.get('pythonOutputWidth') ? parseInt(formData.get('pythonOutputWidth') as string) : 1200;
    const pythonOutputHeight = formData.get('pythonOutputHeight') ? parseInt(formData.get('pythonOutputHeight') as string) : 1200;
    const dpi = formData.get('dpi') ? parseInt(formData.get('dpi') as string) : 72;
    const padding = formData.get('padding') ? parseInt(formData.get('padding') as string) : 20;
    const renameFiles = formData.get('renameFiles') !== 'false'; // Default to true if not specified
    
    // Handle folder path mode
    if (useFolderPaths) {
      if (!inputFolderPath || !outputFolderPath) {
        return NextResponse.json(
          { error: 'Both input and output folder paths are required' },
          { status: 400 }
        );
      }
      
      // Validate paths are absolute
      if (!isAbsolutePath(inputFolderPath)) {
        return NextResponse.json(
          { error: 'Input folder path must be an absolute path' },
          { status: 400 }
        );
      }
      
      if (!isAbsolutePath(outputFolderPath)) {
        return NextResponse.json(
          { error: 'Output folder path must be an absolute path' },
          { status: 400 }
        );
      }
      
      // Check if input folder exists
      try {
        const inputStats = await stat(normalizePath(inputFolderPath));
        if (!inputStats.isDirectory()) {
          return NextResponse.json(
            { error: 'Input path is not a directory' },
            { status: 400 }
          );
        }
      } catch (error) {
        return NextResponse.json(
          { error: `Input folder does not exist: ${inputFolderPath}` },
          { status: 400 }
        );
      }
      
      // Ensure output folder exists
      await ensureOutputFolder(outputFolderPath);
      
      // Get image files from input folder
      const imageFiles = await getImageFilesFromFolder(inputFolderPath);
      
      if (imageFiles.length === 0) {
        return NextResponse.json(
          { error: 'No image files found in the input folder' },
          { status: 400 }
        );
      }
      
      // Process all images in parallel for better performance
      const fs = await import('fs/promises');
      const errors: string[] = [];
      
      const processingResults = await Promise.all(
        imageFiles.map(async (imagePath) => {
          try {
            const fileBuffer = await fs.readFile(imagePath);
            const fileName = basename(imagePath);
            const originalSize = fileBuffer.length;
            
            const processed = await processImage(fileBuffer, fileName, {
              width,
              height,
              maintainAspectRatio,
              quality,
              outputFormat: outputFormat || undefined,
              smartCrop,
              pythonSmartCrop,
              pythonOutputWidth,
              pythonOutputHeight,
              dpi,
              padding,
              renameFiles,
            });
            
            // Save to output folder
            const outputFileName = processed.filename;
            const outputPath = join(normalizePath(outputFolderPath), outputFileName);
            await writeFile(outputPath, processed.buffer);
            
            return { success: true, fileName };
          } catch (error) {
            const errorMsg = `Failed to process ${basename(imagePath)}: ${error instanceof Error ? error.message : 'Unknown error'}`;
            console.error(errorMsg);
            errors.push(errorMsg);
            return { success: false, fileName: basename(imagePath), error: errorMsg };
          }
        })
      );
      
      const processedCount = processingResults.filter(r => r.success).length;
      
      return NextResponse.json({
        success: true,
        processedCount,
        totalFiles: imageFiles.length,
        outputFolder: outputFolderPath,
        errors: errors.length > 0 ? errors : undefined,
      });
    }
    
    // Original file upload mode
    const files = formData.getAll('images') as File[];
    
    if (!files || files.length === 0) {
      return NextResponse.json(
        { error: 'No images provided' },
        { status: 400 }
      );
    }
    
    const processedImages = await Promise.all(
      files.map(async (file) => {
        const buffer = Buffer.from(await file.arrayBuffer());
        const originalSize = buffer.length;
        const processed = await processImage(buffer, file.name, {
          width,
          height,
          maintainAspectRatio,
          quality,
          outputFormat: outputFormat || undefined,
          smartCrop,
          pythonSmartCrop,
          pythonOutputWidth,
          pythonOutputHeight,
          dpi,
          padding,
          renameFiles,
        });
        const processedSize = processed.buffer.length;
        
        return {
          ...processed,
          originalFilename: file.name,
          originalSize,
          processedSize,
        };
      })
    );
    
    const results = processedImages.map((img) => ({
      filename: img.filename,
      originalFilename: img.originalFilename,
      mimetype: img.mimetype,
      data: img.buffer.toString('base64'),
      originalSize: img.originalSize,
      processedSize: img.processedSize,
      sizeReduction: ((img.originalSize - img.processedSize) / img.originalSize) * 100,
      ssimScore: img.ssimScore ?? null,
      qualityLabel: img.qualityLabel ?? null,
    }));
    
    return NextResponse.json({ images: results });
  } catch (error) {
    console.error('Error processing images:', error);
    return NextResponse.json(
      { error: 'Failed to process images', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

