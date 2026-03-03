#!/usr/bin/env python3
"""
SSIM (Structural Similarity Index) comparison between original and compressed images.
Uses opencv-python to read images and scikit-image to calculate SSIM.

Usage:
    python3 compare_ssim.py <original_image> <compressed_image>

Output:
    Similarity: 97.82%
    Quality: Excellent
"""

import sys
import cv2
import numpy as np
from skimage.metrics import structural_similarity as ssim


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


def compare_images(original_path: str, compressed_path: str) -> None:
    """Compare original and compressed images using SSIM and print results."""
    # Read both images
    original = cv2.imread(original_path)
    compressed = cv2.imread(compressed_path)

    if original is None:
        print(f"Error: Could not read original image: {original_path}", file=sys.stderr)
        sys.exit(1)

    if compressed is None:
        print(f"Error: Could not read compressed image: {compressed_path}", file=sys.stderr)
        sys.exit(1)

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
    score, _ = ssim(original_gray, compressed_gray, full=True, data_range=255)

    # Convert to percentage (0–100 with 2 decimal places)
    ssim_percent = round(score * 100, 2)

    quality = get_quality_label(ssim_percent)

    print(f"Similarity (SSIM): {ssim_percent:.2f}%")
    print(f"Quality: {quality}")


def main():
    if len(sys.argv) < 3:
        print("Usage: compare_ssim.py <original_image> <compressed_image>", file=sys.stderr)
        sys.exit(1)

    compare_images(sys.argv[1], sys.argv[2])


if __name__ == "__main__":
    main()

