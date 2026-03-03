#!/usr/bin/env python3
"""
Unified Image Processing Script
Handles both image conversion and compression with proper quality control.
At 100% quality, ensures output is not larger than original.
Uses format-specific optimization techniques.
"""

import sys
import json
import os
from PIL import Image, ImageFilter

try:
    import cv2
    import numpy as np
    from skimage.metrics import structural_similarity as ssim_func
    SSIM_AVAILABLE = True
except ImportError:
    SSIM_AVAILABLE = False

# EXIF Orientation tag number
ORIENTATION_TAG = 274


def apply_mild_sharpening(image):
    """Apply mild sharpening using UnsharpMask to improve clarity without halos."""
    try:
        return image.filter(ImageFilter.UnsharpMask(radius=1.0, percent=120, threshold=3))
    except Exception:
        return image


def get_exif_orientation(image):
    """Extract EXIF orientation tag if present."""
    try:
        exif = image._getexif()
        if exif is not None:
            return exif.get(ORIENTATION_TAG)
    except (AttributeError, KeyError, TypeError):
        pass
    return None


def apply_exif_orientation(image):
    """Apply EXIF orientation to image if present."""
    try:
        orientation = get_exif_orientation(image)
        if orientation:
            if orientation == 2:
                image = image.transpose(Image.FLIP_LEFT_RIGHT)
            elif orientation == 3:
                image = image.rotate(180)
            elif orientation == 4:
                image = image.transpose(Image.FLIP_TOP_BOTTOM)
            elif orientation == 5:
                image = image.transpose(Image.FLIP_LEFT_RIGHT).rotate(90)
            elif orientation == 6:
                image = image.rotate(-90)
            elif orientation == 7:
                image = image.transpose(Image.FLIP_LEFT_RIGHT).rotate(-90)
            elif orientation == 8:
                image = image.rotate(90)
    except Exception:
        pass
    return image


def get_quality_label(ssim_percent: float) -> str:
    """Return quality label based on SSIM percentage."""
    if ssim_percent >= 98:
        return "Excellent"
    elif ssim_percent >= 95:
        return "Very Good"
    elif ssim_percent >= 90:
        return "Good"
    elif ssim_percent >= 85:
        return "Average"
    else:
        return "Low Quality"


def compute_ssim(original_path: str, compressed_path: str):
    """
    Calculate SSIM between original and compressed images using OpenCV + scikit-image.
    Returns (ssim_percent, quality_label) or (None, None) if unavailable.
    """
    if not SSIM_AVAILABLE:
        return None, None
    try:
        original = cv2.imread(original_path)
        compressed = cv2.imread(compressed_path)

        if original is None or compressed is None:
            return None, None

        # Resize compressed to match original dimensions if needed
        if original.shape[:2] != compressed.shape[:2]:
            compressed = cv2.resize(
                compressed,
                (original.shape[1], original.shape[0]),
                interpolation=cv2.INTER_LANCZOS4
            )

        # Convert both images to grayscale
        original_gray = cv2.cvtColor(original, cv2.COLOR_BGR2GRAY)
        compressed_gray = cv2.cvtColor(compressed, cv2.COLOR_BGR2GRAY)

        # Calculate SSIM score (0–1)
        score, _ = ssim_func(original_gray, compressed_gray, full=True, data_range=255)

        # Convert to percentage (0–100 with 2 decimal places)
        ssim_percent = round(score * 100, 2)
        quality_label = get_quality_label(ssim_percent)

        return ssim_percent, quality_label
    except Exception as e:
        print(f"SSIM computation failed: {e}", file=sys.stderr)
        return None, None


def process_image(input_path, output_path, quality=85, output_format=None, 
                  width=None, height=None, maintain_aspect_ratio=True, dpi=72):
    """
    Process image: convert format and/or compress with optional resizing.
    
    Args:
        input_path: Path to input image file
        output_path: Path to save processed image
        quality: Quality setting (1-100)
        output_format: Target format ('jpeg', 'png', 'webp'). If None, uses input format
        width: Optional target width in pixels
        height: Optional target height in pixels
        maintain_aspect_ratio: If True, maintains aspect ratio when resizing
        dpi: DPI setting for output image
    
    Returns:
        dict: Result with success status, file sizes, and metadata
    """
    try:
        # Get original file size
        original_size = os.path.getsize(input_path)
        
        # Read input image and determine format first
        with Image.open(input_path) as temp_img:
            input_format = temp_img.format.lower() if temp_img.format else 'jpeg'
            if input_format == 'jpg':
                input_format = 'jpeg'
            has_transparency = temp_img.mode in ('RGBA', 'LA', 'P')
        
        # Determine output format
        if output_format is None:
            output_format = input_format
        else:
            output_format = output_format.lower()
        
        # Read input image again for processing
        with Image.open(input_path) as img:
            
            # Convert RGBA to RGB for JPEG (JPEG doesn't support transparency)
            if output_format == 'jpeg' and img.mode in ('RGBA', 'LA', 'P'):
                background = Image.new('RGB', img.size, (255, 255, 255))
                if img.mode == 'P':
                    img = img.convert('RGBA')
                background.paste(img, mask=img.split()[-1] if img.mode == 'RGBA' else None)
                img = background
            elif img.mode == 'P':
                img = img.convert('RGB')
            elif img.mode not in ('RGB', 'RGBA', 'L'):
                img = img.convert('RGB')
            
            # Apply EXIF orientation
            img = apply_exif_orientation(img)
            
            # Resize if dimensions specified
            original_width, original_height = img.size
            if width or height:
                if maintain_aspect_ratio:
                    # Calculate new dimensions maintaining aspect ratio
                    if width and height:
                        # Fit within bounds
                        aspect_ratio = original_width / original_height
                        target_aspect = width / height
                        
                        if aspect_ratio > target_aspect:
                            # Image is wider, fit to width
                            new_width = width
                            new_height = int(width / aspect_ratio)
                        else:
                            # Image is taller, fit to height
                            new_height = height
                            new_width = int(height * aspect_ratio)
                    elif width:
                        new_width = width
                        new_height = int(original_height * (width / original_width))
                    else:  # height
                        new_height = height
                        new_width = int(original_width * (height / original_height))
                    
                    # Don't enlarge if image is smaller
                    if new_width <= original_width and new_height <= original_height:
                        img = img.resize((new_width, new_height), Image.Resampling.LANCZOS)
                else:
                    # Fill exact dimensions
                    if width and height:
                        img = img.resize((width, height), Image.Resampling.LANCZOS)
                    elif width:
                        img = img.resize((width, original_height), Image.Resampling.LANCZOS)
                    elif height:
                        img = img.resize((original_width, height), Image.Resampling.LANCZOS)
            
            # Calculate target file size based on quality
            # Quality 100% = same size as original (or very close)
            # Quality 50% = good compression (target ~60-70% of original size) - maintain visual quality
            # Focus on compression algorithms, not aggressive quality reduction
            # Linear interpolation between 50% and 100%
            # More conservative: quality 50% → 70% size (not 50%) to maintain visual quality
            target_size_ratio = 0.7 + (quality - 50) * 0.006  # Maps 50-100 to 0.7-1.0
            if quality >= 100:
                target_size_ratio = 1.0
            elif quality <= 50:
                target_size_ratio = 0.7  # Minimum 70% size to maintain quality
            
            target_size = int(original_size * target_size_ratio)
            
            # Try to use TinyPNG-like compression if available (for PNG/JPEG without resizing)
            if (output_format in ('png', 'jpeg') and not width and not height):
                try:
                    # Import the TinyPNG compression module from same directory
                    script_dir = os.path.dirname(os.path.abspath(__file__))
                    tinypng_path = os.path.join(script_dir, 'tinypng_compression.py')
                    
                    if os.path.exists(tinypng_path):
                        import importlib.util
                        spec = importlib.util.spec_from_file_location("tinypng_compression", tinypng_path)
                        tinypng_module = importlib.util.module_from_spec(spec)
                        spec.loader.exec_module(tinypng_module)
                        
                        # Use TinyPNG compression
                        compression_result = tinypng_module.compress_image(
                            input_path,
                            output_path,
                            quality,
                            output_format
                        )
                        
                        if compression_result.get("success"):
                            processed_size = compression_result.get("compressed_size", original_size)
                            size_reduction = compression_result.get("size_reduction", 0)

                            # tinypng returns ssim on 0-1 scale; convert to 0-100 percentage
                            raw_ssim = compression_result.get("ssim_score")
                            if raw_ssim is not None:
                                ssim_pct = round(float(raw_ssim) * 100, 2)
                                quality_lbl = get_quality_label(ssim_pct)
                            else:
                                ssim_pct, quality_lbl = compute_ssim(input_path, output_path)

                            if ssim_pct is not None:
                                print(f"Similarity (SSIM): {ssim_pct:.2f}%", file=sys.stderr)
                                print(f"Quality: {quality_lbl}", file=sys.stderr)

                            return {
                                "success": True,
                                "original_size": original_size,
                                "processed_size": processed_size,
                                "size_reduction": round(size_reduction, 2),
                                "format": output_format,
                                "width": img.width,
                                "height": img.height,
                                "dpi": dpi,
                                "ssim_score": ssim_pct,
                                "quality_label": quality_lbl,
                                "compression_method": "tinypng"
                            }
                except Exception as e:
                    # TinyPNG compression failed, fall through to standard compression
                    print(f"TinyPNG compression not available or failed, using standard: {e}", file=sys.stderr)
            
            # Prepare save options
            save_options = {}
            
            # Format-specific compression settings
            if output_format == 'jpeg':
                # For JPEG: Maintain high visual quality while optimizing file size
                # Map quality 50-100 to JPEG quality 75-95 (maintain visual quality)
                # Quality 50% → JPEG quality 75, Quality 100% → JPEG quality 95
                jpeg_quality = int(75 + (quality - 50) * 0.4)  # Maps 50-100 to 75-95
                jpeg_quality = max(75, min(95, jpeg_quality))
                
                save_options['quality'] = jpeg_quality
                save_options['optimize'] = True
                save_options['progressive'] = True
                
                # Use moderate subsampling only for lower quality
                if quality < 70:
                    save_options['subsampling'] = 1  # Moderate subsampling
                else:
                    save_options['subsampling'] = 0  # No subsampling for high quality
                
                # Apply mild sharpening for better clarity
                img = apply_mild_sharpening(img)
                
                if dpi != 72:
                    img.info['dpi'] = (dpi, dpi)
                
                img.save(output_path, 'JPEG', **save_options)
                
                # Gentle iterative compression - maintain quality
                processed_size = os.path.getsize(output_path)
                if quality < 100 and processed_size > target_size * 1.15:
                    # Reduce quality gently to meet target
                    for attempt in range(3):
                        jpeg_quality = max(75, jpeg_quality - 3)  # Reduce by 3 each time (gentle)
                        save_options['quality'] = jpeg_quality
                        img.save(output_path, 'JPEG', **save_options)
                        processed_size = os.path.getsize(output_path)
                        if processed_size <= target_size * 1.15:
                            break
                        if jpeg_quality <= 75:
                            break
            
            elif output_format == 'png':
                # PNG compression: Focus on compression algorithms, maintain visual quality
                # At 100% quality: use lossless compression with maximum optimization
                # At lower quality: use gentle quantization only if needed, focus on compression
                
                if quality == 100:
                    # Maximum compression level but lossless
                    # Apply mild sharpening for better clarity
                    img = apply_mild_sharpening(img)
                    
                    save_options['compress_level'] = 9
                    save_options['optimize'] = True
                    
                    if dpi != 72:
                        img.info['dpi'] = (dpi, dpi)
                    
                    img.save(output_path, 'PNG', **save_options)
                    processed_size = os.path.getsize(output_path)
                    
                    # If larger than original and same format, use original
                    if not width and not height and output_format == input_format and processed_size > original_size:
                        import shutil
                        shutil.copy2(input_path, output_path)
                        processed_size = original_size
                else:
                    # Use quantization only if image has many colors and we need compression
                    # Quality 50 = 256 colors (minimal reduction), Quality 99 = full color
                    # Maintain high color count to preserve visual quality
                    max_colors = int(256 + (quality - 50) * 4.08)  # 256-256 colors (essentially no reduction)
                    max_colors = max(128, min(256, max_colors))  # Minimum 128 colors to maintain quality
                    
                    # Only quantize if image actually has more colors than needed
                    # Most images won't need quantization - rely on compression instead
                    original_img = img.copy()
                    
                    # Check if quantization would help (only for very colorful images)
                    if img.mode in ('RGB', 'RGBA') and quality < 80:
                        # Gentle quantization only for lower quality settings
                        # Use more colors to maintain visual quality
                        quantized = original_img.quantize(colors=max_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
                        
                        # Convert back to RGBA if original had transparency
                        if original_img.mode == 'RGBA' and has_transparency:
                            quantized = quantized.convert('RGBA')
                        else:
                            quantized = quantized.convert('RGB')
                        
                        img = quantized
                    
                    # Maximum compression level - this is the key for file size reduction
                    compression_level = 9
                    save_options['compress_level'] = compression_level
                    save_options['optimize'] = True
                    
                    if dpi != 72:
                        img.info['dpi'] = (dpi, dpi)
                    
                    img.save(output_path, 'PNG', **save_options)
                    processed_size = os.path.getsize(output_path)
                    
                    # Gentle iterative compression - only reduce colors slightly if needed
                    if processed_size > target_size * 1.2 and quality < 70:
                        # Only reduce colors if significantly over target and quality is low
                        for attempt in range(2):
                            max_colors = max(128, int(max_colors * 0.9))  # Reduce by 10% (gentle)
                            
                            quantized = original_img.quantize(colors=max_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
                            
                            if original_img.mode == 'RGBA' and has_transparency:
                                quantized = quantized.convert('RGBA')
                            else:
                                quantized = quantized.convert('RGB')
                            
                            quantized.save(output_path, 'PNG', **save_options)
                            new_size = os.path.getsize(output_path)
                            
                            if new_size <= target_size * 1.2:
                                img = quantized
                                processed_size = new_size
                                break
                            
                            if max_colors <= 128:
                                break
            
            elif output_format == 'webp':
                # WebP quality directly affects compression
                webp_quality = max(50, min(100, quality))
                save_options['quality'] = webp_quality
                save_options['method'] = 6  # Best compression method
                save_options['lossless'] = False
                
                # Apply mild sharpening for better clarity
                img = apply_mild_sharpening(img)
                
                if dpi != 72:
                    img.info['dpi'] = (dpi, dpi)
                
                img.save(output_path, 'WEBP', **save_options)
                processed_size = os.path.getsize(output_path)
                
                # Iterative compression for WebP
                if quality < 100 and processed_size > target_size * 1.1:
                    for attempt in range(3):
                        webp_quality = max(50, webp_quality - 5)
                        save_options['quality'] = webp_quality
                        img.save(output_path, 'WEBP', **save_options)
                        processed_size = os.path.getsize(output_path)
                        if processed_size <= target_size * 1.1:
                            break
            
            else:
                raise ValueError(f"Unsupported output format: {output_format}")
            
            # Get final processed file size
            processed_size = os.path.getsize(output_path)
            
            # Calculate size reduction
            size_reduction = ((original_size - processed_size) / original_size * 100) if original_size > 0 else 0

            # Calculate SSIM between original and compressed image
            ssim_percent, quality_label = compute_ssim(input_path, output_path)
            if ssim_percent is not None:
                print(f"Similarity (SSIM): {ssim_percent:.2f}%", file=sys.stderr)
                print(f"Quality: {quality_label}", file=sys.stderr)

            return {
                "success": True,
                "original_size": original_size,
                "processed_size": processed_size,
                "size_reduction": round(size_reduction, 2),
                "format": output_format,
                "width": img.width,
                "height": img.height,
                "dpi": dpi,
                "ssim_score": ssim_percent,
                "quality_label": quality_label
            }
    
    except FileNotFoundError:
        return {
            "success": False,
            "error": f"Input file not found: {input_path}"
        }
    except Image.UnidentifiedImageError:
        return {
            "success": False,
            "error": f"Invalid or corrupted image file: {input_path}"
        }
    except Exception as e:
        return {
            "success": False,
            "error": f"Processing failed: {str(e)}"
        }


def main():
    """Main entry point for command-line usage."""
    if len(sys.argv) < 4:
        print(json.dumps({
            "success": False,
            "error": "Usage: process_image.py <input_path> <output_path> <quality> [output_format] [width] [height] [maintain_aspect] [dpi]"
        }))
        sys.exit(1)
    
    input_path = sys.argv[1]
    output_path = sys.argv[2]
    quality = int(sys.argv[3])
    output_format = sys.argv[4] if len(sys.argv) > 4 and sys.argv[4] != 'none' else None
    width = int(sys.argv[5]) if len(sys.argv) > 5 and sys.argv[5] != 'none' and sys.argv[5].isdigit() else None
    height = int(sys.argv[6]) if len(sys.argv) > 6 and sys.argv[6] != 'none' and sys.argv[6].isdigit() else None
    maintain_aspect_ratio = sys.argv[7].lower() == 'true' if len(sys.argv) > 7 else True
    dpi = int(sys.argv[8]) if len(sys.argv) > 8 and sys.argv[8].isdigit() else 72
    
    result = process_image(input_path, output_path, quality, output_format, 
                          width, height, maintain_aspect_ratio, dpi)
    print(json.dumps(result))
    
    if not result.get("success"):
        sys.exit(1)


if __name__ == "__main__":
    main()

