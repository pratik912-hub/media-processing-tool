#!/usr/bin/env python3
"""
Image Conversion Script
Converts images reliably between common formats (JPEG, PNG, WEBP).
Preserves image quality and correct orientation.
Handles invalid or corrupted images gracefully with proper error handling.
"""

import sys
import json
from PIL import Image
import io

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


def convert_image(input_path, output_path, output_format, quality=95):
    """
    Convert image between formats (JPEG, PNG, WEBP).
    
    Args:
        input_path: Path to input image file
        output_path: Path to save converted image
        output_format: Target format ('jpeg', 'png', 'webp')
        quality: Quality setting (1-100, only for JPEG/WEBP)
    
    Returns:
        dict: Result with success status and metadata
    """
    try:
        # Read input image
        with Image.open(input_path) as img:
            # Convert RGBA to RGB for JPEG (JPEG doesn't support transparency)
            if output_format.lower() == 'jpeg' and img.mode in ('RGBA', 'LA', 'P'):
                # Create white background
                background = Image.new('RGB', img.size, (255, 255, 255))
                if img.mode == 'P':
                    img = img.convert('RGBA')
                background.paste(img, mask=img.split()[-1] if img.mode == 'RGBA' else None)
                img = background
            elif img.mode == 'P':
                # Convert palette mode to RGB
                img = img.convert('RGB')
            elif img.mode not in ('RGB', 'RGBA', 'L'):
                # Convert other modes to RGB
                img = img.convert('RGB')
            
            # Apply EXIF orientation
            img = apply_exif_orientation(img)
            
            # Save with format-specific options
            save_options = {}
            
            if output_format.lower() == 'jpeg':
                save_options['quality'] = max(1, min(100, quality))
                save_options['optimize'] = True
                save_options['progressive'] = True
                img.save(output_path, 'JPEG', **save_options)
            
            elif output_format.lower() == 'png':
                # PNG compression level (0-9, where 9 is maximum compression)
                # Convert quality (1-100) to compression level (0-9)
                compression_level = min(9, max(0, int((100 - quality) / 11.11)))
                save_options['compress_level'] = compression_level
                save_options['optimize'] = True
                img.save(output_path, 'PNG', **save_options)
            
            elif output_format.lower() == 'webp':
                save_options['quality'] = max(1, min(100, quality))
                save_options['method'] = 6  # Higher method = better compression but slower
                save_options['lossless'] = False
                img.save(output_path, 'WEBP', **save_options)
            
            else:
                raise ValueError(f"Unsupported output format: {output_format}")
            
            # Get output file size
            import os
            output_size = os.path.getsize(output_path)
            
            return {
                "success": True,
                "output_size": output_size,
                "format": output_format.lower(),
                "width": img.width,
                "height": img.height,
                "mode": img.mode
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
            "error": f"Conversion failed: {str(e)}"
        }


def main():
    """Main entry point for command-line usage."""
    if len(sys.argv) < 4:
        print(json.dumps({
            "success": False,
            "error": "Usage: convert_image.py <input_path> <output_path> <output_format> [quality]"
        }))
        sys.exit(1)
    
    input_path = sys.argv[1]
    output_path = sys.argv[2]
    output_format = sys.argv[3]
    quality = int(sys.argv[4]) if len(sys.argv) > 4 else 95
    
    result = convert_image(input_path, output_path, output_format, quality)
    print(json.dumps(result))
    
    if not result.get("success"):
        sys.exit(1)


if __name__ == "__main__":
    main()

