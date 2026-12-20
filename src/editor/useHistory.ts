import { useCallback, useRef, useState } from 'react'

/** Undo/redo history. Commits sharing a `key` within one second are coalesced (slider drags, typing). */
export function useHistory<T>(initial: T) {
  const [state, setState] = useState({ past: [] as T[], present: initial, future: [] as T[] })
  const last = useRef<{ key?: string; t: number }>({ t: 0 })

  const commit = useCallback((fn: (prev: T) => T, key?: string) => {
    const now = Date.now()
    const coalesce = !!key && last.current.key === key && now - last.current.t < 1000
    last.current = { key, t: now }
    setState((s) => {
      const next = fn(s.present)
      if (next === s.present) return s
      return coalesce
        ? { ...s, present: next, future: [] }
        : { past: [...s.past.slice(-100), s.present], present: next, future: [] }
    })
  }, [])

  const undo = useCallback(() => {
    last.current = { t: 0 }
    setState((s) =>
      s.past.length ? { past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future] } : s,
    )
  }, [])

  const redo = useCallback(() => {
    last.current = { t: 0 }
    setState((s) => (s.future.length ? { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) } : s))
  }, [])

  return {
    present: state.present,
    commit,
    undo,
    redo,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
  }
}
