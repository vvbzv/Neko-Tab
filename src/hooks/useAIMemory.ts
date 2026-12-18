import { useCallback, useEffect, useState } from 'react'
import type { AIMemory } from '../types'

const STORAGE_KEY = 'neko-ai-memories'

let writeChain: Promise<void> = Promise.resolve()

// Serialize read-modify-write operations so concurrent callers don't lose updates
function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = writeChain.then(task)
  writeChain = run.then(() => undefined, () => undefined)
  return run
}

async function read(): Promise<AIMemory[]> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    const stored = await chrome.storage.local.get(STORAGE_KEY)
    return (stored[STORAGE_KEY] ?? []) as AIMemory[]
  }
  const raw = localStorage.getItem(STORAGE_KEY)
  return raw ? JSON.parse(raw) : []
}

async function write(memories: AIMemory[]): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.set({ [STORAGE_KEY]: memories })
    return
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(memories))
}

export function useAIMemory() {
  const [memories, setMemories] = useState<AIMemory[]>([])

  useEffect(() => {
    let cancelled = false
    read().then(data => {
      if (!cancelled) setMemories(data)
    })
    return () => { cancelled = true }
  }, [])

  const saveMemory = useCallback((keyword: string, url: string, source: AIMemory['source']) => {
    return enqueueWrite(async () => {
      const existing = await read()
      const idx = existing.findIndex(m => m.keyword === keyword)
      const entry: AIMemory = {
        keyword,
        url,
        usageCount: idx >= 0 ? existing[idx].usageCount + 1 : 1,
        lastUsed: Date.now(),
        source,
      }
      const updated = idx >= 0
        ? [...existing.slice(0, idx), entry, ...existing.slice(idx + 1)]
        : [...existing, entry]
      await write(updated)
      setMemories(updated)
      return entry
    })
  }, [])

  const deleteMemory = useCallback((keyword: string) => {
    return enqueueWrite(async () => {
      const existing = await read()
      const updated = existing.filter(m => m.keyword !== keyword)
      await write(updated)
      setMemories(updated)
    })
  }, [])

  const updateMemory = useCallback((keyword: string, updates: Partial<AIMemory>) => {
    return enqueueWrite(async () => {
      const existing = await read()
      const idx = existing.findIndex(m => m.keyword === keyword)
      if (idx < 0) return
      const updated = [...existing]
      updated[idx] = { ...updated[idx], ...updates }
      await write(updated)
      setMemories(updated)
    })
  }, [])

  const clearAll = useCallback(() => {
    return enqueueWrite(async () => {
      await write([])
      setMemories([])
    })
  }, [])

  return { memories, saveMemory, deleteMemory, updateMemory, clearAll }
}
