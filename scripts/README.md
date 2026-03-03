# Object Detection Script

This Python script provides advanced object detection using OpenCV contour detection and edge detection techniques.

## Setup

1. Install Python 3.8 or higher
2. Install required dependencies:
```bash
pip install -r requirements.txt
```

Or install manually:
```bash
pip install opencv-python numpy Pillow
```

## Usage

The script can be called from Node.js:
```bash
python3 scripts/detect_object.py <image_path>
```

The script returns JSON with bounding box coordinates:
```json
{
  "left": 100,
  "top": 50,
  "width": 800,
  "height": 600
}
```

## Detection Method

The script uses:
- Gaussian blur for noise reduction
- Adaptive thresholding for white background detection
- Canny edge detection
- Morphological operations to clean up detection
- Contour detection to find the largest object
- Bounding box calculation for precise object boundaries

## Fallback

If Python is not available or detection fails, the system falls back to Node.js-based detection using Sharp library.

