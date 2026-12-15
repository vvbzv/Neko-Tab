import { useState } from 'react'

interface SiteIconProps {
  url: string
  title: string
  size?: number
}

// Ordered candidates: remote service covers sites never visited, browser cache works offline.
function faviconSources(url: string): string[] {
  let target: URL
  try {
    target = new URL(url)
  } catch {
    return []
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return []

  const sources: string[] = []
  const host = target.hostname
  // Hosts that only resolve on this machine/network: never send them to a remote service.
  const isPrivateHost = !host.includes('.') || host.endsWith('.local') || host.startsWith('[') || /^[\d.]+$/.test(host)
  if (!isPrivateHost) {
    sources.push(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`)
  }
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
    sources.push(`${chrome.runtime.getURL('_favicon/')}?pageUrl=${encodeURIComponent(target.origin)}&size=32`)
  }
  return sources
}

export function SiteIcon({ url, title, size = 16 }: SiteIconProps) {
  const [attempt, setAttempt] = useState(0)
  const faviconUrl = faviconSources(url)[attempt]

  if (!faviconUrl) {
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
      src={faviconUrl}
      width={size}
      height={size}
      alt=""
      loading="lazy"
      onError={() => setAttempt((a) => a + 1)}
    />
  )
}
