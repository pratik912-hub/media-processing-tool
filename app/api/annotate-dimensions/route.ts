import { NextRequest, NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';
import { writeFile, unlink, readFile } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';

const execAsync = promisify(exec);

export const runtime = 'nodejs';
export const maxDuration = 300;

interface CSVRow {
  image_name: string;
  height: string;
  width: string;
  depth: string;
}

function parseCSV(csvText: string): CSVRow[] {
  const lines = csvText.trim().split('\n');
  if (lines.length < 2) {
    throw new Error('CSV must have at least a header row and one data row');
  }
  
  const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
  
  const imageNameIndex = headers.findIndex(h => 
    h === 'image_name' || h === 'imagename' || h === 'image name' || h === 'image'
  );
  const heightIndex = headers.findIndex(h => 
    h === 'height' || h === 'h' || h === 'height_cm' || h.startsWith('height')
  );
  const widthIndex = headers.findIndex(h => 
    h === 'width' || h === 'w' || h === 'width_cm' || h.startsWith('width')
  );
  const depthIndex = headers.findIndex(h => 
    h === 'depth' || h === 'd' || h === 'depth_cm' || h.startsWith('depth')
  );
  
  if (imageNameIndex === -1 || heightIndex === -1 || widthIndex === -1 || depthIndex === -1) {
    throw new Error(`CSV must contain columns: image_name, height (or height_cm), width (or width_cm), depth (or depth_cm). Found: ${headers.join(', ')}`);
  }
  
  const rows: CSVRow[] = [];
  
  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(',').map(v => v.trim());
    if (values.length >= Math.max(imageNameIndex, heightIndex, widthIndex, depthIndex) + 1) {
      rows.push({
        image_name: values[imageNameIndex],
        height: values[heightIndex],
        width: values[widthIndex],
        depth: values[depthIndex],
      });
    }
  }
  
  return rows;
}

async function annotateImageWithDimensions(
  imageBuffer: Buffer,
  imageName: string,
  height: string,
  width: string,
  depth: string
): Promise<Buffer> {
  const scriptPath = join(process.cwd(), 'scripts', 'annotate_dimensions.py');
  
  const fs = await import('fs/promises');
  try {
    await fs.access(scriptPath);
  } catch (e) {
    throw new Error(`Python script not found at: ${scriptPath}. Please ensure the script exists.`);
  }
  
  const tempInput = join(tmpdir(), `dim_input_${Date.now()}_${Math.random().toString(36).substring(7)}.jpg`);
  const tempOutput = join(tmpdir(), `dim_output_${Date.now()}_${Math.random().toString(36).substring(7)}.jpg`);
  
  await writeFile(tempInput, imageBuffer);
  
  try {
    const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
    const heightEscaped = height.replace(/"/g, '\\"');
    const widthEscaped = width.replace(/"/g, '\\"');
    const depthEscaped = depth.replace(/"/g, '\\"');
    const command = `${pythonCmd} "${scriptPath}" "${tempInput}" "${tempOutput}" "${heightEscaped}" "${widthEscaped}" "${depthEscaped}"`;
    
    let stdout: string;
    let stderr: string;
    
    try {
      const result = await execAsync(command, {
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
    
    if (stderr && !stdout.includes('success')) {
      console.warn('Python script stderr:', stderr);
    }
    
    try {
      const outputBuffer = await readFile(tempOutput);
      return outputBuffer;
    } catch (readError) {
      throw new Error(`Failed to read output file: ${readError instanceof Error ? readError.message : 'Unknown error'}`);
    } finally {
      try {
        await unlink(tempInput);
        await unlink(tempOutput);
      } catch (cleanupError) {
        console.warn('Failed to cleanup temp files:', cleanupError);
      }
    }
  } catch (error) {
    try {
      await unlink(tempInput);
      await unlink(tempOutput);
    } catch (cleanupError) {
      console.warn('Failed to cleanup temp files:', cleanupError);
    }
    throw error;
  }
}

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const csvFile = formData.get('csv') as File | null;
    const images = formData.getAll('images') as File[];
    
    if (!csvFile) {
      return NextResponse.json(
        { error: 'CSV file is required' },
        { status: 400 }
      );
    }
    
    if (!images || images.length === 0) {
      return NextResponse.json(
        { error: 'At least one image is required' },
        { status: 400 }
      );
    }
    
    const csvText = await csvFile.text();
    let csvRows: CSVRow[];
    
    try {
      csvRows = parseCSV(csvText);
    } catch (parseError) {
      return NextResponse.json(
        { error: `Failed to parse CSV: ${parseError instanceof Error ? parseError.message : 'Unknown error'}` },
        { status: 400 }
      );
    }
    
    if (csvRows.length === 0) {
      return NextResponse.json(
        { error: 'CSV file contains no data rows' },
        { status: 400 }
      );
    }
    
    const processedImagesResults = await Promise.all(
      images.map(async (file) => {
        const buffer = Buffer.from(await file.arrayBuffer());
        const fileName = file.name.toLowerCase();
        const fileNameWithoutExt = fileName.replace(/\.(jpg|jpeg|png|webp|gif|bmp|tiff)$/i, '');
        
        const csvRow = csvRows.find(row => {
          const csvImageName = row.image_name.toLowerCase().trim();
          const csvImageNameWithoutExt = csvImageName.replace(/\.(jpg|jpeg|png|webp|gif|bmp|tiff)$/i, '');
          
          // Try multiple matching strategies
          return fileName === csvImageName || 
                 fileNameWithoutExt === csvImageName ||
                 fileNameWithoutExt === csvImageNameWithoutExt ||
                 fileName === csvImageName + '.jpg' ||
                 fileName === csvImageName + '.jpeg' ||
                 fileName === csvImageName + '.png' ||
                 fileName.startsWith(csvImageName) ||
                 csvImageName.startsWith(fileNameWithoutExt);
        });
        
        if (!csvRow) {
          console.warn(`No matching CSV row found for image: ${file.name}. Available CSV rows:`, csvRows.map(r => r.image_name));
          // Skip this image instead of throwing error
          return null;
        }
        
        try {
          const annotatedBuffer = await annotateImageWithDimensions(
            buffer,
            file.name,
            csvRow.height,
            csvRow.width,
            csvRow.depth
          );
          
          const originalSize = buffer.length;
          const processedSize = annotatedBuffer.length;
          
          return {
            filename: file.name,
            originalFilename: file.name,
            mimetype: 'image/jpeg',
            data: annotatedBuffer.toString('base64'),
            originalSize,
            processedSize,
            sizeReduction: ((originalSize - processedSize) / originalSize) * 100,
          };
        } catch (annotateError) {
          throw new Error(`Failed to annotate ${file.name}: ${annotateError instanceof Error ? annotateError.message : 'Unknown error'}`);
        }
      })
    );
    
    // Filter out null results (images without matching CSV rows)
    const processedImages = processedImagesResults.filter((img): img is NonNullable<typeof img> => img !== null);
    
    console.log(`Processed ${processedImages.length} out of ${images.length} images`);
    console.log('CSV rows:', csvRows.map(r => r.image_name));
    console.log('Uploaded images:', images.map(f => f.name));
    
    if (processedImages.length === 0) {
      const uploadedNames = images.map(f => f.name.toLowerCase());
      const csvNames = csvRows.map(r => r.image_name.toLowerCase());
      return NextResponse.json(
        { 
          error: `No images were processed. Uploaded: ${uploadedNames.join(', ')}. CSV has: ${csvNames.join(', ')}. Please ensure image filenames match the CSV image_name column exactly.` 
        },
        { status: 400 }
      );
    }
    
    return NextResponse.json({ images: processedImages });
  } catch (error) {
    console.error('Error processing dimension annotations:', error);
    return NextResponse.json(
      { error: 'Failed to process dimension annotations', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

