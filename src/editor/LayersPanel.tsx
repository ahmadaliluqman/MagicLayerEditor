import { Eye, EyeOff, Film, GripVertical, Image as ImageIcon, Lock, LockOpen, Search, Shapes, Smile, Stamp, Type } from 'lucide-react'
import { useMemo, useState } from 'react'
import { effectiveDir } from '../lib/text'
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
  if (l.type === 'video') return Film
  if (l.kind === 'logo') return Stamp
  if (l.kind === 'icon') return Smile
  if (l.kind === 'shape') return Shapes
  return ImageIcon
}

export default function LayersPanel({ layers, selectedIds, onSelect, onHover, onUpdate, onMove }: Props) {
  const [dragId, setDragId] = useState<string | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const ordered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const rev = [...layers].reverse()
    return q ? rev.filter((l) => l.name.toLowerCase().includes(q) || (l.type === 'text' && l.text.toLowerCase().includes(q))) : rev
  }, [layers, query])
  const detected = layers.filter((l) => l.detected).length

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-zinc-100 px-4 pb-3 pt-4">
        <h2 className="text-[13px] font-semibold text-zinc-900">Layers</h2>
        <p className="mt-0.5 text-[12px] text-zinc-500">
          {layers.length} layers{detected ? ` · ${detected} Magic Layers` : ''}
        </p>
        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter layers..."
            className="h-7.5 w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-8 pr-2.5 text-[12px] text-zinc-800 outline-none focus:border-[#146ef5] focus:bg-white"
          />
        </div>
      </div>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-2 py-2" onDragLeave={() => setOverIndex(null)}>
        {ordered.map((l, visualIndex) => {
          const Icon = iconFor(l)
          const active = selectedIds.includes(l.id)
          const actualIdx = layers.findIndex((x) => x.id === l.id)
          return (
            <li
              key={l.id}
              draggable={editing !== l.id && !query}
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
                if (dragId && dragId !== l.id && actualIdx >= 0) onMove(dragId, actualIdx)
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
                active ? 'bg-blue-50 text-blue-950' : 'text-zinc-700 hover:bg-zinc-50'
              } ${dragId === l.id ? 'opacity-40' : ''} ${!l.visible ? 'text-zinc-400' : ''}`}
            >
              {overIndex === visualIndex && dragId && dragId !== l.id && (
                <span className="absolute inset-x-1 -top-px h-0.5 rounded bg-[#146ef5]" />
              )}
              <GripVertical className="h-3.5 w-3.5 shrink-0 text-zinc-300 opacity-0 group-hover:opacity-100" />
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${
                  active
                    ? 'border-indigo-200 bg-white text-indigo-600'
                    : l.type === 'text'
                      ? 'border-zinc-200 bg-blue-50/50 text-[#146ef5]'
                      : l.type === 'shape'
                        ? 'border-zinc-200 bg-teal-50/50 text-teal-600'
                        : l.type === 'video'
                          ? 'border-zinc-200 bg-rose-50/50 text-rose-600'
                          : l.kind === 'photo' || l.kind === 'upload'
                            ? 'border-zinc-200 bg-amber-50/50 text-amber-600'
                            : 'border-zinc-200 bg-violet-50/50 text-violet-600'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </span>
              {editing === l.id ? (
                <input
                  autoFocus
                  defaultValue={l.name}
                  className="h-7 min-w-0 flex-1 rounded border border-[#146ef5] bg-white px-1.5 text-[13px] outline-none"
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
              {l.type === 'text' && effectiveDir(l) === 'rtl' && (
                <span className="shrink-0 text-[9px] font-semibold text-emerald-700">RTL</span>
              )}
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
        {ordered.length === 0 && (
          <li className="mx-2 rounded-lg border border-dashed border-zinc-200 p-4 text-center text-[12px] text-zinc-500">
            {query ? 'No layers match your filter.' : 'No layers yet. Add text, elements, or uploads from the left bar.'}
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
