#!/usr/bin/env python3
"""
Dimension annotation script for product images.
Automatically places height, width, and depth dimension lines on images.
"""

import cv2
import numpy as np
import sys
import json
from PIL import Image, ImageDraw, ImageFont

def detect_object_edges(img):
    """Detect object edges using contour detection."""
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
        return None
    
    valid_contours = [c for c in contours if cv2.contourArea(c) > width * height * 0.005]
    
    if not valid_contours:
        return None
    
    largest_contour = max(valid_contours, key=cv2.contourArea)
    x, y, w, h = cv2.boundingRect(largest_contour)
    
    if w < 10 or h < 10:
        return None
    
    return {
        "left": int(x),
        "top": int(y),
        "width": int(w),
        "height": int(h),
        "contour": largest_contour
    }

def get_line_endpoints_for_dimension(bounds, img_width, img_height, dimension_type):
    """
    Calculate line endpoints for height, width, or depth dimension.
    Returns (start_x, start_y, end_x, end_y) for the dimension line.
    """
    if not bounds:
        return None
    
    left = bounds["left"]
    top = bounds["top"]
    width = bounds["width"]
    height = bounds["height"]
    right = left + width
    bottom = top + height
    
    center_x = left + width / 2
    center_y = top + height / 2
    
    padding = 30
    
    if dimension_type == "height":
        line_x = left - padding
        if line_x < 10:
            line_x = right + padding
        start_y = top
        end_y = bottom
        return (int(line_x), int(start_y), int(line_x), int(end_y))
    
    elif dimension_type == "width":
        line_y = top - padding
        if line_y < 10:
            line_y = bottom + padding
        start_x = left
        end_x = right
        return (int(start_x), int(line_y), int(end_x), int(line_y))
    
    elif dimension_type == "depth":
        # Depth is typically shown diagonally or on the side
        # Place it on the right side or bottom-right corner
        line_start_x = right + padding
        line_start_y = top + height * 0.3
        line_end_x = right + padding
        line_end_y = bottom - height * 0.3
        
        if line_start_x > img_width - 20:
            line_start_x = left - padding
            line_end_x = left - padding
        
        return (int(line_start_x), int(line_start_y), int(line_end_x), int(line_end_y))
    
    return None

def annotate_dimensions(input_path, output_path, height_val, width_val, depth_val):
    """
    Annotate image with dimension lines for height, width, and depth.
    
    Args:
        input_path: Path to input image
        output_path: Path to save annotated image
        height_val: Height value from CSV (string or number)
        width_val: Width value from CSV (string or number)
        depth_val: Depth value from CSV (string or number)
    """
    try:
        img = cv2.imread(input_path)
        if img is None:
            raise ValueError("Could not load image")
        
        img_height, img_width = img.shape[:2]
        
        bounds = detect_object_edges(img)
        
        if not bounds:
            bounds = {
                "left": int(img_width * 0.1),
                "top": int(img_height * 0.1),
                "width": int(img_width * 0.8),
                "height": int(img_height * 0.8)
            }
        
        pil_img = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
        draw = ImageDraw.Draw(pil_img)
        
        line_color = (0, 0, 0)
        line_width = 2
        arrow_size = 8
        
        dimensions = [
            ("height", str(height_val)),
            ("width", str(width_val)),
            ("depth", str(depth_val))
        ]
        
        drawn_lines = []
        
        for dim_type, dim_value in dimensions:
            endpoints = get_line_endpoints_for_dimension(bounds, img_width, img_height, dim_type)
            
            if not endpoints:
                continue
            
            start_x, start_y, end_x, end_y = endpoints
            
            # Check for overlap with existing lines
            overlap = False
            for existing_line in drawn_lines:
                ex_start_x, ex_start_y, ex_end_x, ex_end_y = existing_line["endpoints"]
                min_dist = min(
                    abs(start_x - ex_start_x) + abs(start_y - ex_start_y),
                    abs(start_x - ex_end_x) + abs(start_y - ex_end_y),
                    abs(end_x - ex_start_x) + abs(end_y - ex_start_y),
                    abs(end_x - ex_end_x) + abs(end_y - ex_end_y)
                )
                if min_dist < 50:
                    overlap = True
                    break
            
            if overlap:
                continue
            
            # Draw dimension line
            draw.line([(start_x, start_y), (end_x, end_y)], fill=line_color, width=line_width)
            
            # Draw arrowheads
            if dim_type == "height":
                # Vertical line - arrows at top and bottom
                draw.line([(start_x - arrow_size, start_y + arrow_size), (start_x, start_y), (start_x + arrow_size, start_y + arrow_size)], fill=line_color, width=line_width)
                draw.line([(end_x - arrow_size, end_y - arrow_size), (end_x, end_y), (end_x + arrow_size, end_y - arrow_size)], fill=line_color, width=line_width)
            elif dim_type == "width":
                # Horizontal line - arrows at left and right
                draw.line([(start_x + arrow_size, start_y - arrow_size), (start_x, start_y), (start_x + arrow_size, start_y + arrow_size)], fill=line_color, width=line_width)
                draw.line([(end_x - arrow_size, end_y - arrow_size), (end_x, end_y), (end_x - arrow_size, end_y + arrow_size)], fill=line_color, width=line_width)
            elif dim_type == "depth":
                # Vertical line for depth - arrows at top and bottom
                draw.line([(start_x - arrow_size, start_y + arrow_size), (start_x, start_y), (start_x + arrow_size, start_y + arrow_size)], fill=line_color, width=line_width)
                draw.line([(end_x - arrow_size, end_y - arrow_size), (end_x, end_y), (end_x + arrow_size, end_y - arrow_size)], fill=line_color, width=line_width)
            
            # Calculate text position (centered on line)
            text_x = (start_x + end_x) / 2
            text_y = (start_y + end_y) / 2
            
            # Adjust text position to avoid overlapping with object
            if dim_type == "height":
                text_x = start_x - 40
                if text_x < 10:
                    text_x = start_x + 40
            elif dim_type == "width":
                text_y = start_y - 25
                if text_y < 10:
                    text_y = start_y + 25
            elif dim_type == "depth":
                text_x = start_x + 40
                if text_x > img_width - 100:
                    text_x = start_x - 40
            
            # Draw text background for readability
            try:
                font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 16)
            except:
                try:
                    font = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 16)
                except:
                    font = ImageFont.load_default()
            
            text = f"{dim_value}"
            bbox = draw.textbbox((0, 0), text, font=font)
            text_width = bbox[2] - bbox[0]
            text_height = bbox[3] - bbox[1]
            
            # Draw white background rectangle
            bg_padding = 4
            draw.rectangle(
                [
                    text_x - text_width / 2 - bg_padding,
                    text_y - text_height / 2 - bg_padding,
                    text_x + text_width / 2 + bg_padding,
                    text_y + text_height / 2 + bg_padding
                ],
                fill=(255, 255, 255),
                outline=line_color,
                width=1
            )
            
            # Draw text
            draw.text(
                (text_x - text_width / 2, text_y - text_height / 2),
                text,
                fill=line_color,
                font=font
            )
            
            drawn_lines.append({
                "type": dim_type,
                "endpoints": endpoints,
                "text_pos": (text_x, text_y)
            })
        
        pil_img.save(output_path, quality=95)
        
        return {
            "success": True,
            "message": "Dimensions annotated successfully"
        }
        
    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }

if __name__ == "__main__":
    if len(sys.argv) < 6:
        print(json.dumps({
            "success": False,
            "error": "Usage: python annotate_dimensions.py <input_path> <output_path> <height> <width> <depth>"
        }))
        sys.exit(1)
    
    input_path = sys.argv[1]
    output_path = sys.argv[2]
    height_val = sys.argv[3]
    width_val = sys.argv[4]
    depth_val = sys.argv[5]
    
    result = annotate_dimensions(input_path, output_path, height_val, width_val, depth_val)
    print(json.dumps(result))
    
    if not result.get("success"):
        sys.exit(1)

