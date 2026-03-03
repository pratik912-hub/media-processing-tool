#!/usr/bin/env python3
"""
Door Texture Compositor
Receives a texture image + per-piece drag offsets and composites
all 11 door pieces onto a 387×740 canvas, matching the frontend preview exactly.

Usage:
    python3 door_texture.py <texture_path> <offsets_json> <output_path>

offsets_json format:
    {"drawer_left": {"x": -10, "y": -20}, "drawer_top": {"x": 0, "y": -5}, ...}
"""

import sys
import json
import os
from PIL import Image, ImageDraw

# ─── Canvas ───────────────────────────────────────────────────────────────────

CANVAS_W = 387
CANVAS_H = 740

# Background colour (dark walnut tone to fill gaps between pieces)
BG_COLOR = (42, 31, 20, 255)

# ─── Door piece definitions (must match frontend exactly) ─────────────────────

DOOR_PIECES = [
    # id              x    y    w    h    orientation  inner_shadow  darker_overlay
    ("drawer_left",   4,   4,   72,  193, "vertical",   False,        False),
    ("drawer_top",    78,  6,   231, 45,  "horizontal", False,        False),
    ("drawer_right",  314, 5,   72,  193, "vertical",   False,        False),
    ("drawer_bot",    77,  150, 236, 48,  "horizontal", False,        False),
    ("drawer_panel",  76,  51,  238, 100, "vertical",   True,         False),
    ("divider",       6,   198, 380, 15,  "vertical",   False,        True),
    ("door_left",     5,   212, 70,  526, "vertical",   False,        False),
    ("door_top",      75,  214, 241, 67,  "horizontal", False,        False),
    ("door_panel",    75,  283, 241, 379, "vertical",   True,         False),
    ("door_right",    317, 215, 68,  520, "vertical",   False,        False),
    ("door_bot",      74,  662, 246, 73,  "horizontal", False,        False),
]


def rotate_90cw(img: Image.Image) -> Image.Image:
    """Rotate image 90° clockwise — matches frontend canvas rotate(Math.PI/2)."""
    return img.transpose(Image.Transpose.ROTATE_270)


def apply_inner_shadow(canvas: Image.Image, x: int, y: int, w: int, h: int, alpha: int = 55) -> None:
    """Draw a top+bottom inner-shadow gradient over the piece region on canvas."""
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    shadow_height = max(1, int(h * 0.14))

    # Top shadow — fade from alpha → 0
    for i in range(shadow_height):
        a = int(alpha * (1.0 - i / shadow_height))
        draw.line([(0, i), (w - 1, i)], fill=(0, 0, 0, a))

    # Bottom shadow — fade from 0 → alpha
    for i in range(shadow_height):
        a = int(alpha * (i / shadow_height))
        row = h - shadow_height + i
        draw.line([(0, row), (w - 1, row)], fill=(0, 0, 0, a))

    canvas.paste(overlay, (x, y), overlay)


def apply_darker_overlay(canvas: Image.Image, x: int, y: int, w: int, h: int, alpha: int = 82) -> None:
    """Apply a semi-transparent dark overlay for divider strip."""
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, alpha))
    canvas.paste(overlay, (x, y), overlay)


def composite_door(texture_path: str, offsets: dict, output_path: str) -> None:
    # Load original texture
    tex = Image.open(texture_path).convert("RGBA")
    tex_w, tex_h = tex.size

    # Pre-build 90° CW rotated texture for horizontal pieces
    # Rotated size: width = tex_h, height = tex_w
    tex_rotated = rotate_90cw(tex)

    # Create blank canvas
    canvas = Image.new("RGBA", (CANVAS_W, CANVAS_H), BG_COLOR)

    for (piece_id, px, py, pw, ph, orientation, inner_shadow, darker_overlay) in DOOR_PIECES:
        off = offsets.get(piece_id, {"x": 0, "y": 0})
        ox = int(round(off.get("x", 0)))
        oy = int(round(off.get("y", 0)))

        # Offsets are ≤ 0 (texture shifted left/up relative to piece origin)
        # Crop start = -offset (positive), crop end = -offset + piece_size
        if orientation == "vertical":
            src_img = tex
            effective_w, effective_h = tex_w, tex_h
        else:
            # Horizontal: use pre-rotated image (width=tex_h, height=tex_w)
            src_img = tex_rotated
            effective_w, effective_h = tex_h, tex_w

        # Clamp offsets to valid bounds
        ox = max(-(effective_w - pw), min(0, ox))
        oy = max(-(effective_h - ph), min(0, oy))

        # Crop region: starts at (-ox, -oy) in source image
        crop_x1 = -ox
        crop_y1 = -oy
        crop_x2 = crop_x1 + pw
        crop_y2 = crop_y1 + ph

        # Safety clamp (should never be needed after offset clamping above)
        crop_x1 = max(0, crop_x1)
        crop_y1 = max(0, crop_y1)
        crop_x2 = min(effective_w, crop_x2)
        crop_y2 = min(effective_h, crop_y2)

        piece_crop = src_img.crop((crop_x1, crop_y1, crop_x2, crop_y2))

        # Paste onto canvas at piece position
        canvas.paste(piece_crop, (px, py), piece_crop)

        # Overlay effects (same as frontend)
        if inner_shadow:
            apply_inner_shadow(canvas, px, py, pw, ph, alpha=55)

        if darker_overlay:
            apply_darker_overlay(canvas, px, py, pw, ph, alpha=82)

    # Convert to RGB (drop alpha) and save as PNG
    result = canvas.convert("RGB")
    result.save(output_path, format="PNG", optimize=True)
    print(f"Saved: {output_path}", file=sys.stderr)


def main():
    if len(sys.argv) != 4:
        print("Usage: door_texture.py <texture_path> <offsets_json> <output_path>", file=sys.stderr)
        sys.exit(1)

    texture_path = sys.argv[1]
    offsets_json = sys.argv[2]
    output_path = sys.argv[3]

    if not os.path.isfile(texture_path):
        print(f"Error: texture file not found: {texture_path}", file=sys.stderr)
        sys.exit(1)

    try:
        offsets = json.loads(offsets_json)
    except json.JSONDecodeError as e:
        print(f"Error: invalid offsets JSON: {e}", file=sys.stderr)
        sys.exit(1)

    composite_door(texture_path, offsets, output_path)


if __name__ == "__main__":
    main()

