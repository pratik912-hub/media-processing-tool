#!/usr/bin/env python3
"""
Dynamic Door Texture Compositor (v2)

Accepts a texture image + a list of polygon shapes with ABSOLUTE canvas coordinates
and composites them onto a canvas of user-defined size, replicating the frontend preview.

Usage:
    python3 door_texture.py <texture_path> <shapes_json> <canvas_w> <canvas_h> <output_path>

shapes_json (v2 — all coordinates are absolute canvas positions):
    [
      {
        "id": "shape_1",
        "points": [{"x": 50, "y": 100}, {"x": 250, "y": 100}, {"x": 250, "y": 400}, {"x": 50, "y": 400}],
        "offsetX": 30,           // absolute canvas X of texture top-left
        "offsetY": 80,           // absolute canvas Y of texture top-left
        "boundingBox": {"x": 50, "y": 100, "width": 200, "height": 300},
        "orientation": "vertical",
        "innerShadow": true
      }
    ]
"""

import sys
import json
import os
from PIL import Image, ImageChops, ImageDraw

# Background colour — matches frontend canvas #1a1209
CANVAS_BG = (26, 18, 9, 255)


def rotate_90cw(img: Image.Image) -> Image.Image:
    """90° clockwise — mirrors ctx.rotate(Math.PI/2) on the frontend."""
    return img.transpose(Image.Transpose.ROTATE_270)


def apply_inner_shadow(
    canvas: Image.Image,
    points: list,
    bb_x: int, bb_y: int, bb_w: int, bb_h: int,
    canvas_w: int, canvas_h: int,
    alpha: int = 55,
) -> None:
    """Top + bottom fade gradient clipped to the polygon boundary."""
    shadow_h = max(1, int(bb_h * 0.12))
    overlay = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    for i in range(shadow_h):
        a = int(alpha * (1.0 - i / shadow_h))
        row = bb_y + i
        if 0 <= row < canvas_h:
            draw.line([(bb_x, row), (min(bb_x + bb_w - 1, canvas_w - 1), row)], fill=(0, 0, 0, a))

    for i in range(shadow_h):
        a = int(alpha * (i / shadow_h))
        row = bb_y + bb_h - shadow_h + i
        if 0 <= row < canvas_h:
            draw.line([(bb_x, row), (min(bb_x + bb_w - 1, canvas_w - 1), row)], fill=(0, 0, 0, a))

    # Clip shadow to the polygon shape, then blend it over the texture.
    # (paste() would replace the panel with the mostly-transparent overlay,
    # turning it black instead of darkening its edges.)
    poly_mask = Image.new("L", (canvas_w, canvas_h), 0)
    ImageDraw.Draw(poly_mask).polygon([(p["x"], p["y"]) for p in points], fill=255)
    overlay.putalpha(ImageChops.multiply(overlay.getchannel("A"), poly_mask))
    canvas.alpha_composite(overlay)


def composite_dynamic(
    texture_path: str,
    shapes: list,
    canvas_w: int,
    canvas_h: int,
    output_path: str,
) -> None:
    tex = Image.open(texture_path).convert("RGBA")
    tex_w, tex_h = tex.size
    # Pre-build rotated variant (width=tex_h, height=tex_w)
    tex_rotated = rotate_90cw(tex)

    canvas = Image.new("RGBA", (canvas_w, canvas_h), CANVAS_BG)

    for shape in shapes:
        pts = shape.get("points", [])
        bb = shape.get("boundingBox", {})
        bb_x = int(round(bb.get("x", 0)))
        bb_y = int(round(bb.get("y", 0)))
        bb_w = int(round(bb.get("width", 0)))
        bb_h = int(round(bb.get("height", 0)))
        orientation = shape.get("orientation", "vertical")
        inner_shadow = shape.get("innerShadow", False)

        if bb_w <= 0 or bb_h <= 0 or len(pts) < 3:
            continue

        # Choose source image based on grain orientation
        if orientation == "horizontal":
            src = tex_rotated
            src_w, src_h = tex_h, tex_w   # rotated dims
        else:
            src = tex
            src_w, src_h = tex_w, tex_h

        # Scale to cover the bounding box (background-size: cover)
        scale = max(bb_w / src_w, bb_h / src_h)
        display_w = max(bb_w, int(src_w * scale) + 1)
        display_h = max(bb_h, int(src_h * scale) + 1)
        scaled = src.resize((display_w, display_h), Image.LANCZOS)

        # FIX v2: offsetX/offsetY are now ABSOLUTE canvas positions of texture top-left.
        # The frontend sends: texAbsX = bb_x + local_offsetX (clamped to cover bb).
        tex_x = int(round(shape.get("offsetX", bb_x)))
        tex_y = int(round(shape.get("offsetY", bb_y)))

        # Ensure texture still covers the bounding box (safety clamp)
        tex_x = max(bb_x - (display_w - bb_w), min(bb_x, tex_x))
        tex_y = max(bb_y - (display_h - bb_h), min(bb_y, tex_y))

        # Build a full-canvas RGBA layer for this shape's texture
        tex_layer = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))

        # Compute crop/paste regions (handle edges that go outside canvas)
        paste_x = max(0, tex_x)
        paste_y = max(0, tex_y)
        crop_x = max(0, -tex_x)
        crop_y = max(0, -tex_y)
        crop_w = min(display_w - crop_x, canvas_w - paste_x)
        crop_h = min(display_h - crop_y, canvas_h - paste_y)

        if crop_w > 0 and crop_h > 0:
            region = scaled.crop((crop_x, crop_y, crop_x + crop_w, crop_y + crop_h))
            tex_layer.paste(region, (paste_x, paste_y))

        # Polygon mask — only the interior of the shape is revealed
        # FIX v2: points are now absolute canvas coordinates
        poly_mask = Image.new("L", (canvas_w, canvas_h), 0)
        ImageDraw.Draw(poly_mask).polygon([(p["x"], p["y"]) for p in pts], fill=255)

        canvas.paste(tex_layer, mask=poly_mask)

        if inner_shadow:
            apply_inner_shadow(canvas, pts, bb_x, bb_y, bb_w, bb_h, canvas_w, canvas_h, alpha=55)

    # FIX: Save as RGBA→RGB without any opacity reduction — texture colors preserved exactly
    canvas.convert("RGB").save(output_path, format="PNG", optimize=False)
    print(f"Saved: {output_path}", file=sys.stderr)


def main() -> None:
    if len(sys.argv) != 6:
        print(
            "Usage: door_texture.py <texture_path> <shapes_json> <canvas_w> <canvas_h> <output_path>",
            file=sys.stderr,
        )
        sys.exit(1)

    texture_path, shapes_json, canvas_w_str, canvas_h_str, output_path = sys.argv[1:]

    if not os.path.isfile(texture_path):
        print(f"Error: texture file not found: {texture_path}", file=sys.stderr)
        sys.exit(1)

    try:
        shapes = json.loads(shapes_json)
        if not isinstance(shapes, list):
            raise ValueError("shapes must be a JSON array")
    except (json.JSONDecodeError, ValueError) as e:
        print(f"Error: invalid shapes JSON: {e}", file=sys.stderr)
        sys.exit(1)

    try:
        canvas_w = int(canvas_w_str)
        canvas_h = int(canvas_h_str)
    except ValueError:
        print("Error: canvas_w and canvas_h must be integers", file=sys.stderr)
        sys.exit(1)

    composite_dynamic(texture_path, shapes, canvas_w, canvas_h, output_path)


if __name__ == "__main__":
    main()
