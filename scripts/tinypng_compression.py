#!/usr/bin/env python3
"""
Production-ready image compression module similar to TinyPNG.
Uses pngquant, oxipng, and MozJPEG for optimal compression.
Includes SSIM-based quality validation.

Installation Requirements:
---------------------------
1. Python dependencies:
   pip install Pillow numpy scikit-image

2. System tools (install one of the following):

   Linux (Ubuntu/Debian):
   sudo apt-get install pngquant oxipng mozjpeg-tools

   macOS:
   brew install pngquant oxipng mozjpeg

   Windows:
   - Download pngquant from: https://pngquant.org/
   - Download oxipng from: https://github.com/shssoichiro/oxipng/releases
   - Download MozJPEG from: https://github.com/mozilla/mozjpeg/releases
   - Add to PATH

3. Verify installation:
   pngquant --version
   oxipng --version
   cjpeg -version
"""

import sys
import json
import os
import subprocess
import shutil
import tempfile
from pathlib import Path
from PIL import Image, ImageFilter
import numpy as np

try:
    from skimage.metrics import structural_similarity as ssim
    SSIM_AVAILABLE = True
except ImportError:
    SSIM_AVAILABLE = False
    print("Warning: scikit-image not available. SSIM validation disabled.", file=sys.stderr)


def check_command_exists(command):
    """Check if a command exists in PATH."""
    try:
        result = subprocess.run(
            ['which', command] if os.name != 'nt' else ['where', command],
            capture_output=True,
            timeout=5
        )
        return result.returncode == 0
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return False


def apply_mild_sharpening(image):
    """
    Apply mild sharpening to improve clarity without over-sharpening.
    Uses conservative UnsharpMask parameters to avoid halos and noise.
    
    Args:
        image: PIL Image object
    
    Returns:
        PIL Image object with mild sharpening applied
    """
    try:
        # Use UnsharpMask with conservative parameters:
        # radius: 1.0 (small radius to avoid halos)
        # percent: 120 (mild sharpening, 5-10% clarity increase)
        # threshold: 3 (only sharpen edges, avoid noise amplification)
        sharpened = image.filter(ImageFilter.UnsharpMask(
            radius=1.0,
            percent=120,  # Mild 5-10% clarity increase
            threshold=3   # Only sharpen edges, avoid noise
        ))
        return sharpened
    except Exception:
        # If sharpening fails, return original
        return image


def calculate_ssim(original_path, compressed_path):
    """Calculate SSIM between original and compressed image."""
    if not SSIM_AVAILABLE:
        return None
    
    try:
        # Load images
        original = Image.open(original_path).convert('RGB')
        compressed = Image.open(compressed_path).convert('RGB')
        
        # Resize if dimensions differ
        if original.size != compressed.size:
            compressed = compressed.resize(original.size, Image.Resampling.LANCZOS)
        
        # Convert to numpy arrays
        orig_array = np.array(original)
        comp_array = np.array(compressed)
        
        # Calculate SSIM for each channel and average
        ssim_scores = []
        for i in range(3):  # RGB channels
            score = ssim(
                orig_array[:, :, i],
                comp_array[:, :, i],
                data_range=255
            )
            ssim_scores.append(score)
        
        return np.mean(ssim_scores)
    except Exception as e:
        print(f"SSIM calculation failed: {e}", file=sys.stderr)
        return None


def compress_png(input_path, output_path, quality=85):
    """
    Compress PNG using pngquant + oxipng (TinyPNG-like compression).
    
    Args:
        input_path: Path to input PNG
        output_path: Path to save compressed PNG
        quality: Quality setting (50-100)
    
    Returns:
        dict: Compression results
    """
    original_size = os.path.getsize(input_path)
    
    # Check if pngquant is available
    if not check_command_exists('pngquant'):
        return {
            "success": False,
            "error": "pngquant not found. Install with: sudo apt-get install pngquant (Linux) or brew install pngquant (Mac)"
        }
    
    # Check if oxipng is available
    oxipng_available = check_command_exists('oxipng')
    
    # Create temp files
    temp_dir = tempfile.gettempdir()
    temp_sharpened = os.path.join(temp_dir, f"sharpened_{os.getpid()}_{id(input_path)}.png")
    temp_file = os.path.join(temp_dir, f"pngquant_{os.getpid()}_{id(input_path)}.png")
    
    try:
        # Pre-sharpen the image before compression
        with Image.open(input_path) as img:
            sharpened_img = apply_mild_sharpening(img)
            sharpened_img.save(temp_sharpened, 'PNG')
        
        # Use sharpened image for compression
        input_for_compression = temp_sharpened
        
        # Step 1: Color quantization with pngquant
        # Map quality 50-100 to pngquant quality 50-90
        # Quality 50% → pngquant quality 50 (aggressive)
        # Quality 100% → pngquant quality 90 (minimal loss)
        pngquant_quality_min = max(50, quality - 10)  # Minimum quality
        pngquant_quality_max = min(90, quality + 5)   # Maximum quality
        
        pngquant_cmd = [
            'pngquant',
            '--quality', f'{pngquant_quality_min}-{pngquant_quality_max}',
            '--skip-if-larger',  # Skip if output is larger
            '--force',
            '--output', temp_file,
            '--', input_for_compression
        ]
        
        result = subprocess.run(
            pngquant_cmd,
            capture_output=True,
            text=True,
            timeout=60
        )
        
        if result.returncode != 0:
            # If pngquant fails, fall back to Pillow with optimization
            print(f"pngquant failed, using Pillow fallback: {result.stderr}", file=sys.stderr)
            with Image.open(input_path) as img:
                img.save(temp_file, 'PNG', optimize=True, compress_level=9)
        else:
            # Verify temp file was created
            if not os.path.exists(temp_file):
                # Use already sharpened image
                with Image.open(input_for_compression) as img:
                    img.save(temp_file, 'PNG', optimize=True, compress_level=9)
        
        # Step 2: Optimized recompression with oxipng (if available)
        if oxipng_available:
            oxipng_cmd = [
                'oxipng',
                '--opt', '4',  # Medium optimization (balanced speed + compression)
                '--strip', 'safe',  # Strip metadata safely
                '--out', output_path,
                temp_file
            ]
            
            oxipng_result = subprocess.run(
                oxipng_cmd,
                capture_output=True,
                text=True,
                timeout=60
            )
            
            if oxipng_result.returncode == 0 and os.path.exists(output_path):
                # oxipng succeeded
                compressed_size = os.path.getsize(output_path)
            else:
                # oxipng failed, use pngquant output
                shutil.copy2(temp_file, output_path)
                compressed_size = os.path.getsize(output_path)
        else:
            # oxipng not available, use pngquant output
            shutil.copy2(temp_file, output_path)
            compressed_size = os.path.getsize(output_path)
        
        # Calculate SSIM
        ssim_score = calculate_ssim(input_path, output_path)
        
        # If SSIM is too low, reduce compression aggressiveness
        if ssim_score is not None and ssim_score < 0.98:
            # Try less aggressive compression
            pngquant_quality_min = min(90, pngquant_quality_min + 10)
            pngquant_quality_max = min(95, pngquant_quality_max + 5)
            
            pngquant_cmd = [
                'pngquant',
                '--quality', f'{pngquant_quality_min}-{pngquant_quality_max}',
                '--skip-if-larger',
                '--force',
                '--output', temp_file,
                '--', input_for_compression
            ]
            
            retry_result = subprocess.run(
                pngquant_cmd,
                capture_output=True,
                text=True,
                timeout=60
            )
            
            if retry_result.returncode == 0 and os.path.exists(temp_file):
                if oxipng_available:
                    subprocess.run(
                        ['oxipng', '--opt', '4', '--strip', 'safe', '--out', output_path, temp_file],
                        capture_output=True,
                        timeout=60
                    )
                else:
                    shutil.copy2(temp_file, output_path)
                
                compressed_size = os.path.getsize(output_path)
                ssim_score = calculate_ssim(input_path, output_path)
        
        size_reduction = ((original_size - compressed_size) / original_size * 100) if original_size > 0 else 0
        
        return {
            "success": True,
            "original_size": original_size,
            "compressed_size": compressed_size,
            "size_reduction": round(size_reduction, 2),
            "format": "png",
            "quality": quality,
            "ssim_score": round(ssim_score, 4) if ssim_score else None,
            "tools_used": {
                "pngquant": True,
                "oxipng": oxipng_available
            }
        }
        
    except subprocess.TimeoutExpired:
        return {
            "success": False,
            "error": "Compression timed out"
        }
    except Exception as e:
        return {
            "success": False,
            "error": f"PNG compression failed: {str(e)}"
        }
    finally:
        # Clean up temp files
        try:
            if os.path.exists(temp_file):
                os.remove(temp_file)
            if os.path.exists(temp_sharpened):
                os.remove(temp_sharpened)
        except Exception:
            pass


def compress_jpeg(input_path, output_path, quality=85):
    """
    Compress JPEG using MozJPEG (cjpeg) for optimal compression.
    
    Args:
        input_path: Path to input JPEG
        output_path: Path to save compressed JPEG
        quality: Quality setting (50-100)
    
    Returns:
        dict: Compression results
    """
    original_size = os.path.getsize(input_path)
    
    # Check if MozJPEG (cjpeg) is available
    mozjpeg_available = check_command_exists('cjpeg')
    
    # Create temp file for sharpened image
    temp_dir = tempfile.gettempdir()
    temp_sharpened = os.path.join(temp_dir, f"sharpened_jpeg_{os.getpid()}_{id(input_path)}.jpg")
    
    try:
        # Pre-sharpen the image before compression
        with Image.open(input_path) as img:
            sharpened_img = apply_mild_sharpening(img)
            sharpened_img.save(temp_sharpened, 'JPEG', quality=95)
        
        # Use sharpened image for compression
        input_for_compression = temp_sharpened
        
        if mozjpeg_available:
            # Use MozJPEG for compression
            # Map quality 50-100 to MozJPEG quality 50-95
            mozjpeg_quality = max(50, min(95, quality))
            
            cjpeg_cmd = [
                'cjpeg',
                '-quality', str(mozjpeg_quality),
                '-optimize',  # Optimize Huffman tables
                '-progressive',  # Progressive encoding
                '-trellis-multipass',  # Trellis quantization
                '-outfile', output_path,
                input_for_compression
            ]
            
            result = subprocess.run(
                cjpeg_cmd,
                capture_output=True,
                text=True,
                timeout=60
            )
            
            if result.returncode != 0:
                # Fall back to Pillow
                mozjpeg_available = False
            else:
                compressed_size = os.path.getsize(output_path)
        
        if not mozjpeg_available:
            # Fallback to Pillow with optimization
            # Use already sharpened image
            with Image.open(input_for_compression) as img:
                # Strip metadata
                data = list(img.getdata())
                image_without_exif = Image.new(img.mode, img.size)
                image_without_exif.putdata(data)
                
                # Save with optimization
                jpeg_quality = max(75, min(95, quality))
                image_without_exif.save(
                    output_path,
                    'JPEG',
                    quality=jpeg_quality,
                    optimize=True,
                    progressive=True
                )
            
            compressed_size = os.path.getsize(output_path)
        
        # Calculate SSIM
        ssim_score = calculate_ssim(input_path, output_path)
        
        # If SSIM is too low, reduce compression aggressiveness
        if ssim_score is not None and ssim_score < 0.98:
            # Try less aggressive compression
            if mozjpeg_available:
                mozjpeg_quality = min(95, mozjpeg_quality + 5)
                cjpeg_cmd = [
                    'cjpeg',
                    '-quality', str(mozjpeg_quality),
                    '-optimize',
                    '-progressive',
                    '-trellis-multipass',
                    '-outfile', output_path,
                    input_for_compression
                ]
                subprocess.run(cjpeg_cmd, capture_output=True, timeout=60)
                compressed_size = os.path.getsize(output_path)
                ssim_score = calculate_ssim(input_path, output_path)
            else:
                # Increase Pillow quality
                # Use already sharpened image
                with Image.open(input_for_compression) as img:
                    data = list(img.getdata())
                    image_without_exif = Image.new(img.mode, img.size)
                    image_without_exif.putdata(data)
                    jpeg_quality = min(95, jpeg_quality + 5)
                    image_without_exif.save(
                        output_path,
                        'JPEG',
                        quality=jpeg_quality,
                        optimize=True,
                        progressive=True
                    )
                compressed_size = os.path.getsize(output_path)
                ssim_score = calculate_ssim(input_path, output_path)
        
        size_reduction = ((original_size - compressed_size) / original_size * 100) if original_size > 0 else 0
        
        return {
            "success": True,
            "original_size": original_size,
            "compressed_size": compressed_size,
            "size_reduction": round(size_reduction, 2),
            "format": "jpeg",
            "quality": quality,
            "ssim_score": round(ssim_score, 4) if ssim_score else None,
            "tools_used": {
                "mozjpeg": mozjpeg_available
            }
        }
        
    except subprocess.TimeoutExpired:
        return {
            "success": False,
            "error": "Compression timed out"
        }
    except Exception as e:
        return {
            "success": False,
            "error": f"JPEG compression failed: {str(e)}"
        }
    finally:
        # Clean up temp file
        try:
            if os.path.exists(temp_sharpened):
                os.remove(temp_sharpened)
        except Exception:
            pass


def compress_image(input_path, output_path, quality=85, output_format=None):
    """
    Main compression function - automatically detects format and compresses.
    
    Args:
        input_path: Path to input image
        output_path: Path to save compressed image
        quality: Quality setting (50-100)
        output_format: Target format ('png', 'jpeg', 'webp') or None to keep original
    
    Returns:
        dict: Compression results
    """
    try:
        # Validate input file
        if not os.path.exists(input_path):
            return {
                "success": False,
                "error": f"Input file not found: {input_path}"
            }
        
        original_size = os.path.getsize(input_path)
        
        # Detect input format
        with Image.open(input_path) as img:
            input_format = img.format.lower() if img.format else None
            if input_format == 'jpg':
                input_format = 'jpeg'
        
        # Determine output format
        if output_format:
            output_format = output_format.lower()
        else:
            output_format = input_format or 'jpeg'
        
        # Validate quality range
        quality = max(50, min(100, int(quality)))
        
        # Compress based on format
        if output_format == 'png':
            return compress_png(input_path, output_path, quality)
        elif output_format in ('jpeg', 'jpg'):
            return compress_jpeg(input_path, output_path, quality)
        else:
            return {
                "success": False,
                "error": f"Unsupported format: {output_format}. Supported: PNG, JPEG"
            }
            
    except Exception as e:
        return {
            "success": False,
            "error": f"Compression failed: {str(e)}"
        }


def main():
    """Main entry point for command-line usage."""
    if len(sys.argv) < 4:
        print(json.dumps({
            "success": False,
            "error": "Usage: tinypng_compression.py <input_path> <output_path> <quality> [output_format]"
        }))
        sys.exit(1)
    
    input_path = sys.argv[1]
    output_path = sys.argv[2]
    quality = int(sys.argv[3])
    output_format = sys.argv[4] if len(sys.argv) > 4 and sys.argv[4] != 'none' else None
    
    result = compress_image(input_path, output_path, quality, output_format)
    print(json.dumps(result))
    
    if not result.get("success"):
        sys.exit(1)


if __name__ == "__main__":
    main()

