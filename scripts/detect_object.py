#!/usr/bin/env python3
"""
Advanced object detection using OpenCV contour detection and edge detection.
Detects the main object in an image and returns its bounding box coordinates.
"""

import cv2
import numpy as np
import sys
import json
import base64
from io import BytesIO
from PIL import Image

def detect_object_bounds(image_path_or_data):
    """
    Detect object bounds using contour detection and edge detection.
    
    Args:
        image_path_or_data: Path to image file or image data as bytes
        
    Returns:
        dict with 'left', 'top', 'width', 'height' keys
    """
    try:
        if isinstance(image_path_or_data, bytes):
            nparr = np.frombuffer(image_path_or_data, np.uint8)
            img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        else:
            img = cv2.imread(image_path_or_data)
        
        if img is None:
            raise ValueError("Could not load image")
        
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
        
        return {
            "left": int(x),
            "top": int(y),
            "width": int(w),
            "height": int(h)
        }
        
    except Exception as e:
        print(f"Error in detection: {str(e)}", file=sys.stderr)
        return None

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"error": "No image provided"}), file=sys.stderr)
        sys.exit(1)
    
    try:
        if sys.argv[1] == "--base64":
            image_data = base64.b64decode(sys.stdin.read())
            result = detect_object_bounds(image_data)
        else:
            result = detect_object_bounds(sys.argv[1])
        
        if result:
            print(json.dumps(result))
        else:
            print(json.dumps({"error": "Detection failed"}), file=sys.stderr)
            sys.exit(1)
    except Exception as e:
        print(json.dumps({"error": str(e)}), file=sys.stderr)
        sys.exit(1)

