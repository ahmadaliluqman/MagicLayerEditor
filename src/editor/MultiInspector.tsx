import { Combine, Copy, Trash2, Type } from 'lucide-react'
import type { Layer } from '../lib/types'
import AlignBar, { type AlignKind } from './AlignBar'
import { Button, Label, Section, Slider } from './ui'

type Props = {
  layers: Layer[]
  onAlign: (k: AlignKind) => void
  onDistribute: (axis: 'h' | 'v') => void
  onMerge: () => void
  onMergeText: () => void
  onDuplicate: () => void
  onDelete: () => void
  onOpacity: (v: number) => void
}

export default function MultiInspector({ layers, onAlign, onDistribute, onMerge, onMergeText, onDuplicate, onDelete, onOpacity }: Props) {
  const opacity = layers.reduce((a, l) => a + l.opacity, 0) / layers.length
  const textCount = layers.filter((l) => l.type === 'text').length
  return (
    <div>
      <div className="border-b border-zinc-100 px-4 py-3">
        <div className="text-[11px] font-medium text-zinc-500">Selection</div>
        <div className="text-[13px] font-semibold text-zinc-900">{layers.length} layers selected</div>
      </div>
      <Section title="Align & distribute">
        <AlignBar onAlign={onAlign} onDistribute={layers.length > 2 ? onDistribute : undefined} target="selection" />
        <p className="text-[11px] text-zinc-400">Shift-click or drag a box on the canvas to adjust selection.</p>
      </Section>
      <Section title="Correct Detections & Combine">
        {textCount >= 2 && (
          <Button onClick={onMergeText} className="w-full border-violet-200 bg-violet-50 text-violet-800 hover:bg-violet-100">
            <Type className="h-4 w-4" /> Merge {textCount} text blocks
          </Button>
        )}
        <Button onClick={onMerge} className="w-full">
          <Combine className="h-4 w-4" /> Merge into graphic layer
        </Button>
        <p className="text-[11px] leading-snug text-zinc-400">
          {textCount >= 2
            ? 'Combine split text blocks into one editable paragraph, or flatten into a single graphic.'
            : 'Use this when Magic Layers split one element into several pieces.'}
        </p>
      </Section>
      <Section title="Appearance">
        <Slider label="Opacity" value={opacity * 100} min={0} max={100} onChange={(v) => onOpacity(v / 100)} format={(v) => `${Math.round(v)}%`} />
      </Section>
      <Section title="Actions">
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={onDuplicate}>
            <Copy className="h-4 w-4" /> Duplicate
          </Button>
          <Button variant="danger" onClick={onDelete}>
            <Trash2 className="h-4 w-4" /> Delete
          </Button>
        </div>
        <Label>Shortcuts: Ctrl+C / Ctrl+V copy & paste, Ctrl+E merge.</Label>
      </Section>
    </div>
  )
}
