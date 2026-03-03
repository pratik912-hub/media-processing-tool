'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { Stage, Layer, Group, Image as KonvaImage, Rect } from 'react-konva';

// ─── Constants ────────────────────────────────────────────────────────────────

const CANVAS_W = 387;
const CANVAS_H = 740;

// Display scale so the canvas looks larger on screen (logical size stays 387×740)
const DISPLAY_SCALE = 1.6;

// ─── Door piece definitions ───────────────────────────────────────────────────

interface DoorPiece {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  orientation: 'vertical' | 'horizontal';
  innerShadow?: boolean;
  darkerOverlay?: boolean;
  label: string;
  section: 'drawer' | 'divider' | 'door';
}

const DOOR_PIECES: DoorPiece[] = [
  // ── Top Drawer ──────────────────────────────────────────────────────────────
  { id: 'drawer_left',   x: 4,   y: 4,   width: 72,  height: 193, orientation: 'vertical',   label: 'Drawer Left Stile',   section: 'drawer' },
  { id: 'drawer_top',    x: 78,  y: 6,   width: 231, height: 45,  orientation: 'horizontal', label: 'Drawer Top Rail',     section: 'drawer' },
  { id: 'drawer_right',  x: 314, y: 5,   width: 72,  height: 193, orientation: 'vertical',   label: 'Drawer Right Stile',  section: 'drawer' },
  { id: 'drawer_bot',    x: 77,  y: 150, width: 236, height: 48,  orientation: 'horizontal', label: 'Drawer Bottom Rail',  section: 'drawer' },
  { id: 'drawer_panel',  x: 76,  y: 51,  width: 238, height: 100, orientation: 'vertical',   label: 'Drawer Panel',        section: 'drawer', innerShadow: true },
  // ── Divider ─────────────────────────────────────────────────────────────────
  { id: 'divider',       x: 6,   y: 198, width: 380, height: 15,  orientation: 'vertical',   label: 'Divider Strip',       section: 'divider', darkerOverlay: true },
  // ── Main Door ───────────────────────────────────────────────────────────────
  { id: 'door_left',     x: 5,   y: 212, width: 70,  height: 526, orientation: 'vertical',   label: 'Door Left Stile',     section: 'door' },
  { id: 'door_top',      x: 75,  y: 214, width: 241, height: 67,  orientation: 'horizontal', label: 'Door Top Rail',       section: 'door' },
  { id: 'door_panel',    x: 75,  y: 283, width: 241, height: 379, orientation: 'vertical',   label: 'Door Panel',          section: 'door', innerShadow: true },
  { id: 'door_right',    x: 317, y: 215, width: 68,  height: 520, orientation: 'vertical',   label: 'Door Right Stile',    section: 'door' },
  { id: 'door_bot',      x: 74,  y: 662, width: 246, height: 73,  orientation: 'horizontal', label: 'Door Bottom Rail',    section: 'door' },
];

// ─── Types ────────────────────────────────────────────────────────────────────

interface PieceOffset { x: number; y: number; }
type OffsetsState = Record<string, PieceOffset>;

const defaultOffsets = (): OffsetsState =>
  Object.fromEntries(DOOR_PIECES.map(p => [p.id, { x: 0, y: 0 }]));

// ─── Component ────────────────────────────────────────────────────────────────

export default function DoorConfigurator() {
  const [textureFile, setTextureFile] = useState<File | null>(null);
  const [texImgV, setTexImgV] = useState<HTMLImageElement | null>(null);   // vertical (original)
  const [texImgH, setTexImgH] = useState<HTMLImageElement | null>(null);   // horizontal (rotated 90° CW)
  const [texSize, setTexSize] = useState({ w: 0, h: 0 });
  const [offsets, setOffsets] = useState<OffsetsState>(defaultOffsets);
  const [isExporting, setIsExporting] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activePiece, setActivePiece] = useState<string | null>(null);

  const stageRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Load texture and create rotated variant ──────────────────────────────────
  const loadTexture = useCallback((file: File) => {
    setError(null);
    const url = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      if (img.width < CANVAS_W || img.height < CANVAS_H) {
        setError(`Texture too small. Minimum size is ${CANVAS_W}×${CANVAS_H}px. Uploaded: ${img.width}×${img.height}px.`);
        URL.revokeObjectURL(url);
        return;
      }

      setTexSize({ w: img.width, h: img.height });
      setTexImgV(img);
      setOffsets(defaultOffsets());

      // Build 90° CW rotated version for horizontal-grain pieces
      // Canvas dimensions: width = original height, height = original width
      const canvas = document.createElement('canvas');
      canvas.width = img.height;
      canvas.height = img.width;
      const ctx = canvas.getContext('2d')!;
      ctx.translate(img.height, 0);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, 0, 0);

      const rotated = new Image();
      rotated.onload = () => setTexImgH(rotated);
      rotated.src = canvas.toDataURL('image/png');

      setTextureFile(file);
    };

    img.onerror = () => {
      setError('Failed to load image. Please try another file.');
      URL.revokeObjectURL(url);
    };

    img.src = url;
  }, []);

  // ── Texture upload handlers ──────────────────────────────────────────────────
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadTexture(file);
    e.target.value = '';
  };

  const handleDropZoneDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) loadTexture(file);
  };

  // ── Piece drag bounds (in absolute Stage coords) ─────────────────────────────
  const makeDragBoundFunc = useCallback((piece: DoorPiece) => {
    return (pos: { x: number; y: number }) => {
      // effectiveW/H are dimensions of the texture shown in this piece's orientation
      const effectiveW = piece.orientation === 'horizontal' ? texSize.h : texSize.w;
      const effectiveH = piece.orientation === 'horizontal' ? texSize.w : texSize.h;

      // Absolute bounds: the image top-left can move from (piece.x - excess, piece.y - excess) to (piece.x, piece.y)
      const minX = piece.x - Math.max(0, effectiveW - piece.width);
      const minY = piece.y - Math.max(0, effectiveH - piece.height);

      return {
        x: Math.max(minX, Math.min(piece.x, pos.x)),
        y: Math.max(minY, Math.min(piece.y, pos.y)),
      };
    };
  }, [texSize]);

  // ── Save offset after drag ────────────────────────────────────────────────────
  const handleDragEnd = useCallback((pieceId: string, e: any) => {
    // e.target.x()/y() are relative to parent group → that IS our offset
    setOffsets(prev => ({
      ...prev,
      [pieceId]: { x: e.target.x(), y: e.target.y() },
    }));
    setActivePiece(null);
  }, []);

  // ── Reset a single piece offset ───────────────────────────────────────────────
  const resetPiece = (id: string) => {
    setOffsets(prev => ({ ...prev, [id]: { x: 0, y: 0 } }));
  };

  const resetAll = () => setOffsets(defaultOffsets());

  // ── Export to Python backend ──────────────────────────────────────────────────
  const handleExport = async () => {
    if (!textureFile) return;
    setIsExporting(true);
    try {
      const formData = new FormData();
      formData.append('texture', textureFile);
      formData.append('offsets', JSON.stringify(offsets));

      const res = await fetch('/api/door-texture', { method: 'POST', body: formData });
      if (!res.ok) {
        const msg = await res.text();
        throw new Error(msg || 'Export failed');
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'door_texture_output.png';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setIsExporting(false);
    }
  };

  // ── Render a single door piece ────────────────────────────────────────────────
  const renderPiece = (piece: DoorPiece) => {
    const img = piece.orientation === 'horizontal' ? texImgH : texImgV;
    if (!img) return null;

    const effectiveW = piece.orientation === 'horizontal' ? texSize.h : texSize.w;
    const effectiveH = piece.orientation === 'horizontal' ? texSize.w : texSize.h;

    const offset = offsets[piece.id] ?? { x: 0, y: 0 };
    const isActive = activePiece === piece.id;

    return (
      <Group
        key={piece.id}
        x={piece.x}
        y={piece.y}
        clipX={0}
        clipY={0}
        clipWidth={piece.width}
        clipHeight={piece.height}
      >
        {/* Texture image — draggable */}
        <KonvaImage
          image={img}
          x={offset.x}
          y={offset.y}
          width={effectiveW}
          height={effectiveH}
          draggable
          dragBoundFunc={makeDragBoundFunc(piece)}
          onDragStart={() => setActivePiece(piece.id)}
          onDragEnd={(e) => handleDragEnd(piece.id, e)}
        />

        {/* Inner shadow gradient for panel pieces */}
        {piece.innerShadow && (
          <Rect
            x={0}
            y={0}
            width={piece.width}
            height={piece.height}
            fillLinearGradientStartPoint={{ x: 0, y: 0 }}
            fillLinearGradientEndPoint={{ x: 0, y: piece.height }}
            fillLinearGradientColorStops={[
              0,    'rgba(0,0,0,0.22)',
              0.12, 'rgba(0,0,0,0)',
              0.88, 'rgba(0,0,0,0)',
              1,    'rgba(0,0,0,0.22)',
            ]}
            listening={false}
          />
        )}

        {/* Darker overlay for divider strip */}
        {piece.darkerOverlay && (
          <Rect
            x={0}
            y={0}
            width={piece.width}
            height={piece.height}
            fill="rgba(0,0,0,0.32)"
            listening={false}
          />
        )}

        {/* Active piece highlight border */}
        {isActive && (
          <Rect
            x={0}
            y={0}
            width={piece.width}
            height={piece.height}
            stroke="rgba(99,102,241,0.9)"
            strokeWidth={1.5}
            fill="transparent"
            listening={false}
          />
        )}
      </Group>
    );
  };

  // ── Placeholder pieces (before texture is loaded) ─────────────────────────────
  const renderPlaceholder = (piece: DoorPiece) => (
    <Rect
      key={piece.id}
      x={piece.x}
      y={piece.y}
      width={piece.width}
      height={piece.height}
      fill={
        piece.section === 'divider' ? '#5a4a3a' :
        piece.section === 'drawer' ? '#c8b89a' : '#b5a180'
      }
      stroke="#8b7355"
      strokeWidth={0.5}
    />
  );

  const textureReady = !!texImgV && !!texImgH;

  return (
    <div className="w-full">
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_auto] gap-6 items-start">

        {/* ── Left: Controls ─────────────────────────────────────────────────── */}
        <div className="space-y-4">

          {/* Texture Upload */}
          <div className="bg-white dark:bg-zinc-900 rounded-lg p-5 shadow-sm">
            <h2 className="text-lg font-semibold mb-3 text-black dark:text-zinc-50">
              🪵 Upload Texture
            </h2>

            <div
              className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-all ${
                isDragOver
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/20 scale-[1.02]'
                  : 'border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-600'
              }`}
              onDrop={handleDropZoneDrop}
              onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
              onDragEnter={(e) => { e.preventDefault(); setIsDragOver(true); }}
              onDragLeave={() => setIsDragOver(false)}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="space-y-2">
                <svg className="mx-auto h-10 w-10 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 48 48">
                  <path d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02"
                    strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {textureFile ? (
                  <p className="text-sm font-medium text-indigo-600 dark:text-indigo-400">
                    ✓ {textureFile.name} ({texSize.w}×{texSize.h}px)
                  </p>
                ) : (
                  <>
                    <p className="text-zinc-600 dark:text-zinc-400">
                      <span className="font-semibold">Click to upload</span> or drag and drop
                    </p>
                    <p className="text-xs text-zinc-500">PNG, JPG, WEBP — minimum {CANVAS_W}×{CANVAS_H}px</p>
                  </>
                )}
              </div>
            </div>

            {error && (
              <p className="mt-2 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 rounded p-2">
                ⚠️ {error}
              </p>
            )}
          </div>

          {/* Piece Offsets Panel */}
          {textureReady && (
            <div className="bg-white dark:bg-zinc-900 rounded-lg p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-lg font-semibold text-black dark:text-zinc-50">🎛️ Piece Offsets</h2>
                <button
                  onClick={resetAll}
                  className="text-xs px-3 py-1 bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
                >
                  Reset All
                </button>
              </div>

              <p className="text-xs text-zinc-500 dark:text-zinc-500 mb-3">
                Drag each piece on the canvas to position its texture. Offsets are shown below.
              </p>

              <div className="space-y-1 max-h-80 overflow-y-auto pr-1">
                {(['drawer', 'divider', 'door'] as const).map(section => (
                  <div key={section}>
                    <p className="text-xs font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider mt-2 mb-1">
                      {section === 'drawer' ? '🗂 Drawer' : section === 'divider' ? '➖ Divider' : '🚪 Main Door'}
                    </p>
                    {DOOR_PIECES.filter(p => p.section === section).map(piece => {
                      const off = offsets[piece.id] ?? { x: 0, y: 0 };
                      const isActive = activePiece === piece.id;
                      return (
                        <div
                          key={piece.id}
                          className={`flex items-center justify-between py-1.5 px-2 rounded text-xs transition-colors ${
                            isActive
                              ? 'bg-indigo-50 dark:bg-indigo-900/30'
                              : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                          }`}
                        >
                          <div className="flex-1 min-w-0">
                            <span className="text-zinc-700 dark:text-zinc-300 font-medium truncate block">
                              {piece.label}
                            </span>
                            <span className="text-zinc-400 dark:text-zinc-500">
                              {piece.width}×{piece.height}px · {piece.orientation === 'horizontal' ? '↔ H' : '↕ V'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 ml-2 shrink-0">
                            <span className="text-zinc-500 dark:text-zinc-400 font-mono text-[10px]">
                              {Math.round(off.x)},{Math.round(off.y)}
                            </span>
                            <button
                              onClick={() => resetPiece(piece.id)}
                              className="text-[10px] px-1.5 py-0.5 bg-zinc-100 dark:bg-zinc-800 text-zinc-500 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
                            >
                              ↺
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Export */}
          {textureReady && (
            <div className="bg-white dark:bg-zinc-900 rounded-lg p-5 shadow-sm">
              <h2 className="text-lg font-semibold mb-3 text-black dark:text-zinc-50">📤 Export</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-500 mb-3">
                Generates a full-resolution {CANVAS_W}×{CANVAS_H}px PNG matching the canvas preview exactly.
              </p>
              <button
                onClick={handleExport}
                disabled={isExporting}
                className="w-full px-4 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:bg-zinc-400 disabled:cursor-not-allowed font-semibold transition-colors"
              >
                {isExporting ? 'Generating…' : '⬇ Download PNG'}
              </button>
            </div>
          )}

          {/* Info */}
          <div className="bg-white dark:bg-zinc-900 rounded-lg p-5 shadow-sm">
            <h3 className="font-semibold mb-2 text-black dark:text-zinc-50">ℹ️ How it works</h3>
            <ul className="text-xs text-zinc-500 dark:text-zinc-500 space-y-1">
              <li>• Upload one texture image (min {CANVAS_W}×{CANVAS_H}px)</li>
              <li>• All 11 door pieces use the <strong>same</strong> texture independently</li>
              <li>• Drag each piece to position its texture (grain direction locked)</li>
              <li>• Vertical pieces use original grain direction</li>
              <li>• Horizontal pieces rotate texture 90° for cross-grain</li>
              <li>• Texture never shows blank — movement is fully bounded</li>
              <li>• Export sends offsets to Python backend for pixel-perfect PNG</li>
            </ul>
          </div>
        </div>

        {/* ── Right: Canvas ───────────────────────────────────────────────────── */}
        <div className="flex flex-col items-center gap-3">
          <div className="bg-white dark:bg-zinc-900 rounded-lg p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-semibold text-black dark:text-zinc-50">
                🚪 Door Preview
              </h2>
              <span className="text-xs text-zinc-400 dark:text-zinc-500">
                {CANVAS_W}×{CANVAS_H}px
              </span>
            </div>

            {/* Canvas wrapper — CSS scale for display, logical size remains 387×740 */}
            <div
              style={{
                width: CANVAS_W * DISPLAY_SCALE,
                height: CANVAS_H * DISPLAY_SCALE,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  transform: `scale(${DISPLAY_SCALE})`,
                  transformOrigin: 'top left',
                  width: CANVAS_W,
                  height: CANVAS_H,
                }}
              >
                <Stage width={CANVAS_W} height={CANVAS_H} ref={stageRef}>
                  <Layer>
                    {/* Background */}
                    <Rect x={0} y={0} width={CANVAS_W} height={CANVAS_H} fill="#2a1f14" />

                    {textureReady
                      ? DOOR_PIECES.map(renderPiece)
                      : DOOR_PIECES.map(renderPlaceholder)}
                  </Layer>
                </Stage>
              </div>
            </div>

            {!textureReady && (
              <p className="mt-2 text-center text-xs text-zinc-400 dark:text-zinc-500">
                Upload a texture to see the door configurator
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

