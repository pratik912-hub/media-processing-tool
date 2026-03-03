#!/usr/bin/env python3
"""
Smart crop and center image processing using Python.
Detects object, centers it in a 950x950 showcase area within a 1080x1080 canvas.
"""

import cv2
import numpy as np
import sys
import json
import base64
from io import BytesIO
from PIL import Image

def detect_object_bounds(img):
    """Detect object bounds using contour and edge detection."""
    height, width = img.shape[:2]
    
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    
    mean_val = np.mean(blurred)
    std_val = np.std(blurred)
    threshold_val = min(250, max(240, mean_val + std_val * 0.3))
    
    _, thresh = cv2.threshold(blurred, threshold_val, 255, cv2.THRESH_BINARY_INV)
    edges = cv2.Canny(blurred, 30, 100)
    combined = cv2.bitwise_or(thresh, edges)
    
    kernel = np.ones((3, 3), np.uint8)
    combined = cv2.morphologyEx(combined, cv2.MORPH_CLOSE, kernel, iterations=2)
    combined = cv2.morphologyEx(combined, cv2.MORPH_OPEN, kernel, iterations=1)
    
    contours, _ = cv2.findContours(combined, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    
    if not contours:
        return {"left": 0, "top": 0, "width": width, "height": height}
    
    valid_contours = [c for c in contours if cv2.contourArea(c) > width * height * 0.005]
    
    if not valid_contours:
        return {"left": 0, "top": 0, "width": width, "height": height}
    
    largest_contour = max(valid_contours, key=cv2.contourArea)
    x, y, w, h = cv2.boundingRect(largest_contour)
    
    if w < 10 or h < 10:
        return {"left": 0, "top": 0, "width": width, "height": height}
    
    return {"left": int(x), "top": int(y), "width": int(w), "height": int(h)}

def process_image(input_path, output_path, padding=20, dpi=72, output_width=1200, output_height=1200):
    """
    Process image: detect object, crop, center in showcase area, output custom size.
    
    Args:
        input_path: Path to input image
        output_path: Path to save output image
        padding: Padding around detected object
        dpi: DPI for output image
        output_width: Output canvas width in pixels
        output_height: Output canvas height in pixels
    """
    try:
        img = cv2.imread(input_path)
        if img is None:
            raise ValueError("Could not load image")
        
        height, width = img.shape[:2]
        
        bounds = detect_object_bounds(img)
        
        object_center_x = bounds["left"] + bounds["width"] / 2
        object_center_y = bounds["top"] + bounds["height"] / 2
        
        object_width = bounds["width"]
        object_height = bounds["height"]
        
        padded_width = object_width + (padding * 2)
        padded_height = object_height + (padding * 2)
        
        crop_left = max(0, min(width - padded_width, object_center_x - padded_width / 2))
        crop_top = max(0, min(height - padded_height, object_center_y - padded_height / 2))
        
        crop_left = int(crop_left)
        crop_top = int(crop_top)
        crop_width = min(int(padded_width), width - crop_left)
        crop_height = min(int(padded_height), height - crop_top)
        
        cropped = img[crop_top:crop_top + crop_height, crop_left:crop_left + crop_width]
        
        if cropped.size == 0:
            cropped = img
        
        cropped_height, cropped_width = cropped.shape[:2]
        
        # Calculate showcase area: use 88% of the smaller output dimension (maintains ~950/1080 ratio)
        # This ensures consistent padding regardless of output size
        showcase_size = int(min(output_width, output_height) * 0.88)
        
        scale_factor = min(showcase_size / cropped_width, showcase_size / cropped_height)
        
        final_width = int(cropped_width * scale_factor)
        final_height = int(cropped_height * scale_factor)
        
        if final_width > showcase_size or final_height > showcase_size:
            if final_width > showcase_size:
                scale_factor = showcase_size / cropped_width
            else:
                scale_factor = showcase_size / cropped_height
            final_width = int(cropped_width * scale_factor)
            final_height = int(cropped_height * scale_factor)
        
        resized = cv2.resize(cropped, (final_width, final_height), interpolation=cv2.INTER_LANCZOS4)
        
        canvas = np.ones((output_height, output_width, 3), dtype=np.uint8) * 255
        
        x_offset = (output_width - final_width) // 2
        y_offset = (output_height - final_height) // 2
        
        canvas[y_offset:y_offset + final_height, x_offset:x_offset + final_width] = resized
        
        if dpi > 72:
            sigma = 0.5 + min(1.0, (dpi - 72) / 228) * 0.5
            kernel_size = int(6 * sigma) | 1
            if kernel_size >= 3:
                canvas = cv2.GaussianBlur(canvas, (kernel_size, kernel_size), sigma)
                canvas = cv2.addWeighted(canvas, 1.5, cv2.GaussianBlur(canvas, (kernel_size, kernel_size), sigma), -0.5, 0)
        
        canvas_rgb = cv2.cvtColor(canvas, cv2.COLOR_BGR2RGB)
        pil_image = Image.fromarray(canvas_rgb)
        
        if output_path.lower().endswith('.png'):
            pil_image.save(output_path, 'PNG', dpi=(dpi, dpi))
        else:
            pil_image.save(output_path, 'JPEG', quality=95, dpi=(dpi, dpi))
        
        return {
            "success": True,
            "original_size": {"width": width, "height": height},
            "object_bounds": bounds,
            "final_size": {"width": output_width, "height": output_height},
            "object_size": {"width": final_width, "height": final_height},
            "showcase_size": showcase_size
        }
        
    except Exception as e:
        return {"success": False, "error": str(e)}

if __name__ == "__main__":
    try:
        if len(sys.argv) < 3:
            result = {"success": False, "error": "Usage: python3 process_smart_crop.py <input_path> <output_path> [padding] [dpi] [output_width] [output_height]"}
            print(json.dumps(result))
            sys.exit(1)
        
        input_path = sys.argv[1]
        output_path = sys.argv[2]
        padding = int(sys.argv[3]) if len(sys.argv) > 3 else 20
        dpi = int(sys.argv[4]) if len(sys.argv) > 4 else 72
        output_width = int(sys.argv[5]) if len(sys.argv) > 5 else 1200
        output_height = int(sys.argv[6]) if len(sys.argv) > 6 else 1200
        
        result = process_image(input_path, output_path, padding, dpi, output_width, output_height)
        print(json.dumps(result))
        
        if not result.get("success"):
            sys.exit(1)
    except Exception as e:
        error_result = {"success": False, "error": f"Script execution failed: {str(e)}"}
        print(json.dumps(error_result))
        sys.exit(1)

