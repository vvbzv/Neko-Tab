import { useState, useEffect, useCallback, useRef } from 'react'
import type { BookmarkCategory, Settings } from '../types'
import { CAT_ASCII } from '../components/ascii'

export const STORAGE_KEYS = {
  SETTINGS: 'startpage-settings',
  BOOKMARKS: 'startpage-bookmarks',
  BG_IMAGE: 'neko-bg-image',
  CALENDAR_CONNECTED: 'neko-calendar-connected',
  CALENDAR_LAST_EVENT: 'neko-calendar-last-event',
  GMAIL_CONNECTED: 'neko-gmail-connected',
  GMAIL_LAST_EMAILS: 'neko-gmail-last-emails',
  GMAIL_DIGEST: 'neko-gmail-digest',
  WEATHER_CACHE: 'nekotab-weather-cache',
} as const;

const DEFAULT_CATEGORIES: BookmarkCategory[] = [
  {
    id: '1',
    name: 'Design',
    bookmarks: [
      { id: '1-1', title: 'Dribbble', url: 'https://dribbble.com' },
      { id: '1-2', title: 'Behance', url: 'https://behance.net' },
      { id: '1-3', title: 'Figma', url: 'https://figma.com' },
    ]
  },
  {
    id: '2',
    name: 'Dev',
    bookmarks: [
      { id: '2-1', title: 'GitHub', url: 'https://github.com' },
      { id: '2-2', title: 'Stack Overflow', url: 'https://stackoverflow.com' },
      { id: '2-3', title: 'MDN', url: 'https://developer.mozilla.org' },
    ]
  },
  {
    id: '3',
    name: 'Socials',
    bookmarks: [
      { id: '3-1', title: 'X', url: 'https://x.com' },
      { id: '3-2', title: 'Reddit', url: 'https://reddit.com' },
      { id: '3-3', title: 'LinkedIn', url: 'https://linkedin.com' },
    ]
  },
  {
    id: '4',
    name: 'Entertainment',
    bookmarks: [
      { id: '4-1', title: 'YouTube', url: 'https://youtube.com' },
      { id: '4-2', title: 'Netflix', url: 'https://netflix.com' },
      { id: '4-3', title: 'Spotify', url: 'https://spotify.com' },
    ]
  },
]

const DEFAULT_SETTINGS: Settings = {
  userName: 'User',
  showGreeting: true,
  showClock: true,
  showWeather: false,
  showStatusBar: true,
  showTabCounter: true,
  theme: 'carbon',
  customThemes: [],
  clockFormat: '24h',
  bgDim: 40,
  bgBlur: 0,
  showDailyGoal: true,
  showGitHubStreak: false,
  githubUsername: '',
  weather: { enabled: false, location: null },
  showRssTicker: false,
  rssFeeds: [],
  font: 'JetBrains Mono',
  fontWeight: 400,
  textColors: { primary: null, secondary: null },
  asciiArtSource: 'cat',
  customAsciiArt: CAT_ASCII,
  asciiArt: CAT_ASCII,
  showChromeTab: false,
  showBookmarks: true,
  showFrequentlyVisited: true,
  showAsciiArt: true,
  connectors: {},
  startupSitesEnabled: false,
  typingWordCount: 50,
  typingDailyGoal: 5,
  typingTimeLimit: 60,
}

// The palette's content script runs inside websites, whose localStorage and <html> belong to the site.
// Extension pages and the plain dev server (no chrome.runtime.id) own their storage.
const ownsPageStorage = () =>
  typeof chrome === 'undefined' || !chrome.runtime?.id || location.protocol.endsWith('-extension:')

export function useLocalStorage<T>(key: string, defaultValue: T): [T, (value: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    if (!ownsPageStorage()) return defaultValue
    try {
      const stored = localStorage.getItem(key)
      if (!stored) return defaultValue
      
      const parsed = JSON.parse(stored)
      // If it's a plain object (not an array), merge with default value to ensure new properties exist
      if (
        typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) &&
        typeof defaultValue === 'object' && defaultValue !== null && !Array.isArray(defaultValue)
      ) {
        const merged = { ...defaultValue, ...parsed }
        
        // Migration: If user has custom art but no source selection yet, default to 'custom'
        if (key === 'startpage-settings' && parsed.asciiArt && !parsed.asciiArtSource) {
          (merged as any).asciiArtSource = 'custom'
        }

        // Migration: Move Google Calendar settings to connectors namespace
        if (key === 'startpage-settings' && parsed.showGoogleCalendar !== undefined) {
          (merged as any).connectors = {
            ...(parsed.connectors || {}),
            'google-calendar': {
              enabled: parsed.showGoogleCalendar,
              lookahead: parsed.googleCalendarLookahead ?? 4320,
            },
          }
          delete (merged as any).showGoogleCalendar
          delete (merged as any).googleCalendarLookahead
        }
        
        return merged as T
      }
      return parsed
    } catch {
      return defaultValue
    }
  })

  const isFirstWrite = useRef(true)
  useEffect(() => {
    if (isFirstWrite.current) {
      isFirstWrite.current = false
      return
    }
    if (!ownsPageStorage()) return
    try {
      localStorage.setItem(key, JSON.stringify(value))
      window.dispatchEvent(new CustomEvent('neko-storage-sync', { detail: key }))
    } catch (e) {
      console.error(`Failed to save "${key}" to localStorage:`, e)
    }
  }, [key, value])

  // Cross-component sync: when another hook instance writes to the same key,
  // update this instance's state to match
  useEffect(() => {
    if (!ownsPageStorage()) return
    const syncFromStorage = () => {
      try {
        const raw = localStorage.getItem(key)
        if (raw === null) return
        setValue(prev => JSON.stringify(prev) === raw ? prev : JSON.parse(raw))
      } catch { /* ignore */ }
    }

    const customHandler = (e: Event) => {
      if ((e as CustomEvent).detail !== key) return
      syncFromStorage()
    }

    const storageHandler = (e: StorageEvent) => {
      if (e.key !== key) return
      syncFromStorage()
    }

    window.addEventListener('neko-storage-sync', customHandler)
    window.addEventListener('storage', storageHandler)

    return () => {
      window.removeEventListener('neko-storage-sync', customHandler)
      window.removeEventListener('storage', storageHandler)
    }
  }, [key])

  return [value, setValue]
}

export function useBookmarks() {
  const [categories, setCategories] = useLocalStorage<BookmarkCategory[]>('startpage-bookmarks', DEFAULT_CATEGORIES)

  // One-time migration: stored data may still contain the pre-rebrand "Twitter" entry
  useEffect(() => {
    setCategories(prev => {
      let changed = false
      const next = prev.map(cat => ({
        ...cat,
        bookmarks: cat.bookmarks.map(b => {
          if (b.title === 'Twitter' || b.url.includes('twitter.com')) {
            changed = true
            return {
              ...b,
              title: b.title === 'Twitter' ? 'X' : b.title,
              url: b.url.replace('twitter.com', 'x.com'),
            }
          }
          return b
        }),
      }))
      return changed ? next : prev
    })
  }, [setCategories])

  const addCategory = useCallback((name: string) => {
    setCategories(prev => [...prev, {
      id: crypto.randomUUID(),
      name,
      bookmarks: []
    }])
  }, [setCategories])

  const deleteCategory = useCallback((id: string) => {
    setCategories(prev => prev.filter(cat => cat.id !== id))
  }, [setCategories])

  const renameCategory = useCallback((id: string, name: string) => {
    setCategories(prev => prev.map(cat => 
      cat.id === id ? { ...cat, name } : cat
    ))
  }, [setCategories])

  const addBookmark = useCallback((categoryId: string, title: string, url: string) => {
    setCategories(prev => prev.map(cat => 
      cat.id === categoryId 
        ? { ...cat, bookmarks: [...cat.bookmarks, { id: crypto.randomUUID(), title, url }] }
        : cat
    ))
  }, [setCategories])

  const deleteBookmark = useCallback((categoryId: string, bookmarkId: string) => {
    setCategories(prev => prev.map(cat => 
      cat.id === categoryId 
        ? { ...cat, bookmarks: cat.bookmarks.filter(b => b.id !== bookmarkId) }
        : cat
    ))
  }, [setCategories])

  const editBookmark = useCallback((categoryId: string, bookmarkId: string, title: string, url: string) => {
    setCategories(prev => prev.map(cat => 
      cat.id === categoryId 
        ? { ...cat, bookmarks: cat.bookmarks.map(b => 
            b.id === bookmarkId ? { ...b, title, url } : b
          )}
        : cat
    ))
  }, [setCategories])

  return {
    categories,
    addCategory,
    deleteCategory,
    renameCategory,
    addBookmark,
    deleteBookmark,
    editBookmark,
  }
}

export function useTime() {
  const [time, setTime] = useState(new Date())

  useEffect(() => {
    const interval = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(interval)
  }, [])

  return time
}

interface FontSource {
  weights: number[]
  urls: (wanted: number[]) => string[]
}

// Google serves every listed weight from one request, but answers a missing weight with an HTML error page.
const googleFont = (family: string, weights: number[]): FontSource => ({
  weights,
  urls: wanted => [`https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:wght@${wanted.join(';')}&display=swap`],
})

// Fontsource on jsDelivr: one stylesheet per weight, for families Google Fonts doesn't carry.
const fontsource = (pkg: string, weights: number[]): FontSource => ({
  weights,
  urls: wanted => wanted.map(weight => `https://cdn.jsdelivr.net/npm/@fontsource/${pkg}@5/${weight}.css`),
})

// The weights each source really serves (checked against the live APIs). Asking for any other weight
// makes Chrome log a MIME-type error on the extension, and those errors pile up (CLAUDE.md).
const FONT_SOURCES: Record<string, FontSource> = {
  'JetBrains Mono':  googleFont('JetBrains Mono', [200, 300, 400, 500, 600, 700, 800]),
  'Geist Mono':      googleFont('Geist Mono', [200, 300, 400, 500, 600, 700, 800, 900]),
  'Space Mono':      googleFont('Space Mono', [400, 700]),
  'Fira Code':       googleFont('Fira Code', [300, 400, 500, 600, 700]),
  'Cascadia Code':   googleFont('Cascadia Code', [200, 300, 400, 500, 600, 700]),
  'IBM Plex Mono':   googleFont('IBM Plex Mono', [200, 300, 400, 500, 600, 700]),
  'Intel One Mono':  googleFont('Intel One Mono', [300, 400, 500, 600, 700]),
  'Iosevka':         fontsource('iosevka', [200, 300, 400, 500, 600, 700, 800, 900]),
  'Commit Mono':     fontsource('commit-mono', [200, 300, 400, 500, 600, 700]),
  'Source Code Pro': googleFont('Source Code Pro', [200, 300, 400, 500, 600, 700, 800, 900]),
  'Inconsolata':     googleFont('Inconsolata', [200, 300, 400, 500, 600, 700, 800, 900]),
  'Hack':            { weights: [400, 700], urls: () => ['https://cdn.jsdelivr.net/npm/hack-font@3/build/web/hack.css'] },
}

const loadedStylesheets = new Set<string>()

function addStylesheet(href: string) {
  if (loadedStylesheets.has(href)) return
  loadedStylesheets.add(href)
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = href
  document.head.appendChild(link)
}

// Page text uses weights 300-600 (and 700 for bold), each moved by Text Thickness (fontWeight - 400).
// Only weights the font serves are requested; the browser picks the nearest one for the rest.
function loadFont(family: string, fontWeight: number) {
  const source = FONT_SOURCES[family]
  if (!source) {
    // Custom font: Google's default weight only, since its other weights are unknown. A name Google
    // doesn't have fails this one request, and the font installed on the computer is used instead.
    addStylesheet(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}&display=swap`)
    return
  }
  const shift = fontWeight - 400
  const wanted = source.weights.filter(weight => weight === 400 || weight === 700 || [300, 400, 500, 600].includes(weight - shift))
  source.urls(wanted).forEach(addStylesheet)
}

export function useSettings() {
  const [settings, setSettings] = useLocalStorage<Settings>('startpage-settings', DEFAULT_SETTINGS)

  useEffect(() => {
    if (!ownsPageStorage()) return
    const font = settings.font || 'JetBrains Mono'
    localStorage.setItem('neko-font', font)
    document.documentElement.style.setProperty('--font-mono', `'${font}'`)
  }, [settings.font])

  useEffect(() => {
    if (!ownsPageStorage()) return
    const fontWeight = settings.fontWeight ?? 400
    loadFont(settings.font || 'JetBrains Mono', fontWeight)
    document.documentElement.style.setProperty('--font-weight-shift', String(fontWeight - 400))
  }, [settings.font, settings.fontWeight])

  return [settings, setSettings] as const
}
