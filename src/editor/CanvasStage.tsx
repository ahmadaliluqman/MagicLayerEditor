import type Konva from 'konva'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Image as KImage, Layer as KLayer, Line, Rect, Shape, Stage, Text as KText, Transformer } from 'react-konva'
import { fontStyleOf } from '../lib/text'
import type { Background, Doc, ImageLayer, Layer, ShapeLayer, TextLayer } from '../lib/types'
import { processImage, useImage } from './imaging'

const ACCENT = '#7c3aed'

type Props = {
  doc: Doc
  zoom: number
  selectedId: string | null
  hoveredId: string | null
  compare: boolean
  stageRef: RefObject<Konva.Stage | null>
  overlayRef: RefObject<Konva.Layer | null>
  onSelect: (id: string | null) => void
  onChange: (id: string, fn: (l: Layer) => Layer) => void
  onTextEdit: (id: string) => void
}

type Guide = { orientation: 'v' | 'h'; pos: number }

export default function CanvasStage(p: Props) {
  const { doc, zoom } = p
  const trRef = useRef<Konva.Transformer>(null)
  const [guides, setGuides] = useState<Guide[]>([])
  const selected = doc.layers.find((l) => l.id === p.selectedId) ?? null
  const hovered = doc.layers.find((l) => l.id === p.hoveredId && l.id !== p.selectedId) ?? null

  useEffect(() => {
    const tr = trRef.current
    const stage = p.stageRef.current
    if (!tr || !stage) return
    const node = selected && selected.visible && !selected.locked ? stage.findOne('#' + selected.id) : null
    tr.nodes(node ? [node] : [])
    tr.getLayer()?.batchDraw()
  })

  // redraw once web fonts finish loading so live text renders with the right face
  useEffect(() => {
    const redraw = () => p.stageRef.current?.batchDraw()
    document.fonts.addEventListener('loadingdone', redraw)
    return () => document.fonts.removeEventListener('loadingdone', redraw)
  }, [p.stageRef])

  const snap = (node: Konva.Node, l: Layer) => {
    if (l.rotation % 360 !== 0) return
    const thr = 6 / zoom
    const next: Guide[] = []
    const w = l.width
    const h = l.height
    const xs = [
      { target: doc.width / 2, offset: w / 2 },
      { target: 0, offset: 0 },
      { target: doc.width, offset: w },
    ]
    for (const s of xs)
      if (Math.abs(node.x() + s.offset - s.target) < thr) {
        node.x(s.target - s.offset)
        next.push({ orientation: 'v', pos: s.target })
        break
      }
    const ys = [
      { target: doc.height / 2, offset: h / 2 },
      { target: 0, offset: 0 },
      { target: doc.height, offset: h },
    ]
    for (const s of ys)
      if (Math.abs(node.y() + s.offset - s.target) < thr) {
        node.y(s.target - s.offset)
        next.push({ orientation: 'h', pos: s.target })
        break
      }
    setGuides((g) => (g.length === next.length && g.every((x, i) => x.pos === next[i].pos && x.orientation === next[i].orientation) ? g : next))
  }

  const common = (l: Layer) => ({
    id: l.id,
    x: l.x,
    y: l.y,
    rotation: l.rotation,
    opacity: l.opacity,
    visible: l.visible,
    draggable: !l.locked,
    onMouseDown: (e: Konva.KonvaEventObject<MouseEvent>) => {
      e.cancelBubble = true
      p.onSelect(l.id)
    },
    onTouchStart: (e: Konva.KonvaEventObject<TouchEvent>) => {
      e.cancelBubble = true
      p.onSelect(l.id)
    },
    onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => snap(e.target, l),
    onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
      setGuides([])
      const n = e.target
      p.onChange(l.id, (cur) => ({ ...cur, x: n.x(), y: n.y() }))
    },
    onTransformEnd: (e: Konva.KonvaEventObject<Event>) => {
      const n = e.target
      const sx = n.scaleX()
      const sy = n.scaleY()
      n.scaleX(1)
      n.scaleY(1)
      p.onChange(l.id, (cur) => {
        const base = { ...cur, x: n.x(), y: n.y(), rotation: n.rotation() }
        if (cur.type === 'text') {
          const t = base as TextLayer
          return {
            ...t,
            fontSize: Math.max(4, Math.round(cur.fontSize * sy * 10) / 10),
            width: cur.width * sx,
            height: cur.height * sy,
          }
        }
        return { ...base, width: Math.max(4, cur.width * sx), height: Math.max(4, cur.height * sy) } as Layer
      })
    },
  })

  const transformerProps = useMemo(() => {
    if (!selected) return {}
    if (selected.type === 'shape')
      return { keepRatio: false, enabledAnchors: ['top-left', 'top-center', 'top-right', 'middle-right', 'middle-left', 'bottom-left', 'bottom-center', 'bottom-right'] }
    return { keepRatio: true, enabledAnchors: ['top-left', 'top-right', 'bottom-left', 'bottom-right'] }
  }, [selected])

  return (
    <Stage
      ref={p.stageRef}
      width={Math.round(doc.width * zoom)}
      height={Math.round(doc.height * zoom)}
      onMouseDown={(e) => {
        if (e.target === e.target.getStage() || e.target.name() === 'bg') p.onSelect(null)
      }}
      onTouchStart={(e) => {
        if (e.target === e.target.getStage() || e.target.name() === 'bg') p.onSelect(null)
      }}
    >
      <KLayer scaleX={zoom} scaleY={zoom}>
        <BackgroundNode bg={doc.background} w={doc.width} h={doc.height} />
        {doc.layers.map((l) => {
          const c = common(l)
          if (l.type === 'image') return <ImageNode key={l.id} layer={l} common={c} />
          if (l.type === 'shape') return <ShapeNode key={l.id} layer={l} common={c} />
          return <TextNode key={l.id} layer={l} common={c} onEdit={() => p.onTextEdit(l.id)} />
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
        {selected && selected.locked && selected.visible && (
          <Rect
            x={selected.x}
            y={selected.y}
            width={selected.width}
            height={selected.height}
            rotation={selected.rotation}
            stroke="#a1a1aa"
            strokeWidth={1.5 / zoom}
            listening={false}
          />
        )}
        {guides.map((g, i) =>
          g.orientation === 'v' ? (
            <Line key={i} points={[g.pos, 0, g.pos, doc.height]} stroke="#ec4899" strokeWidth={1 / zoom} listening={false} />
          ) : (
            <Line key={i} points={[0, g.pos, doc.width, g.pos]} stroke="#ec4899" strokeWidth={1 / zoom} listening={false} />
          ),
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
          boundBoxFunc={(oldBox, newBox) => (Math.abs(newBox.width) < 6 || Math.abs(newBox.height) < 6 ? oldBox : newBox)}
        />
      </KLayer>
    </Stage>
  )
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CommonProps = Record<string, any>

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
    // cover crop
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

function ImageNode({ layer, common }: { layer: ImageLayer; common: CommonProps }) {
  const img = useImage(layer.src)
  const out = useMemo(() => (img ? processImage(img, layer.adjust, layer.flipX) : undefined), [img, layer.adjust, layer.flipX])
  return <KImage {...common} image={out} width={layer.width} height={layer.height} />
}

function TextNode({ layer, common, onEdit }: { layer: TextLayer; common: CommonProps; onEdit: () => void }) {
  const img = useImage(layer.raster)
  const recolor = layer.originalFill && layer.fill.toLowerCase() !== layer.originalFill.toLowerCase()
  const out = useMemo(
    () =>
      img
        ? recolor
          ? processImage(img, { tint: layer.fill, preserveShading: false, hue: 0, saturation: 0, brightness: 0 })
          : img
        : undefined,
    [img, recolor, layer.fill],
  )
  if (layer.raster)
    return <KImage {...common} image={out} width={layer.width} height={layer.height} onDblClick={onEdit} onDblTap={onEdit} />
  return (
    <KText
      {...common}
      text={layer.text}
      width={layer.width}
      fontSize={layer.fontSize}
      fontFamily={layer.fontFamily}
      fontStyle={fontStyleOf(layer)}
      textDecoration={layer.underline ? 'underline' : ''}
      fill={layer.fill}
      align={layer.align}
      letterSpacing={layer.letterSpacing}
      lineHeight={layer.lineHeight}
      wrap="none"
      onDblClick={onEdit}
      onDblTap={onEdit}
    />
  )
}

function ShapeNode({ layer, common }: { layer: ShapeLayer; common: CommonProps }) {
  return (
    <Shape
      {...common}
      width={layer.width}
      height={layer.height}
      fill={layer.fill}
      stroke={layer.strokeWidth > 0 ? layer.stroke : undefined}
      strokeWidth={layer.strokeWidth}
      sceneFunc={(ctx, shape) => {
        const w = shape.width()
        const h = shape.height()
        ctx.beginPath()
        if (layer.shape === 'rect') {
          const r = Math.min(layer.cornerRadius, w / 2, h / 2)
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
