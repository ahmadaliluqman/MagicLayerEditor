import type Konva from 'konva'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Group, Image as KImage, Layer as KLayer, Line, Rect, Shape, Stage, Text as KText, Transformer } from 'react-konva'
import { drawMotionFrame } from '../lib/motion'
import { cssFont, effectiveDir, fontStyleOf } from '../lib/text'
import { displayText, type Background, type Doc, type FrameMask, type ImageLayer, type Layer, type ShapeLayer, type TextLayer, type VideoLayer } from '../lib/types'
import { processImage, useImage } from './imaging'

const ACCENT = '#146ef5'

type Props = {
  doc: Doc
  zoom: number
  selectedIds: string[]
  hoveredId: string | null
  compare: boolean
  stageRef: RefObject<Konva.Stage | null>
  overlayRef: RefObject<Konva.Layer | null>
  onSelect: (id: string | null, additive: boolean) => void
  onSelectMany: (ids: string[]) => void
  onChange: (id: string, fn: (l: Layer) => Layer, key?: string) => void
  onTextEdit: (id: string) => void
}

type Guide = { orientation: 'v' | 'h'; pos: number }
type Marquee = { x0: number; y0: number; x1: number; y1: number }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CommonProps = Record<string, any>

export default function CanvasStage(p: Props) {
  const { doc, zoom } = p
  const trRef = useRef<Konva.Transformer>(null)
  const [guides, setGuides] = useState<Guide[]>([])
  const [marquee, setMarquee] = useState<Marquee | null>(null)
  const [fontTick, setFontTick] = useState(0)
  const gesture = useRef({ id: 0, active: 0 })
  const selectedSet = useMemo(() => new Set(p.selectedIds), [p.selectedIds])
  const selected = doc.layers.filter((l) => selectedSet.has(l.id))
  const single = selected.length === 1 ? selected[0] : null
  const hovered = doc.layers.find((l) => l.id === p.hoveredId && !selectedSet.has(l.id)) ?? null

  useEffect(() => {
    const tr = trRef.current
    const stage = p.stageRef.current
    if (!tr || !stage) return
    const nodes = selected
      .filter((l) => l.visible && !l.locked)
      .map((l) => stage.findOne('#' + l.id))
      .filter((n): n is Konva.Node => !!n)
    tr.nodes(nodes)
    tr.getLayer()?.batchDraw()
  })

  useEffect(() => {
    const redraw = () => {
      setFontTick((t) => t + 1)
      p.stageRef.current?.batchDraw()
    }
    document.fonts.addEventListener('loadingdone', redraw)
    return () => document.fonts.removeEventListener('loadingdone', redraw)
  }, [p.stageRef])

  useEffect(() => {
    if (!marquee) return
    const onMove = (e: PointerEvent) => {
      const stage = p.stageRef.current
      if (!stage) return
      const rect = stage.container().getBoundingClientRect()
      setMarquee((m) => (m ? { ...m, x1: (e.clientX - rect.left) / zoom, y1: (e.clientY - rect.top) / zoom } : m))
    }
    const onUp = () => {
      setMarquee((m) => {
        if (m) {
          const x0 = Math.min(m.x0, m.x1)
          const x1 = Math.max(m.x0, m.x1)
          const y0 = Math.min(m.y0, m.y1)
          const y1 = Math.max(m.y0, m.y1)
          if (x1 - x0 > 3 / zoom || y1 - y0 > 3 / zoom) {
            const ids = doc.layers
              .filter((l) => l.visible && !l.locked && l.x < x1 && l.x + l.width > x0 && l.y < y1 && l.y + l.height > y0)
              .map((l) => l.id)
            setTimeout(() => p.onSelectMany(ids), 0)
          }
        }
        return null
      })
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [marquee, zoom, doc.layers, p])

  const snap = (node: Konva.Node, l: Layer) => {
    if (p.selectedIds.length > 1 || l.rotation % 360 !== 0) return
    const thr = 6 / zoom
    const w = l.width
    const h = l.height
    const others = doc.layers.filter((o) => o.id !== l.id && o.visible && o.rotation % 360 === 0)
    const xT = [0, doc.width / 2, doc.width, ...others.flatMap((o) => [o.x, o.x + o.width / 2, o.x + o.width])]
    const yT = [0, doc.height / 2, doc.height, ...others.flatMap((o) => [o.y, o.y + o.height / 2, o.y + o.height])]
    const next: Guide[] = []
    const pick = (pos: number, size: number, targets: number[]) => {
      let best: { d: number; value: number; target: number } | null = null
      for (const off of [0, size / 2, size])
        for (const t of targets) {
          const d = Math.abs(pos + off - t)
          if (d < thr && (!best || d < best.d)) best = { d, value: t - off, target: t }
        }
      return best
    }
    const bx = pick(node.x(), w, xT)
    if (bx) {
      node.x(bx.value)
      next.push({ orientation: 'v', pos: bx.target })
    }
    const by = pick(node.y(), h, yT)
    if (by) {
      node.y(by.value)
      next.push({ orientation: 'h', pos: by.target })
    }
    setGuides((g) => (g.length === next.length && g.every((x, i) => x.pos === next[i].pos && x.orientation === next[i].orientation) ? g : next))
  }

  const startGesture = () => {
    if (gesture.current.active === 0) gesture.current.id++
    gesture.current.active++
  }
  const endGesture = () => {
    gesture.current.active = Math.max(0, gesture.current.active - 1)
    return 'gesture-' + gesture.current.id
  }

  const common = (l: Layer): CommonProps => ({
    id: l.id,
    x: l.x,
    y: l.y,
    rotation: l.rotation,
    opacity: l.opacity,
    visible: l.visible,
    draggable: !l.locked,
    globalCompositeOperation: l.blend ?? 'source-over',
    shadowEnabled: !!l.shadow?.enabled,
    shadowColor: l.shadow?.color,
    shadowBlur: l.shadow?.blur,
    shadowOffsetX: l.shadow?.x,
    shadowOffsetY: l.shadow?.y,
    shadowOpacity: l.shadow?.opacity,
    onMouseDown: (e: Konva.KonvaEventObject<MouseEvent>) => {
      e.cancelBubble = true
      const additive = e.evt.shiftKey || e.evt.metaKey || e.evt.ctrlKey
      if (additive || !selectedSet.has(l.id)) p.onSelect(l.id, additive)
    },
    onTouchStart: (e: Konva.KonvaEventObject<TouchEvent>) => {
      e.cancelBubble = true
      if (!selectedSet.has(l.id)) p.onSelect(l.id, false)
    },
    onDragStart: startGesture,
    onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => snap(e.target, l),
    onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
      setGuides([])
      const key = endGesture()
      const n = e.target
      p.onChange(l.id, (cur) => ({ ...cur, x: n.x(), y: n.y() }), key)
    },
    onTransformStart: startGesture,
    onTransformEnd: (e: Konva.KonvaEventObject<Event>) => {
      const key = endGesture()
      const n = e.target
      const sx = n.scaleX()
      const sy = n.scaleY()
      n.scaleX(1)
      n.scaleY(1)
      p.onChange(
        l.id,
        (cur) => {
          const base = { ...cur, x: n.x(), y: n.y(), rotation: n.rotation() }
          if (cur.type === 'text') {
            const dir = effectiveDir(cur)
            return {
              ...(base as TextLayer),
              fontSize: Math.max(4, Math.round(cur.fontSize * sy * 10) / 10),
              letterSpacing: dir === 'rtl' ? 0 : cur.letterSpacing * sy,
              width: cur.width * sx,
              height: cur.height * sy,
            }
          }
          return { ...base, width: Math.max(4, cur.width * sx), height: Math.max(4, cur.height * sy) } as Layer
        },
        key,
      )
    },
  })

  const transformerProps = useMemo(() => {
    if (single && single.type === 'shape')
      return {
        keepRatio: false,
        enabledAnchors: ['top-left', 'top-center', 'top-right', 'middle-right', 'middle-left', 'bottom-left', 'bottom-center', 'bottom-right'],
      }
    if (single && (single.type === 'image' || single.type === 'video'))
      return {
        keepRatio: true,
        enabledAnchors: ['top-left', 'top-center', 'top-right', 'middle-right', 'middle-left', 'bottom-left', 'bottom-center', 'bottom-right'],
      }
    return { keepRatio: true, enabledAnchors: ['top-left', 'top-right', 'bottom-left', 'bottom-right'] }
  }, [single])

  const startMarquee = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    const stage = e.target.getStage()
    if (!stage) return
    if (e.target !== stage && e.target.name() !== 'bg') return
    const additive = 'shiftKey' in e.evt && (e.evt.shiftKey || e.evt.metaKey || e.evt.ctrlKey)
    if (!additive) p.onSelect(null, false)
    const pos = stage.getPointerPosition()
    if (pos) setMarquee({ x0: pos.x / zoom, y0: pos.y / zoom, x1: pos.x / zoom, y1: pos.y / zoom })
  }

  return (
    <Stage
      ref={p.stageRef}
      width={Math.round(doc.width * zoom)}
      height={Math.round(doc.height * zoom)}
      onMouseDown={startMarquee}
      onTouchStart={(e) => {
        if (e.target === e.target.getStage() || e.target.name() === 'bg') p.onSelect(null, false)
      }}
    >
      <KLayer scaleX={zoom} scaleY={zoom}>
        <BackgroundNode bg={doc.background} w={doc.width} h={doc.height} />
        {doc.layers.map((l) => {
          const c = common(l)
          if (l.type === 'image') return <ImageNode key={l.id} layer={l} common={c} />
          if (l.type === 'shape') return <ShapeNode key={l.id} layer={l} common={c} />
          if (l.type === 'video') return <VideoNode key={l.id} layer={l} common={c} />
          return <TextNode key={l.id} layer={l} common={c} fontTick={fontTick} onEdit={() => p.onTextEdit(l.id)} />
        })}
      </KLayer>
      <KLayer ref={p.overlayRef} scaleX={zoom} scaleY={zoom}>
        {p.compare && <CompareNode src={doc.background.originalSrc} w={doc.width} h={doc.height} />}
        {hovered && hovered.visible && (
          <Rect
            x={hovered.x}
            y={hovered.y}
            width={hovered.width}
            height={hovered.height}
            rotation={hovered.rotation}
            stroke={ACCENT}
            strokeWidth={1.5 / zoom}
            dash={[4 / zoom, 3 / zoom]}
            listening={false}
          />
        )}
        {selected
          .filter((l) => l.locked && l.visible)
          .map((l) => (
            <Rect key={l.id} x={l.x} y={l.y} width={l.width} height={l.height} rotation={l.rotation} stroke="#a1a1aa" strokeWidth={1.5 / zoom} listening={false} />
          ))}
        {guides.map((g, i) =>
          g.orientation === 'v' ? (
            <Line key={i} points={[g.pos, 0, g.pos, doc.height]} stroke="#ec4899" strokeWidth={1 / zoom} listening={false} />
          ) : (
            <Line key={i} points={[0, g.pos, doc.width, g.pos]} stroke="#ec4899" strokeWidth={1 / zoom} listening={false} />
          ),
        )}
        {marquee && (
          <Rect
            x={Math.min(marquee.x0, marquee.x1)}
            y={Math.min(marquee.y0, marquee.y1)}
            width={Math.abs(marquee.x1 - marquee.x0)}
            height={Math.abs(marquee.y1 - marquee.y0)}
            fill="rgba(20,110,245,0.08)"
            stroke={ACCENT}
            strokeWidth={1 / zoom}
            listening={false}
          />
        )}
        <Transformer
          ref={trRef}
          {...transformerProps}
          rotateAnchorOffset={22}
          anchorSize={9}
          anchorCornerRadius={5}
          anchorStroke={ACCENT}
          anchorFill="#ffffff"
          borderStroke={ACCENT}
          borderStrokeWidth={1.5}
          rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]}
          rotationSnapTolerance={4}
          ignoreStroke
          shouldOverdrawWholeArea={p.selectedIds.length > 1}
          boundBoxFunc={(oldBox, newBox) => (Math.abs(newBox.width) < 6 || Math.abs(newBox.height) < 6 ? oldBox : newBox)}
        />
      </KLayer>
    </Stage>
  )
}

function BackgroundNode({ bg, w, h }: { bg: Background; w: number; h: number }) {
  const src = bg.mode === 'clean' ? bg.cleanSrc : bg.mode === 'original' ? bg.originalSrc : bg.mode === 'image' ? bg.image : null
  const img = useImage(src)
  if (bg.mode === 'transparent') return <Rect name="bg" width={w} height={h} fill="rgba(0,0,0,0)" />
  if (bg.mode === 'color') return <Rect name="bg" width={w} height={h} fill={bg.color} />
  if (bg.mode === 'gradient') {
    const a = (bg.gradient.angle * Math.PI) / 180
    const dx = Math.sin(a)
    const dy = -Math.cos(a)
    const len = (Math.abs(w * dx) + Math.abs(h * dy)) / 2
    return (
      <Rect
        name="bg"
        width={w}
        height={h}
        fillLinearGradientStartPoint={{ x: w / 2 - dx * len, y: h / 2 - dy * len }}
        fillLinearGradientEndPoint={{ x: w / 2 + dx * len, y: h / 2 + dy * len }}
        fillLinearGradientColorStops={[0, bg.gradient.from, 1, bg.gradient.to]}
      />
    )
  }
  if (!img) return <Rect name="bg" width={w} height={h} fill="#ffffff" />
  if (bg.mode === 'image') {
    const ir = img.naturalWidth / img.naturalHeight
    const dr = w / h
    const crop =
      ir > dr
        ? { x: (img.naturalWidth - img.naturalHeight * dr) / 2, y: 0, width: img.naturalHeight * dr, height: img.naturalHeight }
        : { x: 0, y: (img.naturalHeight - img.naturalWidth / dr) / 2, width: img.naturalWidth, height: img.naturalWidth / dr }
    return <KImage name="bg" image={img} width={w} height={h} crop={crop} />
  }
  return <KImage name="bg" image={img} width={w} height={h} />
}

function CompareNode({ src, w, h }: { src: string; w: number; h: number }) {
  const img = useImage(src)
  return img ? <KImage image={img} width={w} height={h} listening={false} /> : null
}

function clipFramePath(ctx: Konva.Context, w: number, h: number, frame: FrameMask) {
  ctx.beginPath()
  if (frame === 'circle') {
    const r = Math.min(w, h) / 2
    ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2, false)
  } else if (frame === 'rounded' || frame === 'pill') {
    const r = frame === 'pill' ? Math.min(w, h) / 2 : Math.min(32, w * 0.14, h * 0.14)
    ctx.moveTo(r, 0)
    ctx.arcTo(w, 0, w, h, r)
    ctx.arcTo(w, h, 0, h, r)
    ctx.arcTo(0, h, 0, 0, r)
    ctx.arcTo(0, 0, w, 0, r)
  } else if (frame === 'arch') {
    const r = w / 2
    ctx.moveTo(0, h)
    ctx.lineTo(0, r)
    ctx.arc(w / 2, r, r, Math.PI, 0, false)
    ctx.lineTo(w, h)
  } else if (frame === 'hexagon') {
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 3
      const px = w / 2 + Math.cos(a) * (w / 2)
      const py = h / 2 + Math.sin(a) * (h / 2)
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
  } else if (frame === 'diamond') {
    ctx.moveTo(w / 2, 0)
    ctx.lineTo(w, h / 2)
    ctx.lineTo(w / 2, h)
    ctx.lineTo(0, h / 2)
  } else if (frame === 'star') {
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? 0.5 : 0.22
      const a = -Math.PI / 2 + (i * Math.PI) / 5
      const px = w / 2 + Math.cos(a) * w * rad
      const py = h / 2 + 0.04 * h + Math.sin(a) * h * rad * 1.05
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
  } else if (frame === 'heart') {
    ctx.moveTo(w / 2, h * 0.88)
    ctx.bezierCurveTo(w * 0.08, h * 0.62, 0, h * 0.25, w * 0.26, h * 0.12)
    ctx.bezierCurveTo(w * 0.42, h * 0.05, w * 0.5, h * 0.2, w / 2, h * 0.28)
    ctx.bezierCurveTo(w * 0.5, h * 0.2, w * 0.58, h * 0.05, w * 0.74, h * 0.12)
    ctx.bezierCurveTo(w, h * 0.25, w * 0.92, h * 0.62, w / 2, h * 0.88)
  } else {
    ctx.rect(0, 0, w, h)
  }
  ctx.closePath()
}

function ImageNode({ layer, common }: { layer: ImageLayer; common: CommonProps }) {
  const img = useImage(layer.src)
  const out = useMemo(
    () => (img ? processImage(img, layer.adjust, layer.flipX, !!layer.flipY) : undefined),
    [img, layer.adjust, layer.flipX, layer.flipY],
  )
  const crop = useMemo(() => {
    const c = layer.crop
    if (!out || !c || (!c.t && !c.r && !c.b && !c.l)) return undefined
    const nw = out.width
    const nh = out.height
    return { x: c.l * nw, y: c.t * nh, width: Math.max(1, nw * (1 - c.l - c.r)), height: Math.max(1, nh * (1 - c.t - c.b)) }
  }, [out, layer.crop])

  const frame = layer.frame && layer.frame !== 'none' ? layer.frame : null
  if (!frame) {
    return <KImage {...common} image={out} width={layer.width} height={layer.height} crop={crop} cornerRadius={layer.cornerRadius ?? 0} />
  }

  if (frame === 'polaroid') {
    const pad = Math.max(8, Math.round(layer.width * 0.065))
    const bot = Math.max(24, Math.round(layer.height * 0.2))
    const iw = Math.max(10, layer.width - pad * 2)
    const ih = Math.max(10, layer.height - pad - bot)
    return (
      <Group {...common} width={layer.width} height={layer.height}>
        <Rect width={layer.width} height={layer.height} fill="#ffffff" stroke="#e4e4e7" strokeWidth={1.5} cornerRadius={6} />
        <KImage image={out} x={pad} y={pad} width={iw} height={ih} crop={crop} />
      </Group>
    )
  }

  return (
    <Group
      {...common}
      width={layer.width}
      height={layer.height}
      clipFunc={(ctx) => clipFramePath(ctx, layer.width, layer.height, frame)}
    >
      <KImage image={out} width={layer.width} height={layer.height} crop={crop} />
    </Group>
  )
}

function VideoNode({ layer, common }: { layer: VideoLayer; common: CommonProps }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const kImgRef = useRef<Konva.Image | null>(null)
  const poster = useImage(layer.posterSrc)

  if (!canvasRef.current && typeof document !== 'undefined') {
    const c = document.createElement('canvas')
    c.width = 480
    c.height = 320
    canvasRef.current = c
  }

  useEffect(() => {
    if (!layer.motionSpec) return
    const spec = layer.motionSpec
    const playing = layer.playing !== false
    let raf = 0
    const t0 = performance.now()
    const tick = (now: number) => {
      const c = canvasRef.current
      if (c) {
        const ctx = c.getContext('2d')!
        drawMotionFrame(ctx, spec, c.width, c.height, playing ? (now - t0) / 1000 : 0.8)
        kImgRef.current?.getLayer()?.batchDraw()
      }
      if (playing) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [layer.motionSpec, layer.playing])

  return (
    <KImage
      ref={kImgRef}
      {...common}
      image={(layer.motionSpec ? canvasRef.current : poster) ?? undefined}
      width={layer.width}
      height={layer.height}
      cornerRadius={12}
    />
  )
}

function renderAdvancedTextCanvas(layer: TextLayer): HTMLCanvasElement {
  const dpr = 2
  const w = Math.max(8, Math.ceil(layer.width))
  const h = Math.max(8, Math.ceil(layer.height))
  const canvas = document.createElement('canvas')
  canvas.width = w * dpr
  canvas.height = h * dpr
  const ctx = canvas.getContext('2d')!
  ctx.scale(dpr, dpr)

  const dir = effectiveDir(layer)
  const isRtl = dir === 'rtl'
  ctx.direction = dir
  ctx.font = cssFont(layer)
  ctx.textBaseline = 'middle'

  const getFill = () => {
    if (layer.fillMode === 'gradient' && layer.gradient) {
      const a = (layer.gradient.angle * Math.PI) / 180
      const dx = Math.sin(a)
      const dy = -Math.cos(a)
      const len = (Math.abs(w * dx) + Math.abs(h * dy)) / 2
      const g = ctx.createLinearGradient(w / 2 - dx * len, h / 2 - dy * len, w / 2 + dx * len, h / 2 + dy * len)
      g.addColorStop(0, layer.gradient.from)
      g.addColorStop(1, layer.gradient.to)
      return g
    }
    return layer.fill
  }

  const textStr = displayText(layer)
  const lines = textStr.split(/\r?\n/)
  const curve = layer.curve ?? 0

  if (Math.abs(curve) > 1) {
    // Curved arc text rendering
    const singleLine = lines.join(' ')
    const chars = isRtl ? [...singleLine] : [...singleLine]
    const totalW = Math.max(20, ctx.measureText(singleLine).width + (!isRtl ? layer.letterSpacing * Math.max(0, chars.length - 1) : 0))
    const maxAngle = (Math.abs(curve) / 100) * Math.PI * 1.15
    const radius = Math.max(totalW / Math.max(0.15, maxAngle), layer.fontSize * 1.2)
    const cx = w / 2
    const up = curve > 0
    const cy = up ? h * 0.55 + radius - layer.fontSize * 0.25 : h * 0.45 - radius + layer.fontSize * 0.25
    const arcSpan = totalW / radius

    ctx.fillStyle = getFill()
    if (layer.strokeWidth && layer.strokeWidth > 0) {
      ctx.strokeStyle = layer.stroke || '#000000'
      ctx.lineWidth = layer.strokeWidth * 2
      ctx.lineJoin = 'round'
    }

    if (isRtl) {
      // For Urdu/Arabic cursive ligatures on curved paths, draw connected chunks or rotate along arc
      let cursor = 0
      const words = singleLine.split(/(\s+)/)
      const wordWidths = words.map((wd) => ctx.measureText(wd).width)
      const sumW = wordWidths.reduce((a, b) => a + b, 0)
      for (let i = 0; i < words.length; i++) {
        const ww = wordWidths[i]
        const frac = (cursor + ww / 2) / Math.max(1, sumW)
        const theta = up ? -Math.PI / 2 + (0.5 - frac) * arcSpan : Math.PI / 2 - (0.5 - frac) * arcSpan
        ctx.save()
        ctx.translate(cx + Math.cos(theta) * radius, cy + Math.sin(theta) * radius)
        ctx.rotate(up ? theta + Math.PI / 2 : theta - Math.PI / 2)
        ctx.textAlign = 'center'
        if (layer.strokeWidth && layer.strokeWidth > 0) ctx.strokeText(words[i], 0, 0)
        ctx.fillText(words[i], 0, 0)
        ctx.restore()
        cursor += ww
      }
    } else {
      let cursor = 0
      for (const ch of chars) {
        const cw = ctx.measureText(ch).width + layer.letterSpacing
        const frac = (cursor + cw / 2) / totalW
        const theta = up ? -Math.PI / 2 + (frac - 0.5) * arcSpan : Math.PI / 2 - (frac - 0.5) * arcSpan
        ctx.save()
        ctx.translate(cx + Math.cos(theta) * radius, cy + Math.sin(theta) * radius)
        ctx.rotate(up ? theta + Math.PI / 2 : theta - Math.PI / 2)
        ctx.textAlign = 'center'
        if (layer.strokeWidth && layer.strokeWidth > 0) ctx.strokeText(ch, 0, 0)
        ctx.fillText(ch, 0, 0)
        ctx.restore()
        cursor += cw
      }
    }
    return canvas
  }

  // Straight multi-line rendering (handles Gradient fill + crisp RTL Urdu Nastaliq)
  const isUrdu = /Nastaliq|Gulzar/i.test(layer.fontFamily)
  const lh = Math.max(layer.lineHeight, isUrdu ? 1.55 : layer.lineHeight) * layer.fontSize
  const totalBlockH = lines.length * lh
  const startY = (h - totalBlockH) / 2 + lh / 2
  const padX = isUrdu ? 8 : 3
  const anchorX = layer.align === 'center' ? w / 2 : layer.align === 'right' ? w - padX : padX
  ctx.textAlign = layer.align

  ctx.fillStyle = getFill()
  if (layer.strokeWidth && layer.strokeWidth > 0) {
    ctx.strokeStyle = layer.stroke || '#000000'
    ctx.lineWidth = layer.strokeWidth * 2
    ctx.lineJoin = 'round'
  }

  lines.forEach((line, idx) => {
    const y = startY + idx * lh
    if (!isRtl && Math.abs(layer.letterSpacing) > 0.25) {
      const chars = [...line]
      const totalLineW = ctx.measureText(line).width + layer.letterSpacing * Math.max(0, chars.length - 1)
      let cx = layer.align === 'center' ? w / 2 - totalLineW / 2 : layer.align === 'right' ? w - padX - totalLineW : padX
      ctx.textAlign = 'left'
      for (const ch of chars) {
        if (layer.strokeWidth && layer.strokeWidth > 0) ctx.strokeText(ch, cx, y)
        ctx.fillText(ch, cx, y)
        cx += ctx.measureText(ch).width + layer.letterSpacing
      }
      ctx.textAlign = layer.align
    } else {
      if (layer.strokeWidth && layer.strokeWidth > 0) ctx.strokeText(line, anchorX, y)
      ctx.fillText(line, anchorX, y)
    }
    if (layer.underline) {
      const mw = ctx.measureText(line).width
      const ux = layer.align === 'center' ? w / 2 - mw / 2 : layer.align === 'right' ? w - padX - mw : padX
      const uy = y + layer.fontSize * 0.44
      ctx.fillRect(ux, uy, mw, Math.max(1.5, layer.fontSize * 0.06))
    }
  })

  return canvas
}

function TextNode({ layer, common, fontTick, onEdit }: { layer: TextLayer; common: CommonProps; fontTick: number; onEdit: () => void }) {
  const img = useImage(layer.raster)
  const recolor = layer.originalFill && layer.fill.toLowerCase() !== layer.originalFill.toLowerCase()
  const out = useMemo(
    () => (img ? (recolor ? processImage(img, { tint: layer.fill, preserveShading: false, hue: 0, saturation: 0, brightness: 0 }) : img) : undefined),
    [img, recolor, layer.fill],
  )

  const dir = effectiveDir(layer)
  const needsCanvas = !layer.raster && (Math.abs(layer.curve ?? 0) > 1 || layer.fillMode === 'gradient' || dir === 'rtl')

  const canvasImg = useMemo(() => {
    if (!needsCanvas) return undefined
    void fontTick
    return renderAdvancedTextCanvas(layer)
  }, [needsCanvas, layer, fontTick])

  if (layer.raster) {
    return <KImage {...common} image={out} width={layer.width} height={layer.height} onDblClick={onEdit} onDblTap={onEdit} />
  }
  if (needsCanvas && canvasImg) {
    return <KImage {...common} image={canvasImg} width={layer.width} height={layer.height} onDblClick={onEdit} onDblTap={onEdit} />
  }
  return (
    <KText
      {...common}
      text={displayText(layer)}
      width={layer.width}
      fontSize={layer.fontSize}
      fontFamily={layer.fontFamily}
      fontStyle={fontStyleOf(layer)}
      textDecoration={layer.underline ? 'underline' : ''}
      fill={layer.fill}
      stroke={layer.strokeWidth ? layer.stroke : undefined}
      strokeWidth={layer.strokeWidth ?? 0}
      fillAfterStrokeEnabled
      align={layer.align}
      letterSpacing={dir === 'rtl' ? 0 : layer.letterSpacing}
      lineHeight={layer.lineHeight}
      wrap="none"
      onDblClick={onEdit}
      onDblTap={onEdit}
    />
  )
}

function ShapeNode({ layer, common }: { layer: ShapeLayer; common: CommonProps }) {
  const gradProps = useMemo(() => {
    if (!layer.gradient) return { fill: layer.fill }
    const w = layer.width
    const h = layer.height
    const a = (layer.gradient.angle * Math.PI) / 180
    const dx = Math.sin(a)
    const dy = -Math.cos(a)
    const len = (Math.abs(w * dx) + Math.abs(h * dy)) / 2
    return {
      fillLinearGradientStartPoint: { x: w / 2 - dx * len, y: h / 2 - dy * len },
      fillLinearGradientEndPoint: { x: w / 2 + dx * len, y: h / 2 + dy * len },
      fillLinearGradientColorStops: [0, layer.gradient.from, 1, layer.gradient.to],
    }
  }, [layer.gradient, layer.fill, layer.width, layer.height])

  return (
    <Shape
      {...common}
      width={layer.width}
      height={layer.height}
      {...gradProps}
      stroke={layer.strokeWidth > 0 ? layer.stroke : undefined}
      strokeWidth={layer.strokeWidth}
      sceneFunc={(ctx, shape) => {
        const w = shape.width()
        const h = shape.height()
        ctx.beginPath()
        if (layer.shape === 'rect' || layer.shape === 'line' || layer.shape === 'pill') {
          const r = layer.shape === 'pill' ? Math.min(w, h) / 2 : Math.min(layer.cornerRadius, w / 2, h / 2)
          ctx.moveTo(r, 0)
          ctx.arcTo(w, 0, w, h, r)
          ctx.arcTo(w, h, 0, h, r)
          ctx.arcTo(0, h, 0, 0, r)
          ctx.arcTo(0, 0, w, 0, r)
        } else if (layer.shape === 'ellipse') {
          ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2, false)
        } else if (layer.shape === 'triangle') {
          ctx.moveTo(w / 2, 0)
          ctx.lineTo(w, h)
          ctx.lineTo(0, h)
        } else if (layer.shape === 'diamond') {
          ctx.moveTo(w / 2, 0)
          ctx.lineTo(w, h / 2)
          ctx.lineTo(w / 2, h)
          ctx.lineTo(0, h / 2)
        } else if (layer.shape === 'polygon') {
          for (let i = 0; i < 6; i++) {
            const a = -Math.PI / 2 + (i * Math.PI) / 3
            const px = w / 2 + Math.cos(a) * (w / 2)
            const py = h / 2 + Math.sin(a) * (h / 2)
            if (i === 0) ctx.moveTo(px, py)
            else ctx.lineTo(px, py)
          }
        } else if (layer.shape === 'heart') {
          ctx.moveTo(w / 2, h * 0.88)
          ctx.bezierCurveTo(w * 0.08, h * 0.62, 0, h * 0.25, w * 0.26, h * 0.12)
          ctx.bezierCurveTo(w * 0.42, h * 0.05, w * 0.5, h * 0.2, w / 2, h * 0.28)
          ctx.bezierCurveTo(w * 0.5, h * 0.2, w * 0.58, h * 0.05, w * 0.74, h * 0.12)
          ctx.bezierCurveTo(w, h * 0.25, w * 0.92, h * 0.62, w / 2, h * 0.88)
        } else if (layer.shape === 'arrow') {
          ctx.moveTo(0, h * 0.28)
          ctx.lineTo(w * 0.58, h * 0.28)
          ctx.lineTo(w * 0.58, 0)
          ctx.lineTo(w, h * 0.5)
          ctx.lineTo(w * 0.58, h)
          ctx.lineTo(w * 0.58, h * 0.72)
          ctx.lineTo(0, h * 0.72)
        } else if (layer.shape === 'bubble') {
          const r = Math.min(20, w * 0.14, h * 0.14)
          const bh = h * 0.78
          ctx.moveTo(r, 0)
          ctx.arcTo(w, 0, w, bh, r)
          ctx.arcTo(w, bh, 0, bh, r)
          ctx.lineTo(w * 0.42, bh)
          ctx.lineTo(w * 0.22, h)
          ctx.lineTo(w * 0.25, bh)
          ctx.arcTo(0, bh, 0, 0, r)
          ctx.arcTo(0, 0, w, 0, r)
        } else if (layer.shape === 'badge') {
          const pts = 24
          for (let i = 0; i < pts; i++) {
            const rad = i % 2 === 0 ? 0.5 : 0.42
            const a = (i * Math.PI * 2) / pts
            const px = w / 2 + Math.cos(a) * w * rad
            const py = h / 2 + Math.sin(a) * h * rad
            if (i === 0) ctx.moveTo(px, py)
            else ctx.lineTo(px, py)
          }
        } else {
          for (let i = 0; i < 10; i++) {
            const r = i % 2 === 0 ? 0.5 : 0.21
            const a = -Math.PI / 2 + (i * Math.PI) / 5
            const px = w / 2 + Math.cos(a) * w * r
            const py = h / 2 + 0.04 * h + Math.sin(a) * h * r * 1.05
            if (i === 0) ctx.moveTo(px, py)
            else ctx.lineTo(px, py)
          }
        }
        ctx.closePath()
        ctx.fillStrokeShape(shape)
      }}
    />
  )
}
