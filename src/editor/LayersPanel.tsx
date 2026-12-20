import { Eye, EyeOff, GripVertical, Image as ImageIcon, Lock, LockOpen, Shapes, Smile, Sparkles, Stamp, Type } from 'lucide-react'
import { useState } from 'react'
import type { Layer } from '../lib/types'

type Props = {
  layers: Layer[]
  selectedIds: string[]
  onSelect: (id: string, additive: boolean) => void
  onHover: (id: string | null) => void
  onUpdate: (id: string, fn: (l: Layer) => Layer) => void
  onMove: (id: string, toIndex: number) => void
}

const iconFor = (l: Layer) => {
  if (l.type === 'text') return Type
  if (l.type === 'shape') return Shapes
  if (l.kind === 'logo') return Stamp
  if (l.kind === 'icon') return Smile
  if (l.kind === 'shape') return Shapes
  return ImageIcon
}

export default function LayersPanel({ layers, selectedIds, onSelect, onHover, onUpdate, onMove }: Props) {
  const [dragId, setDragId] = useState<string | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const ordered = [...layers].reverse()
  const detected = layers.filter((l) => l.detected).length

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pb-3 pt-4">
        <h2 className="text-[13px] font-semibold text-zinc-900">Layers</h2>
        <p className="mt-0.5 text-[12px] text-zinc-500">
          {layers.length} layers{detected ? ` · ${detected} found by Magic Layers` : ''}
        </p>
      </div>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-4" onDragLeave={() => setOverIndex(null)}>
        {ordered.map((l, visualIndex) => {
          const Icon = iconFor(l)
          const active = selectedIds.includes(l.id)
          return (
            <li
              key={l.id}
              draggable={editing !== l.id}
              onDragStart={(e) => {
                setDragId(l.id)
                e.dataTransfer.effectAllowed = 'move'
              }}
              onDragOver={(e) => {
                e.preventDefault()
                setOverIndex(visualIndex)
              }}
              onDrop={(e) => {
                e.preventDefault()
                if (dragId && dragId !== l.id) onMove(dragId, layers.length - 1 - visualIndex)
                setDragId(null)
                setOverIndex(null)
              }}
              onDragEnd={() => {
                setDragId(null)
                setOverIndex(null)
              }}
              onMouseEnter={() => onHover(l.id)}
              onMouseLeave={() => onHover(null)}
              onClick={(e) => onSelect(l.id, e.shiftKey || e.metaKey || e.ctrlKey)}
              className={`group relative flex h-10 cursor-pointer items-center gap-2 rounded-lg pl-1 pr-1.5 text-[13px] transition-colors ${
                active ? 'bg-violet-50 text-violet-900' : 'text-zinc-700 hover:bg-zinc-50'
              } ${dragId === l.id ? 'opacity-40' : ''} ${!l.visible ? 'text-zinc-400' : ''}`}
            >
              {overIndex === visualIndex && dragId && dragId !== l.id && (
                <span className="absolute inset-x-1 -top-px h-0.5 rounded bg-violet-500" />
              )}
              <GripVertical className="h-3.5 w-3.5 shrink-0 text-zinc-300 opacity-0 group-hover:opacity-100" />
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${
                  active ? 'border-violet-200 bg-white text-violet-600' : 'border-zinc-200 bg-white text-zinc-500'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </span>
              {editing === l.id ? (
                <input
                  autoFocus
                  defaultValue={l.name}
                  className="h-7 min-w-0 flex-1 rounded border border-violet-300 bg-white px-1.5 text-[13px] outline-none"
                  onClick={(e) => e.stopPropagation()}
                  onBlur={(e) => {
                    const name = e.target.value.trim()
                    if (name) onUpdate(l.id, (x) => ({ ...x, name }))
                    setEditing(null)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                    if (e.key === 'Escape') setEditing(null)
                  }}
                />
              ) : (
                <span className="min-w-0 flex-1 truncate" onDoubleClick={() => setEditing(l.id)} title="Double-click to rename">
                  {l.name}
                </span>
              )}
              {l.detected && <Sparkles className="h-3 w-3 shrink-0 text-violet-400" aria-label="Detected layer" />}
              <button
                type="button"
                aria-label={l.locked ? 'Unlock layer' : 'Lock layer'}
                title={l.locked ? 'Unlock' : 'Lock'}
                onClick={(e) => {
                  e.stopPropagation()
                  onUpdate(l.id, (x) => ({ ...x, locked: !x.locked }))
                }}
                className={`rounded p-1 hover:bg-white ${l.locked ? 'text-zinc-600' : 'text-zinc-400 opacity-0 group-hover:opacity-100'}`}
              >
                {l.locked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                aria-label={l.visible ? 'Hide layer' : 'Show layer'}
                title={l.visible ? 'Hide' : 'Show'}
                onClick={(e) => {
                  e.stopPropagation()
                  onUpdate(l.id, (x) => ({ ...x, visible: !x.visible }))
                }}
                className={`rounded p-1 hover:bg-white ${l.visible ? 'text-zinc-400 opacity-0 group-hover:opacity-100' : 'text-zinc-500'}`}
              >
                {l.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              </button>
            </li>
          )
        })}
        {layers.length === 0 && (
          <li className="mx-2 rounded-lg border border-dashed border-zinc-200 p-4 text-center text-[12px] text-zinc-500">
            No layers yet. Add text, shapes or images from the Add tab.
          </li>
        )}
        <li className="mt-2 flex h-10 items-center gap-2 rounded-lg px-1 pl-6 text-[13px] text-zinc-500">
          <span className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 bg-zinc-50">
            <ImageIcon className="h-3.5 w-3.5" />
          </span>
          Background
        </li>
      </ul>
    </div>
  )
}
