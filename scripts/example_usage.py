#!/usr/bin/env python3
"""
Example Usage Script
Demonstrates how to use the image conversion and compression functions.
"""

from convert_image import convert_image
from compress_image import compress_image
from process_image import process_image
import json

def example_convert_image():
    """Example: Convert JPEG to PNG"""
    print("Example 1: Converting JPEG to PNG")
    result = convert_image(
        input_path="input.jpg",
        output_path="output.png",
        output_format="png",
        quality=95
    )
    print(json.dumps(result, indent=2))
    print()

def example_compress_image():
    """Example: Compress image with 80% quality"""
    print("Example 2: Compressing image with 80% quality")
    result = compress_image(
        input_path="input.jpg",
        output_path="compressed.jpg",
        quality=80,
        output_format="jpeg",
        dpi=72
    )
    print(json.dumps(result, indent=2))
    print()

def example_process_image():
    """Example: Process image with conversion, compression, and resizing"""
    print("Example 3: Processing image (convert, compress, resize)")
    result = process_image(
        input_path="input.jpg",
        output_path="processed.jpg",
        quality=85,
        output_format="webp",
        width=800,
        height=600,
        maintain_aspect_ratio=True,
        dpi=150
    )
    print(json.dumps(result, indent=2))
    print()

if __name__ == "__main__":
    print("=" * 60)
    print("Image Processing Examples")
    print("=" * 60)
    print()
    
    # Note: These examples require actual image files to run
    # Uncomment and provide valid image paths to test:
    
    # example_convert_image()
    # example_compress_image()
    # example_process_image()
    
    print("To use these examples:")
    print("1. Uncomment the function calls above")
    print("2. Replace 'input.jpg' with a valid image path")
    print("3. Run: python3 example_usage.py")

