import { useState } from 'react'

interface SiteIconProps {
  url: string
  title: string
  size?: number
}

const CACHE = typeof chrome !== 'undefined' && chrome.runtime?.getURL ? chrome.runtime.getURL('_favicon/') : null

const cacheUrl = (pageUrl: string) => `${CACHE}?pageUrl=${encodeURIComponent(pageUrl)}&size=32`

const bytesOf = (url: string) => fetch(url).then(r => r.arrayBuffer()).then(b => new Uint8Array(b).join(','))

// The browser cache answers every lookup, with a stock globe when it has nothing, so a hit is told apart by its bytes.
let globe: Promise<string> | undefined
const found = new Map<string, Promise<string | null>>()

// A site is often cached under the address it redirected to (behance.net is stored as www.behance.net),
// so the lookup tries the bookmark's own address, its origin, and the www or bare form of it.
function cachedIcon(target: URL): Promise<string | null> {
  let icon = found.get(target.href)
  if (!icon) {
    globe ??= bytesOf(cacheUrl('https://neko-tab.invalid/'))
    const host = target.hostname.startsWith('www.') ? target.hostname.slice(4) : `www.${target.hostname}`
    const other = `${target.protocol}//${host}${target.port ? `:${target.port}` : ''}/`
    // Origins end in a slash, as URL.href does, so a bare-domain bookmark is not looked up twice.
    const pages = [...new Set([target.href, `${target.origin}/`, other])]
    icon = (async () => {
      const stock = await globe
      for (const page of pages) {
        const url = cacheUrl(page)
        if ((await bytesOf(url)) !== stock) return url
      }
      return null
    })().catch(() => null)
    found.set(target.href, icon)
  }
  return icon
}

function httpTarget(url: string): URL | null {
  try {
    const target = new URL(url)
    return target.protocol === 'http:' || target.protocol === 'https:' ? target : null
  } catch {
    return null
  }
}

// undefined: looking in the browser cache; null: no icon anywhere, show the letter.
type Source = string | null | undefined

export function SiteIcon({ url, title, size = 16 }: SiteIconProps) {
  const initial = (): Source => {
    const target = httpTarget(url)
    return target ? `${target.origin}/favicon.ico` : null
  }
  const [state, setState] = useState<{ url: string; src: Source }>(() => ({ url, src: initial() }))
  // An edited bookmark keeps this component; start its lookup again for the new address.
  if (state.url !== url) setState({ url, src: initial() })
  const src = state.url === url ? state.src : initial()

  const onError = () => {
    const target = httpTarget(url)
    // The site's own favicon failed: try the browser cache once; a failure there ends at the letter.
    if (!target || !CACHE || src !== `${target.origin}/favicon.ico`) {
      setState({ url, src: null })
      return
    }
    setState({ url, src: undefined })
    cachedIcon(target).then(icon => setState(s => (s.url === url ? { url, src: icon } : s)))
  }

  if (src === undefined) {
    return <span style={{ display: 'inline-block', width: size, height: size }} aria-hidden="true" />
  }

  if (src === null) {
    const letter = (title.trim()[0] || '?').toUpperCase()
    return (
      <span
        className="site-icon-letter"
        style={{ width: size, height: size, fontSize: size * 0.6 }}
        aria-hidden="true"
      >
        {letter}
      </span>
    )
  }

  return (
    <img
      className="site-icon-img"
      src={src}
      width={size}
      height={size}
      alt=""
      loading="lazy"
      onError={onError}
    />
  )
}
