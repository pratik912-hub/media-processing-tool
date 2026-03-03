#!/usr/bin/env python3
"""
MP4 to GIF Conversion Script
Converts MP4 videos to optimized GIF files with configurable duration, FPS, and resolution.
"""

import sys
import json
import os
import subprocess
from pathlib import Path


def check_ffmpeg():
    """Check if ffmpeg is available."""
    try:
        result = subprocess.run(['ffmpeg', '-version'], 
                              capture_output=True, 
                              timeout=5)
        return result.returncode == 0
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return False


def convert_mp4_to_gif(input_path, output_path, duration=None, fps=10, width=None, height=None, optimize=True):
    """
    Convert MP4 video to GIF.
    
    Args:
        input_path: Path to input MP4 file
        output_path: Path to save output GIF file
        duration: Duration in seconds (None = full video)
        fps: Frames per second for GIF (default: 10)
        width: Output width in pixels (None = keep original)
        height: Output height in pixels (None = keep original)
        optimize: Whether to optimize GIF file size (default: True)
    
    Returns:
        dict: Result with success status, file sizes, and metadata
    """
    try:
        # Check if input file exists
        if not os.path.exists(input_path):
            return {
                "success": False,
                "error": f"Input file not found: {input_path}"
            }
        
        # Check if ffmpeg is available
        if not check_ffmpeg():
            return {
                "success": False,
                "error": "ffmpeg not found. Please install ffmpeg: sudo apt-get install ffmpeg (Linux) or brew install ffmpeg (Mac)"
            }
        
        # Get original file size
        original_size = os.path.getsize(input_path)
        
        # Get video info using ffprobe
        video_width = None
        video_height = None
        video_duration = None
        
        try:
            probe_cmd = [
                'ffprobe', '-v', 'error', '-select_streams', 'v:0',
                '-show_entries', 'stream=width,height,duration,r_frame_rate',
                '-of', 'json', input_path
            ]
            probe_result = subprocess.run(probe_cmd, capture_output=True, text=True, timeout=10)
            
            if probe_result.returncode == 0:
                video_info = json.loads(probe_result.stdout)
                if 'streams' in video_info and len(video_info['streams']) > 0:
                    stream = video_info['streams'][0]
                    video_width = int(stream.get('width', 0)) if stream.get('width') else None
                    video_height = int(stream.get('height', 0)) if stream.get('height') else None
                    video_duration = float(stream.get('duration', 0)) if stream.get('duration') else None
        except Exception as e:
            print(f"Warning: Could not probe video info: {e}", file=sys.stderr)
        
        # Determine duration
        if duration is None:
            duration = video_duration if video_duration else 10  # Default 10 seconds
        elif video_duration:
            duration = min(float(duration), video_duration)
        else:
            duration = float(duration)
        
        # Determine output dimensions - maintain aspect ratio when possible
        output_width = None
        output_height = None
        
        if width is not None and height is not None:
            # Both provided - use as-is but maintain aspect ratio
            output_width = int(width)
            output_height = int(height)
        elif width is not None:
            # Only width provided - calculate height maintaining aspect ratio
            if video_width and video_height:
                aspect_ratio = video_height / video_width
                output_width = int(width)
                output_height = int(int(width) * aspect_ratio)
            else:
                output_width = int(width)
                output_height = -1  # Let ffmpeg maintain aspect ratio
        elif height is not None:
            # Only height provided - calculate width maintaining aspect ratio
            if video_width and video_height:
                aspect_ratio = video_width / video_height
                output_height = int(height)
                output_width = int(int(height) * aspect_ratio)
            else:
                output_height = int(height)
                output_width = -1  # Let ffmpeg maintain aspect ratio
        else:
            # Neither provided - use original video resolution
            output_width = video_width
            output_height = video_height
        
        # Build ffmpeg command
        # Step 1: Create palette for better quality
        palette_path = output_path.replace('.gif', '_palette.png')
        
        # Build scale filter
        if output_width is None and output_height is None:
            # Use original resolution
            scale_filter = f'fps={fps},palettegen=max_colors=256'
            gif_scale_filter = f'fps={fps}[x];[x][1:v]paletteuse'
        elif output_width == -1:
            # Height only, maintain aspect ratio
            scale_filter = f'fps={fps},scale=-1:{output_height}:flags=lanczos,palettegen=max_colors=256'
            gif_scale_filter = f'fps={fps},scale=-1:{output_height}:flags=lanczos[x];[x][1:v]paletteuse'
        elif output_height == -1:
            # Width only, maintain aspect ratio
            scale_filter = f'fps={fps},scale={output_width}:-1:flags=lanczos,palettegen=max_colors=256'
            gif_scale_filter = f'fps={fps},scale={output_width}:-1:flags=lanczos[x];[x][1:v]paletteuse'
        else:
            # Both dimensions provided
            scale_filter = f'fps={fps},scale={output_width}:{output_height}:flags=lanczos,palettegen=max_colors=256'
            gif_scale_filter = f'fps={fps},scale={output_width}:{output_height}:flags=lanczos[x];[x][1:v]paletteuse'
        
        palette_cmd = [
            'ffmpeg', '-i', input_path,
            '-vf', scale_filter,
            '-t', str(duration),
            '-y', palette_path
        ]
        
        # Generate palette
        palette_result = subprocess.run(palette_cmd, capture_output=True, text=True, timeout=60)
        
        if palette_result.returncode != 0:
            error_msg = palette_result.stderr[:500] if palette_result.stderr else 'Unknown error'
            return {
                "success": False,
                "error": f"Palette generation failed: {error_msg}"
            }
        
        # Step 2: Create GIF using palette
        gif_cmd = [
            'ffmpeg', '-i', input_path,
            '-i', palette_path,
            '-filter_complex', gif_scale_filter,
            '-t', str(duration),
            '-y', output_path
        ]
        
        # Create GIF
        gif_result = subprocess.run(gif_cmd, capture_output=True, text=True, timeout=120)
        
        # Clean up palette file
        try:
            if os.path.exists(palette_path):
                os.remove(palette_path)
        except Exception:
            pass
        
        if gif_result.returncode != 0:
            error_msg = gif_result.stderr[:500] if gif_result.stderr else 'Unknown error'
            # Clean up output file if it was partially created
            try:
                if os.path.exists(output_path):
                    os.remove(output_path)
            except Exception:
                pass
            return {
                "success": False,
                "error": f"GIF creation failed: {error_msg}"
            }
        
        # Verify output file was created
        if not os.path.exists(output_path):
            return {
                "success": False,
                "error": "Output GIF file was not created"
            }
        
        output_size = os.path.getsize(output_path)
        
        if output_size == 0:
            try:
                os.remove(output_path)
            except Exception:
                pass
            return {
                "success": False,
                "error": "Output GIF file is empty"
            }
        
        # Optimize GIF if requested
        if optimize and os.path.exists(output_path):
            try:
                # Use gifsicle if available for optimization
                gifsicle_check = subprocess.run(['gifsicle', '--version'], 
                                               capture_output=True, 
                                               timeout=5)
                if gifsicle_check.returncode == 0:
                    optimized_path = output_path.replace('.gif', '_optimized.gif')
                    optimize_cmd = ['gifsicle', '-O3', '--lossy=80', '-o', optimized_path, output_path]
                    optimize_result = subprocess.run(optimize_cmd, capture_output=True, timeout=60)
                    
                    if optimize_result.returncode == 0 and os.path.exists(optimized_path):
                        # Replace original with optimized if smaller
                        optimized_size = os.path.getsize(optimized_path)
                        original_gif_size = os.path.getsize(output_path)
                        
                        if optimized_size < original_gif_size and optimized_size > 0:
                            os.replace(optimized_path, output_path)
                            output_size = optimized_size
                        else:
                            try:
                                os.remove(optimized_path)
                            except Exception:
                                pass
            except (FileNotFoundError, subprocess.TimeoutExpired):
                # gifsicle not available, skip optimization
                pass
        
        # Get GIF dimensions
        try:
            from PIL import Image
            with Image.open(output_path) as img:
                gif_width = img.width
                gif_height = img.height
        except Exception:
            gif_width = output_width if output_width and output_width > 0 else (video_width or 0)
            gif_height = output_height if output_height and output_height > 0 else (video_height or 0)
        
        return {
            "success": True,
            "original_size": original_size,
            "output_size": output_size,
            "size_reduction": round(((original_size - output_size) / original_size * 100), 2) if original_size > 0 else 0,
            "duration": duration,
            "fps": fps,
            "width": gif_width,
            "height": gif_height
        }
    
    except subprocess.TimeoutExpired:
        return {
            "success": False,
            "error": "Conversion timed out. Video may be too long or complex."
        }
    except Exception as e:
        return {
            "success": False,
            "error": f"Conversion failed: {str(e)}"
        }


def main():
    """Main entry point for command-line usage."""
    if len(sys.argv) < 3:
        print(json.dumps({
            "success": False,
            "error": "Usage: mp4_to_gif.py <input_path> <output_path> [duration] [fps] [width] [height] [optimize]"
        }))
        sys.exit(1)
    
    input_path = sys.argv[1]
    output_path = sys.argv[2]
    duration = float(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[3] != 'none' and sys.argv[3] != '' else None
    fps = int(sys.argv[4]) if len(sys.argv) > 4 and sys.argv[4].isdigit() else 10
    width = int(sys.argv[5]) if len(sys.argv) > 5 and sys.argv[5] != 'none' and sys.argv[5] != '' and sys.argv[5].isdigit() else None
    height = int(sys.argv[6]) if len(sys.argv) > 6 and sys.argv[6] != 'none' and sys.argv[6] != '' and sys.argv[6].isdigit() else None
    optimize = sys.argv[7].lower() == 'true' if len(sys.argv) > 7 else True
    
    result = convert_mp4_to_gif(input_path, output_path, duration, fps, width, height, optimize)
    print(json.dumps(result))
    
    if not result.get("success"):
        sys.exit(1)


if __name__ == "__main__":
    main()

