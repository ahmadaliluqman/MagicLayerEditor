import { uid, type Doc } from './types'

export type SavedProjectMeta = {
  id: string
  name: string
  width: number
  height: number
  layerCount: number
  pageCount?: number
  updatedAt: number
  thumbnail: string
}

export type SavedProject = SavedProjectMeta & {
  doc: Doc
}

const DB_NAME = 'strata-studio-db'
const STORE = 'projects'
const DB_VERSION = 1

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        const s = db.createObjectStore(STORE, { keyPath: 'id' })
        s.createIndex('updatedAt', 'updatedAt', { unique: false })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function listProjects(): Promise<SavedProjectMeta[]> {
  try {
    const db = await openDB()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const req = tx.objectStore(STORE).getAll()
      req.onsuccess = () => {
        const items = (req.result as SavedProject[]).map(({ doc: _doc, ...meta }) => meta)
        items.sort((a, b) => b.updatedAt - a.updatedAt)
        resolve(items)
      }
      req.onerror = () => reject(req.error)
    })
  } catch {
    return []
  }
}

export async function getProject(id: string): Promise<SavedProject | null> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).get(id)
    req.onsuccess = () => resolve((req.result as SavedProject) ?? null)
    req.onerror = () => reject(req.error)
  })
}

export async function saveProject(doc: Doc, thumbnail: string): Promise<SavedProjectMeta> {
  const db = await openDB()
  const id = doc.id || uid()
  const now = Date.now()
  const normalizedDoc: Doc = { ...doc, id, updatedAt: now }
  const entry: SavedProject = {
    id,
    name: doc.name || 'Untitled design',
    width: Math.round(doc.width * doc.exportScale),
    height: Math.round(doc.height * doc.exportScale),
    layerCount: doc.layers.length,
    pageCount: doc.pages?.length ?? 1,
    updatedAt: now,
    thumbnail,
    doc: normalizedDoc,
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(entry)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  const { doc: _d, ...meta } = entry
  return meta
}

export async function deleteProject(id: string): Promise<void> {
  const db = await openDB()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

export async function duplicateProject(id: string): Promise<SavedProject | null> {
  const existing = await getProject(id)
  if (!existing) return null
  const newId = uid()
  const now = Date.now()
  const copy: SavedProject = {
    ...existing,
    id: newId,
    name: `${existing.name} (Copy)`,
    updatedAt: now,
    doc: { ...existing.doc, id: newId, name: `${existing.name} (Copy)`, updatedAt: now },
  }
  const db = await openDB()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(copy)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  return copy
}
