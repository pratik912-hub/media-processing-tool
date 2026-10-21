'use client';

import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { Stage, Layer, Group, Image as KonvaImage, Line, Rect, Circle, Text } from 'react-konva';

/* ─── Types ─────────────────────────────────────────────────────────────────── */

interface Point { x: number; y: number }

interface Shape {
  id: string
  points: Point[]           // LOCAL coords — origin = bounding-box top-left
  x: number                 // canvas centre-x (Konva Group.x, pivot = shape centre)
  y: number                 // canvas centre-y
  rotation: number          // degrees
  bbW: number               // bounding-box width
  bbH: number               // bounding-box height
  offsetX: number           // texture drag offset in local space (0 = left-edge)
  offsetY: number           // texture drag offset in local space (0 = top-edge)
  orientation: 'vertical' | 'horizontal'
  innerShadow: boolean
  label: string
  // Box shadow
  shadowEnabled: boolean
  shadowColor: string
  shadowBlur: number
  shadowOffX: number
  shadowOffY: number
  shadowOpacity: number
}

interface BorderLine {
  id: string
  points: Point[]           // absolute canvas coordinates
  closed: boolean
  color: string
  thickness: number
}

interface DoorStyle {
  id: string
  name: string
  canvasW: number
  canvasH: number
  shapes: Shape[]
  borders: BorderLine[]
}

/* Per-style texture snapshot (in-memory only, not persisted to localStorage) */
interface TextureSnapshot {
  file: File | null
  imgV: HTMLImageElement | null
  imgH: HTMLImageElement | null
  natW: number
  natH: number
}

/* ─── Shadow defaults ────────────────────────────────────────────────────────── */

const SHADOW_DEF = {
  shadowEnabled: false,
  shadowColor: '#000000',
  shadowBlur: 12,
  shadowOffX: 4,
  shadowOffY: 4,
  shadowOpacity: 0.45,
}

/* ─── Helpers ────────────────────────────────────────────────────────────────── */

function bbox(pts: Point[]) {
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y)
  const x = Math.min(...xs), y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

function snapTo45(from: Point, to: Point): Point {
  const dx = to.x - from.x, dy = to.y - from.y
  const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
  const d = Math.hypot(dx, dy)
  return { x: from.x + Math.round(Math.cos(a) * d), y: from.y + Math.round(Math.sin(a) * d) }
}

function cover(tw: number, th: number, bw: number, bh: number) {
  const s = Math.max(bw / tw, bh / th)
  return { w: Math.ceil(tw * s), h: Math.ceil(th * s) }
}

/** Convert local shape point to absolute canvas coordinate, accounting for rotation. */
function localToCanvas(p: Point, shape: Shape): Point {
  const ox = shape.bbW / 2, oy = shape.bbH / 2
  const lx = p.x - ox, ly = p.y - oy
  const rad = (shape.rotation * Math.PI) / 180
  const cos = Math.cos(rad), sin = Math.sin(rad)
  return {
    x: Math.round(shape.x + lx * cos - ly * sin),
    y: Math.round(shape.y + lx * sin + ly * cos),
  }
}

function flat(pts: Point[]) { return pts.flatMap(p => [p.x, p.y]) }

function normalizeShape(s: Partial<Shape> & { id: string }): Shape {
  return { ...SHADOW_DEF, orientation: 'vertical', innerShadow: false, offsetX: 0, offsetY: 0, rotation: 0, ...s } as Shape
}

/* ─── Persistence ────────────────────────────────────────────────────────────── */

const LS_KEY = 'mps_door_styles_v2'
const loadLS = (): DoorStyle[] => {
  try {
    const raw = localStorage.getItem(LS_KEY) || '[]'
    const arr = JSON.parse(raw)
    return arr.map((s: any) => ({ borders: [], ...s, shapes: (s.shapes || []).map(normalizeShape) }))
  } catch { return [] }
}
const saveLS = (s: DoorStyle[]) => localStorage.setItem(LS_KEY, JSON.stringify(s))

/* ─── Component ─────────────────────────────────────────────────────────────── */

export default function DoorConfigurator() {

  /* Canvas */
  const [canvasSize, setCanvasSize] = useState({ w: 387, h: 740 })
  const [canvasInput, setCanvasInput] = useState({ w: '387', h: '740' })

  /* Texture */
  const [textureFile, setTextureFile] = useState<File | null>(null)
  const [texImgV, setTexImgV] = useState<HTMLImageElement | null>(null)
  const [texImgH, setTexImgH] = useState<HTMLImageElement | null>(null)
  const [texNatW, setTexNatW] = useState(0)
  const [texNatH, setTexNatH] = useState(0)
  const [isDragOver, setIsDragOver] = useState(false)

  /* Shapes */
  const [shapes, setShapes] = useState<Shape[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  /* FIX: separate texture-reposition mode to avoid drag conflict with shape move */
  const [texRepoMode, setTexRepoMode] = useState(false)

  /* Border lines */
  const [borderLines, setBorderLines] = useState<BorderLine[]>([])
  const [borderInProg, setBorderInProg] = useState<Point[]>([])
  const [borderColor, setBorderColor] = useState('#ffffff')
  const [borderThick, setBorderThick] = useState(2)
  const [borderClosed, setBorderClosed] = useState(false)
  const [selectedBorderId, setSelectedBorderId] = useState<string | null>(null)

  /* Draw mode */
  const [drawMode, setDrawMode] = useState<'select' | 'polygon' | 'rectangle' | 'border'>('select')
  const [inProgress, setInProgress] = useState<Point[]>([])
  const [mousePos, setMousePos] = useState<Point>({ x: 0, y: 0 })
  const [shiftHeld, setShiftHeld] = useState(false)

  /* Rectangle inputs */
  const [rectW, setRectW] = useState('200')
  const [rectH, setRectH] = useState('300')

  /* Door styles */
  const [doorStyles, setDoorStyles] = useState<DoorStyle[]>([])
  const [styleName, setStyleName] = useState('Door Style 1')
  const [activeStyleId, setActiveStyleId] = useState<string | null>(null)
  const [showStyles, setShowStyles] = useState(false)

  /* Export */
  const [isExporting, setIsExporting] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const importRef = useRef<HTMLInputElement>(null)
  const stageRef = useRef<any>(null)
  /* Ref map: shapeId → Konva Group node. Used to call cache() for polygon-shaped box shadows */
  const groupRefs = useRef<Map<string, any>>(new Map())
  /* Per-style texture cache: styleId → TextureSnapshot. Enables independent textures per style */
  const textureCacheRef = useRef<Map<string, TextureSnapshot>>(new Map())

  const MAX_W = 600, MAX_H = 700
  const dScale = Math.min(MAX_W / canvasSize.w, MAX_H / canvasSize.h, 1.8)
  const stageW = canvasSize.w * dScale
  const stageH = canvasSize.h * dScale

  /* ── Init ──────────────────────────────────────────────────────────────────── */
  useEffect(() => { setDoorStyles(loadLS()) }, [])

  /* Reset texRepoMode when selection changes */
  useEffect(() => { setTexRepoMode(false) }, [selectedId])

  /*
   * Shadow cache effect — fixes polygon-shaped box shadows.
   *
   * Without cache(): Konva applies the shadow to the Group's rectangular bounding box,
   * ignoring the inner clipFunc polygon.
   *
   * With cache(): Konva renders the Group (including clip) into an offscreen bitmap.
   * The shadow is then cast from that bitmap's alpha channel, which follows the exact
   * polygon shape. clearCache() is called when shadow is disabled to restore normal rendering.
   */
  const shadowCacheKey = useMemo(
    () => shapes.map(s =>
      `${s.id}:${s.shadowEnabled ? 1 : 0}:${s.shadowBlur}:${s.shadowColor}:${s.shadowOffX}:${s.shadowOffY}:${s.shadowOpacity}:${Math.round(s.bbW)}:${Math.round(s.bbH)}:${s.orientation}:${Math.round(s.offsetX)}:${Math.round(s.offsetY)}:${s.innerShadow ? 1 : 0}`
    ).join('|'),
    [shapes]
  )

  useEffect(() => {
    const apply = () => {
      shapes.forEach(shape => {
        const node = groupRefs.current.get(shape.id)
        if (!node) return
        if (shape.shadowEnabled) {
          /* Pad cache bounds to include shadow spread outside the shape boundaries */
          const pad = Math.max(shape.shadowBlur * 2, 20) + Math.abs(shape.shadowOffX) + Math.abs(shape.shadowOffY) + 10
          try {
            node.cache({ x: -pad, y: -pad, width: shape.bbW + pad * 2, height: shape.bbH + pad * 2 })
            node.getLayer()?.batchDraw()
          } catch { /* node not yet attached */ }
        } else {
          try { node.clearCache(); node.getLayer()?.batchDraw() } catch { /* noop */ }
        }
      })
    }
    const t = setTimeout(apply, 60)
    return () => clearTimeout(t)
  }, [shadowCacheKey, texImgV, texImgH])

  /* ── Keyboard ──────────────────────────────────────────────────────────────── */
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement)?.tagName
      if (e.key === 'Shift') setShiftHeld(true)
      if (e.key === 'Escape') {
        setInProgress([])
        setBorderInProg([])
        setDrawMode('select')
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        if (selectedId) {
          setShapes(prev => prev.filter(s => s.id !== selectedId))
          setSelectedId(null)
        }
        if (selectedBorderId) {
          setBorderLines(prev => prev.filter(b => b.id !== selectedBorderId))
          setSelectedBorderId(null)
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'd' && tag !== 'INPUT') {
        e.preventDefault()
        if (selectedId) duplicateShape(selectedId)
      }
    }
    const onUp = (e: KeyboardEvent) => { if (e.key === 'Shift') setShiftHeld(false) }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    return () => { window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp) }
  }, [selectedId, selectedBorderId])

  /* ── Texture loading ───────────────────────────────────────────────────────── */
  const loadTexture = useCallback((file: File) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      setTexNatW(img.width); setTexNatH(img.height)
      setTexImgV(img)
      const oc = document.createElement('canvas')
      oc.width = img.height; oc.height = img.width
      const ctx = oc.getContext('2d')!
      ctx.translate(img.height, 0); ctx.rotate(Math.PI / 2)
      ctx.drawImage(img, 0, 0)
      const rot = new Image()
      rot.onload = () => setTexImgH(rot)
      rot.src = oc.toDataURL('image/png')
      setTextureFile(file)
    }
    img.src = url
  }, [])

  /* ── Stage pointer ─────────────────────────────────────────────────────────── */
  const getPointer = (): Point => {
    const pos = stageRef.current?.getPointerPosition()
    return pos ? { x: Math.round(pos.x), y: Math.round(pos.y) } : { x: 0, y: 0 }
  }
  const withSnap = (raw: Point, prog: Point[]): Point =>
    shiftHeld && prog.length > 0 ? snapTo45(prog[prog.length - 1], raw) : raw

  /* ── Canvas events ─────────────────────────────────────────────────────────── */
  const onMouseMove = () => {
    if (drawMode === 'polygon' || drawMode === 'border') {
      setMousePos(getPointer())
    }
  }

  const onStageClick = (e: any) => {
    if (drawMode === 'select') {
      if (e.target === e.target.getStage()) {
        setSelectedId(null)
        setSelectedBorderId(null)
      }
      return
    }
    if (drawMode === 'polygon') {
      const pt = withSnap(getPointer(), inProgress)
      if (inProgress.length >= 3 && Math.hypot(pt.x - inProgress[0].x, pt.y - inProgress[0].y) < 16) {
        finalizePolygon(); return
      }
      setInProgress(prev => [...prev, pt])
      return
    }
    if (drawMode === 'border') {
      const pt = withSnap(getPointer(), borderInProg)
      // Close border if near first point (and closed mode or >=3 pts)
      if (borderClosed && borderInProg.length >= 3 &&
        Math.hypot(pt.x - borderInProg[0].x, pt.y - borderInProg[0].y) < 16) {
        finalizeBorder(true); return
      }
      setBorderInProg(prev => [...prev, pt])
    }
  }

  const onDblClick = () => {
    if (drawMode === 'polygon' && inProgress.length >= 3) finalizePolygon()
    if (drawMode === 'border' && borderInProg.length >= 2) finalizeBorder(borderClosed)
  }

  /* ── Shape creation ────────────────────────────────────────────────────────── */
  const finalizePolygon = () => {
    if (inProgress.length < 3) return
    buildShape(inProgress)
    setInProgress([])
    setDrawMode('select')
  }

  /** Compute centered texture offset so texture starts centered (background-position: center). */
  const centeredOffset = (bbW: number, bbH: number) => {
    if (texNatW <= 0 || texNatH <= 0) return { offsetX: 0, offsetY: 0 }
    const { w: dW, h: dH } = cover(texNatW, texNatH, bbW, bbH)
    return {
      offsetX: Math.floor((bbW - dW) / 2),
      offsetY: Math.floor((bbH - dH) / 2),
    }
  }

  const buildShape = (absPts: Point[]) => {
    const bb = bbox(absPts)
    const localPts = absPts.map(p => ({ x: p.x - bb.x, y: p.y - bb.y }))
    const id = `shape_${Date.now()}`
    const s: Shape = {
      ...SHADOW_DEF,
      id,
      points: localPts,
      x: bb.x + bb.w / 2,
      y: bb.y + bb.h / 2,
      rotation: 0,
      bbW: bb.w,
      bbH: bb.h,
      ...centeredOffset(bb.w, bb.h),   // FIX: auto-center texture
      orientation: 'vertical',
      innerShadow: false,
      label: `Shape ${shapes.length + 1}`,
    }
    setShapes(prev => [...prev, s])
    setSelectedId(id)
  }

  const createRectangle = () => {
    const w = Math.max(10, parseInt(rectW) || 200)
    const h = Math.max(10, parseInt(rectH) || 300)
    const cx = canvasSize.w / 2, cy = canvasSize.h / 2
    const id = `shape_${Date.now()}`
    const s: Shape = {
      ...SHADOW_DEF,
      id,
      points: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }],
      x: cx, y: cy,
      rotation: 0,
      bbW: w, bbH: h,
      ...centeredOffset(w, h),    // FIX: auto-center texture
      orientation: 'vertical',
      innerShadow: false,
      label: `Rect ${shapes.length + 1}`,
    }
    setShapes(prev => [...prev, s])
    setSelectedId(id)
    setDrawMode('select')
  }

  /* ── Border creation ───────────────────────────────────────────────────────── */
  const finalizeBorder = (closed: boolean) => {
    if (borderInProg.length < 2) return
    const bl: BorderLine = {
      id: `border_${Date.now()}`,
      points: [...borderInProg],
      closed,
      color: borderColor,
      thickness: borderThick,
    }
    setBorderLines(prev => [...prev, bl])
    setBorderInProg([])
    setDrawMode('select')
    setSelectedBorderId(bl.id)
  }

  /* ── Shape management ──────────────────────────────────────────────────────── */
  const upd = (id: string, u: Partial<Shape>) =>
    setShapes(prev => prev.map(s => s.id === id ? { ...s, ...u } : s))

  const deleteShape = (id: string) => {
    setShapes(prev => prev.filter(s => s.id !== id))
    if (selectedId === id) setSelectedId(null)
  }

  const duplicateShape = (id: string) => {
    const src = shapes.find(s => s.id === id)
    if (!src) return
    const dup: Shape = { ...src, id: `shape_${Date.now()}`, x: src.x + 25, y: src.y + 25, label: `${src.label} (copy)` }
    setShapes(prev => [...prev, dup])
    setSelectedId(dup.id)
  }

  /** Resize a shape by scaling its polygon points proportionally, then re-centering the texture. */
  const resizeShape = (id: string, newW: number, newH: number) => {
    const s = shapes.find(sh => sh.id === id)
    if (!s) return
    const w = Math.max(10, Math.round(newW))
    const h = Math.max(10, Math.round(newH))
    const scaleX = w / (s.bbW || 1)
    const scaleY = h / (s.bbH || 1)
    const pts = s.points.map(p => ({ x: p.x * scaleX, y: p.y * scaleY }))
    const off = centeredOffset(w, h)
    upd(id, { bbW: w, bbH: h, points: pts, ...off })
  }

  /** Move a shape by its top-left canvas position (converts to centre-based x/y internally). */
  const moveShape = (id: string, tlX: number, tlY: number) => {
    const s = shapes.find(sh => sh.id === id)
    if (!s) return
    upd(id, { x: tlX + s.bbW / 2, y: tlY + s.bbH / 2 })
  }

  /* ── Border management ─────────────────────────────────────────────────────── */
  const updBorder = (id: string, u: Partial<BorderLine>) =>
    setBorderLines(prev => prev.map(b => b.id === id ? { ...b, ...u } : b))

  const deleteBorder = (id: string) => {
    setBorderLines(prev => prev.filter(b => b.id !== id))
    if (selectedBorderId === id) setSelectedBorderId(null)
  }

  /* ── Door style management ─────────────────────────────────────────────────── */
  const saveStyle = () => {
    const id = activeStyleId || `style_${Date.now()}`
    const style: DoorStyle = {
      id,
      name: styleName.trim() || `Style ${doorStyles.length + 1}`,
      canvasW: canvasSize.w,
      canvasH: canvasSize.h,
      shapes: JSON.parse(JSON.stringify(shapes)),
      borders: JSON.parse(JSON.stringify(borderLines)),
    }
    setDoorStyles(prev => {
      const idx = prev.findIndex(s => s.id === id)
      const next = idx >= 0 ? prev.map((s, i) => i === idx ? style : s) : [...prev, style]
      saveLS(next)
      return next
    })
    /* FIX: Capture current texture for this style so it can be restored when style is loaded */
    textureCacheRef.current.set(id, { file: textureFile, imgV: texImgV, imgH: texImgH, natW: texNatW, natH: texNatH })
    setActiveStyleId(id)
  }

  const newStyle = () => {
    setShapes([])
    setBorderLines([])
    setSelectedId(null)
    setSelectedBorderId(null)
    setActiveStyleId(null)
    setStyleName(`Door Style ${doorStyles.length + 1}`)
    setInProgress([])
    setBorderInProg([])
    setDrawMode('select')
    /* Clear texture state so the new style starts fresh */
    setTextureFile(null)
    setTexImgV(null)
    setTexImgH(null)
    setTexNatW(0)
    setTexNatH(0)
  }

  const loadStyle = (style: DoorStyle) => {
    setCanvasSize({ w: style.canvasW, h: style.canvasH })
    setCanvasInput({ w: String(style.canvasW), h: String(style.canvasH) })
    setShapes((style.shapes || []).map(normalizeShape))
    setBorderLines(style.borders || [])
    setSelectedId(null)
    setSelectedBorderId(null)
    setActiveStyleId(style.id)
    setStyleName(style.name)
    setInProgress([])
    setBorderInProg([])
    setDrawMode('select')
    /* FIX: Restore this style's own texture if it was previously saved */
    const snap = textureCacheRef.current.get(style.id)
    if (snap) {
      setTextureFile(snap.file)
      setTexImgV(snap.imgV)
      setTexImgH(snap.imgH)
      setTexNatW(snap.natW)
      setTexNatH(snap.natH)
    }
    /* If no cached texture, keep whatever texture is currently uploaded.
       This lets users apply a single texture to multiple styles without re-uploading. */
  }

  const duplicateStyle = (style: DoorStyle) => {
    const newId = `style_${Date.now()}`
    const dup: DoorStyle = { ...JSON.parse(JSON.stringify(style)), id: newId, name: `${style.name} (copy)` }
    setDoorStyles(prev => { const next = [...prev, dup]; saveLS(next); return next })
    /* FIX: Copy texture snapshot so the duplicate starts with the same texture independently */
    const srcSnap = textureCacheRef.current.get(style.id)
    if (srcSnap) textureCacheRef.current.set(newId, { ...srcSnap })
  }

  const deleteStyle = (id: string) => {
    setDoorStyles(prev => { const next = prev.filter(s => s.id !== id); saveLS(next); return next })
    if (activeStyleId === id) { setActiveStyleId(null); setStyleName('Door Style 1') }
  }

  const exportJSON = () => {
    const blob = new Blob([JSON.stringify(doorStyles, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = 'door_styles.json'; a.click()
  }

  const importJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    const reader = new FileReader()
    reader.onload = ev => {
      try {
        const imported: DoorStyle[] = JSON.parse(ev.target?.result as string)
        setDoorStyles(prev => {
          const ids = new Set(prev.map(s => s.id))
          const next = [...prev, ...imported.filter(s => !ids.has(s.id))]
          saveLS(next); return next
        })
      } catch { alert('Invalid JSON file') }
    }
    reader.readAsText(file); e.target.value = ''
  }

  /* ── Apply canvas size ─────────────────────────────────────────────────────── */
  const applyCanvas = () => {
    const w = Math.max(50, Math.min(4000, parseInt(canvasInput.w) || 387))
    const h = Math.max(50, Math.min(4000, parseInt(canvasInput.h) || 740))
    setCanvasSize({ w, h }); setCanvasInput({ w: String(w), h: String(h) })
  }

  /* ── Export PNG — FIX: Use Konva toDataURL for pixel-perfect match ──────────── */
  const handleExport = () => {
    if (!stageRef.current || shapes.length === 0) return
    const prevSel = selectedId
    // Deselect to hide dashed selection indicator in export
    setSelectedId(null)
    setTexRepoMode(false)
    setIsExporting(true)
    // Allow React to re-render (hide selection) before capturing
    setTimeout(() => {
      try {
        const dataUrl = stageRef.current!.toDataURL({ pixelRatio: 1, mimeType: 'image/png' })
        const a = document.createElement('a')
        a.href = dataUrl; a.download = 'door_texture.png'; a.click()
      } catch (err) {
        alert('Export failed: ' + (err instanceof Error ? err.message : String(err)))
      } finally {
        setIsExporting(false)
        setSelectedId(prevSel)
      }
    }, 80)
  }

  /* ── Export PNG via backend (accurate coordinate mapping) ─────────────────── */
  const handleServerExport = async () => {
    if (!textureFile || shapes.length === 0) return
    setIsExporting(true)
    try {
      // FIX: Convert to absolute canvas coordinates accounting for x, y, rotation
      const exportShapes = shapes.map(s => {
        const absPoints = s.points.map(p => localToCanvas(p, s))
        const absBB = bbox(absPoints)
        // Texture absolute position = bounding-box top-left + local offset
        const texAbsX = absBB.x + s.offsetX
        const texAbsY = absBB.y + s.offsetY
        return {
          id: s.id,
          points: absPoints,
          offsetX: texAbsX,
          offsetY: texAbsY,
          boundingBox: { x: absBB.x, y: absBB.y, width: absBB.w, height: absBB.h },
          orientation: s.orientation,
          innerShadow: s.innerShadow,
        }
      })
      const fd = new FormData()
      fd.append('texture', textureFile)
      fd.append('canvasWidth', String(canvasSize.w))
      fd.append('canvasHeight', String(canvasSize.h))
      fd.append('shapes', JSON.stringify(exportShapes))
      const res = await fetch('/api/door-texture', { method: 'POST', body: fd })
      if (!res.ok) throw new Error(await res.text() || 'Export failed')
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a'); a.href = url; a.download = 'door_texture_server.png'; a.click()
      URL.revokeObjectURL(url)
    } catch (err) { alert(err instanceof Error ? err.message : 'Export failed') }
    finally { setIsExporting(false) }
  }

  /* ── Render: Background ────────────────────────────────────────────────────── */
  const renderBg = () => {
    if (!texImgV || texNatW === 0) {
      /* No texture: show neutral dark background */
      return <Rect x={0} y={0} width={canvasSize.w} height={canvasSize.h} fill="#2d2010" listening={false} />
    }
    /* FIX: Texture covers entire canvas at FULL opacity — no dark overlay, original colors preserved */
    const { w: bW, h: bH } = cover(texNatW, texNatH, canvasSize.w, canvasSize.h)
    return (
      <KonvaImage
        image={texImgV}
        x={(canvasSize.w - bW) / 2}
        y={(canvasSize.h - bH) / 2}
        width={bW}
        height={bH}
        opacity={1}
        listening={false}
      />
    )
  }

  /* ── Render: Single shape ──────────────────────────────────────────────────── */
  const renderShape = (shape: Shape) => {
    const isTexDrag = texRepoMode && selectedId === shape.id
    const img = shape.orientation === 'horizontal' ? texImgH : texImgV
    const tw = shape.orientation === 'horizontal' ? texNatH : texNatW
    const th = shape.orientation === 'horizontal' ? texNatW : texNatH
    const { w: dW, h: dH } = (img && tw > 0 && th > 0)
      ? cover(tw, th, shape.bbW, shape.bbH)
      : { w: shape.bbW, h: shape.bbH }
    const isSel = selectedId === shape.id

    return (
      <Group
        key={shape.id}
        /* FIX: Attach ref so the shadow cache effect can call node.cache() on this group.
           cache() renders the group (including clipFunc polygon) into an offscreen bitmap,
           which Konva then uses for shadow rendering — giving polygon-shaped shadows. */
        ref={(node: any) => {
          if (node) {
            groupRefs.current.set(shape.id, node)
          } else {
            groupRefs.current.delete(shape.id)
          }
        }}
        x={shape.x}
        y={shape.y}
        offsetX={shape.bbW / 2}
        offsetY={shape.bbH / 2}
        rotation={shape.rotation}
        draggable={drawMode === 'select' && !isTexDrag}
        onDragEnd={(e: any) => upd(shape.id, { x: e.target.x(), y: e.target.y() })}
        onClick={(e: any) => {
          if (drawMode === 'select') { e.cancelBubble = true; setSelectedId(shape.id); setSelectedBorderId(null) }
        }}
        onTap={(e: any) => {
          if (drawMode === 'select') { e.cancelBubble = true; setSelectedId(shape.id); setSelectedBorderId(null) }
        }}
        /* Shadow props — effective only after cache() is applied via the useEffect */
        shadowEnabled={shape.shadowEnabled}
        shadowColor={shape.shadowColor}
        shadowBlur={shape.shadowBlur}
        shadowOffsetX={shape.shadowOffX}
        shadowOffsetY={shape.shadowOffY}
        shadowOpacity={shape.shadowOpacity}
      >
        {/* Clipped texture panel */}
        <Group
          clipFunc={(ctx: any) => {
            ctx.beginPath()
            shape.points.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y))
            ctx.closePath()
          }}
        >
          {img ? (
            <KonvaImage
              image={img}
              x={shape.offsetX}
              y={shape.offsetY}
              width={dW}
              height={dH}
              /* FIX: Only draggable when user explicitly activates texture reposition mode */
              draggable={isTexDrag}
              onDragMove={(e: any) => {
                e.cancelBubble = true
                e.target.position({
                  x: Math.max(-(dW - shape.bbW), Math.min(0, e.target.x())),
                  y: Math.max(-(dH - shape.bbH), Math.min(0, e.target.y())),
                })
              }}
              onDragEnd={(e: any) => {
                e.cancelBubble = true
                upd(shape.id, { offsetX: e.target.x(), offsetY: e.target.y() })
              }}
            />
          ) : (
            <Rect x={0} y={0} width={shape.bbW} height={shape.bbH} fill="#c8b89a" />
          )}

          {/* Inner shadow overlay */}
          {shape.innerShadow && (
            <Rect
              x={0} y={0} width={shape.bbW} height={shape.bbH}
              fillLinearGradientStartPoint={{ x: 0, y: 0 }}
              fillLinearGradientEndPoint={{ x: 0, y: shape.bbH }}
              fillLinearGradientColorStops={[0, 'rgba(0,0,0,0.28)', 0.15, 'rgba(0,0,0,0)', 0.85, 'rgba(0,0,0,0)', 1, 'rgba(0,0,0,0.28)']}
              listening={false}
            />
          )}
        </Group>

        {/*
          FIX: Transparent hit-area rect covering the FULL bounding box.
          - When texRepoMode is OFF: listening=true → captures events → shape drag works reliably
          - When texRepoMode is ON: listening=false → events fall through to KonvaImage for texture drag
          This ensures dragging the shape always works, regardless of where user clicks.
        */}
        <Rect
          x={0} y={0}
          width={shape.bbW} height={shape.bbH}
          fill="transparent"
          listening={!isTexDrag}
          onClick={(e: any) => {
            if (drawMode === 'select') { e.cancelBubble = true; setSelectedId(shape.id); setSelectedBorderId(null) }
          }}
        />

        {/* Selection indicator (dashed outline) — hidden during export */}
        {isSel && !isExporting && (
          <Rect
            x={-1} y={-1}
            width={shape.bbW + 2} height={shape.bbH + 2}
            stroke={texRepoMode ? '#f59e0b' : '#6366f1'}
            strokeWidth={1.5}
            dash={[5, 3]}
            fill="transparent"
            listening={false}
          />
        )}
      </Group>
    )
  }

  /* ── Render: Border lines ──────────────────────────────────────────────────── */
  const renderBorderLine = (bl: BorderLine) => {
    const isSelBorder = selectedBorderId === bl.id
    return (
      <Line
        key={bl.id}
        points={flat(bl.points)}
        stroke={isSelBorder && !isExporting ? '#6366f1' : bl.color}
        strokeWidth={bl.thickness}
        closed={bl.closed}
        fill={bl.closed ? `${bl.color}22` : undefined}
        lineCap="round"
        lineJoin="round"
        draggable={drawMode === 'select'}
        onDragEnd={(e: any) => {
          const dx = e.target.x(), dy = e.target.y()
          updBorder(bl.id, { points: bl.points.map(p => ({ x: p.x + dx, y: p.y + dy })) })
          e.target.position({ x: 0, y: 0 })
        }}
        onClick={(e: any) => {
          if (drawMode === 'select') {
            e.cancelBubble = true
            setSelectedBorderId(bl.id)
            setSelectedId(null)
          }
        }}
      />
    )
  }

  /* ── Render: Drawing overlays ──────────────────────────────────────────────── */
  const renderPolygonOverlay = () => {
    if (drawMode !== 'polygon' || inProgress.length === 0) return null
    const allPts = [...inProgress, mousePos]
    const last = inProgress[inProgress.length - 1]
    const nearFirst = inProgress.length >= 3 &&
      Math.hypot(mousePos.x - inProgress[0].x, mousePos.y - inProgress[0].y) < 16

    return (
      <>
        <Line points={flat(allPts)} stroke="#f59e0b" strokeWidth={1.5} dash={[5, 3]} listening={false} />
        {inProgress.map((p, i) => (
          <Circle key={i} x={p.x} y={p.y} radius={i === 0 ? 7 : 4}
            fill={i === 0 ? (nearFirst ? '#22c55e' : '#f59e0b') : '#fff'}
            stroke={i === 0 ? (nearFirst ? '#22c55e' : '#f59e0b') : '#f59e0b'}
            strokeWidth={2} listening={false} />
        ))}
        <Circle x={mousePos.x} y={mousePos.y} radius={3} fill="#f59e0b" listening={false} />
        {(Math.abs(mousePos.x - last.x) > 6 || Math.abs(mousePos.y - last.y) > 6) && (
          <Text
            x={(last.x + mousePos.x) / 2 + 6} y={(last.y + mousePos.y) / 2 - 14}
            text={`${Math.round(Math.abs(mousePos.x - last.x))} × ${Math.round(Math.abs(mousePos.y - last.y))}`}
            fontSize={10} fill="#f59e0b" fontStyle="bold"
            shadowColor="rgba(0,0,0,0.8)" shadowBlur={3} listening={false}
          />
        )}
        {nearFirst && (
          <Text x={inProgress[0].x + 10} y={inProgress[0].y - 18}
            text="Close shape" fontSize={10} fill="#22c55e" fontStyle="bold"
            shadowColor="rgba(0,0,0,0.8)" shadowBlur={3} listening={false} />
        )}
        {inProgress.length > 1 && (() => {
          const bb = bbox(allPts)
          return (
            <Text x={bb.x} y={Math.max(0, bb.y - 18)}
              text={`${Math.round(bb.w)} × ${Math.round(bb.h)}`}
              fontSize={10} fill="#94a3b8"
              shadowColor="rgba(0,0,0,0.8)" shadowBlur={3} listening={false} />
          )
        })()}
      </>
    )
  }

  const renderBorderOverlay = () => {
    if (drawMode !== 'border' || borderInProg.length === 0) return null
    const allPts = [...borderInProg, mousePos]
    const last = borderInProg[borderInProg.length - 1]
    const nearFirst = borderClosed && borderInProg.length >= 3 &&
      Math.hypot(mousePos.x - borderInProg[0].x, mousePos.y - borderInProg[0].y) < 16

    return (
      <>
        <Line points={flat(allPts)} stroke={borderColor} strokeWidth={borderThick}
          dash={[6, 3]} lineCap="round" lineJoin="round" listening={false} />
        {borderInProg.map((p, i) => (
          <Circle key={i} x={p.x} y={p.y} radius={i === 0 ? 6 : 3}
            fill={nearFirst && i === 0 ? '#22c55e' : borderColor}
            opacity={0.9} listening={false} />
        ))}
        <Circle x={mousePos.x} y={mousePos.y} radius={3} fill={borderColor} listening={false} />
        {(Math.abs(mousePos.x - last.x) > 4 || Math.abs(mousePos.y - last.y) > 4) && (
          <Text
            x={(last.x + mousePos.x) / 2 + 6} y={(last.y + mousePos.y) / 2 - 14}
            text={`${Math.round(Math.abs(mousePos.x - last.x))} × ${Math.round(Math.abs(mousePos.y - last.y))}`}
            fontSize={10} fill={borderColor} fontStyle="bold"
            shadowColor="rgba(0,0,0,0.8)" shadowBlur={3} listening={false}
          />
        )}
        {nearFirst && (
          <Text x={borderInProg[0].x + 10} y={borderInProg[0].y - 18}
            text="Close border" fontSize={10} fill="#22c55e" fontStyle="bold"
            shadowColor="rgba(0,0,0,0.8)" shadowBlur={3} listening={false} />
        )}
        <Text x={10} y={10}
          text={`${borderInProg.length} pt${borderInProg.length !== 1 ? 's' : ''} — Dbl-click to finish`}
          fontSize={10} fill="#94a3b8"
          shadowColor="rgba(0,0,0,0.8)" shadowBlur={3} listening={false} />
      </>
    )
  }

  const selectedShape = shapes.find(s => s.id === selectedId)
  const selectedBorder = borderLines.find(b => b.id === selectedBorderId)

  const canExport = shapes.length > 0 || borderLines.length > 0

  /* ═══════════════════════════════════════════════════════════════════════════════
     RENDER
  ═══════════════════════════════════════════════════════════════════════════════ */
  return (
    <div className="w-full">
      <div className="grid grid-cols-1 xl:grid-cols-[320px_1fr] gap-6 items-start">

        {/* ─────────────────────── LEFT PANEL ───────────────────────────────── */}
        <div className="space-y-4">

          {/* Canvas Size */}
          <div className="bg-white dark:bg-zinc-900 rounded-lg p-4 shadow-sm">
            <h2 className="text-sm font-semibold mb-3 text-zinc-800 dark:text-zinc-100">📐 Canvas Size</h2>
            <div className="flex gap-2 items-center">
              <input type="number" min="50" max="4000" value={canvasInput.w}
                onChange={e => setCanvasInput(p => ({ ...p, w: e.target.value }))}
                onKeyDown={e => e.key === 'Enter' && applyCanvas()}
                className="w-20 px-2 py-1.5 text-sm border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 rounded focus:outline-none focus:ring-1 focus:ring-indigo-400" placeholder="Width" />
              <span className="text-zinc-400 text-sm">×</span>
              <input type="number" min="50" max="4000" value={canvasInput.h}
                onChange={e => setCanvasInput(p => ({ ...p, h: e.target.value }))}
                onKeyDown={e => e.key === 'Enter' && applyCanvas()}
                className="w-20 px-2 py-1.5 text-sm border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 rounded focus:outline-none focus:ring-1 focus:ring-indigo-400" placeholder="Height" />
              <button onClick={applyCanvas}
                className="px-3 py-1.5 text-sm bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 font-medium">
                Apply
              </button>
            </div>
          </div>

          {/* Texture Upload */}
          <div className="bg-white dark:bg-zinc-900 rounded-lg p-4 shadow-sm">
            <h2 className="text-sm font-semibold mb-3 text-zinc-800 dark:text-zinc-100">🪵 Texture</h2>
            <div
              className={`border-2 border-dashed rounded-lg p-4 text-center cursor-pointer transition-all ${isDragOver ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/20' : 'border-zinc-300 dark:border-zinc-700 hover:border-zinc-400'}`}
              onDrop={e => { e.preventDefault(); setIsDragOver(false); const f = e.dataTransfer.files[0]; if (f?.type.startsWith('image/')) loadTexture(f) }}
              onDragOver={e => { e.preventDefault(); setIsDragOver(true) }}
              onDragLeave={() => setIsDragOver(false)}
              onClick={() => fileInputRef.current?.click()}
            >
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f) loadTexture(f); e.target.value = '' }} />
              {textureFile ? (
                <p className="text-sm font-medium text-indigo-600 dark:text-indigo-400">
                  ✓ {textureFile.name}
                  <span className="block text-xs text-zinc-400 mt-0.5">{texNatW}×{texNatH}px</span>
                </p>
              ) : (
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  <span className="font-semibold text-zinc-700 dark:text-zinc-200">Click</span> or drop texture image
                </p>
              )}
            </div>
          </div>

          {/* Drawing Tools */}
          <div className="bg-white dark:bg-zinc-900 rounded-lg p-4 shadow-sm">
            <h2 className="text-sm font-semibold mb-3 text-zinc-800 dark:text-zinc-100">🖊️ Drawing Tools</h2>

            {/* Mode selector — 4 modes */}
            <div className="grid grid-cols-2 gap-1.5 mb-3">
              {(['select', 'polygon', 'rectangle', 'border'] as const).map(mode => (
                <button key={mode}
                  onClick={() => { setDrawMode(mode); setInProgress([]); setBorderInProg([]) }}
                  className={`py-2 px-2 text-xs rounded font-medium transition-colors ${drawMode === mode
                    ? mode === 'border' ? 'bg-purple-500 text-white shadow-sm'
                    : 'bg-indigo-500 text-white shadow-sm'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'}`}>
                  {mode === 'select' ? '🖱 Select' : mode === 'polygon' ? '✏️ Polygon' : mode === 'rectangle' ? '▭ Rectangle' : '〰 Border'}
                </button>
              ))}
            </div>

            {/* Polygon hints */}
            {drawMode === 'polygon' && (
              <div className="text-xs text-zinc-500 dark:text-zinc-400 space-y-1 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg p-3">
                <p>• <strong className="text-zinc-600 dark:text-zinc-300">Click</strong> to add vertices</p>
                <p>• <kbd className="bg-zinc-200 dark:bg-zinc-700 px-1.5 py-0.5 rounded text-[10px]">Shift</kbd> snaps to 0° / 45° / 90°</p>
                <p>• <strong className="text-zinc-600 dark:text-zinc-300">Double-click</strong> or click near <span className="text-amber-500">●</span> to close</p>
                <p>• <kbd className="bg-zinc-200 dark:bg-zinc-700 px-1.5 py-0.5 rounded text-[10px]">Esc</kbd> cancels</p>
                {inProgress.length > 0 && (
                  <p className="text-amber-500 font-semibold pt-1">
                    {inProgress.length} pt{inProgress.length !== 1 ? 's' : ''} placed
                    {inProgress.length < 3 ? ` — need ${3 - inProgress.length} more` : ' — ready to close'}
                  </p>
                )}
              </div>
            )}

            {/* Rectangle inputs */}
            {drawMode === 'rectangle' && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-zinc-500 mb-1">Width (px)</label>
                    <input type="number" min="1" value={rectW} onChange={e => setRectW(e.target.value)}
                      className="w-full px-2 py-1.5 text-sm border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 rounded focus:outline-none focus:ring-1 focus:ring-indigo-400" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-500 mb-1">Height (px)</label>
                    <input type="number" min="1" value={rectH} onChange={e => setRectH(e.target.value)}
                      className="w-full px-2 py-1.5 text-sm border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 rounded focus:outline-none focus:ring-1 focus:ring-indigo-400" />
                  </div>
                </div>
                <button onClick={createRectangle}
                  className="w-full py-2 text-sm bg-amber-500 text-white rounded font-medium hover:bg-amber-600 transition-colors">
                  ▭ Create {rectW === rectH ? 'Square' : 'Rectangle'}
                </button>
                <p className="text-[11px] text-zinc-400 text-center">Placed at canvas centre · drag to reposition</p>
              </div>
            )}

            {/* Border controls */}
            {drawMode === 'border' && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-zinc-500 mb-1">Color</label>
                    <input type="color" value={borderColor} onChange={e => setBorderColor(e.target.value)}
                      className="w-full h-8 rounded cursor-pointer border border-zinc-300 dark:border-zinc-700" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-500 mb-1">Thickness (px)</label>
                    <input type="number" min="0.5" max="50" step="0.5" value={borderThick} onChange={e => setBorderThick(parseFloat(e.target.value))}
                      className="w-full px-2 py-1.5 text-sm border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 rounded focus:outline-none focus:ring-1 focus:ring-purple-400" />
                  </div>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={borderClosed} onChange={e => setBorderClosed(e.target.checked)} className="w-4 h-4 accent-purple-500" />
                  <span className="text-xs text-zinc-600 dark:text-zinc-400">Closed shape (polygon border)</span>
                </label>
                <div className="text-xs text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-900/20 rounded p-2 space-y-0.5">
                  <p>• Click on canvas to add points</p>
                  <p>• <strong>Double-click</strong> to finish</p>
                  {borderClosed && <p>• Or click near first point to close</p>}
                  {borderInProg.length > 0 && <p className="font-semibold">{borderInProg.length} pts placed</p>}
                </div>
              </div>
            )}

            {/* Select hints */}
            {drawMode === 'select' && (
              <div className="text-xs text-zinc-400 dark:text-zinc-500 space-y-0.5 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg p-3">
                <p>• Click shape to select · drag to move</p>
                <p>• Use <strong className="text-zinc-500">↕ Reposition Texture</strong> in inspector to drag texture</p>
                <p>• <kbd className="bg-zinc-200 dark:bg-zinc-700 px-1.5 py-0.5 rounded text-[10px]">Ctrl+D</kbd> duplicates · <kbd className="bg-zinc-200 dark:bg-zinc-700 px-1.5 py-0.5 rounded text-[10px]">Del</kbd> deletes</p>
              </div>
            )}
          </div>

          {/* Shape Inspector */}
          {selectedShape && drawMode === 'select' && (
            <div className="bg-white dark:bg-zinc-900 rounded-lg p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">🎛️ Shape</h2>
                <div className="flex gap-1">
                  <button onClick={() => duplicateShape(selectedShape.id)} title="Duplicate (Ctrl+D)"
                    className="text-xs px-2 py-1 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 rounded hover:bg-indigo-100 transition-colors">⧉ Copy</button>
                  <button onClick={() => deleteShape(selectedShape.id)}
                    className="text-xs px-2 py-1 bg-red-50 dark:bg-red-900/20 text-red-500 rounded hover:bg-red-100 transition-colors">Delete</button>
                </div>
              </div>

              {/* Label */}
              <div className="mb-3">
                <label className="block text-[11px] font-medium text-zinc-500 uppercase tracking-wider mb-1">Label</label>
                <input type="text" value={selectedShape.label}
                  onChange={e => upd(selectedShape.id, { label: e.target.value })}
                  className="w-full px-2 py-1.5 text-sm border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 rounded focus:outline-none focus:ring-1 focus:ring-indigo-400" />
              </div>

              {/* Size & Position editor */}
              <div className="mb-3 border border-zinc-200 dark:border-zinc-700 rounded-lg p-2.5 space-y-2">
                <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider">Size &amp; Position</p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-zinc-500 mb-0.5">Width (px)</label>
                    <input
                      type="number" min="10" max="4000"
                      value={Math.round(selectedShape.bbW)}
                      onChange={e => resizeShape(selectedShape.id, parseInt(e.target.value) || selectedShape.bbW, selectedShape.bbH)}
                      className="w-full px-2 py-1 text-xs border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 rounded focus:outline-none focus:ring-1 focus:ring-indigo-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-500 mb-0.5">Height (px)</label>
                    <input
                      type="number" min="10" max="4000"
                      value={Math.round(selectedShape.bbH)}
                      onChange={e => resizeShape(selectedShape.id, selectedShape.bbW, parseInt(e.target.value) || selectedShape.bbH)}
                      className="w-full px-2 py-1 text-xs border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 rounded focus:outline-none focus:ring-1 focus:ring-indigo-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-500 mb-0.5">X (px)</label>
                    <input
                      type="number" min="-4000" max="8000"
                      value={Math.round(selectedShape.x - selectedShape.bbW / 2)}
                      onChange={e => moveShape(selectedShape.id, parseInt(e.target.value) || 0, selectedShape.y - selectedShape.bbH / 2)}
                      className="w-full px-2 py-1 text-xs border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 rounded focus:outline-none focus:ring-1 focus:ring-indigo-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-500 mb-0.5">Y (px)</label>
                    <input
                      type="number" min="-4000" max="8000"
                      value={Math.round(selectedShape.y - selectedShape.bbH / 2)}
                      onChange={e => moveShape(selectedShape.id, selectedShape.x - selectedShape.bbW / 2, parseInt(e.target.value) || 0)}
                      className="w-full px-2 py-1 text-xs border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 rounded focus:outline-none focus:ring-1 focus:ring-indigo-400"
                    />
                  </div>
                </div>
              </div>

              {/* Rotation */}
              <div className="mb-3">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">Rotation</label>
                  <span className="text-xs text-indigo-500 font-mono">{Math.round(selectedShape.rotation)}°</span>
                </div>
                <input type="range" min="0" max="360" step="1" value={selectedShape.rotation}
                  onChange={e => upd(selectedShape.id, { rotation: parseFloat(e.target.value) })}
                  className="w-full accent-indigo-500" />
                <div className="flex gap-1 mt-1.5">
                  {[0, 45, 90, 135, 180, 270].map(deg => (
                    <button key={deg} onClick={() => upd(selectedShape.id, { rotation: deg })}
                      className={`flex-1 py-0.5 text-[10px] rounded transition-colors ${Math.round(selectedShape.rotation) === deg ? 'bg-indigo-500 text-white' : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500 hover:bg-zinc-200'}`}>
                      {deg}°
                    </button>
                  ))}
                </div>
              </div>

              {/* Grain Orientation */}
              <div className="mb-3">
                <label className="block text-[11px] font-medium text-zinc-500 uppercase tracking-wider mb-1">Grain Orientation</label>
                <div className="flex gap-2">
                  {(['vertical', 'horizontal'] as const).map(o => (
                    <button key={o} onClick={() => upd(selectedShape.id, { orientation: o, offsetX: 0, offsetY: 0 })}
                      className={`flex-1 py-1.5 text-xs rounded font-medium transition-colors ${selectedShape.orientation === o ? 'bg-indigo-500 text-white' : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200'}`}>
                      {o === 'vertical' ? '↕ Vertical' : '↔ Horizontal'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Inner Shadow */}
              <div className="mb-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={selectedShape.innerShadow}
                    onChange={e => upd(selectedShape.id, { innerShadow: e.target.checked })}
                    className="w-4 h-4 accent-indigo-500 rounded" />
                  <span className="text-sm text-zinc-600 dark:text-zinc-400">Inner Shadow (panel depth)</span>
                </label>
              </div>

              {/* Box Shadow */}
              <div className="mb-3 border-t border-zinc-100 dark:border-zinc-800 pt-3">
                <label className="flex items-center gap-2 cursor-pointer mb-2">
                  <input type="checkbox" checked={selectedShape.shadowEnabled}
                    onChange={e => upd(selectedShape.id, { shadowEnabled: e.target.checked })}
                    className="w-4 h-4 accent-violet-500 rounded" />
                  <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">🌑 Box Shadow</span>
                </label>
                {selectedShape.shadowEnabled && (
                  <div className="space-y-2 pl-1">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-zinc-500 mb-1">Color</label>
                        <input type="color" value={selectedShape.shadowColor}
                          onChange={e => upd(selectedShape.id, { shadowColor: e.target.value })}
                          className="w-full h-7 rounded border border-zinc-300 dark:border-zinc-700 cursor-pointer" />
                      </div>
                      <div>
                        <label className="block text-[10px] text-zinc-500 mb-1">Opacity: {selectedShape.shadowOpacity.toFixed(2)}</label>
                        <input type="range" min="0" max="1" step="0.05" value={selectedShape.shadowOpacity}
                          onChange={e => upd(selectedShape.id, { shadowOpacity: parseFloat(e.target.value) })}
                          className="w-full accent-violet-500 mt-1" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] text-zinc-500 mb-1">Blur: {selectedShape.shadowBlur}px</label>
                      <input type="range" min="0" max="60" step="1" value={selectedShape.shadowBlur}
                        onChange={e => upd(selectedShape.id, { shadowBlur: parseInt(e.target.value) })}
                        className="w-full accent-violet-500" />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-zinc-500 mb-1">Offset X: {selectedShape.shadowOffX}px</label>
                        <input type="range" min="-40" max="40" step="1" value={selectedShape.shadowOffX}
                          onChange={e => upd(selectedShape.id, { shadowOffX: parseInt(e.target.value) })}
                          className="w-full accent-violet-500" />
                      </div>
                      <div>
                        <label className="block text-[10px] text-zinc-500 mb-1">Offset Y: {selectedShape.shadowOffY}px</label>
                        <input type="range" min="-40" max="40" step="1" value={selectedShape.shadowOffY}
                          onChange={e => upd(selectedShape.id, { shadowOffY: parseInt(e.target.value) })}
                          className="w-full accent-violet-500" />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Texture Offset + Reposition */}
              <div className="border-t border-zinc-100 dark:border-zinc-800 pt-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">
                    Texture Offset: {Math.round(selectedShape.offsetX)}, {Math.round(selectedShape.offsetY)}
                  </span>
                  <button onClick={() => {
                    const { offsetX, offsetY } = centeredOffset(selectedShape.bbW, selectedShape.bbH)
                    upd(selectedShape.id, { offsetX, offsetY })
                  }}
                    className="text-xs px-2 py-0.5 bg-zinc-100 dark:bg-zinc-800 text-zinc-500 rounded hover:bg-zinc-200 transition-colors">
                    ↺ Centre
                  </button>
                </div>
                {/* FIX: Explicit toggle to enable texture drag (prevents drag conflict) */}
                <button
                  onClick={() => setTexRepoMode(p => !p)}
                  className={`w-full mt-1 py-1.5 text-xs rounded font-medium transition-colors ${texRepoMode ? 'bg-amber-500 text-white' : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200'}`}>
                  {texRepoMode ? '🟡 Repositioning Texture — drag on canvas' : '↕ Reposition Texture'}
                </button>
                {texRepoMode && (
                  <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-1">
                    Drag the texture inside the shape. Click button again to return to shape-move mode.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Border Inspector */}
          {selectedBorder && drawMode === 'select' && (
            <div className="bg-white dark:bg-zinc-900 rounded-lg p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">〰 Border Line</h2>
                <button onClick={() => deleteBorder(selectedBorder.id)}
                  className="text-xs px-2 py-1 bg-red-50 dark:bg-red-900/20 text-red-500 rounded hover:bg-red-100 transition-colors">Delete</button>
              </div>
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-zinc-500 mb-1">Color</label>
                    <input type="color" value={selectedBorder.color}
                      onChange={e => updBorder(selectedBorder.id, { color: e.target.value })}
                      className="w-full h-8 rounded border border-zinc-300 dark:border-zinc-700 cursor-pointer" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-500 mb-1">Thickness: {selectedBorder.thickness}px</label>
                    <input type="range" min="0.5" max="50" step="0.5" value={selectedBorder.thickness}
                      onChange={e => updBorder(selectedBorder.id, { thickness: parseFloat(e.target.value) })}
                      className="w-full accent-purple-500 mt-1" />
                  </div>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={selectedBorder.closed}
                    onChange={e => updBorder(selectedBorder.id, { closed: e.target.checked })}
                    className="w-4 h-4 accent-purple-500" />
                  <span className="text-xs text-zinc-600 dark:text-zinc-400">Closed shape</span>
                </label>
                <p className="text-[10px] text-zinc-400">{selectedBorder.points.length} points · drag to reposition</p>
              </div>
            </div>
          )}

          {/* Shape List */}
          {(shapes.length > 0 || borderLines.length > 0) && (
            <div className="bg-white dark:bg-zinc-900 rounded-lg p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                  📋 Layers <span className="text-zinc-400 font-normal">({shapes.length + borderLines.length})</span>
                </h2>
                <button onClick={() => { setShapes([]); setBorderLines([]); setSelectedId(null); setSelectedBorderId(null) }}
                  className="text-xs px-2 py-1 bg-zinc-100 dark:bg-zinc-800 text-zinc-500 rounded hover:bg-zinc-200 transition-colors">
                  Clear All
                </button>
              </div>
              <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                {shapes.map(s => (
                  <div key={s.id}
                    className={`flex items-center gap-2 p-2 rounded cursor-pointer text-xs transition-colors ${selectedId === s.id ? 'bg-indigo-50 dark:bg-indigo-900/30' : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'}`}
                    onClick={() => { if (drawMode === 'select') { setSelectedId(s.id); setSelectedBorderId(null) } }}>
                    <div className="w-2.5 h-2.5 rounded-sm shrink-0 bg-indigo-400 opacity-80" />
                    <div className="flex-1 min-w-0">
                      <span className="text-zinc-700 dark:text-zinc-300 font-medium truncate block">{s.label}</span>
                      <span className="text-zinc-400">{Math.round(s.bbW)}×{Math.round(s.bbH)} {s.rotation !== 0 ? `· ${Math.round(s.rotation)}°` : ''} · {s.orientation === 'vertical' ? '↕' : '↔'}{s.shadowEnabled ? ' · 🌑' : ''}</span>
                    </div>
                    <div className="flex gap-0.5">
                      <button onClick={e => { e.stopPropagation(); duplicateShape(s.id) }}
                        className="text-zinc-400 hover:text-indigo-500 px-1 py-0.5 rounded hover:bg-indigo-50 dark:hover:bg-indigo-900/20">⧉</button>
                      <button onClick={e => { e.stopPropagation(); deleteShape(s.id) }}
                        className="text-zinc-400 hover:text-red-500 px-1 py-0.5 rounded hover:bg-red-50 dark:hover:bg-red-900/20">×</button>
                    </div>
                  </div>
                ))}
                {borderLines.map(bl => (
                  <div key={bl.id}
                    className={`flex items-center gap-2 p-2 rounded cursor-pointer text-xs transition-colors ${selectedBorderId === bl.id ? 'bg-purple-50 dark:bg-purple-900/30' : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'}`}
                    onClick={() => { if (drawMode === 'select') { setSelectedBorderId(bl.id); setSelectedId(null) } }}>
                    <div className="w-2.5 h-2.5 rounded-sm shrink-0 bg-purple-400 opacity-80" />
                    <div className="flex-1 min-w-0">
                      <span className="text-zinc-700 dark:text-zinc-300 font-medium block">Border Line</span>
                      <span className="text-zinc-400">{bl.points.length} pts · {bl.thickness}px · {bl.closed ? 'closed' : 'open'}</span>
                    </div>
                    <button onClick={e => { e.stopPropagation(); deleteBorder(bl.id) }}
                      className="text-zinc-400 hover:text-red-500 px-1 py-0.5 rounded hover:bg-red-50 dark:hover:bg-red-900/20">×</button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Door Styles */}
          <div className="bg-white dark:bg-zinc-900 rounded-lg p-4 shadow-sm">
            <button onClick={() => setShowStyles(p => !p)}
              className="w-full flex items-center justify-between text-sm font-semibold text-zinc-800 dark:text-zinc-100 mb-1">
              <span>🚪 Door Styles {doorStyles.length > 0 && <span className="text-zinc-400 font-normal">({doorStyles.length})</span>}</span>
              <span className="text-zinc-400">{showStyles ? '▲' : '▼'}</span>
            </button>
            <div className="flex gap-2 mt-3">
              <input type="text" value={styleName} onChange={e => setStyleName(e.target.value)} placeholder="Style name…"
                className="flex-1 px-2 py-1.5 text-sm border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 rounded focus:outline-none focus:ring-1 focus:ring-indigo-400 min-w-0" />
              <button onClick={saveStyle}
                className="px-3 py-1.5 text-sm bg-indigo-600 text-white rounded hover:bg-indigo-700 font-medium whitespace-nowrap">💾 Save</button>
            </div>
            <button onClick={newStyle}
              className="mt-2 w-full py-1.5 text-xs bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 rounded hover:bg-zinc-200 font-medium">
              + New Blank Style
            </button>
            {showStyles && doorStyles.length > 0 && (
              <div className="mt-3 space-y-1.5 max-h-64 overflow-y-auto">
                {doorStyles.map(style => (
                  <div key={style.id}
                    className={`rounded-lg border p-2.5 ${activeStyleId === style.id ? 'border-indigo-400 bg-indigo-50 dark:bg-indigo-900/20' : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/50'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 truncate">{style.name}</p>
                        <p className="text-[10px] text-zinc-400">{style.canvasW}×{style.canvasH} · {style.shapes.length} shapes{style.borders?.length ? ` · ${style.borders.length} borders` : ''}</p>
                      </div>
                      <div className="flex gap-1 shrink-0">
                        <button onClick={() => loadStyle(style)}
                          className="text-[10px] px-1.5 py-0.5 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-300 rounded hover:bg-indigo-200 font-medium">Load</button>
                        <button onClick={() => duplicateStyle(style)}
                          className="text-[10px] px-1.5 py-0.5 bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 rounded hover:bg-zinc-300 font-medium">⧉</button>
                        <button onClick={() => deleteStyle(style.id)}
                          className="text-[10px] px-1.5 py-0.5 bg-red-50 dark:bg-red-900/20 text-red-500 rounded hover:bg-red-100 font-medium">✕</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {showStyles && doorStyles.length === 0 && (
              <p className="mt-3 text-xs text-zinc-400 text-center py-2">No saved styles yet</p>
            )}
            <div className="mt-3 flex gap-2">
              <button onClick={exportJSON} disabled={doorStyles.length === 0}
                className="flex-1 py-1.5 text-xs bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 rounded hover:bg-zinc-200 disabled:opacity-40 font-medium">⬇ Export JSON</button>
              <button onClick={() => importRef.current?.click()}
                className="flex-1 py-1.5 text-xs bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 rounded hover:bg-zinc-200 font-medium">⬆ Import JSON</button>
              <input ref={importRef} type="file" accept=".json,application/json" className="hidden" onChange={importJSON} />
            </div>
          </div>

          {/* Export */}
          {canExport && (
            <div className="bg-white dark:bg-zinc-900 rounded-lg p-4 shadow-sm">
              <h2 className="text-sm font-semibold mb-2 text-zinc-800 dark:text-zinc-100">📤 Export PNG</h2>
              <p className="text-xs text-zinc-500 mb-3">
                Canvas export: {canvasSize.w}×{canvasSize.h}px · exact preview match.
              </p>
              {/* FIX: Primary export uses Konva toDataURL — pixel-perfect, no server round-trip */}
              <button onClick={handleExport} disabled={isExporting}
                className="w-full py-2.5 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 disabled:bg-zinc-400 disabled:cursor-not-allowed transition-colors mb-2">
                {isExporting ? 'Exporting…' : '⬇ Download PNG (exact match)'}
              </button>
              {/* Server export (backend Python, texture must be uploaded) */}
              {textureFile && (
                <button onClick={handleServerExport} disabled={isExporting}
                  className="w-full py-2 bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 text-xs font-medium rounded-lg hover:bg-zinc-200 disabled:opacity-40 transition-colors">
                  {isExporting ? 'Processing…' : '🐍 Server Export (Python)'}
                </button>
              )}
            </div>
          )}

          {/* Getting Started */}
          {shapes.length === 0 && borderLines.length === 0 && (
            <div className="bg-white dark:bg-zinc-900 rounded-lg p-4 shadow-sm">
              <h3 className="text-sm font-semibold mb-2 text-zinc-800 dark:text-zinc-100">ℹ️ How to Use</h3>
              <ol className="text-xs text-zinc-500 dark:text-zinc-400 space-y-1.5 list-decimal list-inside">
                <li>Set canvas size → Apply</li>
                <li>Upload a wood texture image</li>
                <li>Use <strong className="text-zinc-600 dark:text-zinc-300">✏️ Polygon</strong> or <strong className="text-zinc-600 dark:text-zinc-300">▭ Rectangle</strong> to create shapes</li>
                <li>In <strong className="text-zinc-600 dark:text-zinc-300">🖱 Select</strong>: drag shapes to reposition</li>
                <li>Use <strong className="text-zinc-600 dark:text-zinc-300">↕ Reposition Texture</strong> in inspector to adjust texture</li>
                <li>Use <strong className="text-zinc-600 dark:text-zinc-300">〰 Border</strong> for decorative lines/outlines</li>
                <li>Add box shadow per shape for depth effects</li>
                <li>Save Door Style → export PNG</li>
              </ol>
            </div>
          )}
        </div>

        {/* ─────────────────────── RIGHT: CANVAS ───────────────────────────────── */}
        <div className="flex flex-col items-center gap-3">
          <div className="bg-white dark:bg-zinc-900 rounded-lg p-4 shadow-sm w-full">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-semibold text-zinc-800 dark:text-zinc-100">
                {drawMode === 'polygon' ? '✏️ Polygon Mode'
                  : drawMode === 'rectangle' ? '▭ Rectangle Mode'
                  : drawMode === 'border' ? '〰 Border Mode'
                  : texRepoMode ? '🟡 Repositioning Texture'
                  : '🖼️ Preview'}
              </h2>
              <div className="flex items-center gap-2">
                {activeStyleId && (
                  <span className="text-xs px-2 py-0.5 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-300 rounded-full">{styleName}</span>
                )}
                <span className="text-xs text-zinc-400">{canvasSize.w}×{canvasSize.h}px · ×{dScale.toFixed(2)}</span>
              </div>
            </div>

            {/* Stage wrapper */}
            <div style={{
              width: stageW, height: stageH,
              overflow: 'hidden',
              cursor: drawMode === 'polygon' || drawMode === 'border' ? 'crosshair'
                : texRepoMode ? 'grab'
                : drawMode === 'select' ? 'default'
                : 'default',
              borderRadius: 4,
            }}>
              <div style={{ transform: `scale(${dScale})`, transformOrigin: 'top left', width: canvasSize.w, height: canvasSize.h }}>
                <Stage
                  width={canvasSize.w}
                  height={canvasSize.h}
                  ref={stageRef}
                  onMouseMove={onMouseMove}
                  onClick={onStageClick}
                  onDblClick={onDblClick}
                >
                  <Layer>
                    {renderBg()}
                    {shapes.map(renderShape)}
                    {borderLines.map(renderBorderLine)}
                    {renderPolygonOverlay()}
                    {renderBorderOverlay()}
                  </Layer>
                </Stage>
              </div>
            </div>

            {shapes.length === 0 && borderLines.length === 0 && (
              <p className="mt-2 text-center text-xs text-zinc-400">
                {drawMode === 'polygon' ? 'Click on the canvas to start placing polygon vertices'
                  : drawMode === 'rectangle' ? 'Enter width & height in the panel, then click Create Rectangle'
                  : drawMode === 'border' ? 'Click on the canvas to place border points'
                  : 'Choose a drawing mode from the left panel to begin'}
              </p>
            )}
          </div>

          {/* Multi-texture hint */}
          {activeStyleId && (
            <div className="w-full bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-lg px-4 py-2.5">
              <p className="text-xs text-amber-700 dark:text-amber-300">
                <strong>Multi-texture:</strong> Style <em>"{styleName}"</em> is active.
                Upload a different texture above to preview the same layout with a new texture — no duplication needed.
              </p>
            </div>
          )}
        </div>

      </div>
    </div>
  )
}
