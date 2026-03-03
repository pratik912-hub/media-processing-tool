#!/usr/bin/env python3
"""
Image Compression Script
Compresses images with proper quality handling.
At 100% quality, ensures compressed image is not larger than original.
Uses format-specific optimization techniques.
"""

import sys
import json
import os
from PIL import Image

# EXIF Orientation tag number
ORIENTATION_TAG = 274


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


def compress_image(input_path, output_path, quality=85, output_format=None, dpi=72):
    """
    Compress image with quality control.
    
    Args:
        input_path: Path to input image file
        output_path: Path to save compressed image
        quality: Quality setting (1-100)
        output_format: Target format ('jpeg', 'png', 'webp'). If None, uses input format
        dpi: DPI setting for output image
    
    Returns:
        dict: Result with success status, file sizes, and metadata
    """
    try:
        # Get original file size
        original_size = os.path.getsize(input_path)
        
        # Read input image
        with Image.open(input_path) as img:
            # Determine output format
            if output_format is None:
                # Use input format
                input_format = img.format.lower() if img.format else 'jpeg'
                if input_format == 'jpg':
                    input_format = 'jpeg'
                output_format = input_format
            else:
                output_format = output_format.lower()
            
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
            
            # Prepare save options
            save_options = {}
            
            # Format-specific compression settings
            if output_format == 'jpeg':
                # For JPEG: quality 1-100
                # At 100% quality, use optimize=True and progressive=True for better compression
                save_options['quality'] = max(1, min(100, quality))
                save_options['optimize'] = True
                save_options['progressive'] = True
                
                # Set DPI if specified
                if dpi != 72:
                    img.info['dpi'] = (dpi, dpi)
                
                img.save(output_path, 'JPEG', **save_options)
            
            elif output_format == 'png':
                # For PNG: compression level 0-9
                # Convert quality (1-100) to compression level (0-9)
                # Higher quality = lower compression level
                compression_level = min(9, max(0, int((100 - quality) / 11.11)))
                save_options['compress_level'] = compression_level
                save_options['optimize'] = True
                
                # Set DPI if specified
                if dpi != 72:
                    img.info['dpi'] = (dpi, dpi)
                
                img.save(output_path, 'PNG', **save_options)
            
            elif output_format == 'webp':
                # For WEBP: quality 1-100, method 0-6
                # Higher method = better compression but slower
                save_options['quality'] = max(1, min(100, quality))
                save_options['method'] = 6 if quality < 100 else 4  # Use faster method at 100%
                save_options['lossless'] = False
                
                # Set DPI if specified
                if dpi != 72:
                    img.info['dpi'] = (dpi, dpi)
                
                img.save(output_path, 'WEBP', **save_options)
            
            else:
                raise ValueError(f"Unsupported output format: {output_format}")
            
            # Get compressed file size
            compressed_size = os.path.getsize(output_path)
            
            # Critical: At 100% quality, if compressed is larger than original, return original
            if quality == 100 and compressed_size > original_size:
                # Copy original file to output
                import shutil
                shutil.copy2(input_path, output_path)
                compressed_size = original_size
            
            # Calculate compression ratio
            compression_ratio = ((original_size - compressed_size) / original_size * 100) if original_size > 0 else 0
            
            return {
                "success": True,
                "original_size": original_size,
                "compressed_size": compressed_size,
                "compression_ratio": round(compression_ratio, 2),
                "format": output_format,
                "width": img.width,
                "height": img.height,
                "dpi": dpi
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
            "error": f"Compression failed: {str(e)}"
        }


def main():
    """Main entry point for command-line usage."""
    if len(sys.argv) < 4:
        print(json.dumps({
            "success": False,
            "error": "Usage: compress_image.py <input_path> <output_path> <quality> [output_format] [dpi]"
        }))
        sys.exit(1)
    
    input_path = sys.argv[1]
    output_path = sys.argv[2]
    quality = int(sys.argv[3])
    output_format = sys.argv[4] if len(sys.argv) > 4 else None
    dpi = int(sys.argv[5]) if len(sys.argv) > 5 else 72
    
    result = compress_image(input_path, output_path, quality, output_format, dpi)
    print(json.dumps(result))
    
    if not result.get("success"):
        sys.exit(1)


if __name__ == "__main__":
    main()

